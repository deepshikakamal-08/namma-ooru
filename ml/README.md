# Namma Ooru ML service

Checks whether details on a resident's records belong to the same person, before the application is submitted.

| Field | How |
|---|---|
| Name | Trained model (logistic regression on 17 features: Tamil-script transliteration, sound key, initials, Jaro-Winkler, token order) |
| Date of birth | Full dates, year-only dates, swapped day/month, or a spoken age vs the date of birth |
| Address | Door number and PIN code must agree; words compared after expanding abbreviations (St → street, Rd → road) |
| Phone | Last 10 digits (+91, spaces ignored); swapped digits flagged; masked numbers compared on visible digits |
| Aadhaar | Last 4 digits only. Full Aadhaar numbers are never stored or shown |

## Results (name model)
Test set: 100 name pairs hand-labelled by two people (kept separate from training).

| Method | Accuracy | Macro F1 |
|---|---|---|
| Exact match | 51% | 0.35 |
| Plain fuzzy match | 75% | 0.75 |
| **Our model** | **95%** | **0.94** |

Different people wrongly called "same": **0 of 44**. All 5 mistakes are cautious ("probably same" where the answer was "same").
Full details: `results.md`. Training data is synthetic (798 pairs from 132 Tamil names); we will re-measure on real, consented data in the pilot.

## Run
```
cd ml
py -3.12 -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
python train.py                      # optional: retrains, rewrites model.json + results.md
python test_matchers.py              # 25 checks
uvicorn service:app --port 8001
```
API: `POST /ml/match {a, b, field}` → `{label, score, reasons}` · `POST /ml/parse {text, expected_type}` · `GET /ml/health`

The backend has the same model built in (`backend/app/mlcore`), so checks keep working even if this service is down.
