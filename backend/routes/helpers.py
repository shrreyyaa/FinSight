"""Shared database lookup helpers for FastAPI route handlers."""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy.orm import Session, joinedload

from ..models import FinancialProfile
from ..seed_data import ensure_demo_profile


def resolve_profile(db: Session, profile_id: int | None = None) -> FinancialProfile:
    """Fetch a profile by id, or return the most recently updated profile (seeding demo if empty)."""
    query = db.query(FinancialProfile).options(
        joinedload(FinancialProfile.credit_cards),
        joinedload(FinancialProfile.loans),
    )
    if profile_id is not None:
        profile = query.filter(FinancialProfile.id == profile_id).first()
        if profile is None:
            raise HTTPException(status_code=404, detail=f"Financial profile {profile_id} not found.")
        return profile

    latest = query.order_by(FinancialProfile.updated_at.desc(), FinancialProfile.id.desc()).first()
    if latest is not None:
        return latest

    demo = ensure_demo_profile(db)
    return (
        query.filter(FinancialProfile.id == demo.id).first()  # type: ignore[return-value]
    )
