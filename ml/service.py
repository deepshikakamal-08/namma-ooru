"""Namma Ooru ML service.  Run:  uvicorn service:app --port 8001
POST /ml/match {a, b, field}            -> {label, score, reasons}
POST /ml/parse {text, expected_type}    -> {value, type, confidence}
GET  /ml/health                         -> model info + test accuracy
"""
from typing import Any, Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

import answer_parser
import matchers

app = FastAPI(title="Namma Ooru ML", version="1.0.0")


class MatchIn(BaseModel):
    a: Any
    b: Any
    field: Literal["name", "date_of_birth", "dob", "age", "address", "phone", "mobile", "aadhaar", "aadhaar_last4"] = "name"


class ParseIn(BaseModel):
    text: str = Field(max_length=500)
    expected_type: Literal["name", "number", "age", "phone", "yes_no", "address", "choice", "text"]


@app.get("/ml/health")
def health():
    t = matchers._MODEL["test"]
    return {"status": "ok", "model": matchers._MODEL["type"], "test_accuracy": t["accuracy"], "test_macro_f1": t["macro_f1"]}


@app.post("/ml/match")
def match(body: MatchIn):
    try:
        return matchers.match(body.a, body.b, body.field)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post("/ml/parse")
def parse(body: ParseIn):
    return answer_parser.parse(body.text, body.expected_type)
