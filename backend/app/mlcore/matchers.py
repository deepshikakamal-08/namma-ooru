"""Field matchers. match(a, b, field) -> {"label", "score", "reasons"}
label: same | probably_same | different | low_confidence

name           trained model (model.json), Tamil script supported
date_of_birth  full dates, year-only dates, or a spoken age
address        door number must agree; words compared after expanding abbreviations
phone          last 10 digits (+91, spaces and dashes ignored); masked numbers compared on visible digits
aadhaar        last 4 digits only (full Aadhaar numbers are never stored)
"""
import json
import math
import re
from datetime import date, datetime
from pathlib import Path

from .features import features, plain, ratio

_MODEL = json.loads((Path(__file__).parent / "model.json").read_text(encoding="utf-8"))
LABELS = _MODEL["labels"]


def _out(label, score, *reasons):
    return {"label": label, "score": round(float(score), 2), "reasons": list(reasons)}


def _empty(a, b):
    return a is None or b is None or str(a).strip() == "" or str(b).strip() == ""


# ---------------- name (trained model) ----------------
def match_name(a, b):
    x = features(a, b)
    logits = [sum(w * v for w, v in zip(row, x)) + c for row, c in zip(_MODEL["coef"], _MODEL["intercept"])]
    m = max(logits)
    probs = [math.exp(z - m) for z in logits]
    tot = sum(probs)
    probs = [p / tot for p in probs]
    k = max(range(3), key=lambda i: probs[i])
    label = LABELS[k]
    # score = how alike the names are (1 = same, 0 = different)
    score = probs[0] + 0.6 * probs[1]
    reasons = []
    if x[0]:
        reasons.append("exactly the same")
    elif x[2]:
        reasons.append("same words in a different order")
    elif x[3]:
        reasons.append("sounds the same, spelled differently")
    if x[9]:
        reasons.append("initials differ")
    elif x[10]:
        reasons.append("initial missing on one record")
    if x[16]:
        reasons.append("one written in Tamil script")
    if label == "different":
        reasons.insert(0, "names differ")
    return _out(label, score, *reasons)


# ---------------- date of birth ----------------
def _parse_date(v):
    s = str(v).strip()
    for fmt in ("%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y", "%Y-%m-%d", "%Y/%m/%d", "%d %b %Y", "%d %B %Y"):
        try:
            d = datetime.strptime(s, fmt).date()
            return d.year, d.month, d.day
        except ValueError:
            pass
    m = re.fullmatch(r"(?:year of birth[: ]*)?((?:19|20)\d{2})", s.lower())
    if m:
        return int(m.group(1)), None, None
    return None


def _age_on(y, mth, d, today=None):
    t = today or date.today()
    if mth and d:
        return t.year - y - ((t.month, t.day) < (mth, d))
    return t.year - y


def match_dob(a, b):
    if _empty(a, b):
        return _out("low_confidence", 0, "missing value")
    da, db = _parse_date(a), _parse_date(b)
    # spoken age (a number under 130) vs a date
    for x, dx, other in ((a, da, db), (b, db, da)):
        if dx is None and re.fullmatch(r"\d{1,3}", str(x).strip()) and other:
            age, calc = int(str(x).strip()), _age_on(*other)
            diff = abs(age - calc)
            if diff == 0:
                return _out("same", 1.0, f"age {age} matches the date of birth")
            if diff == 1:
                return _out("probably_same", 0.8, f"age {age} vs {calc} from the date of birth (birthday not passed?)")
            return _out("different", 0.0, f"age {age} vs {calc} from the date of birth")
    if not da or not db:
        return _out("low_confidence", 0.3, "could not read the date")
    if da == db:
        return _out("same", 1.0, "same date of birth")
    if da[0] != db[0]:
        return _out("different", 0.0, f"year of birth differs: {da[0]} vs {db[0]}")
    if da[1] is None or db[1] is None:
        return _out("probably_same", 0.8, "same year; one record shows only the year")
    if (da[1], da[2]) == (db[2], db[1]):
        return _out("probably_same", 0.7, "day and month swapped")
    return _out("different", 0.2, "same year, different day or month")


# ---------------- address ----------------
_ABBR = {"st": "street", "str": "street", "rd": "road", "nr": "near", "opp": "opposite", "no": "", "dr": "door",
         "ngr": "nagar", "vlg": "village", "dist": "district", "tk": "taluk", "tq": "taluk", "po": "post",
         "pin": "", "colony": "colony", "salai": "road", "theru": "street", "tn": "tamil nadu", "ave": "avenue"}
_STOP = {"door", "number", "the", "of", "post", "near", "opposite", "tamil", "nadu", "india", "district", "taluk"}


def _addr_tokens(s):
    toks = []
    for t in plain(s).split():
        t = _ABBR.get(t, t)
        if t:
            toks += t.split()
    return toks


def match_address(a, b):
    if _empty(a, b):
        return _out("low_confidence", 0, "missing value")
    ta, tb = _addr_tokens(a), _addr_tokens(b)
    na, nb = [t for t in ta if t.isdigit()], [t for t in tb if t.isdigit()]
    pins_a = {t for t in na if len(t) == 6}
    pins_b = {t for t in nb if len(t) == 6}
    wa = {t for t in ta if not t.isdigit() and t not in _STOP}
    wb = {t for t in tb if not t.isdigit() and t not in _STOP}
    overlap = len(wa & wb) / max(1, min(len(wa), len(wb)))
    door_a = [t for t in na if len(t) < 6][:1]
    door_b = [t for t in nb if len(t) < 6][:1]
    if pins_a and pins_b and not (pins_a & pins_b):
        return _out("different", 0.1, "PIN code differs")
    if door_a and door_b and door_a != door_b:
        return _out("different", 0.2, f"door number differs: {door_a[0]} vs {door_b[0]}")
    fuzzy = ratio(" ".join(sorted(wa)), " ".join(sorted(wb)))
    s = max(overlap, fuzzy)
    if s >= 0.85:
        return _out("same", s, "same place" + (" and door number" if door_a and door_a == door_b else ""))
    if s >= 0.5:
        return _out("probably_same", s, "partly matches; check the street or village")
    return _out("different", s, "different place")


# ---------------- phone ----------------
def _digits(s):
    return re.sub(r"\D", "", str(s))


def match_phone(a, b):
    if _empty(a, b):
        return _out("low_confidence", 0, "missing value")
    ra, rb = str(a), str(b)
    da, db = _digits(ra)[-10:], _digits(rb)[-10:]
    masked = "x" in ra.lower() or "x" in rb.lower() or "*" in ra + rb
    if not masked:
        if len(da) != 10 or len(db) != 10:
            return _out("low_confidence", 0.3, "not a 10-digit mobile number")
        if da == db:
            return _out("same", 1.0, "same mobile number")
        diff = sum(1 for x, y in zip(da, db) if x != y)
        if diff == 2 and sorted(da) == sorted(db):
            return _out("probably_same", 0.6, "two digits swapped; check the number")
        return _out("different", 0.0, "different mobile number")
    # masked numbers (e.g. 98XXX X4521): compare the digits that are visible at the same positions
    ca = re.sub(r"[^0-9xX*]", "", ra)[-10:]
    cb = re.sub(r"[^0-9xX*]", "", rb)[-10:]
    pairs = [(x, y) for x, y in zip(ca.rjust(10, "x"), cb.rjust(10, "x")) if x.isdigit() and y.isdigit()]
    if len(pairs) < 3:
        return _out("low_confidence", 0.3, "too few visible digits")
    if all(x == y for x, y in pairs):
        return _out("probably_same", 0.8, "visible digits match")
    return _out("different", 0.0, "different mobile number")


# ---------------- Aadhaar ----------------
def match_aadhaar(a, b):
    if _empty(a, b):
        return _out("low_confidence", 0, "missing value")
    la, lb = _digits(a)[-4:], _digits(b)[-4:]
    if len(la) < 4 or len(lb) < 4:
        return _out("low_confidence", 0.3, "Aadhaar last 4 digits not readable")
    if la == lb:
        return _out("same", 1.0, "Aadhaar last 4 digits match")
    return _out("different", 0.0, "Aadhaar number does not match")


FIELDS = {"name": match_name, "date_of_birth": match_dob, "dob": match_dob, "age": match_dob,
          "address": match_address, "phone": match_phone, "mobile": match_phone,
          "aadhaar": match_aadhaar, "aadhaar_last4": match_aadhaar}


def match(a, b, field="name"):
    fn = FIELDS.get(field)
    if not fn:
        raise ValueError(f"unknown field {field}")
    if field == "name" and _empty(a, b):
        return _out("low_confidence", 0, "missing value")
    return fn(a, b)
