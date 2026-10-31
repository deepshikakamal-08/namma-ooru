"""Who is calling?
- get_user: verifies the Supabase login token (phone OTP or email) and loads the role.
- roles: villager (resident) < panchayat (officer) < admin (department head) < superadmin (Namma Ooru team).
- require_officer / require_admin / require_superadmin / require_staff check the role (and that the
  account is active and, for officers/admins, has a department).
- member sessions: after the right 4-digit PIN, a 30-minute signed token (X-Member-Session).
- the super admin must have passed two-step verification (token "aal" = "aal2") unless STAFF_MFA=off.
- PINs are stored only as a salted PBKDF2 hash (Python standard library, nothing to install).
"""
import base64
import hashlib
import hmac
import secrets
import time
from dataclasses import dataclass
from typing import Optional

import jwt
from fastapi import Depends, Header

from . import config, supa
from .errors import ApiError


STAFF_ROLES = ("panchayat", "admin", "superadmin")


@dataclass
class User:
    id: str
    role: str
    phone: Optional[str] = None
    email: Optional[str] = None
    department_id: Optional[str] = None
    active: bool = True
    aal: Optional[str] = None  # "aal2" = passed two-step verification (MFA)

    @property
    def is_officer(self) -> bool:
        return self.role == "panchayat"

    @property
    def is_admin(self) -> bool:
        return self.role == "admin"

    @property
    def is_superadmin(self) -> bool:
        return self.role == "superadmin"


_cache: dict[str, tuple[float, User]] = {}


async def get_user(authorization: Optional[str] = Header(default=None)) -> User:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise ApiError(401, "UNAUTHENTICATED", "Login required")
    token = authorization.split(" ", 1)[1].strip()
    hit = _cache.get(token)
    if hit and hit[0] > time.time():
        return hit[1]

    info = await supa.auth_user(token)
    if not info or not info.get("id"):
        raise ApiError(401, "UNAUTHENTICATED", "Session expired. Please log in again")
    rows = await supa.select("profiles", id=f"eq.{info['id']}", select="*")  # "*" works before and after 03_roles
    p = rows[0] if rows else {}
    user = User(id=info["id"], role=p.get("role") or "villager", phone=info.get("phone"), email=info.get("email"),
                department_id=p.get("department_id"), active=p.get("active", True) is not False, aal=_aal(token))
    if not user.active:
        raise ApiError(403, "ACCOUNT_DISABLED", "This account has been disabled. Contact your administrator")
    if len(_cache) > 5000:
        _cache.clear()
    _cache[token] = (time.time() + 60, user)
    return user


def _aal(token: str) -> Optional[str]:
    """Authentication level from the token. Safe to read without the key: Supabase has just
    confirmed this exact token in auth_user() above."""
    try:
        return jwt.decode(token, options={"verify_signature": False}).get("aal")
    except jwt.PyJWTError:
        return None


def _need_mfa(user: User) -> None:
    """Two-step verification is required for the SUPER ADMIN only (mentor decision)."""
    if user.is_superadmin and config.STAFF_MFA and user.aal != "aal2":
        raise ApiError(403, "MFA_REQUIRED", "Two-step verification needed. Please sign in again with your authenticator code")


def forget(user_id: str) -> None:
    """Drop cached logins of a user (after disabling them or changing their role)."""
    for k in [k for k, v in _cache.items() if v[1].id == user_id]:
        _cache.pop(k, None)


async def require_officer(user: User = Depends(get_user)) -> User:
    """Department staff (officer or department admin), in the shared staff portal. Always own department."""
    if not (user.is_officer or user.is_admin):
        raise ApiError(403, "FORBIDDEN", "Officer or admin access only")
    if not user.department_id:
        raise ApiError(403, "NO_DEPARTMENT", "This account is not assigned to a department yet")
    return user


async def require_admin(user: User = Depends(get_user)) -> User:
    if not user.is_admin:
        raise ApiError(403, "FORBIDDEN", "Admin access only")
    if not user.department_id:
        raise ApiError(403, "NO_DEPARTMENT", "This admin is not assigned to a department yet")
    return user


async def require_superadmin(user: User = Depends(get_user)) -> User:
    if not user.is_superadmin:
        raise ApiError(403, "FORBIDDEN", "Super admin access only")
    _need_mfa(user)
    return user


async def require_manager(user: User = Depends(get_user)) -> User:
    """Admin (own department) or super admin (everything)."""
    if user.is_superadmin:
        _need_mfa(user)
        return user
    return await require_admin(user)


async def require_staff(user: User = Depends(get_user)) -> User:
    if user.role not in STAFF_ROLES:
        raise ApiError(403, "FORBIDDEN", "Staff access only")
    _need_mfa(user)
    return user


# ---------------- PIN hashing ----------------
_ITER = 200_000


def hash_pin(pin: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", pin.encode(), salt, _ITER)
    return f"pbkdf2_sha256${_ITER}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def check_pin(pin: str, stored: str) -> bool:
    try:
        algo, iters, salt_b64, hash_b64 = stored.split("$")
        if algo != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac("sha256", pin.encode(), base64.b64decode(salt_b64), int(iters))
        return hmac.compare_digest(digest, base64.b64decode(hash_b64))
    except Exception:
        return False


# ---------------- member sessions ----------------
def _secret() -> str:
    if len(config.MEMBER_SESSION_SECRET) < 32:
        raise ApiError(500, "CONFIG", "MEMBER_SESSION_SECRET missing or shorter than 32 characters in backend/.env")
    return config.MEMBER_SESSION_SECRET


def make_member_session(member_id: str, owner_id: str) -> str:
    now = int(time.time())
    return jwt.encode({"sub": member_id, "owner": owner_id, "iat": now,
                       "exp": now + config.MEMBER_SESSION_SECONDS, "typ": "member"}, _secret(), algorithm="HS256")


async def member_session(user: User = Depends(get_user),
                         x_member_session: Optional[str] = Header(default=None)) -> str:
    """Returns the member_id unlocked on this phone. 403 PIN_REQUIRED if missing or expired."""
    if not x_member_session:
        raise ApiError(403, "PIN_REQUIRED", "Enter the 4-digit PIN for this family member")
    try:
        claims = jwt.decode(x_member_session, _secret(), algorithms=["HS256"])
    except jwt.PyJWTError:
        raise ApiError(403, "PIN_REQUIRED", "PIN session expired. Enter the PIN again")
    if claims.get("owner") != user.id or claims.get("typ") != "member":
        raise ApiError(403, "PIN_REQUIRED", "Enter the 4-digit PIN for this family member")
    return claims["sub"]
