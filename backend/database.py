"""Database configuration and session management for FinSight."""

from __future__ import annotations

import os
import threading
from collections.abc import Generator
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR.parent / ".env")

DEFAULT_DB_PATH = Path("/tmp/finsight.db") if os.getenv("VERCEL") else (BASE_DIR / "finsight.db")
_raw_db_url = os.getenv("DATABASE_URL", "").strip()
if not _raw_db_url:
    DATABASE_URL = f"sqlite:///{DEFAULT_DB_PATH}"
elif _raw_db_url.startswith("postgres://"):
    DATABASE_URL = _raw_db_url.replace("postgres://", "postgresql://", 1)
elif _raw_db_url.startswith("sqlite:///./"):
    # Resolve relative SQLite URLs consistently against backend/ rather than cwd
    DATABASE_URL = f"sqlite:///{(BASE_DIR / _raw_db_url.removeprefix('sqlite:///./')).resolve()}"
else:
    DATABASE_URL = _raw_db_url

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(DATABASE_URL, connect_args=connect_args, future=True)


if DATABASE_URL.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


class Base(DeclarativeBase):
    """Base declarative class for SQLAlchemy ORM models."""


_init_lock = threading.Lock()
_db_ready = False


def init_db() -> None:
    """Create all database tables if they do not already exist."""
    from . import models  # noqa: F401

    Base.metadata.create_all(bind=engine)


def ensure_db_ready() -> None:
    """Ensure tables and demo seed exist (idempotent, safe for serverless cold starts)."""
    global _db_ready
    if _db_ready:
        return
    with _init_lock:
        if _db_ready:
            return
        init_db()
        from .seed_data import ensure_demo_profile

        with SessionLocal() as db:
            ensure_demo_profile(db)
        _db_ready = True


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a database session."""
    ensure_db_ready()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
