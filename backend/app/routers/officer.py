"""Officer side. Every route needs role = "panchayat".
The officer can only APPROVE or RETURN a submitted application: no edit, no delete.
The decision is a conditional update (WHERE status = 'submitted'), so if two officers
decide the same application, the second gets 409 "Already decided".
After the decision, photos are deleted from storage; masked fields stay.
"""
import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from .. import services, supa
from ..auth import User, require_officer
from ..errors import ApiError
from ..util import mask

router = APIRouter(prefix="/api/v1/panchayat", tags=["officer"])


def flags(app: dict, docs: list[dict]) -> list[str]:
    out = []
    for it in (app.get("check_result") or {}).get("items", []):
        if it.get("result") in ("probably_same", "different", "low_confidence"):
            out.append(f"{it.get('field', 'name')}_{it['result']}")
    if any(d.get("duplicate_flag") for d in docs):
        out.append("duplicate_photo")
    return out


async def applicant_names(apps: list[dict]) -> dict[str, str]:
    ids = sorted({a["member_id"] for a in apps if a.get("member_id")})
    if not ids:
        return {}
    rows = await supa.select("members", id=f"in.({','.join(ids)})", select="id,display_name")
    return {r["id"]: r["display_name"] for r in rows}


def answers_view(answers: dict) -> dict:
    out = {}
    for k, v in (answers or {}).items():
        out[k] = v if isinstance(v, dict) and "value" in v else {"value": v, "source": "typed"}
    return mask(out)


@router.get("/inbox")
async def inbox(status: Literal["submitted", "approved", "returned", "pack_ready"] = Query("submitted"),
                officer: User = Depends(require_officer)):
    apps = await supa.select("applications", status=f"eq.{status}",
                             select="id,ref_no,service_id,member_id,submitted_at,check_result",
                             order="submitted_at.asc.nullslast", limit="200")  # OLDEST FIRST
    if not apps:
        return []
    docs = await supa.select("documents", application_id=f"in.({','.join(a['id'] for a in apps)})",
                             select="application_id,duplicate_flag")
    names = await applicant_names(apps)
    return [{"id": a["id"], "ref_no": a["ref_no"], "service": services.name(a["service_id"], "en"),
             "applicant": names.get(a.get("member_id") or "", "Resident"), "submitted_at": a["submitted_at"],
             "flags": flags(a, [d for d in docs if d["application_id"] == a["id"]])} for a in apps]


@router.get("/applications/{app_id}")
async def detail(app_id: uuid.UUID, officer: User = Depends(require_officer)):
    rows = await supa.select("applications", id=f"eq.{app_id}", select="*")
    if not rows or rows[0]["status"] == "draft":  # officers never see drafts
        raise ApiError(404, "NOT_FOUND", "Application not found")
    a = rows[0]
    docs = await supa.select("documents", application_id=f"eq.{app_id}",
                             select="doc_type,storage_path,extracted,duplicate_flag", order="created_at.asc")
    decided = a["status"] in ("approved", "returned")
    documents = []
    for d in docs:
        documents.append({"doc_type": d["doc_type"],
                          "signed_url": None if decided else await supa.signed_url(d["storage_path"]),
                          "extracted": {**mask(d.get("extracted") or {}),
                                        "aadhaar_last4": (d.get("extracted") or {}).get("id_last4")
                                        if d["doc_type"] == "aadhaar" else None},
                          "duplicate": d.get("duplicate_flag", False)})
    history = await supa.select("audit_log", application_id=f"eq.{app_id}", select="action,at", order="at.asc")
    names = await applicant_names([a])
    await supa.audit(str(app_id), officer.id, "viewed")
    return {"id": a["id"], "ref_no": a["ref_no"], "service": services.name(a["service_id"], "en"),
            "applicant": names.get(a.get("member_id") or "", "Resident"), "status": a["status"],
            "submitted_at": a["submitted_at"], "answers": answers_view(a.get("answers") or {}),
            "check_result": mask(a.get("check_result")), "documents": documents,
            "history": [{"event": h["action"], "at": h["at"]} for h in history if h["action"] != "viewed"],
            "reason_code": a.get("reason_code"), "officer_note": a.get("officer_note")}


class Decision(BaseModel):
    decision: Literal["approve", "return"]
    reason_code: Optional[str] = None
    note: Optional[str] = Field(default=None, max_length=200)


@router.post("/applications/{app_id}/decision")
async def decide(app_id: uuid.UUID, body: Decision, officer: User = Depends(require_officer)):
    if body.decision == "return":
        if not body.reason_code:
            raise ApiError(400, "VALIDATION_ERROR", "Choose a reason to return", "reason_code")
        if not await supa.select("return_reasons", code=f"eq.{body.reason_code}", select="code"):
            raise ApiError(400, "VALIDATION_ERROR", "Unknown reason", "reason_code")

    new_status = "approved" if body.decision == "approve" else "returned"
    updated = await supa.update(
        "applications", {"id": f"eq.{app_id}", "status": "eq.submitted"},  # only if still submitted
        {"status": new_status, "decided_at": datetime.now(timezone.utc).isoformat(), "decided_by": officer.id,
         "reason_code": body.reason_code if body.decision == "return" else None,
         "officer_note": (body.note or "").strip() or None})
    if not updated:
        if not await supa.select("applications", id=f"eq.{app_id}", select="id"):
            raise ApiError(404, "NOT_FOUND", "Application not found")
        raise ApiError(409, "INVALID_STATE", "Already decided")

    await supa.audit(str(app_id), officer.id, new_status,
                     {"reason_code": body.reason_code} if body.decision == "return" else None)
    docs = await supa.select("documents", application_id=f"eq.{app_id}", select="storage_path")
    paths = [d["storage_path"] for d in docs if d.get("storage_path")]
    if paths:
        try:
            await supa.remove(paths)
            await supa.audit(str(app_id), officer.id, "photo_deleted", {"count": len(paths)})
        except ApiError:
            await supa.audit(str(app_id), officer.id, "photo_delete_failed", {"count": len(paths)})
    return {"status": new_status, "notified": True}


# ---------------- Activity log: who logged in and what they did ----------------
@router.post("/login-event", status_code=204)
async def login_event(officer: User = Depends(require_officer)):
    """Called by the officer screen right after a successful sign-in."""
    await supa.audit(None, officer.id, "officer_login", {"email": officer.email})


def _who(profile: Optional[dict]) -> str:
    if not profile:
        return "Unknown"
    name = profile.get("display_name") or ""
    digits = "".join(c for c in name if c.isdigit())
    if digits and "@" not in name:  # a resident's phone number: show only the last 4 digits
        return f"Phone ••••••{digits[-4:]}"
    return name or "Unknown"


@router.get("/activity")
async def activity(limit: int = Query(100, ge=1, le=500), officer: User = Depends(require_officer)):
    rows = await supa.select("audit_log", select="id,application_id,actor_id,action,detail,at",
                             order="at.desc", limit=str(limit))
    actor_ids = sorted({r["actor_id"] for r in rows if r.get("actor_id")})
    app_ids = sorted({r["application_id"] for r in rows if r.get("application_id")})
    profiles = {p["id"]: p for p in (await supa.select(
        "profiles", id=f"in.({','.join(actor_ids)})", select="id,role,display_name") if actor_ids else [])}
    apps = {a["id"]: a for a in (await supa.select(
        "applications", id=f"in.({','.join(app_ids)})", select="id,ref_no,service_id,member_id") if app_ids else [])}
    names = await applicant_names(list(apps.values()))
    out = []
    for r in rows:
        p = profiles.get(r.get("actor_id") or "")
        a = apps.get(r.get("application_id") or "")
        detail = r.get("detail") or {}
        out.append({
            "id": r["id"], "at": r["at"], "action": r["action"],
            "who": _who(p), "role": "Officer" if p and p.get("role") == "panchayat" else "Resident",
            "member": detail.get("member") or (names.get(a.get("member_id") or "") if a else None),
            "ref_no": a.get("ref_no") if a else None,
            "service": services.name(a["service_id"], "en") if a else None,
        })
    return out
