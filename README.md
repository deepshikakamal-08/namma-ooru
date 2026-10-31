# Namma Ooru

A Tamil/English voice app for local-body services. It checks a resident's details across all their documents **before** they apply, and tells them which office fixes each mismatch. An officer reviews in an inbox.

```
Namma_Ooru/
├── app/        Web + mobile app (React + TypeScript + Vite + Capacitor → Android)
│   ├── src/screens/   Resident: Login, Members (PIN), Home, Questions (voice), Documents, Check, Submit, MyApps
│   └── src/officer/   Officer: Login, Inbox, Detail (approve / return)
├── backend/    API (FastAPI, Python): auth, applications, documents, 5-field check, voice, officer
│   ├── app/routers/   API endpoints
│   ├── app/mlcore/    Built-in copy of our trained model (works even if the ML service is down)
│   ├── services/      Service settings: questions, documents, correction paths (JSON; a new service = a new file)
│   └── supabase/      Database: tables, row-level security, SQL functions
├── ml/         AI: trained name model + date of birth / address / phone / Aadhaar matchers + answer parser
└── landing/    Landing page (Tamil / English)
```

Data flow: **App → Backend (FastAPI) → Supabase (Postgres + Auth + Storage)**, plus **Sarvam** (speech-to-text, text-to-speech, document reading) and **our ML model** (matching).

See `PHASE2_STATUS.md` for progress, and each folder's README to run it.
