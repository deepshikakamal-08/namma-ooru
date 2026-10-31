"""FastAPI endpoints for the Tamil name-variant matcher.

Run from the ml/ directory:
    .venv\Scripts\python.exe -m uvicorn src.api:app --port 8001
"""
from __future__ import annotations

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from .predict import match

app = FastAPI(
    title="Tamil Name-Variant Matcher",
    version="1.0.0",
    description="Name similarity matching using an exported ONNX classifier.",
)


class MatchRequest(BaseModel):
    a: str = Field(..., description="First name")
    b: str = Field(..., description="Second name")
    field: str = Field(default="name", description="Field being compared")


@app.get("/ml/health")
def health():
    return {"status": "ok", "service": "tamil-name-variant-matcher"}


@app.post("/ml/match")
def match_names(request: MatchRequest):
    if request.field != "name":
        raise HTTPException(status_code=400, detail="field must be 'name'")
    try:
        return match(request.a, request.b)
    except (FileNotFoundError, ValueError, TypeError) as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
