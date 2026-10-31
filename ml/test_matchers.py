from matchers import match
from answer_parser import parse
cases = [
 ("Lakshmi S", "Laxmi", "name", {"probably_same"}), ("Lakshmi S", "Lakshmi S", "name", {"same"}),
 ("Lakshmi S", "Kavitha R", "name", {"different"}), ("ருக்மணி", "Rukmani", "name", {"same", "probably_same"}),
 ("S. Lakshmi", "Lakshmi S", "name", {"same"}),
 ("12/03/1968", "12-03-1968", "date_of_birth", {"same"}), ("12-03-1968", "1966", "date_of_birth", {"different"}),
 ("12-03-1968", "1968", "date_of_birth", {"probably_same"}), ("12-03-1968", "03-12-1968", "date_of_birth", {"probably_same"}),
 ("58", "12-03-1968", "age", {"same", "probably_same"}), ("70", "12-03-1968", "age", {"different"}),
 ("14 Kovil St, Kulithalai", "14, Kovil Street, Kulithalai", "address", {"same"}),
 ("14 Kovil St, Kulithalai", "41 Kovil St, Kulithalai", "address", {"different"}),
 ("14 Kovil St, Kulithalai 639104", "14 Kovil St, Karur 639001", "address", {"different"}),
 ("+91 98765 43210", "9876543210", "phone", {"same"}), ("9876543210", "9876543201", "phone", {"probably_same"}),
 ("9876543210", "9445512345", "phone", {"different"}), ("98XXX X4521", "94XXX X7316", "phone", {"different"}),
 ("XXXX XXXX 4821", "4821", "aadhaar", {"same"}), ("XXXX XXXX 4821", "1234", "aadhaar", {"different"}),
]
bad = 0
for a, b, f, want in cases:
    r = match(a, b, f)
    ok = r["label"] in want
    bad += not ok
    print(("ok  " if ok else "FAIL"), f, a, "|", b, "->", r["label"], r["score"], r["reasons"])
for t, ty, want in [("ஆம்", "yes_no", True), ("இல்லை", "yes_no", False), ("ஐம்பது எட்டு", "age", 58),
                    ("என் பெயர் லட்சுமி", "name", "லட்சுமி"), ("98765 43210", "phone", "9876543210")]:
    v = parse(t, ty)["value"]; ok = v == want; bad += not ok
    print(("ok  " if ok else "FAIL"), "parse", t, "->", v)
print("FAILED", bad) if bad else print("ALL PASSED")
