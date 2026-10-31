# Namma Ooru backend (FastAPI)

Complete backend: login check, family members + PIN, applications, document photos + reading,
detail check on **name, date of birth, address, phone and Aadhaar number** + Correction Path,
voice (speech ↔ text), officer inbox + decisions.
Tested end to end (75 checks) on Postgres + PostgREST with our real schema.
The trained matcher is built in (app/mlcore), so checks work even if the ML service is down.

## 1. One-time setup in Supabase (2 minutes)
SQL Editor → paste **`supabase/02_backend_functions.sql`** → Run.
(`01_schema.sql` is the schema you already ran. Don't run it again unless the database is empty.)

## 2. Run on your laptop (Windows)
```
cd backend
py -3.12 -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
copy .env.example .env        # then open .env and fill it in
uvicorn app.main:app --reload --port 8000
```
Open **http://localhost:8000/docs**: every endpoint is listed there and can be tried.
`MEMBER_SESSION_SECRET`: any random text of 40+ characters (for example, run `python -c "import secrets;print(secrets.token_urlsafe(48))"`).

Quick check: `python tests/smoke_test.py` (health + services). With a login token:
`$env:TOKEN="<access token>"; python tests/smoke_test.py`

## 3. How the app uses it
Every call: `Authorization: Bearer <Supabase access token>`.
Resident calls also need `X-Member-Session: <token from /members/.../unlock>`.

| Step | Call |
|---|---|
| Services + questions | `GET /api/v1/services?lang=ta` |
| Family members | `GET /api/v1/members` · `POST /api/v1/members {display_name, lang, pin}` · `POST /api/v1/members/{id}/unlock {pin}` → `member_session` |
| Start | `POST /api/v1/applications {service_id}` → `{id, status:"draft"}` |
| Speak an answer | `POST /api/v1/voice/transcribe` (form: `audio` file, `lang` ta/en, `expected_type` name/number/age/phone/yes_no/address) → `{text, parsed:{value}}` |
| Save answer | `PATCH /api/v1/applications/{id}/answers {field, value, source:"voice"/"typed"}` |
| Read a question aloud | `POST /api/v1/voice/speak {text, lang}` → `{audio_base64}` → `new Audio("data:audio/wav;base64,"+audio_base64).play()` |
| Document photo | `POST /api/v1/applications/{id}/documents` (form: `photo` file, `doc_type` aadhaar/ration_card/…, `phash`, `quality` JSON) → stored privately + read → `{document_id, extracted, duplicate}` |
| Fix a misread field | `PATCH /api/v1/documents/{id} {name}` · retake: `DELETE /api/v1/documents/{id}` |
| Check | `POST /api/v1/applications/{id}/check` → `{overall, to_fix, items:[{field, label:{ta,en}, values, result, score, reason:{ta,en}, details, correction_path}]}` · fields: name, date_of_birth, address, phone, aadhaar |
| Submit | `POST /api/v1/applications/{id}/submit {declaration:true}` → `{ref_no:"NO-2026-00112", status}` (tap twice = same number) |
| My applications | `GET /api/v1/applications` → status + spoken return reason |
| Returned → fix | `POST /api/v1/applications/{id}/reopen` · delete a draft: `DELETE /api/v1/applications/{id}` |
| Officer | `GET /api/v1/panchayat/inbox?status=submitted` · `GET /api/v1/panchayat/applications/{id}` · `POST /api/v1/panchayat/applications/{id}/decision {decision, reason_code?, note?}` |

Errors are always `{"error":{"code","message","field","request_id"}}`. Codes: 400 VALIDATION_ERROR,
401 UNAUTHENTICATED, 403 FORBIDDEN / PIN_REQUIRED / WRONG_PIN, 404 NOT_FOUND, 409 INVALID_STATE,
413 TOO_LARGE, 422 UNPROCESSABLE_AUDIO / UNPROCESSABLE_IMAGE, 429 RATE_LIMITED, 502 UPSTREAM_ERROR.

## 4. Safety rules built in
- Service-role key stays in `.env` on the server; every route checks ownership itself.
- PIN stored only as a salted hash; 5 wrong tries → locked 15 minutes.
- Aadhaar: only the last 4 digits are ever stored or shown.
- Answers and photos change only while **draft**; officers can only approve/return **submitted** ones.
- Two officers deciding at once → the second gets 409 "Already decided".
- Photos deleted from storage after the officer decides.
- Reused photo from another account → flagged for the officer (never auto-rejected).
- The check only **flags**. The officer decides.

## 5. If something is down
- **ML service down** → the same trained model built into the backend, marked `"provider":"builtin"`.
- **Sarvam document reading fails** → Gemini (if `GEMINI_API_KEY` is set; slow, ~2 minutes).
- **Voice fails** → the app lets the resident type (every answer can be typed).

## 6. Deploy (Vercel)
New Vercel project → root directory `backend` → add the `.env` values as Environment Variables → Deploy.
`vercel.json` is included. Then put the live URL in the app's `VITE_API_URL` and add the app's URL to `ALLOWED_ORIGINS`.
