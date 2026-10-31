// All settings come from app/.env (never commit it). See .env.example.
const env: Record<string, string | undefined> = (import.meta as any).env ?? {};

export const API_URL = (env.VITE_API_URL ?? "http://localhost:8000").replace(/\/$/, "") + "/api/v1";
export const SUPABASE_URL = (env.VITE_SUPABASE_URL ?? "").replace(/\/$/, "");
export const SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY ?? ""; // anon key only, never the service_role key
export const COUNTRY_CODE = env.VITE_COUNTRY_CODE ?? "91";
export const MAX_PHOTO_SIDE = 1600; // px, photos are resized before upload
export const MAX_RECORD_SECONDS = 12;
