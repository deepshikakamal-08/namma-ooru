"""All settings come from backend/.env (never commit it). See .env.example."""
import os
from pathlib import Path

try:
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
except ImportError:  # python-dotenv is optional
    pass

BASE_DIR = Path(__file__).resolve().parents[1]
SERVICES_DIR = BASE_DIR / "services"

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
MEMBER_SESSION_SECRET = os.getenv("MEMBER_SESSION_SECRET", "")
SARVAM_API_KEY = os.getenv("SARVAM_API_KEY", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")
ML_URL = os.getenv("ML_URL", "http://localhost:8001").rstrip("/")
# Staff (officer / admin / super admin) must pass two-step verification (authenticator app, TOTP).
# Emergency switch only: STAFF_MFA=off in the backend env turns the check off.
STAFF_MFA = os.getenv("STAFF_MFA", "on").strip().lower() not in ("off", "0", "false", "no")
ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",") if o.strip()]

BUCKET = "documents"
SIGNED_URL_SECONDS = 60
MEMBER_SESSION_SECONDS = 30 * 60
PIN_MAX_TRIES = 5
PIN_LOCK_MINUTES = 15
DUPLICATE_HAMMING_MAX = 6
REF_PREFIX = "NO-2026-"
