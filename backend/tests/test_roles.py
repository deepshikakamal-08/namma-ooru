"""Roles & departments: super admin -> admin -> officer -> resident.
Runs with an in-memory fake database (no network):  python -m pytest tests/test_roles.py  or  python tests/test_roles.py
"""
import os
import sys
import uuid

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import jwt  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import auth, services, supa  # noqa: E402
from app.main import app  # noqa: E402

D1, D2 = "00000000-0000-0000-0000-0000000000d1", "00000000-0000-0000-0000-0000000000d2"
OF1, OF2 = "00000000-0000-0000-0000-00000000f001", "00000000-0000-0000-0000-00000000f002"
A1, A2 = "00000000-0000-0000-0000-00000000a001", "00000000-0000-0000-0000-00000000a002"
DB: dict[str, list[dict]] = {}
TOKENS: dict[str, str] = {}  # token -> user id


def reset():
    DB.clear()
    DB.update({
        "departments": [{"id": D1, "name": "Demo Panchayat", "district": "Karur", "active": True, "created_at": "1"},
                        {"id": D2, "name": "Other Town", "district": "Trichy", "active": True, "created_at": "2"}],
        "profiles": [
            {"id": "sa", "role": "superadmin", "department_id": None, "active": True, "display_name": "me@nammaooru.in"},
            {"id": "ad1", "role": "admin", "department_id": D1, "active": True, "display_name": "admin1@x.in"},
            {"id": OF1, "role": "panchayat", "department_id": D1, "active": True, "display_name": "off1@x.in"},
            {"id": OF2, "role": "panchayat", "department_id": D2, "active": True, "display_name": "off2@x.in"},
            {"id": "res", "role": "villager", "department_id": None, "active": True, "display_name": "919000000001"}],
        "applications": [
            {"id": A1, "ref_no": "NO-2026-00112", "service_id": "water_connection", "member_id": None, "status": "submitted",
             "department_id": D1, "submitted_at": "2026-11-01T01:00:00Z", "check_result": None, "decided_by": None},
            {"id": A2, "ref_no": "NO-2026-00113", "service_id": "old_age_pension", "member_id": None, "status": "submitted",
             "department_id": D2, "submitted_at": "2026-11-01T01:05:00Z", "check_result": None, "decided_by": None}],
        "documents": [], "members": [], "audit_log": [], "return_reasons": []})
    TOKENS.clear()
    auth._cache.clear()


def _match(row, k, v):
    op, _, val = v.partition(".")
    if op == "eq":
        return str(row.get(k)) == val
    if op == "in":
        return str(row.get(k)) in val.strip("()").split(",")
    return True


async def f_select(table, **p):
    rows = [r for r in DB.get(table, []) if all(_match(r, k, v) for k, v in p.items()
                                                 if k not in ("select", "order", "limit"))]
    return [dict(r) for r in rows]


async def f_insert(table, row):
    row = {"id": str(uuid.uuid4()), "created_at": "9", "active": True, **row}
    DB.setdefault(table, []).append(row)
    return [dict(row)]


async def f_update(table, filters, values):
    out = []
    for r in DB.get(table, []):
        if all(_match(r, k, v) for k, v in filters.items()):
            r.update(values)
            out.append(dict(r))
    return out


async def f_audit(app_id, actor, action, detail=None):
    DB["audit_log"].append({"id": len(DB["audit_log"]) + 1, "application_id": app_id, "actor_id": actor,
                            "action": action, "detail": detail or {}, "at": f"2026-11-01T02:{len(DB['audit_log']):02d}:00Z"})


ALIAS = {"of1": OF1, "of2": OF2}


def tok(who, aal="aal2"):
    uid = ALIAS.get(who, who)
    return jwt.encode({"sub": uid, "aal": aal}, "test-only-key-for-unit-tests-0123456789", algorithm="HS256")


async def f_auth_user(token):
    try:
        uid = jwt.decode(token, options={"verify_signature": False})["sub"]
    except jwt.PyJWTError:
        return None
    return {"id": uid, "email": f"{uid}@x.in"}


async def f_create_login(email, password):
    if any(p.get("display_name") == email for p in DB["profiles"]):
        from app.errors import ApiError
        raise ApiError(409, "ALREADY_EXISTS", "A login with this email already exists", "email")
    uid = str(uuid.uuid4())
    DB["profiles"].append({"id": uid, "role": "villager", "department_id": None, "active": True, "display_name": email})
    return uid


async def f_noop(*a, **k):
    return None


supa.select, supa.insert, supa.update, supa.audit = f_select, f_insert, f_update, f_audit
supa.auth_user, supa.create_login, supa.set_login_blocked = f_auth_user, f_create_login, f_noop
supa.signed_url = f_noop
supa.reset_mfa = lambda uid: f_count()


async def f_count():
    return 1
services.load()
client = TestClient(app)
H = lambda who, aal="aal2": {"Authorization": f"Bearer {tok(who, aal)}"}  # noqa: E731
PW = "StrongPass#2026"
results = []


def check(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("  ok   " if cond else "  FAIL ") + name + ("" if cond else f"  -> {extra}"))


def run():
    reset()
    r = client.get("/api/v1/admin/me", headers=H("sa"))
    check("super admin /me", r.status_code == 200 and r.json()["role"] == "superadmin", r.text)
    r = client.post("/api/v1/admin/departments", headers=H("sa"), json={"name": "Kulithalai Municipality", "district": "Karur"})
    check("super admin creates department", r.status_code == 201, r.text)
    new_dept = r.json()["id"]
    r = client.post(f"/api/v1/admin/departments/{new_dept}/admins", headers=H("sa"),
                    json={"email": "head@kulithalai.in", "password": PW})
    check("super admin creates admin", r.status_code == 201 and r.json()["role"] == "admin", r.text)
    r = client.post(f"/api/v1/admin/departments/{new_dept}/admins", headers=H("sa"),
                    json={"email": "weak@kulithalai.in", "password": "short"})
    check("short password rejected", r.status_code in (400, 422), r.text)
    r = client.get("/api/v1/admin/departments", headers=H("sa"))
    check("department list with counts", r.status_code == 200 and len(r.json()) == 3 and "pending" in r.json()[0], r.text)
    r = client.get("/api/v1/admin/overview", headers=H("sa"))
    check("overview counts all departments", r.status_code == 200 and r.json()["received"] == 2, r.text)

    r = client.post("/api/v1/admin/officers", headers=H("ad1"), json={"email": "new.off@x.in", "password": PW})
    check("admin creates officer in own dept", r.status_code == 201 and r.json()["department_id"] == D1, r.text)
    r = client.post(f"/api/v1/admin/officers?department_id={D2}", headers=H("ad1"), json={"email": "sneaky@x.in", "password": PW})
    check("admin cannot create officer in another dept", r.status_code == 201 and r.json()["department_id"] == D1, r.text)
    r = client.post("/api/v1/admin/departments", headers=H("ad1"), json={"name": "Hack"})
    check("admin cannot create departments (403)", r.status_code == 403, r.text)
    r = client.patch(f"/api/v1/admin/staff/{OF2}", headers=H("ad1"), json={"active": False})
    check("admin cannot disable officer of another dept (403)", r.status_code == 403, r.text)
    r = client.get("/api/v1/admin/officers", headers=H("ad1"))
    check("admin sees only own officers", r.status_code == 200 and all(o["department_id"] == D1 for o in r.json()), r.text)
    r = client.get("/api/v1/admin/dashboard", headers=H("ad1"))
    check("admin dashboard = own dept only", r.status_code == 200 and r.json()["received"] == 1, r.text)

    r = client.get("/api/v1/admin/officers", headers=H("of1"))
    check("officer cannot use admin endpoints (403)", r.status_code == 403, r.text)
    r = client.get("/api/v1/admin/officers", headers=H("res"))
    check("resident cannot use admin endpoints (403)", r.status_code == 403, r.text)
    r = client.get("/api/v1/panchayat/inbox", headers=H("of1"))
    check("officer inbox shows only own dept", r.status_code == 200 and [a["ref_no"] for a in r.json()] == ["NO-2026-00112"], r.text)
    r = client.get(f"/api/v1/panchayat/applications/{A2}", headers=H("of1"))
    check("officer cannot open another dept's application (404)", r.status_code == 404, r.text)
    r = client.post(f"/api/v1/panchayat/applications/{A2}/decision", headers=H("of1"), json={"decision": "approve"})
    check("officer cannot decide another dept's application", r.status_code == 404, r.text)
    r = client.get("/api/v1/panchayat/inbox", headers=H("ad1"))
    check("admin is not an officer (inbox 403)", r.status_code == 403, r.text)

    r = client.patch(f"/api/v1/admin/staff/{OF1}", headers=H("ad1"), json={"active": False})
    check("admin disables own officer", r.status_code == 200 and r.json()["active"] is False, r.text)
    r = client.get("/api/v1/panchayat/inbox", headers=H("of1"))
    check("disabled officer is blocked (403)", r.status_code == 403 and "disabled" in r.text, r.text)

    r = client.post("/api/v1/panchayat/login-event", headers=H("sa"))
    check("staff sign-in is logged", r.status_code == 204 and DB["audit_log"][-1]["action"] == "staff_login", r.text)
    r = client.get("/api/v1/admin/activity", headers=H("sa"))
    acts = [a["action"] for a in r.json()]
    check("super admin activity shows everything", r.status_code == 200 and "department_created" in acts and "officer_created" in acts, acts)
    r = client.get("/api/v1/admin/activity", headers=H("ad1"))
    check("admin activity only own dept", r.status_code == 200 and "admin_created" not in [a["action"] for a in r.json()], r.text)

    r = client.post(f"/api/v1/admin/staff/{OF2}/reset-mfa", headers=H("ad1"))
    check("admin cannot reset MFA of another dept's officer (403)", r.status_code == 403, r.text)
    r = client.post(f"/api/v1/admin/staff/{OF2}/reset-mfa", headers=H("sa"))
    check("super admin resets an officer's MFA", r.status_code == 200 and r.json()["reset"] is True, r.text)

    # two-step verification (MFA): staff need "aal2"; residents do not
    auth._cache.clear()
    r = client.get("/api/v1/admin/overview", headers=H("sa", "aal1"))
    check("super admin without MFA is blocked", r.status_code == 403 and r.json()["error"]["code"] == "MFA_REQUIRED", r.text)
    r = client.get("/api/v1/admin/dashboard", headers=H("ad1", "aal1"))
    check("admin without MFA is blocked", r.status_code == 403 and r.json()["error"]["code"] == "MFA_REQUIRED", r.text)
    r = client.get("/api/v1/panchayat/inbox", headers=H("of2", "aal1"))
    check("officer without MFA is blocked", r.status_code == 403 and r.json()["error"]["code"] == "MFA_REQUIRED", r.text)
    r = client.get("/api/v1/panchayat/inbox", headers=H("of2", "aal2"))
    check("officer with MFA gets in", r.status_code == 200, r.text)
    r = client.get("/api/v1/members", headers=H("res", "aal1"))
    check("resident does not need MFA (OTP + PIN)", r.status_code == 200, r.text)

    failed = [n for n, ok in results if not ok]
    print(f"\nRESULT: {len(results) - len(failed)} passed, {len(failed)} failed")
    return not failed


def test_roles():
    assert run()


if __name__ == "__main__":
    sys.exit(0 if run() else 1)
