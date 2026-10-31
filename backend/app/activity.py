"""Activity log for staff screens: who signed in and what they did (from audit_log), newest first.
department_id=None means everything (super admin). Otherwise only events of that department:
applications of that department, and actions by staff of that department."""
from typing import Optional

from . import services, supa


def who(profile: Optional[dict]) -> str:
    if not profile:
        return "Unknown"
    name = profile.get("display_name") or ""
    digits = "".join(c for c in name if c.isdigit())
    if digits and "@" not in name:  # a resident's phone number: show only the last 4 digits
        return f"Phone ••••••{digits[-4:]}"
    return name or "Unknown"


ROLE_LABEL = {"panchayat": "Officer", "admin": "Admin", "superadmin": "Super admin"}


def _in(ids: list[str]) -> str:
    return f"in.({','.join(ids)})"


async def build(limit: int = 100, department_id: Optional[str] = None) -> list[dict]:
    rows = await supa.select("audit_log", select="id,application_id,actor_id,action,detail,at",
                             order="at.desc", limit=str(limit if not department_id else min(limit * 5, 1000)))
    actor_ids = sorted({r["actor_id"] for r in rows if r.get("actor_id")})
    app_ids = sorted({r["application_id"] for r in rows if r.get("application_id")})
    profiles = {p["id"]: p for p in (await supa.select("profiles", id=_in(actor_ids), select="*") if actor_ids else [])}
    apps = {a["id"]: a for a in (await supa.select("applications", id=_in(app_ids), select="*") if app_ids else [])}
    member_ids = sorted({a["member_id"] for a in apps.values() if a.get("member_id")})
    names = {m["id"]: m["display_name"] for m in
             (await supa.select("members", id=_in(member_ids), select="id,display_name") if member_ids else [])}
    out = []
    for r in rows:
        p = profiles.get(r.get("actor_id") or "")
        a = apps.get(r.get("application_id") or "")
        if department_id:
            in_dept = (a and a.get("department_id") == department_id) or (p and p.get("department_id") == department_id)
            if not in_dept:
                continue
        detail = r.get("detail") or {}
        out.append({
            "id": r["id"], "at": r["at"], "action": r["action"],
            "who": detail.get("email") if not p and detail.get("email") else who(p),
            "role": ROLE_LABEL.get((p or {}).get("role"), "Resident"),
            "member": detail.get("member") or (names.get(a.get("member_id") or "") if a else None),
            "ref_no": a.get("ref_no") if a else None,
            "service": services.name(a["service_id"], "en") if a else None,
            "target": detail.get("target"),
        })
        if len(out) >= limit:
            break
    return out
