"""Turn a spoken answer into a value. ML service first (POST {ML_URL}/ml/parse), rules as fallback.
parse(text, expected_type) -> {value, type, confidence}"""
import re

import httpx

from . import config, supa

YES = {"ஆம்", "ஆமா", "ஆமாம்", "சரி", "சரிதான்", "ஓகே", "yes", "yeah", "yep", "ok", "okay", "correct", "right", "aama", "aamaa", "sari"}
NO = {"இல்லை", "இல்ல", "வேண்டாம்", "தவறு", "no", "nope", "wrong", "illa", "illai"}
TA_NUM = {"பூஜ்யம்": 0, "ஒன்று": 1, "ஒன்னு": 1, "இரண்டு": 2, "ரெண்டு": 2, "மூன்று": 3, "மூணு": 3, "நான்கு": 4,
          "நாலு": 4, "ஐந்து": 5, "அஞ்சு": 5, "ஆறு": 6, "ஏழு": 7, "எட்டு": 8, "ஒன்பது": 9, "பத்து": 10,
          "இருபது": 20, "முப்பது": 30, "நாற்பது": 40, "ஐம்பது": 50, "அறுபது": 60, "எழுபது": 70, "எண்பது": 80,
          "தொண்ணூறு": 90}
EN_NUM = {"zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
          "nine": 9, "ten": 10, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60,
          "seventy": 70, "eighty": 80, "ninety": 90}
NAME_PREFIX = re.compile(r"^(என்\s*பெயர்|என்னுடைய\s*பெயர்|என்\s*பேர்|my\s+name\s+is|name\s+is|i\s+am|i'm)\s*", re.I)
NAME_SUFFIX = re.compile(r"\s*(ஆகும்|ஆவேன்|தான்)\s*[.!]?$")


def rule_parse(text: str, expected_type: str) -> dict:
    t = (text or "").strip()
    low = re.sub(r"[.,!?]", " ", t.lower()).split()
    if not t:
        return {"value": None, "type": expected_type, "confidence": 0.0}
    if expected_type == "yes_no":
        if any(w in YES for w in low):
            return {"value": True, "type": "yes_no", "confidence": 0.9}
        if any(w in NO for w in low):
            return {"value": False, "type": "yes_no", "confidence": 0.9}
        return {"value": None, "type": "yes_no", "confidence": 0.0}
    if expected_type in ("number", "age", "phone"):
        digits = re.sub(r"\D", "", t)
        if digits:
            v = digits if expected_type == "phone" else int(digits)
            ok = (len(digits) == 10) if expected_type == "phone" else True
            return {"value": v, "type": expected_type, "confidence": 0.95 if ok else 0.5}
        total = 0
        for w in low:
            total += TA_NUM.get(w, EN_NUM.get(w, 0))
        return {"value": total or None, "type": expected_type, "confidence": 0.7 if total else 0.0}
    if expected_type == "name":
        name = NAME_SUFFIX.sub("", NAME_PREFIX.sub("", t)).strip(" .")
        return {"value": name or None, "type": "name", "confidence": 0.8 if name else 0.0}
    return {"value": t, "type": expected_type, "confidence": 0.8}


async def parse(text: str, expected_type: str) -> dict:
    try:
        r = await supa.client().post(f"{config.ML_URL}/ml/parse", json={"text": text, "expected_type": expected_type},
                                     timeout=3)
        if r.status_code == 200 and "value" in r.json():
            return {**r.json(), "provider": "ml"}
    except httpx.HTTPError:
        pass
    return {**rule_parse(text, expected_type), "provider": "rules"}
