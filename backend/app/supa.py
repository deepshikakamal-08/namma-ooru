"""Tiny Supabase client over HTTPS (REST + Auth + Storage), using the SERVICE ROLE key.
The service role bypasses row-level security, so every route checks ownership itself.
Filters are PostgREST filters, e.g. {"id": "eq.<uuid>", "status": "eq.draft"}.
"""
from typing import Any, Optional
from urllib.parse import quote

import httpx

from . import config
from .errors import ApiError

_client: Optional[httpx.AsyncClient] = None


def client() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(timeout=20)
    return _client


async def close() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None


def _headers(extra: Optional[dict] = None) -> dict:
    if not config.SUPABASE_URL or not config.SUPABASE_SERVICE_ROLE_KEY:
        raise ApiError(500, "CONFIG", "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing in backend/.env")
    h = {"apikey": config.SUPABASE_SERVICE_ROLE_KEY, "Authorization": f"Bearer {config.SUPABASE_SERVICE_ROLE_KEY}"}
    if extra:
        h.update(extra)
    return h


async def _req(method: str, path: str, *, params: Optional[dict] = None, json: Any = None,
               headers: Optional[dict] = None, content: Optional[bytes] = None) -> httpx.Response:
    try:
        r = await client().request(method, f"{config.SUPABASE_URL}{path}", params=params, json=json,
                                   content=content, headers=_headers(headers))
    except httpx.HTTPError:
        raise ApiError(502, "UPSTREAM_ERROR", "Database not reachable")
    return r


def _check(r: httpx.Response, what: str) -> None:
    if r.status_code >= 400:
        raise ApiError(502, "UPSTREAM_ERROR", f"{what} failed ({r.status_code}): {r.text[:200]}")


# ---------------- REST (tables) ----------------
async def select(table: str, **params: str) -> list[dict]:
    r = await _req("GET", f"/rest/v1/{table}", params=params)
    _check(r, f"select {table}")
    return r.json()


async def insert(table: str, rows: Any) -> list[dict]:
    r = await _req("POST", f"/rest/v1/{table}", json=rows, headers={"Prefer": "return=representation"})
    _check(r, f"insert {table}")
    return r.json()


async def update(table: str, filters: dict, values: dict) -> list[dict]:
    """Conditional update: only rows matching ALL filters change. Returns the changed rows."""
    r = await _req("PATCH", f"/rest/v1/{table}", params=filters, json=values,
                   headers={"Prefer": "return=representation"})
    _check(r, f"update {table}")
    return r.json()


async def delete(table: str, filters: dict) -> list[dict]:
    r = await _req("DELETE", f"/rest/v1/{table}", params=filters, headers={"Prefer": "return=representation"})
    _check(r, f"delete {table}")
    return r.json()


async def rpc(fn: str, args: dict) -> Any:
    r = await _req("POST", f"/rest/v1/rpc/{fn}", json=args)
    _check(r, f"rpc {fn}")
    return r.json() if r.content else None


async def audit(application_id: Optional[str], actor_id: Optional[str], action: str,
                detail: Optional[dict] = None) -> None:
    try:
        await insert("audit_log", {"application_id": application_id, "actor_id": actor_id,
                                   "action": action, "detail": detail or {}})
    except ApiError:
        pass  # never fail a user action because the log write failed


# ---------------- Auth ----------------
async def auth_user(token: str) -> Optional[dict]:
    try:
        r = await client().get(f"{config.SUPABASE_URL}/auth/v1/user",
                               headers={"apikey": config.SUPABASE_SERVICE_ROLE_KEY, "Authorization": f"Bearer {token}"})
    except httpx.HTTPError:
        raise ApiError(502, "UPSTREAM_ERROR", "Login server not reachable")
    return r.json() if r.status_code == 200 else None


async def create_login(email: str, password: str) -> str:
    """Create a confirmed email + password login (Supabase Admin API). Returns the new user id."""
    r = await _req("POST", "/auth/v1/admin/users",
                   json={"email": email, "password": password, "email_confirm": True})
    if r.status_code in (400, 409, 422) and "already" in r.text.lower():
        raise ApiError(409, "ALREADY_EXISTS", "A login with this email already exists", "email")
    if r.status_code in (400, 422):
        raise ApiError(400, "VALIDATION_ERROR", "Login could not be created: " + r.text[:120], "password")
    _check(r, "create login")
    body = r.json()
    return (body.get("user") or body)["id"]


async def set_login_blocked(user_id: str, blocked: bool) -> None:
    """Block / unblock signing in (a disabled account cannot get a new token)."""
    r = await _req("PUT", f"/auth/v1/admin/users/{user_id}",
                   json={"ban_duration": "876000h" if blocked else "none"})
    _check(r, "update login")


async def reset_mfa(user_id: str) -> int:
    """Remove a user's authenticator (lost phone). They set up a new one at next sign-in."""
    r = await _req("GET", f"/auth/v1/admin/users/{user_id}/factors")
    _check(r, "list factors")
    factors = r.json() if isinstance(r.json(), list) else r.json().get("factors", [])
    for f in factors:
        d = await _req("DELETE", f"/auth/v1/admin/users/{user_id}/factors/{f['id']}")
        _check(d, "remove factor")
    return len(factors)


# ---------------- Storage (private bucket) ----------------
def _obj(path: str) -> str:
    return quote(path, safe="/")


async def signed_url(path: str, seconds: int = config.SIGNED_URL_SECONDS) -> Optional[str]:
    r = await _req("POST", f"/storage/v1/object/sign/{config.BUCKET}/{_obj(path)}", json={"expiresIn": seconds})
    if r.status_code >= 400:
        return None
    signed = r.json().get("signedURL") or r.json().get("signedUrl")
    if not signed:
        return None
    return signed if signed.startswith("http") else f"{config.SUPABASE_URL}/storage/v1{signed}"


async def download(path: str) -> bytes:
    r = await _req("GET", f"/storage/v1/object/authenticated/{config.BUCKET}/{_obj(path)}")
    if r.status_code == 404 or r.status_code == 400:
        raise ApiError(404, "NOT_FOUND", "Photo not found in storage")
    _check(r, "storage download")
    return r.content


async def remove(paths: list[str]) -> None:
    if not paths:
        return
    r = await _req("DELETE", f"/storage/v1/object/{config.BUCKET}", json={"prefixes": paths})
    _check(r, "storage delete")


async def upload(path: str, data: bytes, content_type: str) -> None:
    r = await _req("POST", f"/storage/v1/object/{config.BUCKET}/{_obj(path)}", content=data,
                   headers={"Content-Type": content_type, "x-upsert": "false"})
    _check(r, "storage upload")
