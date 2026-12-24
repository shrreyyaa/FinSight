"""Personalized action plan recommendation routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import RecommendationProgress
from ..schemas import RecommendationsResponse, RecommendationToggleRequest
from ..services.recommendation_engine import generate_recommendations
from .helpers import resolve_profile

router = APIRouter(prefix="/api/recommendations", tags=["recommendations"])


@router.get("", response_model=RecommendationsResponse)
def get_recommendations(
    profile_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> RecommendationsResponse:
    """Return personalized, prioritized action items with completion status."""
    profile = resolve_profile(db, profile_id)
    return generate_recommendations(profile, db=db)


@router.patch("/{recommendation_key}", response_model=RecommendationsResponse)
def toggle_recommendation(
    recommendation_key: str,
    payload: RecommendationToggleRequest,
    db: Session = Depends(get_db),
) -> RecommendationsResponse:
    """Persist completion checkbox state for a valid recommendation item."""
    profile = resolve_profile(db, payload.profile_id)
    current = generate_recommendations(profile, db=db)
    valid_keys = {item.key for item in current.recommendations}
    if recommendation_key not in valid_keys:
        raise HTTPException(
            status_code=404,
            detail=f"Recommendation '{recommendation_key}' is not active for this profile.",
        )

    record = (
        db.query(RecommendationProgress)
        .filter(
            RecommendationProgress.profile_id == profile.id,
            RecommendationProgress.recommendation_key == recommendation_key,
        )
        .first()
    )
    if record is None:
        record = RecommendationProgress(
            profile_id=profile.id,
            recommendation_key=recommendation_key,
            is_completed=payload.is_completed,
        )
        db.add(record)
    else:
        record.is_completed = payload.is_completed
    db.commit()
    return generate_recommendations(profile, db=db)
