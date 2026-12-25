"""FinSight FastAPI application entrypoint."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .database import ensure_db_ready
from .routes import analysis, assistant, debt_optimizer, profile, recommendations, simulator


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize SQLite schema and ensure Rahul Sharma's demo profile exists."""
    ensure_db_ready()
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


# Serve compiled React SPA in single-container production deployments (Docker / Render / Railway)
_FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if (_FRONTEND_DIST / "index.html").is_file() and not os.getenv("VERCEL"):
    _ASSETS_DIR = _FRONTEND_DIST / "assets"
    if _ASSETS_DIR.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_ASSETS_DIR)), name="frontend-assets")

    _DIST_ROOT = _FRONTEND_DIST.resolve()

    @app.get("/", include_in_schema=False)
    def serve_spa_root() -> FileResponse:
        return FileResponse(_DIST_ROOT / "index.html")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa_fallback(full_path: str) -> FileResponse:
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found.")
        candidate = (_DIST_ROOT / full_path).resolve()
        if candidate.is_file() and candidate.is_relative_to(_DIST_ROOT):
            return FileResponse(candidate)
        return FileResponse(_DIST_ROOT / "index.html")
