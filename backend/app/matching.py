"""Detail check across documents and spoken answers: name, date of birth, address, phone, Aadhaar number.

1st choice: our ML service  POST {ML_URL}/ml/match {a, b, field} -> {label, score, reasons}
If it is down: the same trained model and field rules, built into this backend (app/mlcore), so the result
is identical. provider = "ml" or "builtin".
The result only FLAGS. The officer always decides.
"""
import re
from typing import Any, Optional

import httpx

from . import config, services, supa
from .mlcore import matchers as builtin

RANK = {"same": 0, "probably_same": 1, "low_confidence": 2, "different": 3}
FIELD_NAMES = {"name": {"en": "Name", "ta": "பெயர்"}, "date_of_birth": {"en": "Date of birth", "ta": "பிறந்த தேதி"},
               "address": {"en": "Address", "ta": "முகவரி"}, "phone": {"en": "Phone number", "ta": "கைபேசி எண்"},
               "aadhaar": {"en": "Aadhaar number", "ta": "ஆதார் எண்"}}
REASONS = {
    "same": {"en": "Matches across your records", "ta": "உங்கள் ஆவணங்களில் பொருந்துகிறது"},
    "probably_same": {"en": "Small difference across your records. Please check", "ta": "ஆவணங்களில் சிறிய வேறுபாடு. சரிபாருங்கள்"},
    "different": {"en": "Does not match across your records", "ta": "உங்கள் ஆவணங்களில் பொருந்தவில்லை"},
    "low_confidence": {"en": "Could not read clearly. Please check", "ta": "தெளிவாகப் படிக்க முடியவில்லை. சரிபாருங்கள்"},
}
DOC_SOURCES = {"aadhaar", "ration_card", "voter_id", "property_tax_record", "tax_receipt", "patta", "birth_certificate",
               "identity_proof", "address_proof", "ownership_document", "bank_passbook"}
ML_FIELD = {"name": "name", "date_of_birth": "date_of_birth", "address": "address", "phone": "phone", "aadhaar": "aadhaar"}


async def match(a: Any, b: Any, field: str) -> tuple[dict, str]:
    f = ML_FIELD.get(field, field)
    try:
        r = await supa.client().post(f"{config.ML_URL}/ml/match", json={"a": a, "b": b, "field": f}, timeout=3)
        if r.status_code == 200 and r.json().get("label") in RANK:
            return r.json(), "ml"
    except httpx.HTTPError:
        pass
    return builtin.match(a, b, f), "builtin"


# ---------------- collecting values per field ----------------
def _answer(answers: dict, key: str) -> Optional[dict]:
    a = answers.get(key)
    if isinstance(a, dict):
        return {"source": a.get("source") or "typed", "value": a.get("value")} if a.get("value") not in (None, "") else None
    return {"source": "typed", "value": a} if a not in (None, "") else None


def collect(field: str, answers: dict, documents: list[dict]) -> list[dict]:
    values: list[dict] = []
    for doc in documents:
        ex = doc.get("extracted") or {}
        if field == "aadhaar":
            v = ex.get("aadhaar_last4") or (ex.get("id_last4") if doc["doc_type"] == "aadhaar" else None)
        else:
            v = ex.get(field)
        if v not in (None, ""):
            values.append({"source": doc["doc_type"], "value": v})
    spoken = {"name": "name", "date_of_birth": "date_of_birth", "address": "address", "phone": "phone",
              "aadhaar": "aadhaar_last4"}[field]
    a = _answer(answers, spoken)
    if not a and field == "date_of_birth":
        a = _answer(answers, "age")  # a spoken age is compared with the date of birth
    if a:
        values.append(a)
    return values


def _display(field: str, value: Any) -> Any:
    """Never show a full Aadhaar number."""
    if field == "aadhaar":
        d = re.sub(r"\D", "", str(value))
        return f"XXXX XXXX {d[-4:]}" if len(d) >= 4 else "XXXX XXXX XXXX"
    return value


async def check_application(service: dict, answers: dict, documents: list[dict]) -> dict:
    items, providers = [], set()
    for field in service.get("match_fields", ["name"]):
        values = collect(field, answers, documents)
        shown = [{"source": v["source"], "value": _display(field, v["value"])} for v in values]
        if len(values) < 2:
            if field == "name":
                items.append({"field": field, "label": FIELD_NAMES[field], "values": shown, "result": "low_confidence",
                              "score": 0.0, "reason": {"en": "Add a document photo and your spoken name to check",
                                                       "ta": "சரிபார்க்க ஆவணப் படமும் உங்கள் பெயரும் தேவை"},
                              "details": [], "correction_path": None})
            continue
        ref = next((v for v in values if v["source"] == "aadhaar"), None) or \
            next((v for v in values if v["source"] in DOC_SOURCES), values[0])
        worst, worst_score, details, odd = "same", 1.0, [], []
        for v in values:
            if v is ref:
                continue
            res, prov = await match(ref["value"], v["value"], field)
            providers.add(prov)
            if RANK[res["label"]] > RANK[worst]:
                worst = res["label"]
            worst_score = min(worst_score, float(res.get("score", 0)))
            details += [f"{v['source'].replace('_', ' ')}: {r}" for r in res.get("reasons", [])]
            if res["label"] in ("different", "probably_same") and v["source"] in DOC_SOURCES:
                odd.append(v["source"])
        if worst in ("different", "probably_same") and not odd and ref["source"] in DOC_SOURCES:
            odd = [ref["source"]]
        cp = services.correction_for(odd) if worst in ("probably_same", "different") else None
        items.append({"field": field, "label": FIELD_NAMES.get(field, {"en": field, "ta": field}), "values": shown,
                      "result": worst, "score": round(worst_score, 2), "reason": REASONS[worst],
                      "details": details[:6], "correction_path": cp})
    to_fix = [i for i in items if i["result"] in ("different", "probably_same", "low_confidence")]
    return {"overall": "ok" if items and not to_fix else "needs_attention", "to_fix": len(to_fix), "items": items,
            "provider": "ml" if providers == {"ml"} else "builtin" if providers else "none"}
