"""Super admin + admin.
- superadmin (Namma Ooru team): departments, admin logins, overview of every department, all activity.
- admin (department head): officer logins of OWN department, department dashboard, own activity.
Each level creates logins only for the level below. Passwords are never stored or returned by us:
logins are created through the Supabase Admin API (service role key, backend only).
"""
import uuid
from collections import Counter
from typing import Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from .. import activity as activity_log
from .. import auth, services, supa
from ..auth import User, require_manager, require_staff, require_superadmin
from ..errors import ApiError

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])

EMAIL = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
ROLE_NAME = {"panchayat": "officer", "admin": "admin", "superadmin": "superadmin"}


class NewDepartment(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    district: Optional[str] = Field(default=None, max_length=60)


class DepartmentPatch(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    district: Optional[str] = Field(default=None, max_length=60)
    active: Optional[bool] = None


class NewStaff(BaseModel):
    email: str = Field(pattern=EMAIL, max_length=120)
    password: str = Field(min_length=10, max_length=72, description="at least 10 characters")
    display_name: Optional[str] = Field(default=None, max_length=60)


class StaffPatch(BaseModel):
    active: bool


def _in(ids) -> str:
    return f"in.({','.join(ids)})"


async def _department(dept_id: str) -> dict:
    rows = await supa.select("departments", id=f"eq.{dept_id}", select="*")
    if not rows:
        raise ApiError(404, "NOT_FOUND", "Department not found")
    return rows[0]


def _scope(user: User, department_id: Optional[str]) -> Optional[str]:
    """Which department this caller may look at. Admin: always own. Super admin: any, or all (None)."""
    if user.is_superadmin:
        return str(department_id) if department_id else None
    return user.department_id


async def _create_staff(body: NewStaff, role: str, department_id: str, creator: User) -> dict:
    uid = await supa.create_login(body.email.strip().lower(), body.password)
    values = {"role": role, "department_id": department_id, "active": True,
              "display_name": (body.display_name or "").strip() or body.email.strip().lower()}
    rows = await supa.update("profiles", {"id": f"eq.{uid}"}, values)
    if not rows:  # the sign-up trigger had not created the profile yet
        rows = await supa.insert("profiles", {"id": uid, **values})
    await supa.audit(None, creator.id, f"{ROLE_NAME[role]}_created",
                     {"target": values["display_name"], "department_id": department_id})
    return {"id": uid, "email": body.email.strip().lower(), "display_name": values["display_name"],
            "role": ROLE_NAME[role], "department_id": department_id, "active": True}


def _staff_view(p: dict) -> dict:
    return {"id": p["id"], "display_name": p.get("display_name"), "role": ROLE_NAME.get(p.get("role"), p.get("role")),
            "department_id": p.get("department_id"), "active": p.get("active", True) is not False,
            "created_at": p.get("created_at")}


def _counts(apps: list[dict]) -> dict:
    by_status = Counter(a["status"] for a in apps if a["status"] != "draft")
    return {"received": sum(by_status.values()), "pending": by_status.get("submitted", 0) + by_status.get("pack_ready", 0),
            "approved": by_status.get("approved", 0), "returned": by_status.get("returned", 0),
            "drafts": sum(1 for a in apps if a["status"] == "draft")}


# ---------------- who am I ----------------
@router.get("/me")
async def me(user: User = Depends(require_staff)):
    dept = await _department(user.department_id) if user.department_id else None
    return {"id": user.id, "email": user.email, "role": ROLE_NAME[user.role],
            "department": {"id": dept["id"], "name": dept["name"]} if dept else None}


# ---------------- super admin: departments + admins ----------------
@router.get("/departments")
async def list_departments(user: User = Depends(require_superadmin)):
    depts = await supa.select("departments", select="*", order="created_at.asc")
    staff = await supa.select("profiles", role="in.(admin,panchayat)", select="role,department_id,active")
    apps = await supa.select("applications", select="department_id,status", limit="20000")
    out = []
    for d in depts:
        mine = [a for a in apps if a.get("department_id") == d["id"]]
        out.append({**d, "admins": sum(1 for s in staff if s["department_id"] == d["id"] and s["role"] == "admin"),
                    "officers": sum(1 for s in staff if s["department_id"] == d["id"] and s["role"] == "panchayat"),
                    **_counts(mine)})
    return out


@router.post("/departments", status_code=201)
async def create_department(body: NewDepartment, user: User = Depends(require_superadmin)):
    row = (await supa.insert("departments", {"name": body.name.strip(),
                                             "district": (body.district or "").strip() or None}))[0]
    await supa.audit(None, user.id, "department_created", {"target": row["name"]})
    return row


@router.patch("/departments/{dept_id}")
async def update_department(dept_id: uuid.UUID, body: DepartmentPatch, user: User = Depends(require_superadmin)):
    await _department(str(dept_id))
    values = {k: v for k, v in body.model_dump().items() if v is not None}
    if not values:
        raise ApiError(400, "VALIDATION_ERROR", "Nothing to change")
    row = (await supa.update("departments", {"id": f"eq.{dept_id}"}, values))[0]
    action = "department_updated" if "active" not in values else ("department_activated" if values["active"] else "department_suspended")
    await supa.audit(None, user.id, action, {"target": row["name"]})
    return row


@router.get("/departments/{dept_id}/admins")
async def list_admins(dept_id: uuid.UUID, user: User = Depends(require_superadmin)):
    await _department(str(dept_id))
    rows = await supa.select("profiles", role="eq.admin", department_id=f"eq.{dept_id}", select="*", order="created_at.asc")
    return [_staff_view(p) for p in rows]


@router.post("/departments/{dept_id}/admins", status_code=201)
async def create_admin(dept_id: uuid.UUID, body: NewStaff, user: User = Depends(require_superadmin)):
    dept = await _department(str(dept_id))
    if not dept.get("active", True):
        raise ApiError(409, "INVALID_STATE", "This department is suspended")
    return await _create_staff(body, "admin", str(dept_id), user)


@router.get("/overview")
async def overview(user: User = Depends(require_superadmin)):
    depts = await list_departments(user)
    total = Counter()
    for d in depts:
        for k in ("received", "pending", "approved", "returned", "admins", "officers"):
            total[k] += d[k]
    return {"departments": len(depts), "active_departments": sum(1 for d in depts if d.get("active", True)),
            **dict(total), "by_department": depts}


# ---------------- admin (own department) + super admin: officers ----------------
@router.get("/officers")
async def list_officers(department_id: Optional[uuid.UUID] = Query(None), user: User = Depends(require_manager)):
    dept = _scope(user, department_id)
    if not dept:
        raise ApiError(400, "VALIDATION_ERROR", "Choose a department", "department_id")
    rows = await supa.select("profiles", role="eq.panchayat", department_id=f"eq.{dept}", select="*", order="created_at.asc")
    decided = await supa.select("applications", department_id=f"eq.{dept}", status="in.(approved,returned)",
                                select="decided_by,status", limit="20000")
    out = []
    for p in rows:
        mine = [a for a in decided if a.get("decided_by") == p["id"]]
        out.append({**_staff_view(p), "approved": sum(1 for a in mine if a["status"] == "approved"),
                    "returned": sum(1 for a in mine if a["status"] == "returned")})
    return out


@router.post("/officers", status_code=201)
async def create_officer(body: NewStaff, department_id: Optional[uuid.UUID] = Query(None),
                         user: User = Depends(require_manager)):
    dept = _scope(user, department_id)
    if not dept:
        raise ApiError(400, "VALIDATION_ERROR", "Choose a department", "department_id")
    d = await _department(dept)
    if not d.get("active", True):
        raise ApiError(409, "INVALID_STATE", "This department is suspended")
    return await _create_staff(body, "panchayat", dept, user)


@router.patch("/staff/{user_id}")
async def set_staff_active(user_id: uuid.UUID, body: StaffPatch, user: User = Depends(require_manager)):
    rows = await supa.select("profiles", id=f"eq.{user_id}", select="*")
    if not rows or rows[0].get("role") not in ("panchayat", "admin"):
        raise ApiError(404, "NOT_FOUND", "Staff member not found")
    target = rows[0]
    # admin: only officers of own department. super admin: admins and officers anywhere.
    if user.is_admin and (target["role"] != "panchayat" or target.get("department_id") != user.department_id):
        raise ApiError(403, "FORBIDDEN", "You can only manage officers of your own department")
    if str(user_id) == user.id:
        raise ApiError(400, "VALIDATION_ERROR", "You cannot disable your own account")
    await supa.update("profiles", {"id": f"eq.{user_id}"}, {"active": body.active})
    try:
        await supa.set_login_blocked(str(user_id), not body.active)
    except ApiError:
        pass  # the profile flag alone already blocks every API call
    auth.forget(str(user_id))
    await supa.audit(None, user.id, "user_enabled" if body.active else "user_disabled",
                     {"target": target.get("display_name")})
    return {**_staff_view(target), "active": body.active}


@router.post("/staff/{user_id}/reset-mfa")
async def reset_staff_mfa(user_id: uuid.UUID, user: User = Depends(require_manager)):
    """Lost phone: remove the staff member's authenticator so they can set up a new one."""
    rows = await supa.select("profiles", id=f"eq.{user_id}", select="*")
    if not rows or rows[0].get("role") not in ("panchayat", "admin"):
        raise ApiError(404, "NOT_FOUND", "Staff member not found")
    target = rows[0]
    if user.is_admin and (target["role"] != "panchayat" or target.get("department_id") != user.department_id):
        raise ApiError(403, "FORBIDDEN", "You can only manage officers of your own department")
    removed = await supa.reset_mfa(str(user_id))
    auth.forget(str(user_id))
    await supa.audit(None, user.id, "mfa_reset", {"target": target.get("display_name")})
    return {"reset": True, "removed": removed}


# ---------------- dashboard + activity ----------------
@router.get("/dashboard")
async def dashboard(department_id: Optional[uuid.UUID] = Query(None), user: User = Depends(require_manager)):
    dept = _scope(user, department_id)
    filters = {"department_id": f"eq.{dept}"} if dept else {}
    apps = await supa.select("applications", select="service_id,status,decided_by,submitted_at", limit="20000", **filters)
    by_service = {}
    for a in apps:
        if a["status"] == "draft":
            continue
        s = by_service.setdefault(a["service_id"], {"service": services.name(a["service_id"], "en"),
                                                     "received": 0, "pending": 0, "approved": 0, "returned": 0})
        s["received"] += 1
        s["pending" if a["status"] in ("submitted", "pack_ready") else a["status"]] += 1
    name = (await _department(dept))["name"] if dept else "All departments"
    return {"department": name, **_counts(apps), "by_service": sorted(by_service.values(), key=lambda x: -x["received"])}


@router.get("/activity")
async def activity(limit: int = Query(150, ge=1, le=500), department_id: Optional[uuid.UUID] = Query(None),
                   user: User = Depends(require_manager)):
    return await activity_log.build(limit, _scope(user, department_id))
