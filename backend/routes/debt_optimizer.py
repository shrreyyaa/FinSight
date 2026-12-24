"""Debt repayment optimization (Snowball vs Avalanche) routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas import OptimizationComparison, OptimizationRequest
from ..services.repayment_engine import compare_strategies
from .helpers import resolve_profile

router = APIRouter(prefix="/api/debt-optimizer", tags=["debt-optimizer"])


@router.get("/compare", response_model=OptimizationComparison)
def get_strategy_comparison(
    profile_id: int | None = Query(default=None),
    monthly_budget: float | None = Query(default=None, ge=0),
    lump_sum: float = Query(default=0.0, ge=0),
    db: Session = Depends(get_db),
) -> OptimizationComparison:
    """Compare Debt Snowball and Debt Avalanche using query parameters."""
    profile = resolve_profile(db, profile_id)
    return compare_strategies(
        profile,
        monthly_budget=monthly_budget,
        lump_sum=lump_sum,
        include_full_schedule=True,
    )


@router.post("/compare", response_model=OptimizationComparison)
def post_strategy_comparison(
    payload: OptimizationRequest,
    db: Session = Depends(get_db),
) -> OptimizationComparison:
    """Compare Debt Snowball and Debt Avalanche using a JSON payload."""
    profile = resolve_profile(db, payload.profile_id)
    return compare_strategies(
        profile,
        monthly_budget=payload.monthly_budget,
        lump_sum=payload.lump_sum,
        include_full_schedule=payload.include_full_schedule,
    )
