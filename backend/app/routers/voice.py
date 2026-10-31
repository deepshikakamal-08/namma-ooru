"""Voice: speech to text (+ turning the words into a value) and text to speech."""
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, UploadFile
from pydantic import BaseModel, Field

from .. import ai, parser
from ..auth import User, get_user
from ..errors import ApiError

router = APIRouter(prefix="/api/v1/voice", tags=["voice"])

MAX_AUDIO = 10 * 1024 * 1024
TYPES = Literal["name", "number", "age", "phone", "yes_no", "address", "choice", "text"]


@router.post("/transcribe")
async def transcribe(audio: UploadFile = File(...), lang: Literal["ta", "en"] = Form("ta"),
                     expected_type: Optional[TYPES] = Form(None), user: User = Depends(get_user)):
    data = await audio.read(MAX_AUDIO + 1)
    if len(data) > MAX_AUDIO:
        raise ApiError(413, "TOO_LARGE", "Recording is too long (max 10 MB)", "audio")
    out = await ai.transcribe(data, audio.filename or "clip.webm", lang)
    if expected_type:
        out["parsed"] = await parser.parse(out["text"], expected_type)
    return out


class ParseIn(BaseModel):
    text: str = Field(max_length=500)
    expected_type: TYPES


@router.post("/parse")
async def parse(body: ParseIn, user: User = Depends(get_user)):
    """Typed answers can use the same parser (e.g. 'ஆம்' -> true)."""
    return await parser.parse(body.text, body.expected_type)


class SpeakIn(BaseModel):
    text: str = Field(min_length=1, max_length=1500)
    lang: Literal["ta", "en"] = "ta"


@router.post("/speak")
async def speak(body: SpeakIn, user: User = Depends(get_user)):
    """Returns {audio_base64, format:"wav", cached}. Play with: new Audio('data:audio/wav;base64,' + audio_base64)"""
    return await ai.speak(body.text, body.lang)
