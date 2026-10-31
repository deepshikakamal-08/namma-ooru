# Namma Ooru app (resident + officer)

One app, two parts:
- **Resident** (phone): log in → choose family member + PIN → choose service → answer by voice (or typing) → photograph documents → **check name, date of birth, address, phone, Aadhaar number** → declaration → reference number → my applications (spoken status / return reason, fix and resend).
- **Officer** (laptop): open `#/officer` → inbox oldest first with flags → detail → approve or return with a reason.

Tested end to end in a browser against the real backend: 20/20 steps (login, PIN, voice answer, 8 questions, 3 documents, 5-field check, submit, officer return, resident sees the reason, reopen, Tamil mode).

## Run it
```
cd app
npm install
copy .env.example .env       # fill in the values below
npm run dev                  # http://localhost:5173  (officer: http://localhost:5173/#/officer)
```
`.env`:
```
VITE_API_URL=http://localhost:8000              # or the deployed backend URL
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>               # NEVER the service_role key
VITE_USE_MOCK=false
```
The backend's `ALLOWED_ORIGINS` must include the app's address (e.g. `http://localhost:5173`, your Vercel URL).

## Supabase settings (one time)
1. **Authentication → Providers → Phone**: enable. For the demo add a **test phone number**, e.g. `919000000001` with OTP `123456` (no SMS cost). For real SMS connect Twilio.
2. **Officer account**: Authentication → Users → Add user (email + password, Auto Confirm), then SQL:
   `update public.profiles set role = 'panchayat' where id = '<user id>';`
3. Run `backend/supabase/02_backend_functions.sql` once (needed for submit and answers).

## Android (APK)
```
npm run build
npx cap add android          # first time only
npx cap sync android
npx cap open android         # Android Studio → Run, or Build → Build APK
```
In `android/app/src/main/AndroidManifest.xml` keep `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS` and `CAMERA` permissions.
Photos use the phone camera through the standard file picker (`capture="environment"`), so no extra plugin is needed.

## Deploy the web app (Vercel)
New project → root directory `app` → framework Vite → add the `.env` values as Environment Variables → Deploy.

## Notes
- Everything the resident sees is in Tamil and English (button top right).
- Questions and results are read aloud with Sarvam's Tamil voice; if that fails, the phone's own voice is used.
- Every answer can be typed. Every misread document field can be corrected.
- The declaration wording is ours; have it reviewed before a real pilot.

## Camera (in-app only)

Document photos come from the device camera only. The APK uses `@capacitor/camera`
with `CameraSource.Camera`, so there is no gallery picker. (A browser cannot fully
block the gallery; only the APK can.)

### Android permissions
`android/app/src/main/AndroidManifest.xml` must contain:

```xml
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
```

### Build the APK
```bash
cd app
npm install
npm run build
npx cap sync android
npx cap open android      # Android Studio: Build > Build APK(s)
# or: cd android && ./gradlew assembleDebug
```
Install with `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`.
