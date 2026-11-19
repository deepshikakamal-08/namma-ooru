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

## Pages and roles
| Page | Who | Sign-in |
|---|---|---|
| Landing site + **resident app** (`/`, Android APK) | Residents (clients) only, no staff links | Phone OTP + family PIN |
| **Staff portal** `/staff` | Officers + department admins (same portal; the admin gets Dashboard + Officers tabs) | Email + password |
| **Super admin** `/superadmin` | Namma Ooru team | Email + password **+ authenticator code (two-step)** |

- **Super admin:** create / suspend departments, create admin logins, overview of every department, all activity.
- **Admin:** applications of own department, department dashboard, create / disable officer logins, own activity.
- **Officer:** applications of own department (approve / return), own activity.
Each level creates logins only for the level below. Every request is checked three times:
the page (role + route guard) → the API (role + department) → the database (row-level security).

**Set up once:** run `backend/supabase/03_roles_departments.sql` in Supabase, then make yourself super admin:
`update public.profiles set role = 'superadmin', department_id = null where id = '<your uid>';`
Supabase → Authentication → Multi-Factor: **Authenticator app (TOTP) = enabled**.
Open `<app>/superadmin`, set up the authenticator, then create departments and admins.
Share the `/staff` link only with officers and admins (it is not linked anywhere public).
Emergency switch for the super-admin two-step check: `STAFF_MFA=off` (backend) + `VITE_STAFF_MFA=off` (app).


