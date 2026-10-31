from typing import Literal

from fastapi import APIRouter, Depends, Query

from .. import services, supa
from ..auth import User, get_user
from ..errors import ApiError

router = APIRouter(prefix="/api/v1", tags=["basics"])


@router.get("/health")
async def health():
    return {"status": "ok", "services": len(services.SERVICES)}


@router.get("/services")
async def list_services(lang: Literal["ta", "en"] = Query("ta")):
    return [services.public_view(s, lang) for s in services.SERVICES.values()]


@router.get("/services/{service_id}")
async def get_service(service_id: str, lang: Literal["ta", "en"] = Query("ta")):
    s = services.get(service_id)
    if not s:
        raise ApiError(404, "NOT_FOUND", "Service not found")
    return services.public_view(s, lang)


@router.get("/return-reasons")
async def return_reasons(user: User = Depends(get_user)):
    rows = await supa.select("return_reasons", select="code,text_ta,text_en", order="code")
    return [{"code": r["code"], "text": {"ta": r["text_ta"], "en": r["text_en"]}} for r in rows]


@router.get("/me")
async def me(user: User = Depends(get_user)):
    return {"id": user.id, "role": user.role, "phone": user.phone, "email": user.email}
