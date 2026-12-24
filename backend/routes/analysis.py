"""Credit health analysis and diagnostic endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas import CreditHealthAnalysis
from ..services.credit_analyzer import analyze_profile
from .helpers import resolve_profile

router = APIRouter(prefix="/api/analysis", tags=["analysis"])


@router.get("", response_model=CreditHealthAnalysis)
def get_analysis(
    profile_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> CreditHealthAnalysis:
    """Run transparent rule-based credit health diagnostics on a profile."""
    profile = resolve_profile(db, profile_id)
    return analyze_profile(profile)
