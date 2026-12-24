"""FinSight FastAPI application entrypoint."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .database import SessionLocal, init_db
from .routes import analysis, assistant, debt_optimizer, profile, recommendations, simulator
from .seed_data import ensure_demo_profile


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize SQLite schema and ensure Rahul Sharma's demo profile exists."""
    init_db()
    with SessionLocal() as db:
        ensure_demo_profile(db)
    yield


app = FastAPI(
    title="FinSight API",
    description=(
        "Credit health diagnostics, debt repayment optimization (Snowball & Avalanche), "
        "what-if simulation, personalized action plans, and educational AI assistance."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

raw_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
allowed_origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(profile.router)
app.include_router(analysis.router)
app.include_router(debt_optimizer.router)
app.include_router(simulator.router)
app.include_router(recommendations.router)
app.include_router(assistant.router)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    """Simple readiness endpoint."""
    return {"status": "ok", "service": "FinSight API"}
