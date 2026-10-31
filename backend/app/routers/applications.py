"""Resident side: applications and their document photos.

Lifecycle:  draft --submit--> submitted (or pack_ready for e-Sevai services)
            submitted --officer--> approved | returned --reopen--> draft
Rules: only the owner + unlocked family member can act; answers/photos change only while DRAFT;
submit is idempotent (tapping twice gives one reference number); only drafts can be deleted.
"""
import json
import re
import uuid
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from pydantic import BaseModel, Field

from .. import ai, matching, services, supa
from ..auth import User, get_user, member_session
from ..errors import ApiError
from ..util import hamming_hex, mask

router = APIRouter(prefix="/api/v1", tags=["resident"])

MAX_PHOTO = 5 * 1024 * 1024
PHOTO_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}


# ---------------- helpers ----------------
async def owned_app(app_id: uuid.UUID, user: User, member_id: str, select: str = "*") -> dict:
    rows = await supa.select("applications", id=f"eq.{app_id}", owner_id=f"eq.{user.id}",
                             member_id=f"eq.{member_id}", select=select)
    if not rows:
        raise ApiError(404, "NOT_FOUND", "Application not found")
    return rows[0]


def must_be_draft(app: dict) -> None:
    if app["status"] != "draft":
        raise ApiError(409, "INVALID_STATE", f"Application is {app['status']}; it can only be changed as a draft")


async def reason_text(code: Optional[str]) -> Optional[dict]:
    if not code:
        return None
    rows = await supa.select("return_reasons", code=f"eq.{code}", select="text_ta,text_en")
    return {"ta": rows[0]["text_ta"], "en": rows[0]["text_en"]} if rows else None


async def docs_for(app_id: str, with_links: bool) -> list[dict]:
    rows = await supa.select("documents", application_id=f"eq.{app_id}",
                             select="id,doc_type,storage_path,quality,extracted,provider,duplicate_flag,created_at",
                             order="created_at.asc")
    out = []
    for d in rows:
        item = {"id": d["id"], "doc_type": d["doc_type"], "quality": d["quality"], "extracted": mask(d["extracted"]),
                "provider": d["provider"], "duplicate": d["duplicate_flag"]}
        if with_links:
            item["signed_url"] = await supa.signed_url(d["storage_path"])
        out.append(item)
    return out


async def duplicate_check(phash: Optional[str], user_id: str) -> bool:
    """Flag (never reject) a photo that looks like one uploaded by ANOTHER account."""
    if not phash or not re.fullmatch(r"[0-9a-fA-F]{16}", phash):
        return False
    others = await supa.select("documents", owner_id=f"neq.{user_id}", phash="not.is.null", select="phash",
                               limit="5000")
    from ..config import DUPLICATE_HAMMING_MAX
    return any(hamming_hex(phash, o["phash"]) <= DUPLICATE_HAMMING_MAX for o in others)


# ---------------- applications ----------------
class NewApplication(BaseModel):
    service_id: str
    member_id: Optional[str] = None


@router.post("/applications", status_code=201)
async def create_application(body: NewApplication, user: User = Depends(get_user),
                             member_id: str = Depends(member_session)):
    if body.member_id and body.member_id != member_id:
        raise ApiError(403, "PIN_REQUIRED", "Unlock this family member first")
    if not services.get(body.service_id):
        raise ApiError(400, "VALIDATION_ERROR", "Unknown service", "service_id")
    row = (await supa.insert("applications", {"owner_id": user.id, "member_id": member_id,
                                              "service_id": body.service_id}))[0]
    await supa.audit(row["id"], user.id, "created", {"service_id": body.service_id})
    return {"id": row["id"], "status": row["status"], "service_id": row["service_id"]}


@router.get("/applications")
async def my_applications(user: User = Depends(get_user), member_id: str = Depends(member_session),
                          lang: Literal["ta", "en"] = Query("ta")):
    rows = await supa.select("applications", owner_id=f"eq.{user.id}", member_id=f"eq.{member_id}",
                             select="id,ref_no,service_id,status,reason_code,officer_note,created_at,submitted_at,decided_at",
                             order="created_at.desc")
    out = []
    for r in rows:
        out.append({"id": r["id"], "ref_no": r["ref_no"], "service_id": r["service_id"],
                    "service": services.name(r["service_id"], lang), "status": r["status"],
                    "updated_at": r["decided_at"] or r["submitted_at"] or r["created_at"],
                    "reason": await reason_text(r["reason_code"]) if r["status"] == "returned" else None,
                    "officer_note": r["officer_note"] if r["status"] == "returned" else None})
    return out


@router.get("/applications/{app_id}")
async def get_application(app_id: uuid.UUID, user: User = Depends(get_user),
                          member_id: str = Depends(member_session)):
    a = await owned_app(app_id, user, member_id)
    return {"id": a["id"], "ref_no": a["ref_no"], "service_id": a["service_id"], "status": a["status"],
            "answers": mask(a["answers"]), "check_result": a["check_result"],
            "documents": await docs_for(a["id"], with_links=a["status"] == "draft"),
            "reason": await reason_text(a["reason_code"]) if a["status"] == "returned" else None,
            "officer_note": a["officer_note"] if a["status"] == "returned" else None,
            "submitted_at": a["submitted_at"], "decided_at": a["decided_at"]}


class Answer(BaseModel):
    field: str = Field(pattern=r"^[a-z][a-z0-9_]{0,39}$")
    value: Any
    source: Literal["voice", "typed", "document"] = "typed"


@router.patch("/applications/{app_id}/answers")
async def save_answer(app_id: uuid.UUID, body: Answer, user: User = Depends(get_user),
                      member_id: str = Depends(member_session)):
    a = await owned_app(app_id, user, member_id, select="id,status,service_id")
    must_be_draft(a)
    allowed = {q["key"] for q in services.get(a["service_id"]).get("questions", [])} if services.get(a["service_id"]) else set()
    if allowed and body.field not in allowed:
        raise ApiError(400, "VALIDATION_ERROR", "This service has no such question", "field")
    if isinstance(body.value, str) and len(body.value) > 500:
        raise ApiError(400, "VALIDATION_ERROR", "Answer is too long", "value")
    answers = await supa.rpc("set_answer", {"p_app": str(app_id), "p_owner": user.id, "p_field": body.field,
                                            "p_value": {"value": body.value, "source": body.source}})
    if answers is None:  # changed state between our read and the write
        raise ApiError(409, "INVALID_STATE", "Application is no longer a draft")
    return {"answers": answers}


@router.post("/applications/{app_id}/check")
async def run_check(app_id: uuid.UUID, user: User = Depends(get_user), member_id: str = Depends(member_session)):
    a = await owned_app(app_id, user, member_id)
    must_be_draft(a)
    service = services.get(a["service_id"]) or {"match_fields": ["name"]}
    docs = await supa.select("documents", application_id=f"eq.{a['id']}", select="doc_type,extracted")
    result = await matching.check_application(service, a["answers"] or {}, docs)
    await supa.update("applications", {"id": f"eq.{a['id']}", "status": "eq.draft"}, {"check_result": result})
    return result


class Submit(BaseModel):
    declaration: bool


@router.post("/applications/{app_id}/submit")
async def submit(app_id: uuid.UUID, body: Submit, user: User = Depends(get_user),
                 member_id: str = Depends(member_session)):
    if not body.declaration:
        raise ApiError(400, "VALIDATION_ERROR", "Please confirm the declaration", "declaration")
    a = await owned_app(app_id, user, member_id, select="id,status,ref_no,service_id,check_result,submitted_at")
    if a["status"] in ("submitted", "pack_ready"):  # tapped twice: same answer, one reference number
        return {"id": a["id"], "ref_no": a["ref_no"], "status": a["status"], "submitted_at": a["submitted_at"],
                "already_submitted": True}
    must_be_draft(a)
    if not a["check_result"]:
        raise ApiError(409, "INVALID_STATE", "Run the check before submitting")
    service = services.get(a["service_id"]) or {}
    target = "pack_ready" if service.get("handled_by") == "esevai_pack" else "submitted"
    rows = await supa.rpc("submit_application", {"p_app": a["id"], "p_owner": user.id, "p_status": target})
    if not rows:  # a parallel tap won the race: return its result
        a = await owned_app(app_id, user, member_id, select="id,status,ref_no,submitted_at")
        if a["status"] in ("submitted", "pack_ready"):
            return {**a, "already_submitted": True}
        raise ApiError(409, "INVALID_STATE", "Application could not be submitted")
    row = rows[0]
    await supa.audit(row["id"], user.id, row["status"], {"ref_no": row["ref_no"]})
    return {"id": row["id"], "ref_no": row["ref_no"], "status": row["status"], "submitted_at": row["submitted_at"],
            "already_submitted": False}


@router.post("/applications/{app_id}/reopen")
async def reopen(app_id: uuid.UUID, user: User = Depends(get_user), member_id: str = Depends(member_session)):
    await owned_app(app_id, user, member_id, select="id")
    rows = await supa.update("applications",
                             {"id": f"eq.{app_id}", "owner_id": f"eq.{user.id}", "status": "eq.returned"},
                             {"status": "draft", "check_result": None})
    if not rows:
        raise ApiError(409, "INVALID_STATE", "Only a returned application can be reopened")
    await supa.audit(str(app_id), user.id, "reopened")
    return {"id": str(app_id), "status": "draft", "ref_no": rows[0]["ref_no"]}


@router.delete("/applications/{app_id}")
async def delete_draft(app_id: uuid.UUID, user: User = Depends(get_user), member_id: str = Depends(member_session)):
    a = await owned_app(app_id, user, member_id, select="id,status")
    must_be_draft(a)
    docs = await supa.select("documents", application_id=f"eq.{app_id}", select="storage_path")
    deleted = await supa.delete("applications",
                                {"id": f"eq.{app_id}", "owner_id": f"eq.{user.id}", "status": "eq.draft"})
    if not deleted:
        raise ApiError(409, "INVALID_STATE", "Only drafts can be deleted")
    await supa.remove([d["storage_path"] for d in docs if d.get("storage_path")])
    return {"deleted": True}


# ---------------- documents ----------------
class NewDocument(BaseModel):
    application_id: uuid.UUID
    doc_type: str = Field(pattern=r"^[a-z][a-z0-9_]{0,39}$")
    storage_path: str
    quality: Optional[dict] = None
    phash: Optional[str] = Field(default=None, pattern=r"^[0-9a-fA-F]{16}$")


async def _add_document(app: dict, user: User, doc_type: str, path: str, quality: Optional[dict],
                        phash: Optional[str]) -> dict:
    dup = await duplicate_check(phash, user.id)
    row = (await supa.insert("documents", {"application_id": app["id"], "owner_id": user.id, "doc_type": doc_type,
                                           "storage_path": path, "quality": quality, "phash": phash,
                                           "duplicate_flag": dup}))[0]
    if dup:
        await supa.audit(app["id"], user.id, "duplicate_flagged", {"document_id": row["id"]})
    return {"document_id": row["id"], "duplicate": {"found": dup, "flagged_for_review": dup}}


@router.post("/documents", status_code=201)
async def register_document(body: NewDocument, user: User = Depends(get_user),
                            member_id: str = Depends(member_session)):
    """For photos the app already uploaded to Supabase Storage at {user_id}/{application_id}/{uuid}.jpg"""
    a = await owned_app(body.application_id, user, member_id, select="id,status")
    must_be_draft(a)
    prefix = f"{user.id}/{a['id']}/"
    if not body.storage_path.startswith(prefix) or ".." in body.storage_path or body.storage_path.count("/") != 2:
        raise ApiError(400, "VALIDATION_ERROR", f"storage_path must look like {prefix}<uuid>.jpg", "storage_path")
    return await _add_document(a, user, body.doc_type, body.storage_path, body.quality, body.phash)


@router.post("/applications/{app_id}/documents", status_code=201)
async def upload_document(app_id: uuid.UUID, doc_type: str = Form(..., pattern=r"^[a-z][a-z0-9_]{0,39}$"),
                          photo: UploadFile = File(...), quality: Optional[str] = Form(None),
                          phash: Optional[str] = Form(None, pattern=r"^[0-9a-fA-F]{16}$"),
                          extract: bool = Form(True),
                          user: User = Depends(get_user), member_id: str = Depends(member_session)):
    """Simplest path for the app: send the photo here; the backend stores it privately and reads it."""
    a = await owned_app(app_id, user, member_id, select="id,status")
    must_be_draft(a)
    ctype = (photo.content_type or "").split(";")[0]
    if ctype not in PHOTO_TYPES:
        raise ApiError(422, "UNPROCESSABLE_IMAGE", "Photo must be JPEG, PNG or WebP", "photo")
    data = await photo.read(MAX_PHOTO + 1)
    if len(data) > MAX_PHOTO:
        raise ApiError(413, "TOO_LARGE", "Photo is larger than 5 MB", "photo")
    if len(data) < 1000:
        raise ApiError(422, "UNPROCESSABLE_IMAGE", "Photo is empty", "photo")
    try:
        q = json.loads(quality) if quality else None
    except ValueError:
        raise ApiError(400, "VALIDATION_ERROR", "quality must be JSON", "quality")
    path = f"{user.id}/{a['id']}/{uuid.uuid4()}.{PHOTO_TYPES[ctype]}"
    await supa.upload(path, data, ctype)
    result = await _add_document(a, user, doc_type, path, q, phash)
    if extract:
        try:
            result["extracted"] = await _extract(result["document_id"], data, ctype)
        except ApiError as e:
            result["extracted"] = None
            result["extract_error"] = {"code": e.code, "message": e.message}
    return result


async def _extract(document_id: str, data: bytes, ctype: str) -> dict:
    fields, provider = await ai.extract_document(data, ctype)
    await supa.update("documents", {"id": f"eq.{document_id}"}, {"extracted": fields, "provider": provider})
    return {**mask(fields), "provider": provider}


@router.post("/documents/{document_id}/extract")
async def extract_document(document_id: uuid.UUID, user: User = Depends(get_user),
                           member_id: str = Depends(member_session)):
    rows = await supa.select("documents", id=f"eq.{document_id}", owner_id=f"eq.{user.id}",
                             select="id,application_id,storage_path")
    if not rows:
        raise ApiError(404, "NOT_FOUND", "Document not found")
    d = rows[0]
    a = await owned_app(d["application_id"], user, member_id, select="id,status")
    must_be_draft(a)
    data = await supa.download(d["storage_path"])
    ext = d["storage_path"].rsplit(".", 1)[-1].lower()
    ctype = {"png": "image/png", "webp": "image/webp"}.get(ext, "image/jpeg")
    return await _extract(d["id"], data, ctype)


class ManualFields(BaseModel):
    name: Optional[str] = Field(default=None, max_length=120)
    date_of_birth: Optional[str] = Field(default=None, max_length=20)
    address: Optional[str] = Field(default=None, max_length=300)
    phone: Optional[str] = Field(default=None, pattern=r"^[0-9 +\-]{10,16}$")
    aadhaar_last4: Optional[str] = Field(default=None, pattern=r"^\d{4}$")


@router.patch("/documents/{document_id}")
async def correct_document(document_id: uuid.UUID, body: ManualFields, user: User = Depends(get_user),
                           member_id: str = Depends(member_session)):
    """If the reader got a field wrong, the resident (or helper) can type it. Marked as typed."""
    rows = await supa.select("documents", id=f"eq.{document_id}", owner_id=f"eq.{user.id}",
                             select="id,application_id,extracted")
    if not rows:
        raise ApiError(404, "NOT_FOUND", "Document not found")
    a = await owned_app(rows[0]["application_id"], user, member_id, select="id,status")
    must_be_draft(a)
    fields = {**(rows[0]["extracted"] or {}), **body.model_dump(exclude_none=True), "edited_by_user": True}
    await supa.update("documents", {"id": f"eq.{document_id}"}, {"extracted": fields})
    return mask(fields)


@router.delete("/documents/{document_id}")
async def delete_document(document_id: uuid.UUID, user: User = Depends(get_user),
                          member_id: str = Depends(member_session)):
    """Retake: remove a photo from a draft."""
    rows = await supa.select("documents", id=f"eq.{document_id}", owner_id=f"eq.{user.id}",
                             select="id,application_id,storage_path")
    if not rows:
        raise ApiError(404, "NOT_FOUND", "Document not found")
    a = await owned_app(rows[0]["application_id"], user, member_id, select="id,status")
    must_be_draft(a)
    await supa.delete("documents", {"id": f"eq.{document_id}"})
    await supa.remove([rows[0]["storage_path"]])
    return {"deleted": True}
