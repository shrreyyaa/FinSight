"""Profile CRUD and synthetic demo loading routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..models import CreditCard, FinancialProfile, Loan
from ..schemas import ProfileCreate, ProfileOut
from ..seed_data import ensure_demo_profile, reset_demo_profile
from .helpers import resolve_profile

router = APIRouter(prefix="/api/profiles", tags=["profiles"])


def _apply_payload(profile: FinancialProfile, payload: ProfileCreate) -> None:
    profile.name = payload.name
    profile.is_demo = payload.is_demo
    profile.monthly_income = payload.monthly_income
    profile.monthly_essential_expenses = payload.monthly_essential_expenses
    profile.monthly_repayment_budget = payload.monthly_repayment_budget
    profile.credit_score = payload.credit_score
    profile.recent_enquiries = payload.recent_enquiries
    profile.delayed_payments_12m = payload.delayed_payments_12m

    profile.credit_cards.clear()
    for card in payload.credit_cards:
        profile.credit_cards.append(CreditCard(**card.model_dump()))

    profile.loans.clear()
    for loan in payload.loans:
        profile.loans.append(Loan(**loan.model_dump()))


@router.get("", response_model=list[ProfileOut])
def list_profiles(db: Session = Depends(get_db)) -> list[FinancialProfile]:
    """List all saved financial profiles (demo + user-created)."""
    profiles = (
        db.query(FinancialProfile)
        .options(
            joinedload(FinancialProfile.credit_cards),
            joinedload(FinancialProfile.loans),
        )
        .order_by(FinancialProfile.is_demo.desc(), FinancialProfile.updated_at.desc())
        .all()
    )
    if not profiles:
        demo = ensure_demo_profile(db)
        return [resolve_profile(db, demo.id)]
    return profiles


@router.get("/demo", response_model=ProfileOut)
def get_demo_profile(db: Session = Depends(get_db)) -> FinancialProfile:
    """Return Rahul Sharma's synthetic demo profile (creating it if absent)."""
    demo = ensure_demo_profile(db)
    return resolve_profile(db, demo.id)


@router.post("/demo/reset", response_model=ProfileOut)
def reset_demo(db: Session = Depends(get_db)) -> FinancialProfile:
    """Reset Rahul Sharma's synthetic demo profile back to default numbers."""
    demo = reset_demo_profile(db)
    return resolve_profile(db, demo.id)


@router.get("/active", response_model=ProfileOut)
def get_active_profile(db: Session = Depends(get_db)) -> FinancialProfile:
    """Return the latest active financial profile."""
    return resolve_profile(db, None)


@router.get("/{profile_id}", response_model=ProfileOut)
def get_profile(profile_id: int, db: Session = Depends(get_db)) -> FinancialProfile:
    """Retrieve a single financial profile by ID."""
    return resolve_profile(db, profile_id)


@router.post("", response_model=ProfileOut, status_code=201)
def create_profile(payload: ProfileCreate, db: Session = Depends(get_db)) -> FinancialProfile:
    """Create and persist a new financial profile with cards and loans."""
    profile = FinancialProfile(
        name=payload.name,
        is_demo=False,
        monthly_income=payload.monthly_income,
        monthly_essential_expenses=payload.monthly_essential_expenses,
        monthly_repayment_budget=payload.monthly_repayment_budget,
        credit_score=payload.credit_score,
        recent_enquiries=payload.recent_enquiries,
        delayed_payments_12m=payload.delayed_payments_12m,
    )
    for card in payload.credit_cards:
        profile.credit_cards.append(CreditCard(**card.model_dump()))
    for loan in payload.loans:
        profile.loans.append(Loan(**loan.model_dump()))

    db.add(profile)
    db.commit()
    db.refresh(profile)
    return resolve_profile(db, profile.id)


@router.put("/{profile_id}", response_model=ProfileOut)
def update_profile(
    profile_id: int,
    payload: ProfileCreate,
    db: Session = Depends(get_db),
) -> FinancialProfile:
    """Replace an existing financial profile's fields, cards, and loans."""
    profile = resolve_profile(db, profile_id)
    _apply_payload(profile, payload)
    db.commit()
    db.refresh(profile)
    return resolve_profile(db, profile.id)


@router.delete("/{profile_id}", status_code=204)
def delete_profile(profile_id: int, db: Session = Depends(get_db)) -> Response:
    """Delete a non-demo financial profile."""
    profile = resolve_profile(db, profile_id)
    if profile.is_demo:
        raise HTTPException(
            status_code=400,
            detail="The built-in demo profile cannot be deleted. Use Reset Demo instead.",
        )
    db.delete(profile)
    db.commit()
    return Response(status_code=204)
