"""Feature extraction for the Tamil name-variant matcher.

Pipeline for one name:  raw -> to_latin -> clean -> split into initials / main tokens.
The dataset's "how" column is NEVER used here (README rule).
"""
import re

import jellyfish
from indic_transliteration import sanscript
from indic_transliteration.sanscript import transliterate
from rapidfuzz import fuzz
from rapidfuzz.distance import Levenshtein

FEATURE_NAMES = [
    "jaro_winkler_main",
    "token_sort_ratio",
    "token_set_ratio",
    "sound_key_lev_sim",
    "sound_key_equal",
    "initials",
    "first_main_equal",
    "token_count_diff",
    "length_ratio",
]

_TAMIL_RE = re.compile(r"[஀-௿]")
_PUNCT_RE = re.compile(r"[.,()\[\]{}]")
_SPACE_RE = re.compile(r"\s+")


def to_latin(name: str) -> str:
    """Tamil script -> ITRANS (sanscript TAMIL -> ITRANS), then lowercase."""
    name = name or ""
    if _TAMIL_RE.search(name):
        name = transliterate(name, sanscript.TAMIL, sanscript.ITRANS)
    return name.lower()


def clean(name: str) -> str:
    """Lowercase, remove dots/commas/brackets, collapse spaces."""
    name = (name or "").lower()
    name = _PUNCT_RE.sub(" ", name)
    return _SPACE_RE.sub(" ", name).strip()


def split_tokens(cleaned: str):
    """Return (initials, main_tokens). Single-letter tokens are initials."""
    tokens = cleaned.split()
    initials = [t for t in tokens if len(t) == 1]
    mains = [t for t in tokens if len(t) > 1]
    return initials, mains


def parse(name: str):
    """raw name -> (cleaned latin string, initials, main tokens)."""
    cleaned = clean(to_latin(name))
    initials, mains = split_tokens(cleaned)
    return cleaned, initials, mains


# Order matters: "ksh" must be handled before "sh".
_SOUND_RULES = [
    ("x", "ks"), ("ksh", "ks"), ("sh", "s"), ("zh", "l"),
    ("th", "t"), ("dh", "t"), ("d", "t"), ("g", "k"), ("b", "p"), ("w", "v"),
    ("aa", "a"), ("ee", "i"), ("oo", "u"),
]
_DOUBLE_RE = re.compile(r"(.)\1+")


def _sound_key_token(tok: str) -> str:
    for old, new in _SOUND_RULES:
        tok = tok.replace(old, new)
    if tok.endswith("y"):
        tok = tok[:-1] + "i"
    return _DOUBLE_RE.sub(r"\1", tok)


def sound_key(text: str) -> str:
    """Apply the sound rules to each space-separated token."""
    return " ".join(_sound_key_token(t) for t in (text or "").lower().split())


def _initials_feature(ia, ib) -> float:
    """1 = same, 0 = one side missing, -1 = different.
    Both sides without initials -> 1 (nothing differs)."""
    sa, sb = set(ia), set(ib)
    if not sa and not sb:
        return 1.0
    if not sa or not sb:
        return 0.0
    return 1.0 if sa == sb else -1.0


def features(a: str, b: str) -> list[float]:
    """Return the 9 features in FEATURE_NAMES order."""
    ca, ia, ma = parse(a)
    cb, ib, mb = parse(b)
    # Main names: main tokens sorted, so "Lakshmi S" and "S. Lakshmi" line up.
    main_a = " ".join(sorted(ma))
    main_b = " ".join(sorted(mb))
    key_a, key_b = sound_key(main_a), sound_key(main_b)
    len_a, len_b = len(main_a.replace(" ", "")), len(main_b.replace(" ", ""))

    return [
        float(jellyfish.jaro_winkler_similarity(main_a, main_b)),
        fuzz.token_sort_ratio(ca, cb) / 100.0,
        fuzz.token_set_ratio(ca, cb) / 100.0,
        float(Levenshtein.normalized_similarity(key_a, key_b)),
        1.0 if key_a == key_b and key_a != "" else 0.0,
        _initials_feature(ia, ib),
        1.0 if ma and mb and ma[0] == mb[0] else 0.0,
        float(abs(len(ca.split()) - len(cb.split()))),
        (min(len_a, len_b) / max(len_a, len_b)) if max(len_a, len_b) else 0.0,
    ]
