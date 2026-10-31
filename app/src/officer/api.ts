// Officer API client. USE_MOCK = true works with no backend (for the POC demo).
// No keys in code: values come from app/.env (gitignored):
//   VITE_API_URL=http://localhost:8000
//   VITE_SUPABASE_URL=https://xxxx.supabase.co
//   VITE_SUPABASE_ANON_KEY=...   (anon key only, NEVER the service_role key)
//   VITE_USE_MOCK=true           (only for an offline demo with sample data)
import { mockApps, mockReasons, flagsFor } from "./mock";
import {
  ApiError,
  type ActivityItem,
  type ApplicationDetail,
  type InboxItem,
  type ReturnReason,
  type Session,
  type StaffRole,
  type Status,
} from "./types";

const env: Record<string, string | undefined> = (import.meta as any).env ?? {};
export const USE_MOCK = env.VITE_USE_MOCK === "true"; // demo data only when VITE_USE_MOCK=true
const API = (env.VITE_API_URL ?? "http://localhost:8000").replace(/\/$/, "") + "/api/v1";
const SB_URL = (env.VITE_SUPABASE_URL ?? "").replace(/\/$/, "");
const SB_ANON = env.VITE_SUPABASE_ANON_KEY ?? "";

const SESSION_KEY = "nammaooru_officer_session";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- session ----------
let session: Session | null = null;
try {
  const raw = sessionStorage.getItem(SESSION_KEY);
  if (raw) session = JSON.parse(raw);
} catch {
  /* storage unavailable: stay logged out */
}

export const getSession = () => session;

function saveSession(s: Session | null) {
  session = s;
  try {
    if (s) sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function logout() {
  saveSession(null);
}

const STAFF_ROLES: (string | undefined)[] = ["panchayat", "admin", "superadmin"];

// ---------- staff sign-in: password, then two-step verification (authenticator app, TOTP) ----------
export const MFA_ON = env.VITE_STAFF_MFA !== "off"; // super-admin two-step verification, on unless switched off
interface Pending { token: string; email: string; role: StaffRole }
export type LoginStep =
  | { step: "done"; session: Session }
  | { step: "enroll"; pending: Pending; factorId: string; qr: string; secret: string }
  | { step: "verify"; pending: Pending; factorId: string };

async function sb<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${SB_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", apikey: SB_ANON, Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  }).catch(() => { throw new ApiError("NETWORK", "Cannot reach the login server. Check your internet connection."); });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError("AUTH", body.msg || body.message || body.error_description || "Verification failed", res.status);
  return body as T;
}

function finish(p: Pending): LoginStep {
  const s: Session = { token: p.token, email: p.email, role: p.role };
  saveSession(s);
  // record the sign-in in the activity log (never blocks the login)
  if (!USE_MOCK) fetch(`${API}/panchayat/login-event`, { method: "POST", headers: { Authorization: `Bearer ${s.token}` } }).catch(() => {});
  return { step: "done", session: s };
}

const WRONG_PORTAL: Record<StaffRole, string> = {
  superadmin: "This is the staff portal. The super admin signs in on the super admin page.",
  admin: "This page is for the Namma Ooru super admin only. Department admins use the staff portal.",
  panchayat: "This page is for the Namma Ooru super admin only. Officers use the staff portal.",
};

/** allowed = the roles this page accepts (staff portal: officer + admin; super admin page: superadmin). */
export async function login(email: string, password: string, allowed: StaffRole[]): Promise<LoginStep> {
  if (USE_MOCK) {
    await wait(300);
    if (password !== "demo123") throw new ApiError("UNAUTHENTICATED", "Wrong email or password (demo password: demo123)");
    const role: StaffRole = email.startsWith("super") ? "superadmin" : email.startsWith("admin") ? "admin" : "panchayat";
    if (!allowed.includes(role)) throw new ApiError("FORBIDDEN", WRONG_PORTAL[role]);
    const pending = { token: "mock-token", email: email || "officer.demo", role };
    return MFA_ON && role === "superadmin" ? { step: "enroll", pending, factorId: "mock", qr: "", secret: "DEMO SECRET ONLY" } : finish(pending);
  }
  if (!SB_URL || !SB_ANON) throw new ApiError("CONFIG", "Supabase URL / anon key missing in app/.env");

  // 1. Supabase email + password login (Auth REST API)
  const res = await fetch(`${SB_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SB_ANON },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new ApiError("UNAUTHENTICATED", "Wrong email or password");
  const token = body.access_token as string;

  // 2. Check the role in profiles (RLS lets a user read only their own row)
  const pr = await fetch(`${SB_URL}/rest/v1/profiles?id=eq.${body.user.id}&select=*`, {
    headers: { apikey: SB_ANON, Authorization: `Bearer ${token}` },
  });
  const rows = await pr.json().catch(() => []);
  const role = Array.isArray(rows) ? rows[0]?.role : undefined;
  if (!STAFF_ROLES.includes(role)) throw new ApiError("FORBIDDEN", "This account is not a staff account");
  if (rows[0]?.active === false) throw new ApiError("FORBIDDEN", "This account has been disabled. Contact your administrator");
  if (!allowed.includes(role)) throw new ApiError("FORBIDDEN", WRONG_PORTAL[role as StaffRole]);
  const pending: Pending = { token, email, role };
  if (!MFA_ON || role !== "superadmin") return finish(pending); // two-step verification: super admin only

  // 3. Two-step verification: use the verified authenticator, or set one up the first time
  const user = await sb<{ factors?: { id: string; factor_type: string; status: string }[] }>("/auth/v1/user", token);
  const totp = (user.factors ?? []).filter((f) => f.factor_type === "totp");
  const verified = totp.find((f) => f.status === "verified");
  if (verified) return { step: "verify", pending, factorId: verified.id };
  for (const f of totp) await sb(`/auth/v1/factors/${f.id}`, token, { method: "DELETE" }).catch(() => {}); // old unfinished set-ups
  const en = await sb<{ id: string; totp: { qr_code: string; secret: string } }>("/auth/v1/factors", token, {
    method: "POST",
    body: JSON.stringify({ factor_type: "totp", friendly_name: `Namma Ooru ${new Date().toISOString().slice(0, 16)}`, issuer: "Namma Ooru" }),
  });
  const qr = en.totp.qr_code.startsWith("data:") ? en.totp.qr_code : `data:image/svg+xml;utf8,${encodeURIComponent(en.totp.qr_code)}`;
  return { step: "enroll", pending, factorId: en.id, qr, secret: en.totp.secret };
}

/** Check the 6-digit authenticator code. On success the session is upgraded to "aal2" (MFA passed). */
export async function verifyMfa(pending: Pending, factorId: string, code: string): Promise<LoginStep> {
  if (!/^\d{6}$/.test(code)) throw new ApiError("VALIDATION_ERROR", "Enter the 6-digit code");
  if (USE_MOCK) {
    await wait(200);
    if (code !== "123456") throw new ApiError("AUTH", "Wrong code (demo code: 123456)");
    return finish(pending);
  }
  const ch = await sb<{ id: string }>(`/auth/v1/factors/${factorId}/challenge`, pending.token, { method: "POST", body: "{}" });
  const v = await sb<{ access_token?: string }>(`/auth/v1/factors/${factorId}/verify`, pending.token, {
    method: "POST", body: JSON.stringify({ challenge_id: ch.id, code }),
  }).catch((e) => { throw e instanceof ApiError && e.status === 422 ? new ApiError("AUTH", "Wrong or expired code. Try the new code", 422) : e; });
  if (!v.access_token) throw new ApiError("AUTH", "Verification failed");
  return finish({ ...pending, token: v.access_token });
}

// ---------- real API helper ----------
export async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(API + path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(session ? { Authorization: `Bearer ${session.token}` } : {}),
      ...(init.headers ?? {}),
    },
  }).catch(() => {
    throw new ApiError("NETWORK", "Cannot reach the server. Check your internet connection.");
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = body?.error ?? {};
    if (res.status === 401) logout();
    throw new ApiError(e.code ?? "UPSTREAM_ERROR", e.message ?? `Request failed (${res.status})`, res.status);
  }
  return body as T;
}

// ---------- endpoints ----------
export async function getInbox(status: Status): Promise<InboxItem[]> {
  if (USE_MOCK) {
    await wait(200);
    return Object.values(mockApps)
      .filter((a) => a.status === status)
      .sort((a, b) => a.submitted_at.localeCompare(b.submitted_at)) // OLDEST FIRST
      .map((a) => ({
        id: a.id,
        ref_no: a.ref_no,
        service: a.service,
        applicant: a.applicant,
        submitted_at: a.submitted_at,
        flags: flagsFor(a),
      }));
  }
  const items = await call<InboxItem[]>(`/panchayat/inbox?status=${status}`);
  return [...items].sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));
}

export async function getApplication(id: string): Promise<ApplicationDetail> {
  if (USE_MOCK) {
    await wait(200);
    const a = mockApps[id];
    if (!a) throw new ApiError("NOT_FOUND", "Application not found", 404);
    return structuredClone(a);
  }
  return call<ApplicationDetail>(`/panchayat/applications/${encodeURIComponent(id)}`);
}

export async function getActivity(): Promise<ActivityItem[]> {
  if (USE_MOCK) {
    await wait(200);
    const now = Date.now();
    const at = (min: number) => new Date(now - min * 60_000).toISOString();
    return [
      { id: 3, at: at(2), action: "submitted", who: "Phone ••••••0001", role: "Resident", member: "Lakshmi S", ref_no: "NO-2026-00112", service: "Property name transfer" },
      { id: 2, at: at(9), action: "member_login", who: "Phone ••••••0001", role: "Resident", member: "Lakshmi S", ref_no: null, service: null },
      { id: 1, at: at(30), action: "officer_login", who: "officer.demo", role: "Officer", member: null, ref_no: null, service: null },
    ];
  }
  return call<ActivityItem[]>(`/panchayat/activity?limit=200`);
}

export async function getReturnReasons(): Promise<ReturnReason[]> {
  if (USE_MOCK) return mockReasons;
  return call<ReturnReason[]>(`/return-reasons`);
}

export async function decide(
  id: string,
  decision: "approve" | "return",
  reason_code?: string,
  note?: string
): Promise<{ status: Status; notified: boolean }> {
  if (USE_MOCK) {
    await wait(300);
    const a = mockApps[id];
    if (!a) throw new ApiError("NOT_FOUND", "Application not found", 404);
    if (a.status !== "submitted") throw new ApiError("INVALID_STATE", "Already decided", 409);
    a.status = decision === "approve" ? "approved" : "returned";
    a.history.push({ event: a.status, at: new Date().toISOString() });
    a.history.push({ event: "photo_deleted", at: new Date().toISOString() });
    a.documents = a.documents.map((d) => ({ ...d, signed_url: null }));
    return { status: a.status, notified: true };
  }
  return call(`/panchayat/applications/${encodeURIComponent(id)}/decision`, {
    method: "POST",
    body: JSON.stringify({ decision, reason_code, note }),
  });
}

/** Demo helper (mock only): reset an application so the 409 case can be shown again. */
export function mockSimulateOtherOfficer(id: string) {
  const a = mockApps[id];
  if (USE_MOCK && a && a.status === "submitted") {
    a.status = "approved";
    a.history.push({ event: "approved (other officer)", at: new Date().toISOString() });
  }
}

// ---------- display helpers ----------
export function maskAadhaar(last4?: string) {
  const digits = (last4 ?? "").replace(/\D/g, "").slice(-4);
  return digits ? `XXXX XXXX ${digits}` : "XXXX XXXX XXXX";
}

export function timeAgo(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString();
}
