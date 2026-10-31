"""Run from backend/:  pytest tests/test_image_rules.py"""
import struct

import pytest

from app.image_rules import MAX_PHOTO, PhotoRuleError, check_photo_bytes


def make_jpeg(w, h, pad=0):
    app0 = b"\xff\xe0" + struct.pack(">H", 16) + b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
    sof = b"\xff\xc0" + struct.pack(">HBHHB", 11, 8, h, w, 1) + b"\x01\x11\x00"
    return b"\xff\xd8" + app0 + sof + b"\x00" * pad + b"\xff\xd9"


def make_png(w, h):
    ihdr = struct.pack(">I4sIIBBBBB", 13, b"IHDR", w, h, 8, 2, 0, 0, 0) + b"\x00\x00\x00\x00"
    return b"\x89PNG\r\n\x1a\n" + ihdr + b"\x00" * 16


def _riff(chunk):
    return b"RIFF" + struct.pack("<I", len(chunk) + 4) + b"WEBP" + chunk


def make_webp_lossy(w, h):
    payload = b"\x00\x00\x00" + b"\x9d\x01\x2a" + struct.pack("<HH", w, h) + b"\x00" * 16
    return _riff(b"VP8 " + struct.pack("<I", len(payload)) + payload)


def make_webp_lossless(w, h):
    payload = b"\x2f" + struct.pack("<I", (w - 1) | ((h - 1) << 14)) + b"\x00" * 16
    return _riff(b"VP8L" + struct.pack("<I", len(payload)) + payload)


def make_webp_extended(w, h):
    payload = b"\x00" * 4 + (w - 1).to_bytes(3, "little") + (h - 1).to_bytes(3, "little") + b"\x00" * 8
    return _riff(b"VP8X" + struct.pack("<I", len(payload)) + payload)


def code_of(data):
    with pytest.raises(PhotoRuleError) as exc:
        check_photo_bytes(data)
    return exc.value.status, exc.value.code


def test_real_jpeg_ok():
    info = check_photo_bytes(make_jpeg(800, 600))
    assert (info.mime, info.width, info.height) == ("image/jpeg", 800, 600)


def test_real_png_ok():
    info = check_photo_bytes(make_png(1024, 768))
    assert (info.mime, info.width, info.height) == ("image/png", 1024, 768)


@pytest.mark.parametrize("maker", [make_webp_lossy, make_webp_lossless, make_webp_extended])
def test_webp_variants_ok(maker):
    info = check_photo_bytes(maker(1200, 900))
    assert (info.mime, info.width, info.height) == ("image/webp", 1200, 900)


def test_renamed_exe_with_image_header_rejected():
    # Client says image/jpeg, but the bytes are a Windows executable.
    assert code_of(b"MZ\x90\x00" + b"\x00" * 2000) == (415, "UNSUPPORTED_FILE")


def test_html_disguised_as_photo_rejected():
    assert code_of(b"<html><script>alert(1)</script></html>") == (415, "UNSUPPORTED_FILE")


def test_empty_file_rejected():
    assert code_of(b"") == (415, "UNSUPPORTED_FILE")


def test_six_mb_rejected():
    assert code_of(make_jpeg(800, 600, pad=6 * 1024 * 1024)) == (413, "FILE_TOO_LARGE")


def test_exactly_max_size_accepted():
    data = make_jpeg(800, 600)
    data = data[:-2] + b"\x00" * (MAX_PHOTO - len(data)) + b"\xff\xd9"
    assert len(data) == MAX_PHOTO
    assert check_photo_bytes(data).width == 800


def test_tiny_image_rejected():
    assert code_of(make_jpeg(100, 100)) == (422, "IMAGE_TOO_SMALL")
    assert code_of(make_png(199, 600)) == (422, "IMAGE_TOO_SMALL")


def test_huge_dimensions_rejected():
    assert code_of(make_jpeg(7000, 7000)) == (422, "IMAGE_TOO_LARGE")
    assert code_of(make_png(6001, 800)) == (422, "IMAGE_TOO_LARGE")


def test_boundary_sizes_accepted():
    assert check_photo_bytes(make_jpeg(200, 200)).width == 200
    assert check_photo_bytes(make_jpeg(6000, 6000)).height == 6000


def test_truncated_jpeg_unreadable():
    assert code_of(b"\xff\xd8\xff") == (422, "UNREADABLE_IMAGE")
    assert code_of(b"\xff\xd8\xff\xe0\x00\x10JFIF") == (422, "UNREADABLE_IMAGE")
