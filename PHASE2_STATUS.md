# Phase 2: development progress

## Status
| Area | Done | Pending |
|---|---|---|
| **Frontend: web** | Resident app (8 screens), officer inbox + detail, Tamil/English, landing page | Deploy on Vercel |
| **Mobile** | Same app packaged with Capacitor (`app/capacitor.config.ts`), camera + mic through the phone | Build the APK and test on more phones |
| **Backend** | 27 API endpoints: login check, family PIN, applications, document upload + reading, 5-field check, submit, reopen, voice, officer decisions | Deploy on Vercel |
| **Database** | Supabase: 6 tables, row-level security, private document storage, SQL functions for safe submit + answers | Real SMS (Twilio) instead of test numbers |
| **API integration** | Supabase REST + Auth + Storage; Sarvam STT / TTS / Document AI; Gemini backup for document reading; our ML service | Live load testing |
| **AI** | Trained name matcher (95%), DOB / address / phone / Aadhaar matchers, spoken-answer parser, Tamil voice | Retrain on real, consented data in a pilot |

## Roles & departments (added)
Super admin → admin → officer → resident. Departments table, department-scoped officer inbox, admin
dashboard, create / disable logins (Supabase Admin API), activity log per department, route guard in
the app. Tests: `python backend/tests/test_roles.py` → 23/23.

## Separate pages + two-step for super admin (mentor feedback)
Resident app + landing: clients only. `/staff`: officers + department admins share one portal (admin sees
extra tabs). `/superadmin`: separate page, password + authenticator code (Supabase TOTP); the API requires
`aal2` for the super admin. Tests: `python backend/tests/test_roles.py` → 29/29.

## Photo safety + load test (added)
- In-app camera only on the phone app (Capacitor Camera, no gallery); web falls back to the camera input.
- Server checks the real file type from the bytes (JPEG / PNG / WebP), 5 MB cap, 200-6000 px.
  Tests: `pytest tests/test_image_rules.py tests/test_upload_rules.py`.
- Load test with concurrent users (Locust, read-only endpoints, paid endpoints blocked): `loadtest/`.
  Numbers go in `loadtest/RESULTS.md` only after a real run.

## AI integration
| Feature | Type | Where |
|---|---|---|
| Name matcher: "Lakshmi S" vs "S. Laxmi" vs "லட்சுமி" | **Prediction** (trained logistic regression, 17 features) | `ml/features.py`, `ml/train.py`, `ml/model.json` |
| DOB, address, phone, Aadhaar checks | Rule + score matchers | `ml/matchers.py` |
| Correction Path: which office fixes which record | **Recommendation** | `backend/services/correction/correction_path.json`, `backend/app/matching.py` |
| Spoken answers in Tamil → clean values | Parser | `ml/answer_parser.py`, `backend/app/parser.py` |
| Speech ↔ text, document reading | Sarvam AI (Gemini backup) | `backend/app/ai.py` |

Model results (`ml/results.md`): 100 hand-labelled test pairs. Exact match 51%, fuzzy 75%, **our model 95%** (macro F1 0.94). Different people wrongly called "same": **0 of 44**.

## Tests
- ML: `python ml/test_matchers.py` → 25/25 field checks
- Backend: 75/75 end-to-end checks on Postgres with our schema
- App: full resident → officer → resident journey 20/20 steps in a browser

## Issues we hit and how we debugged them
| Issue | Debugging approach | Fix |
|---|---|---|
| Plain fuzzy matching missed Tamil spellings (75%) | Measured exact vs fuzzy on a hand-labelled set first | Trained our own model with transliteration + sound features → 95% |
| A model tweak after testing scored lower and risked overfitting the test set | Kept the test set separate; compared versions | Reverted to the pre-registered model |
| Double submit / two officers deciding at once | Reproduced with repeated requests | SQL function + conditional updates → 409 instead of duplicates |
| Same card uploaded twice | Photo hash comparison | Duplicate warning |
| Blurry / dark photos | Checked blur, brightness, glare before upload | Retake prompt in the app |
| CORS and env errors between app and backend | Browser Network tab + `request_id` in every error | `ALLOWED_ORIGINS`, one error format everywhere |
| Wrong PIN guessing | — | PBKDF2-hashed PIN, lock after 5 tries for 15 min |

## Security
Phone OTP login, PIN per family member, row-level security, service_role key only on the backend, Aadhaar stored as last 4 digits only, photos deleted after the decision, every officer decision logged.
