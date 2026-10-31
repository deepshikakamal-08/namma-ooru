"""Pure-Python text features for Tamil names (no extra packages needed at runtime).

- Tamil script is transliterated to Latin letters (ருக்மணி -> rukmani).
- Romanised spellings are reduced to a sound key (Lakshmi / Laxmi / Letchumi -> laxmi / lecumi).
- Initials (S, R., K.) are separated from the main name.
"""
import re
import unicodedata
from difflib import SequenceMatcher

# ---------------- Tamil -> Latin ----------------
_VOW = {"அ": "a", "ஆ": "aa", "இ": "i", "ஈ": "ii", "உ": "u", "ஊ": "uu", "எ": "e", "ஏ": "ee", "ஐ": "ai",
        "ஒ": "o", "ஓ": "oo", "ஔ": "au"}
_CON = {"க": "k", "ங": "ng", "ச": "ch", "ஞ": "nj", "ட": "t", "ண": "n", "த": "th", "ந": "n", "ப": "p",
        "ம": "m", "ய": "y", "ர": "r", "ல": "l", "வ": "v", "ழ": "zh", "ள": "l", "ற": "r", "ன": "n",
        "ஜ": "j", "ஷ": "sh", "ஸ": "s", "ஹ": "h", "க்ஷ": "ksh", "ஶ": "sh"}
_SIGN = {"ா": "aa", "ி": "i", "ீ": "ii", "ு": "u", "ூ": "uu", "ெ": "e", "ே": "ee", "ை": "ai", "ொ": "o",
         "ோ": "oo", "ௌ": "au"}
_VIRAMA = "்"


def tamil_to_latin(s: str) -> str:
    out, i = [], 0
    while i < len(s):
        ch = s[i]
        if ch in _VOW:
            out.append(_VOW[ch]); i += 1; continue
        if ch in _CON:
            base = _CON[ch]
            nxt = s[i + 1] if i + 1 < len(s) else ""
            if nxt == _VIRAMA:
                out.append(base); i += 2; continue
            if nxt in _SIGN:
                out.append(base + _SIGN[nxt]); i += 2; continue
            out.append(base + "a"); i += 1; continue
        if ch in _SIGN or ch == _VIRAMA:
            i += 1; continue
        out.append(ch); i += 1
    return "".join(out)


def has_tamil(s: str) -> bool:
    return any("஀" <= c <= "௿" for c in s)


# ---------------- normalising ----------------
def plain(s) -> str:
    s = unicodedata.normalize("NFC", str(s or ""))
    if has_tamil(s):
        s = tamil_to_latin(s)
    s = s.lower()
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def split_name(s) -> tuple[list[str], list[str]]:
    """-> (main tokens, initials)"""
    toks = plain(s).split()
    main = [t for t in toks if len(t) > 1]
    inits = [t for t in toks if len(t) == 1]
    if not main and toks:
        main = toks
    return main, inits


_SOUND = [("ksh", "x"), ("ks", "x"), ("tch", "c"), ("ch", "c"), ("sh", "s"), ("zh", "l"), ("th", "t"),
          ("dh", "d"), ("bh", "b"), ("ph", "f"), ("gh", "g"), ("kh", "k"), ("w", "v"), ("y", "i"), ("z", "s"),
          ("ee", "i"), ("ii", "i"), ("oo", "u"), ("uu", "u"), ("aa", "a"), ("ou", "u"), ("q", "k")]


def sound_key(token: str) -> str:
    k = token
    for a, b in _SOUND:
        k = k.replace(a, b)
    k = re.sub(r"(.)\1+", r"\1", k)
    k = re.sub(r"(?<=.)[aeiou]+$", "", k)  # trailing vowel: lakshmi/laxmi, devi/devy
    return k


def jaro_winkler(a: str, b: str) -> float:
    if a == b:
        return 1.0
    la, lb = len(a), len(b)
    if not la or not lb:
        return 0.0
    rng = max(la, lb) // 2 - 1
    am, bm = [False] * la, [False] * lb
    m = 0
    for i in range(la):
        for j in range(max(0, i - rng), min(lb, i + rng + 1)):
            if not bm[j] and a[i] == b[j]:
                am[i] = bm[j] = True; m += 1; break
    if not m:
        return 0.0
    t, k = 0, 0
    for i in range(la):
        if am[i]:
            while not bm[k]:
                k += 1
            if a[i] != b[k]:
                t += 1
            k += 1
    jaro = (m / la + m / lb + (m - t / 2) / m) / 3
    p = 0
    for x, y in zip(a[:4], b[:4]):
        if x != y:
            break
        p += 1
    return jaro + p * 0.1 * (1 - jaro)


def ratio(a: str, b: str) -> float:
    return SequenceMatcher(None, a, b).ratio() if a or b else 1.0


FEATURE_NAMES = [
    "exact_plain", "main_equal", "main_sorted_equal", "sound_equal", "jw_main", "ratio_main", "ratio_sound",
    "jw_first", "token_count_diff", "initials_conflict", "initials_one_missing", "initials_equal",
    "len_ratio", "prefix3_equal", "token_subset", "first_sound_equal", "tamil_script_pair",
]


def features(a, b) -> list[float]:
    pa, pb = plain(a), plain(b)
    ma, ia = split_name(a)
    mb, ib = split_name(b)
    sa, sb = " ".join(ma), " ".join(mb)
    ssa, ssb = " ".join(sorted(ma)), " ".join(sorted(mb))
    ka = " ".join(sorted(sound_key(t) for t in ma))
    kb = " ".join(sorted(sound_key(t) for t in mb))
    fa, fb = (ma[0] if ma else ""), (mb[0] if mb else "")
    # main-name token sets (sound keys) subset
    sa_set, sb_set = {sound_key(t) for t in ma}, {sound_key(t) for t in mb}
    subset = 1.0 if sa_set and sb_set and (sa_set <= sb_set or sb_set <= sa_set) else 0.0
    ini_conf = 1.0 if ia and ib and set(ia) != set(ib) else 0.0
    ini_one = 1.0 if bool(ia) != bool(ib) else 0.0
    ini_eq = 1.0 if ia and ib and set(ia) == set(ib) else 0.0
    la, lb = len(ssa.replace(" ", "")), len(ssb.replace(" ", ""))
    return [
        1.0 if pa == pb else 0.0,
        1.0 if sa == sb else 0.0,
        1.0 if ssa == ssb else 0.0,
        1.0 if ka == kb else 0.0,
        jaro_winkler(ssa, ssb),
        ratio(ssa, ssb),
        ratio(ka, kb),
        jaro_winkler(fa, fb),
        float(abs(len(ma) - len(mb))),
        ini_conf, ini_one, ini_eq,
        (min(la, lb) / max(la, lb)) if max(la, lb) else 1.0,
        1.0 if ssa[:3] == ssb[:3] else 0.0,
        subset,
        1.0 if sorted(sa_set) and sorted(sb_set) and sound_key(fa) == sound_key(fb) else 0.0,
        1.0 if has_tamil(str(a)) != has_tamil(str(b)) else 0.0,
    ]
