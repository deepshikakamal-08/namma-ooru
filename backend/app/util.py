import re
from datetime import datetime, timezone
from typing import Any, Optional

_AADHAAR = re.compile(r"\b(\d{4})[\s-]?(\d{4})[\s-]?(\d{4})\b")


def ts(value: Optional[str]) -> Optional[datetime]:
    """Parse Postgres timestamps on any Python 3.10+."""
    if not value:
        return None
    s = value.replace("Z", "+00:00")
    m = re.match(r"^(.*?\.)(\d+)(.*)$", s)
    if m:  # pad / trim fractional seconds to 6 digits
        s = m.group(1) + m.group(2)[:6].ljust(6, "0") + m.group(3)
    d = datetime.fromisoformat(s)
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def mask(value: Any) -> Any:
    """Mask any 12-digit Aadhaar number anywhere in the data to the last 4 digits."""
    if isinstance(value, str):
        return _AADHAAR.sub(lambda m: f"XXXX XXXX {m.group(3)}", value)
    if isinstance(value, dict):
        return {k: (mask_aadhaar(v) if k in ("aadhaar", "aadhaar_number") else mask(v)) for k, v in value.items()}
    if isinstance(value, list):
        return [mask(v) for v in value]
    return value


def mask_aadhaar(v: Any) -> str:
    digits = re.sub(r"\D", "", str(v))
    return f"XXXX XXXX {digits[-4:]}" if len(digits) >= 4 else "XXXX XXXX XXXX"


def hamming_hex(a: str, b: str) -> int:
    try:
        return bin(int(a, 16) ^ int(b, 16)).count("1")
    except (TypeError, ValueError):
        return 64
