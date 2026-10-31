"""Vercel entry point. Vercel runs this file; it loads the FastAPI app from app/main.py.
Locally you still run:  uvicorn app.main:app --port 8000"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import services  # noqa: E402
from app.main import app  # noqa: E402,F401

services.load()  # Vercel may not run FastAPI startup events, so load the service files here