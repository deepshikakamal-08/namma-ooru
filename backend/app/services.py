"""Service settings: one JSON file per service in backend/services/, plus the correction routes.
Adding a service = adding a file. No code change."""
import json
from typing import Optional

from . import config

SERVICES: dict[str, dict] = {}
CORRECTION: dict = {"paths": [], "steps_en": [], "steps_ta": []}


def load() -> None:
    SERVICES.clear()
    for f in sorted(config.SERVICES_DIR.glob("*.json")):
        data = json.loads(f.read_text(encoding="utf-8"))
        if "id" in data:
            SERVICES[data["id"]] = data
    cp = config.SERVICES_DIR / "correction" / "correction_path.json"
    if cp.exists():
        CORRECTION.clear()
        CORRECTION.update(json.loads(cp.read_text(encoding="utf-8")))


def get(service_id: str) -> Optional[dict]:
    return SERVICES.get(service_id)


def name(service_id: str, lang: str = "en") -> str:
    s = SERVICES.get(service_id)
    return s["name"].get(lang, s["name"].get("en", service_id)) if s else service_id


def public_view(s: dict, lang: str) -> dict:
    """What the app needs. Never shows fees/timelines/contacts that are not verified."""
    pick = lambda d: d.get(lang) or d.get("en") if isinstance(d, dict) else d  # noqa: E731
    return {
        "id": s["id"],
        "name": pick(s["name"]),
        "name_all": s["name"],
        "handled_by": s.get("handled_by", "panchayat"),
        "demo": bool(s.get("demo")),
        "questions": [
            {"key": q["key"], "type": q["type"], "ask": pick(q["ask"]), "ask_all": q["ask"],
             **({"options": q["options"]} if "options" in q else {})}
            for q in s.get("questions", [])
        ],
        "documents": [
            {"key": d["key"], "name": pick(d["name"]), "required": d.get("required", False),
             "detail_check": d.get("status") in ("used_for_name_check", "used_for_detail_check")}
            for d in s.get("documents", [])
        ],
        "match_fields": s.get("match_fields", ["name"]),
    }


def correction_for(records: list[str]) -> Optional[dict]:
    """The office that fixes each wrong record, plus the general steps."""
    paths = [p for p in CORRECTION.get("paths", []) if p.get("record") in records]
    if not paths:
        return None
    first = paths[0]
    return {
        "office": first.get("office"),
        "documents": [p["record"] for p in paths],
        "text": first.get("text"),
        "offices": [{"record": p["record"], "office": p.get("office"), "text": p.get("text")} for p in paths],
        "steps": {"en": CORRECTION.get("steps_en", []), "ta": CORRECTION.get("steps_ta", [])},
        "verify_note": "General route. Confirm the current procedure with the office.",
    }
