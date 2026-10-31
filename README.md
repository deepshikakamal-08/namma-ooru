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

## Roles (who can do what)
| Role | Who | Opens | Can do |
|---|---|---|---|
| **Super admin** | Namma Ooru team | `#/superadmin` | Create / suspend departments, create admin logins, overview of every department, all activity |
| **Admin** | Local body / department head | `#/admin` | Create / disable officer logins in own department, department dashboard, own activity |
| **Officer** | Department staff | `#/officer` | Inbox of own department, approve / return |
| **Resident** | Citizen | app home | Apply, check, submit, track |

Each level creates logins only for the level below. Every request is checked three times:
the app's route guard → the API (role + department) → the database (row-level security).

**Set up once:** run `backend/supabase/03_roles_departments.sql` in Supabase, then make yourself super admin:
`update public.profiles set role = 'superadmin', department_id = null where id = '<your uid>';`
Log in at `<app>/#/superadmin` and create departments, admins and officers from the screens.

## Two-step verification (MFA) for staff
Officers, admins and the super admin sign in with **password + a 6-digit code** from an authenticator app
(Google Authenticator / Microsoft Authenticator). The first sign-in shows a QR code to set it up.
The backend refuses staff requests whose token has not passed MFA (`aal2`). Residents use phone OTP + family PIN.
- Supabase → Authentication → Multi-Factor: **Authenticator app (TOTP) = enabled** (free).
- Lost phone: admin / super admin → staff list → **Reset 2-step**.
- Emergency switch only: `STAFF_MFA=off` (backend) and `VITE_STAFF_MFA=off` (app).
