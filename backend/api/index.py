"""Vercel entry point. Vercel runs this file; it loads the FastAPI app from app/main.py.
Locally you still run:  uvicorn app.main:app --port 8000"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import services  # noqa: E402
from app.main import app as fastapi_app  # noqa: E402

services.load()  # Vercel may not run FastAPI startup events, so load the service files here

_PREFIXES = ("/api/index.py", "/api/index")


async def app(scope, receive, send):
    """If Vercel hands us /api/index/<path>, give FastAPI the real <path>."""
    if scope.get("type") in ("http", "websocket"):
        path = scope.get("path", "")
        for pre in _PREFIXES:
            if path == pre or path.startswith(pre + "/"):
                path = path[len(pre):] or "/"
                scope = dict(scope, path=path, raw_path=path.encode())
                break
    await fastapi_app(scope, receive, send)