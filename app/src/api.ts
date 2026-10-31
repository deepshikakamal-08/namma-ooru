// Every call to the Namma Ooru backend. The app never talks to the database or AI directly.
import { refresh, validToken } from "./auth";
import { API_URL } from "./config";
import { load, save } from "./storage";

export type Lang = "ta" | "en";
export type Result = "same" | "probably_same" | "different" | "low_confidence";
export type Status = "draft" | "submitted" | "pack_ready" | "approved" | "returned";
export interface Bi { ta: string; en: string }

export interface Question { key: string; type: string; ask: string; ask_all: Bi; options?: string[] }
export interface DocSpec { key: string; name: string; required: boolean; detail_check: boolean }
export interface Service { id: string; name: string; name_all: Bi; handled_by: string; questions: Question[]; documents: DocSpec[]; match_fields: string[] }
export interface Member { id: string; display_name: string; lang: Lang; locked: boolean }
export interface Extracted { name?: string | null; date_of_birth?: string | null; address?: string | null; phone?: string | null; id_last4?: string | null; aadhaar_last4?: string | null; provider?: string }
export interface AppDoc { id: string; doc_type: string; extracted: Extracted | null; duplicate: boolean; signed_url?: string | null; quality?: unknown }
export interface Correction { office: Bi; documents: string[]; text: Bi; offices: { record: string; office: Bi; text: Bi }[]; steps: { en: string[]; ta: string[] } }
export interface CheckItem { field: string; label: Bi; values: { source: string; value: string | number }[]; result: Result; score: number; reason: Bi; details: string[]; correction_path: Correction | null }
export interface CheckResult { overall: "ok" | "needs_attention"; to_fix: number; items: CheckItem[]; provider: string }
export interface Application {
  id: string; ref_no: string | null; service_id: string; status: Status;
  answers: Record<string, { value: string | number; source: string }>;
  check_result: CheckResult | null; documents: AppDoc[]; reason: Bi | null; officer_note: string | null;
}
export interface MyApp { id: string; ref_no: string | null; service_id: string; service: string; status: Status; updated_at: string; reason: Bi | null; officer_note: string | null }

export class ApiError extends Error {
  constructor(public code: string, message: string, public status = 0, public field?: string) { super(message); }
}

// ---------- member session (after the 4-digit PIN) ----------
interface MemberSession { id: string; name: string; lang: Lang; token: string; expires: number }
const MKEY = "nammaooru.member";
let member: MemberSession | null = load<MemberSession | null>(MKEY, null);
export const currentMember = () => (member && member.expires > Date.now() ? member : null);
export function setMember(m: MemberSession | null) { member = m; save(MKEY, m); }

// ---------- core request ----------
async function req<T>(path: string, init: RequestInit & { member?: boolean } = {}, retry = true): Promise<T> {
  const token = await validToken();
  if (!token) throw new ApiError("UNAUTHENTICATED", "Please log in again", 401);
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (!(init.body instanceof FormData)) headers["Content-Type"] = "application/json";
  const m = currentMember();
  if (init.member !== false && m) headers["X-Member-Session"] = m.token;
  let res: Response;
  try {
    res = await fetch(API_URL + path, { ...init, headers: { ...headers, ...(init.headers as any) } });
  } catch {
    throw new ApiError("NETWORK", "No internet connection. Please try again.");
  }
  if (res.status === 401 && retry && (await refresh())) return req<T>(path, init, false);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = body?.error ?? {};
    if (e.code === "PIN_REQUIRED") setMember(null);
    throw new ApiError(e.code ?? "ERROR", e.message ?? `Request failed (${res.status})`, res.status, e.field);
  }
  return body as T;
}
const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

// ---------- endpoints ----------
export const api = {
  services: (lang: Lang) => req<Service[]>(`/services?lang=${lang}`, { member: false }),
  me: () => req<{ id: string; role: string }>("/me", { member: false }),
  returnReasons: () => req<{ code: string; text: Bi }[]>("/return-reasons", { member: false }),

  members: () => req<Member[]>("/members", { member: false }),
  addMember: (display_name: string, lang: Lang, pin: string) =>
    req<{ id: string; display_name: string; lang: Lang; member_session: string; expires_in: number }>("/members", { ...json("POST", { display_name, lang, pin }), member: false }),
  unlock: (id: string, pin: string) =>
    req<{ member_session: string; expires_in: number; display_name: string }>(`/members/${id}/unlock`, { ...json("POST", { pin }), member: false }),

  myApps: () => req<MyApp[]>("/applications"),
  create: (service_id: string) => req<{ id: string; status: Status }>("/applications", json("POST", { service_id })),
  get: (id: string) => req<Application>(`/applications/${id}`),
  answer: (id: string, field: string, value: unknown, source: "voice" | "typed") =>
    req<{ answers: Application["answers"] }>(`/applications/${id}/answers`, json("PATCH", { field, value, source })),
  upload: (id: string, doc_type: string, photo: Blob, quality: unknown, phash: string) => {
    const f = new FormData();
    f.append("photo", photo, "document.jpg");
    f.append("doc_type", doc_type);
    f.append("quality", JSON.stringify(quality ?? {}));
    if (phash) f.append("phash", phash);
    return req<{ document_id: string; duplicate: { found: boolean }; extracted?: Extracted | null; extract_error?: { message: string } }>(
      `/applications/${id}/documents`, { method: "POST", body: f });
  },
  fixDocument: (docId: string, fields: Partial<Extracted>) => req<Extracted>(`/documents/${docId}`, json("PATCH", fields)),
  deleteDocument: (docId: string) => req<{ deleted: boolean }>(`/documents/${docId}`, json("DELETE")),
  check: (id: string) => req<CheckResult>(`/applications/${id}/check`, json("POST")),
  submit: (id: string) => req<{ ref_no: string; status: Status; already_submitted: boolean }>(`/applications/${id}/submit`, json("POST", { declaration: true })),
  reopen: (id: string) => req<{ status: Status }>(`/applications/${id}/reopen`, json("POST")),
  remove: (id: string) => req<{ deleted: boolean }>(`/applications/${id}`, json("DELETE")),

  transcribe: (audio: Blob, lang: Lang, expected_type: string) => {
    const f = new FormData();
    const ext = audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm";
    f.append("audio", audio, `answer.${ext}`);
    f.append("lang", lang);
    f.append("expected_type", expected_type);
    return req<{ text: string; parsed?: { value: unknown; confidence: number } }>("/voice/transcribe", { method: "POST", body: f, member: false });
  },
  parse: (text: string, expected_type: string) =>
    req<{ value: unknown; confidence: number }>("/voice/parse", { ...json("POST", { text, expected_type }), member: false }),
  speak: (text: string, lang: Lang) => req<{ audio_base64: string }>("/voice/speak", { ...json("POST", { text, lang }), member: false }),
};
