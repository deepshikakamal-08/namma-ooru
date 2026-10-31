"""Photo upload rules: size cap, real file-type check (magic bytes), dimension limits.

Pure Python: no FastAPI, no Pillow, no network, so it is trivial to unit test.
The router converts PhotoRuleError into the project's ApiError (see INTEGRATION.md).
"""
from __future__ import annotations

import struct
from dataclasses import dataclass
from typing import Optional, Tuple

MAX_PHOTO = 5 * 1024 * 1024  # keep equal to MAX_PHOTO in applications.py
MIN_SIDE = 200
MAX_SIDE = 6000

_JPEG_SIG = b"\xff\xd8\xff"
_PNG_SIG = b"\x89PNG\r\n\x1a\n"
# SOF markers carry the image size. C4 (DHT), C8 (JPG) and CC (DAC) are not SOF.
_JPEG_SOF = set(range(0xC0, 0xD0)) - {0xC4, 0xC8, 0xCC}


class PhotoRuleError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


@dataclass(frozen=True)
class PhotoInfo:
    mime: str
    width: int
    height: int


def sniff_mime(data: bytes) -> Optional[str]:
    """Identify the file from its first bytes, ignoring the client's header/extension."""
    if data.startswith(_JPEG_SIG):
        return "image/jpeg"
    if data.startswith(_PNG_SIG):
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _jpeg_size(data: bytes) -> Optional[Tuple[int, int]]:
    n = len(data)
    i = 2  # skip SOI
    while i < n:
        if data[i] != 0xFF:
            i += 1
            continue
        while i < n and data[i] == 0xFF:  # skip fill bytes
            i += 1
        if i >= n:
            return None
        marker = data[i]
        i += 1
        if marker in (0x00, 0x01) or 0xD0 <= marker <= 0xD8:
            continue  # no payload
        if marker in (0xD9, 0xDA):  # EOI / SOS reached before any SOF
            return None
        if i + 2 > n:
            return None
        seg_len = struct.unpack(">H", data[i : i + 2])[0]
        if marker in _JPEG_SOF:
            if i + 7 > n:
                return None
            height, width = struct.unpack(">HH", data[i + 3 : i + 7])
            return width, height
        if seg_len < 2:
            return None
        i += seg_len
    return None


def _png_size(data: bytes) -> Optional[Tuple[int, int]]:
    if len(data) < 24 or data[12:16] != b"IHDR":
        return None
    width, height = struct.unpack(">II", data[16:24])
    return width, height


def _webp_size(data: bytes) -> Optional[Tuple[int, int]]:
    if len(data) < 30:
        return None
    kind = data[12:16]
    if kind == b"VP8 ":  # lossy
        if data[23:26] != b"\x9d\x01\x2a":
            return None
        w, h = struct.unpack("<HH", data[26:30])
        return w & 0x3FFF, h & 0x3FFF
    if kind == b"VP8L":  # lossless
        if data[20] != 0x2F:
            return None
        bits = struct.unpack("<I", data[21:25])[0]
        return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    if kind == b"VP8X":  # extended
        return (
            int.from_bytes(data[24:27], "little") + 1,
            int.from_bytes(data[27:30], "little") + 1,
        )
    return None


def check_photo_bytes(data: bytes) -> PhotoInfo:
    """Validate raw upload bytes. Returns PhotoInfo or raises PhotoRuleError."""
    if len(data) > MAX_PHOTO:
        raise PhotoRuleError(413, "FILE_TOO_LARGE", "Photo must be 5 MB or smaller")

    mime = sniff_mime(data)
    if mime is None:
        raise PhotoRuleError(415, "UNSUPPORTED_FILE", "Only JPEG, PNG or WebP photos")

    size = {"image/jpeg": _jpeg_size, "image/png": _png_size, "image/webp": _webp_size}[mime](data)
    if size is None:
        raise PhotoRuleError(422, "UNREADABLE_IMAGE", "Could not read this photo. Please retake it")

    width, height = size
    if width < MIN_SIDE or height < MIN_SIDE:
        raise PhotoRuleError(
            422, "IMAGE_TOO_SMALL", f"Photo is too small ({width}x{height}). Minimum is {MIN_SIDE}x{MIN_SIDE}"
        )
    if width > MAX_SIDE or height > MAX_SIDE:
        raise PhotoRuleError(
            422, "IMAGE_TOO_LARGE", f"Photo dimensions are too large ({width}x{height}). Maximum is {MAX_SIDE}x{MAX_SIDE}"
        )
    return PhotoInfo(mime=mime, width=width, height=height)
