"""Family members sharing one phone. Each has a 4-digit PIN (hashed). 5 wrong tries = locked 15 minutes."""
from datetime import datetime, timedelta, timezone
import uuid
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .. import config, supa
from ..auth import User, check_pin, get_user, hash_pin, make_member_session
from ..errors import ApiError
from ..util import ts

router = APIRouter(prefix="/api/v1", tags=["family members"])

PIN = Field(pattern=r"^\d{4}$", description="4 digits")


class NewMember(BaseModel):
    display_name: str = Field(min_length=1, max_length=60)
    lang: Literal["ta", "en"] = "ta"
    pin: str = PIN


class Unlock(BaseModel):
    pin: str = PIN


@router.get("/members")
async def list_members(user: User = Depends(get_user)):
    rows = await supa.select("members", owner_id=f"eq.{user.id}", select="id,display_name,lang,locked_until",
                             order="created_at.asc")
    now = datetime.now(timezone.utc)
    return [{"id": r["id"], "display_name": r["display_name"], "lang": r["lang"],
             "locked": bool(r["locked_until"] and ts(r["locked_until"]) > now)} for r in rows]


@router.post("/members", status_code=201)
async def add_member(body: NewMember, user: User = Depends(get_user)):
    existing = await supa.select("members", owner_id=f"eq.{user.id}", select="id")
    if len(existing) >= 8:
        raise ApiError(400, "VALIDATION_ERROR", "A phone can have at most 8 family members")
    if body.pin in ("0000", "1234", "1111"):
        raise ApiError(400, "VALIDATION_ERROR", "Choose a PIN that is harder to guess", "pin")
    row = (await supa.insert("members", {"owner_id": user.id, "display_name": body.display_name.strip(),
                                         "lang": body.lang, "pin_hash": hash_pin(body.pin)}))[0]
    await supa.audit(None, user.id, "member_added", {"member": row["display_name"]})
    return {"id": row["id"], "display_name": row["display_name"], "lang": row["lang"],
            "member_session": make_member_session(row["id"], user.id),
            "expires_in": config.MEMBER_SESSION_SECONDS}


@router.post("/members/{member_id}/unlock")
async def unlock(member_id: uuid.UUID, body: Unlock, user: User = Depends(get_user)):
    member_id = str(member_id)
    rows = await supa.select("members", id=f"eq.{member_id}", owner_id=f"eq.{user.id}",
                             select="id,display_name,pin_hash,failed_tries,locked_until")
    if not rows:
        raise ApiError(404, "NOT_FOUND", "Family member not found")
    m = rows[0]
    now = datetime.now(timezone.utc)
    if m["locked_until"] and ts(m["locked_until"]) > now:
        mins = int((ts(m["locked_until"]) - now).total_seconds() // 60) + 1
        raise ApiError(429, "RATE_LIMITED", f"Too many wrong PINs. Try again in {mins} minutes")

    if check_pin(body.pin, m["pin_hash"]):
        await supa.update("members", {"id": f"eq.{member_id}"}, {"failed_tries": 0, "locked_until": None})
        await supa.audit(None, user.id, "member_login", {"member": m["display_name"]})
        return {"member_session": make_member_session(member_id, user.id),
                "expires_in": config.MEMBER_SESSION_SECONDS, "display_name": m["display_name"]}

    tries = (m["failed_tries"] or 0) + 1
    values = {"failed_tries": tries}
    if tries >= config.PIN_MAX_TRIES:
        values = {"failed_tries": 0,
                  "locked_until": (now + timedelta(minutes=config.PIN_LOCK_MINUTES)).isoformat()}
    await supa.update("members", {"id": f"eq.{member_id}"}, values)
    await supa.audit(None, user.id, "pin_locked" if tries >= config.PIN_MAX_TRIES else "pin_wrong",
                     {"member": m["display_name"]})
    if tries >= config.PIN_MAX_TRIES:
        raise ApiError(429, "RATE_LIMITED", f"Too many wrong PINs. Locked for {config.PIN_LOCK_MINUTES} minutes")
    raise ApiError(403, "WRONG_PIN", f"Wrong PIN. {config.PIN_MAX_TRIES - tries} tries left", "pin")
