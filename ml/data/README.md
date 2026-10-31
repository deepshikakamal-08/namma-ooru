# Namma Ooru: Tamil name-pair dataset

This is a synthetic dataset that Team Zero Downtime made on 30 Oct 2026. It contains **data only**. The model gets built during the hackathon.

## Files
| File | What it is |
|---|---|
| `base_names.csv` | 132 common Tamil Nadu names (62 female, 70 male), in English and Tamil script, each with an initial and a split |
| `pairs.csv` | 798 labelled name pairs generated from the base names |
| `test_hand.csv` | **Empty** template with 100 rows. Two teammates fill it **by hand, separately** |

## Labels (use exactly these words)
- **same**: same name; only the format differs ("Lakshmi S" vs "S. Lakshmi", case, dots, spaces, Tamil vs English script)
- **probably_same**: spelling or sound variant, or a missing initial ("Lakshmi S" vs "Laxmi", "Senthil" vs "Sendhil")
- **different**: different people, including hard look-alikes ("Lakshmi R" vs "Dhanalakshmi R", "Mala" vs "Malar") and same name with a different initial ("Lakshmi S" vs "Lakshmi R")

## Counts
| split | same | probably_same | different | total |
|---|---|---|---|---|
| train | 197 | 234 | 206 | 637 |
| val | 47 | 59 | 43 | 149 |
| cross_split (look-alike pairs whose two names fall in different splits) | 0 | 0 | 12 | 12 |
| **all** | **244** | **293** | **261** | **798** |

## Rules for the model (hackathon day)
1. **Split by name, not by row.** The `split` column comes from `base_names.csv` (80% train / 20% val), so no base name appears in both train and val. Leave out or ignore the `cross_split` rows.
2. **The final reported numbers come only from `test_hand.csv`.** Use names that are **not** in `base_names.csv`.
3. Never tune on the test set. Run it once at the end.
4. Report precision, recall, macro F1, a confusion matrix, and the false-"different" rate for: exact match, plain fuzzy matching (rapidfuzz), and our model.

## How to fill `test_hand.csv` (Aadel + Akshitha, separately)
1. Each person makes their own copy. Write about 100 **realistic, hard** pairs: sound variants, missing initials, look-alikes, different initials, and Tamil vs English script.
2. Person 1 fills `label_person1`. Person 2 labels the **same pairs** in `label_person2` without looking at the other's labels.
3. Merge the two copies, count agreement (%), and discuss the disagreements to set `final_label`.
4. Say on the slide: "synthetic training data; hand-labelled test set, 2 labellers, X% agreement".

## Column `how`
This is a short note on what changed (for example `ksh->x`, `initial missing`, `lookalike, same initial`). Use it for error analysis only. **Never use it as a model feature.**
