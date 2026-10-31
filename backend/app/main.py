"""Namma Ooru backend. Run:  uvicorn app.main:app --reload --port 8000   then open http://localhost:8000/docs"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import config, errors, services, supa
from .routers import admin, applications, members, meta, officer, voice

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI):
    services.load()
    yield
    await supa.close()


app = FastAPI(title="Namma Ooru API", version="1.0.0", lifespan=lifespan)
errors.install(app)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Member-Session", "X-Request-Id"],
    expose_headers=["X-Request-Id"],
)

for r in (meta.router, members.router, applications.router, voice.router, officer.router, admin.router):
    app.include_router(r)


@app.get("/")
async def root():
    return {"name": "Namma Ooru API", "docs": "/docs", "health": "/api/v1/health"}
