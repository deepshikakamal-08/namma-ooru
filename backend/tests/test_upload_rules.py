"""Photo upload rules through the real HTTP endpoint (fake database, no network).
Run from backend/:  python -m pytest tests/test_upload_rules.py"""
import os
import struct
import sys
import uuid

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import ai, services, supa  # noqa: E402
from app.auth import User, get_user, member_session  # noqa: E402
from app.main import app  # noqa: E402

APP_ID = "00000000-0000-0000-0000-00000000a0a0"
UPLOADED: list[tuple[str, str]] = []


def make_jpeg(w, h, pad=2000):
    app0 = b"\xff\xe0" + struct.pack(">H", 16) + b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
    sof = b"\xff\xc0" + struct.pack(">HBHHB", 11, 8, h, w, 1) + b"\x01\x11\x00"
    return b"\xff\xd8" + app0 + sof + b"\x00" * pad + b"\xff\xd9"


async def f_select(table, **p):
    if table == "applications":
        return [{"id": APP_ID, "status": "draft"}]
    return []


async def f_insert(table, row):
    return [{"id": str(uuid.uuid4()), **row}]


async def f_upload(path, data, ctype):
    UPLOADED.append((path, ctype))


async def f_noop(*a, **k):
    return []


async def f_extract(data, ctype):
    return {"name": "Lakshmi S"}, "sarvam"


@pytest.fixture(autouse=True)
def fake_backend(monkeypatch):
    """Swap the database and AI for fakes during each test, then restore them."""
    for name, fn in {"select": f_select, "insert": f_insert, "upload": f_upload, "update": f_noop, "audit": f_noop}.items():
        monkeypatch.setattr(supa, name, fn)
    monkeypatch.setattr(ai, "extract_document", f_extract)
    services.load()
    app.dependency_overrides[get_user] = lambda: User(id="u1", role="villager")
    app.dependency_overrides[member_session] = lambda: "m1"
    yield
    app.dependency_overrides.pop(get_user, None)
    app.dependency_overrides.pop(member_session, None)


client = TestClient(app)


def upload(data, filename="card.jpg", ctype="image/jpeg"):
    return client.post(f"/api/v1/applications/{APP_ID}/documents",
                       data={"doc_type": "aadhaar"}, files={"photo": (filename, data, ctype)})


def test_real_jpeg_is_accepted():
    UPLOADED.clear()
    r = upload(make_jpeg(1600, 1000))
    assert r.status_code == 201, r.text
    assert UPLOADED and UPLOADED[0][1] == "image/jpeg" and UPLOADED[0][0].endswith(".jpg")


def test_renamed_exe_is_rejected_even_with_image_header():
    r = upload(b"MZ\x90\x00" + b"\x00" * 5000, filename="card.jpg", ctype="image/jpeg")
    assert r.status_code == 415 and r.json()["error"]["code"] == "UNSUPPORTED_FILE", r.text


def test_photo_over_5_mb_is_rejected():
    r = upload(make_jpeg(1600, 1000, pad=6 * 1024 * 1024))
    assert r.status_code == 413, r.text


def test_tiny_image_is_rejected():
    r = upload(make_jpeg(120, 90))
    assert r.status_code == 422 and r.json()["error"]["code"] == "IMAGE_TOO_SMALL", r.text


def test_type_comes_from_bytes_not_header():
    UPLOADED.clear()
    r = upload(make_jpeg(800, 600), filename="x.bin", ctype="application/octet-stream")
    assert r.status_code == 201 and UPLOADED[0][1] == "image/jpeg", r.text
