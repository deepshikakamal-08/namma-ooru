// Login with Supabase Auth over HTTPS (no extra package):
// phone OTP (SMS via Twilio, or a Supabase test number) or email + password.
import { COUNTRY_CODE, SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";
import { load, save } from "./storage";

export interface Session {
  access_token: string;
  refresh_token: string;
  expires_at: number; // epoch seconds
  user: { id: string; phone?: string; email?: string };
}

const KEY = "nammaooru.session";
let session: Session | null = load<Session | null>(KEY, null);
const listeners = new Set<(s: Session | null) => void>();

export const getSession = () => session;
export function onSession(fn: (s: Session | null) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
function setSession(s: Session | null) {
  session = s;
  save(KEY, s);
  listeners.forEach((fn) => fn(s));
}

export class AuthError extends Error {}

async function call(path: string, body: unknown) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new AuthError("App is not configured: Supabase URL / anon key missing");
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthError("network");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError(data.msg || data.error_description || data.message || "login failed");
  return data;
}

function store(data: any) {
  if (!data.access_token) throw new AuthError("login failed");
  setSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at ?? Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600),
    user: { id: data.user?.id, phone: data.user?.phone, email: data.user?.email },
  });
}

export function normalisePhone(raw: string) {
  const d = raw.replace(/\D/g, "");
  if (d.length === 10) return COUNTRY_CODE + d;
  return d;
}

export async function sendOtp(phone: string) {
  await call("otp", { phone: normalisePhone(phone) });
}

export async function verifyOtp(phone: string, token: string) {
  store(await call("verify", { type: "sms", phone: normalisePhone(phone), token }));
}

export async function emailLogin(email: string, password: string) {
  store(await call("token?grant_type=password", { email, password }));
}

let refreshing: Promise<boolean> | null = null;
export function refresh(): Promise<boolean> {
  if (!session?.refresh_token) return Promise.resolve(false);
  refreshing ??= call("token?grant_type=refresh_token", { refresh_token: session.refresh_token })
    .then((d) => {
      store(d);
      return true;
    })
    .catch(() => {
      setSession(null);
      return false;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function validToken(): Promise<string | null> {
  if (!session) return null;
  if (session.expires_at - 60 < Date.now() / 1000) {
    if (!(await refresh())) return null;
  }
  return session?.access_token ?? null;
}

export function logout() {
  setSession(null);
}
