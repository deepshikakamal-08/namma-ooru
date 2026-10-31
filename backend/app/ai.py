"""Sarvam AI (speech to text, text to speech, document reading) + Gemini as backup reader.
Uses the same SDK calls we tested on 30 Oct (sarvamai 0.1.x, google-genai).
All keys stay on the server. Calls run in a worker thread so the server stays responsive.
"""
import base64
import hashlib
import json
import re
import tempfile
import time
from collections import OrderedDict
from pathlib import Path
from typing import Any, Optional

from fastapi.concurrency import run_in_threadpool

from . import config
from .errors import ApiError

STT_MODEL = "saaras:v4"
TTS_MODEL = "bulbul:v3"
SPEAKERS = {"ta-IN": "kavitha", "en-IN": "priya"}
LANGS = {"ta": "ta-IN", "en": "en-IN", "ta-IN": "ta-IN", "en-IN": "en-IN"}
DOC_FIELDS = ["name", "date_of_birth", "address", "phone", "id_last4", "aadhaar_last4"]


def _lang(lang: str) -> str:
    if lang not in LANGS:
        raise ApiError(400, "VALIDATION_ERROR", "lang must be ta or en", "lang")
    return LANGS[lang]


def _sarvam():
    if not config.SARVAM_API_KEY:
        raise ApiError(502, "UPSTREAM_ERROR", "SARVAM_API_KEY missing in backend/.env")
    try:
        from sarvamai import SarvamAI
    except ImportError:
        raise ApiError(500, "CONFIG", "Package sarvamai is not installed (pip install -r requirements.txt)")
    return SarvamAI(api_subscription_key=config.SARVAM_API_KEY)


# ---------------- speech to text ----------------
def _stt_sync(audio: bytes, filename: str, lang: str) -> dict:
    client = _sarvam()
    suffix = Path(filename or "clip.webm").suffix or ".webm"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(audio)
        path = tmp.name
    t0 = time.perf_counter()
    try:
        with open(path, "rb") as f:
            res = client.speech_to_text.transcribe(file=f, model=STT_MODEL, language_code=lang, mode="transcribe")
    except Exception as e:  # noqa: BLE001
        raise ApiError(422, "UNPROCESSABLE_AUDIO", f"Could not understand the audio: {str(e)[:120]}")
    finally:
        Path(path).unlink(missing_ok=True)
    return {"text": (getattr(res, "transcript", "") or "").strip(), "lang": lang,
            "seconds": round(time.perf_counter() - t0, 2), "provider": "sarvam"}


async def transcribe(audio: bytes, filename: str, lang: str) -> dict:
    if not audio or len(audio) < 800:
        raise ApiError(422, "UNPROCESSABLE_AUDIO", "Recording is empty or too short. Please speak again")
    return await run_in_threadpool(_stt_sync, audio, filename, _lang(lang))


# ---------------- text to speech (cached: fixed prompts are paid for once) ----------------
_tts_cache: "OrderedDict[str, str]" = OrderedDict()


def _tts_sync(text: str, lang: str) -> str:
    client = _sarvam()
    try:
        res = client.text_to_speech.convert(text=text, language_code=lang, speaker=SPEAKERS[lang],
                                            model=TTS_MODEL, output_audio_codec="wav", speech_sample_rate=22050)
    except Exception as e:  # noqa: BLE001
        raise ApiError(502, "UPSTREAM_ERROR", f"Voice service failed: {str(e)[:120]}")
    if not getattr(res, "audios", None):
        raise ApiError(502, "UPSTREAM_ERROR", "Voice service returned no audio")
    return res.audios[0]


async def speak(text: str, lang: str) -> dict:
    text = text.strip()
    if not text or len(text) > 1500:
        raise ApiError(400, "VALIDATION_ERROR", "Text must be 1 to 1500 characters", "text")
    lang = _lang(lang)
    key = hashlib.sha256(f"{lang}|{text}".encode()).hexdigest()
    if key in _tts_cache:
        _tts_cache.move_to_end(key)
        return {"audio_base64": _tts_cache[key], "format": "wav", "cached": True}
    audio = await run_in_threadpool(_tts_sync, text, lang)
    _tts_cache[key] = audio
    if len(_tts_cache) > 300:
        _tts_cache.popitem(last=False)
    return {"audio_base64": audio, "format": "wav", "cached": False}


# ---------------- document reading ----------------
_SCHEMA = {
    "type": "object",
    "properties": {
        "name": {"type": "string", "description": "Full name of the person on the document"},
        "date_of_birth": {"type": "string", "description": "Date of birth (DD/MM/YYYY) or year of birth, if shown"},
        "address": {"type": "string", "description": "Address on the document, if shown"},
        "phone": {"type": "string", "description": "Mobile phone number, if shown"},
        "id_last4": {"type": "string", "description": "Last 4 digits of this document's own ID number only"},
        "aadhaar_last4": {"type": "string", "description": "Last 4 digits of an Aadhaar number printed on this document, if any"},
    },
    "required": ["name"],
}


def _clean_fields(raw: Any) -> dict:
    if hasattr(raw, "model_dump"):
        raw = raw.model_dump()
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except ValueError:
            raw = {}
    if isinstance(raw, list) and raw:
        raw = raw[0]
    if not isinstance(raw, dict):
        raw = {}
    # some responses wrap fields: {"data": {...}} or {"name": {"value": ..}}
    for k in ("data", "result", "fields", "extracted"):
        if isinstance(raw.get(k), dict):
            raw = raw[k]
    out = {}
    for f in DOC_FIELDS:
        v = raw.get(f)
        if isinstance(v, dict):
            v = v.get("value")
        out[f] = str(v).strip() if v not in (None, "") else None
    for k in ("id_last4", "aadhaar_last4"):  # keep ONLY the last 4 digits, never the full number
        if out.get(k):
            digits = re.sub(r"\D", "", out[k])
            out[k] = digits[-4:] if len(digits) >= 4 else None
    if out.get("phone"):
        digits = re.sub(r"\D", "", out["phone"])[-10:]
        out["phone"] = digits if len(digits) == 10 else None
    return out


def _sarvam_extract_sync(image: bytes, mime: str) -> dict:
    client = _sarvam()
    suffix = ".png" if "png" in mime else ".jpg"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(image)
        path = tmp.name
    try:
        with open(path, "rb") as f:
            job = client.doc_ai.extract(file=[(Path(path).name, f, mime)], schema=json.dumps(_SCHEMA),
                                        output_format="json")
        status, deadline = getattr(job, "status", "pending"), time.time() + 40
        while status not in {"completed", "partially_completed", "failed", "rejected"}:
            if time.time() > deadline:
                raise ApiError(502, "UPSTREAM_ERROR", "Document reading timed out")
            time.sleep(1.5)
            status = client.doc_ai.get_status(job_id=job.job_id).status
        if status not in ("completed", "partially_completed"):
            raise ApiError(502, "UPSTREAM_ERROR", f"Document reading {status}")
        res = client.doc_ai.get_results(job_id=job.job_id, format="json")
        return _clean_fields(getattr(res, "result", None))
    finally:
        Path(path).unlink(missing_ok=True)


def _gemini_extract_sync(image: bytes, mime: str) -> dict:
    if not config.GEMINI_API_KEY:
        raise ApiError(502, "UPSTREAM_ERROR", "Backup reader not configured")
    try:
        from google import genai
        from google.genai import types
    except ImportError:
        raise ApiError(500, "CONFIG", "Package google-genai is not installed")
    client = genai.Client(api_key=config.GEMINI_API_KEY)
    prompt = ("Read this identity / government document. Return JSON with keys name, date_of_birth, address, phone, "
              "id_last4 (ONLY the last 4 digits of this document's ID number) and aadhaar_last4 (ONLY the last 4 "
              "digits of any Aadhaar number printed on it). Use null when a field is not shown.")
    res = client.models.generate_content(
        model=config.GEMINI_MODEL,
        contents=[types.Part.from_bytes(data=image, mime_type=mime), prompt],
        config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0.0),
    )
    return _clean_fields(res.text or "{}")


async def extract_document(image: bytes, mime: str = "image/jpeg") -> tuple[dict, str]:
    """Returns (fields, provider). Sarvam first; Gemini only if Sarvam fails."""
    try:
        return await run_in_threadpool(_sarvam_extract_sync, image, mime), "sarvam"
    except ApiError as first:
        if not config.GEMINI_API_KEY:
            raise first
    try:
        return await run_in_threadpool(_gemini_extract_sync, image, mime), "gemini"
    except ApiError:
        raise
    except Exception as e:  # noqa: BLE001
        raise ApiError(502, "UPSTREAM_ERROR", f"Could not read the document: {str(e)[:120]}")


def audio_b64(data: str) -> bytes:
    return base64.b64decode(data)
