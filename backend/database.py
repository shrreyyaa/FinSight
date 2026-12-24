"""SQLite database configuration and session management for FinSight."""

from __future__ import annotations

import os
from collections.abc import Generator
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR.parent / ".env")

DEFAULT_DB_PATH = BASE_DIR / "finsight.db"
_raw_db_url = os.getenv("DATABASE_URL", "").strip()
if not _raw_db_url:
    DATABASE_URL = f"sqlite:///{DEFAULT_DB_PATH}"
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


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create all database tables if they do not already exist."""
    from . import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
