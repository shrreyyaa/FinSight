"""Synthetic demonstration profile data for FinSight."""

from __future__ import annotations

from sqlalchemy.orm import Session

from .models import CreditCard, FinancialProfile, Loan

DEMO_PROFILE_PAYLOAD = {
    "name": "Rahul Sharma",
    "is_demo": True,
    "monthly_income": 60_000.0,
    "monthly_essential_expenses": 25_000.0,
    "monthly_repayment_budget": 22_000.0,
    "credit_score": 640,
    "recent_enquiries": 3,
    "delayed_payments_12m": 2,
    "credit_cards": [
        {
            "name": "Rewards Credit Card (Demo)",
            "credit_limit": 60_000.0,
            "outstanding_balance": 40_000.0,
            "annual_interest_rate": 36.0,
            "minimum_payment": 2_000.0,
        }
    ],
    "loans": [
        {
            "name": "Personal Loan (Demo)",
            "outstanding_principal": 150_000.0,
            "annual_interest_rate": 14.0,
            "monthly_emi": 10_000.0,
            "remaining_tenure_months": 18,
        },
        {
            "name": "Consumer Loan (Demo)",
            "outstanding_principal": 60_000.0,
            "annual_interest_rate": 12.0,
            "monthly_emi": 5_000.0,
            "remaining_tenure_months": 12,
        },
    ],
}


def build_profile_from_payload(payload: dict) -> FinancialProfile:
    """Create an unsaved FinancialProfile ORM object graph from a dictionary."""
    profile = FinancialProfile(
        name=payload["name"],
        is_demo=payload.get("is_demo", False),
        monthly_income=payload["monthly_income"],
        monthly_essential_expenses=payload["monthly_essential_expenses"],
        monthly_repayment_budget=payload["monthly_repayment_budget"],
        credit_score=payload.get("credit_score"),
        recent_enquiries=payload.get("recent_enquiries", 0),
        delayed_payments_12m=payload.get("delayed_payments_12m", 0),
    )
    for card in payload.get("credit_cards", []):
        profile.credit_cards.append(CreditCard(**card))
    for loan in payload.get("loans", []):
        profile.loans.append(Loan(**loan))
    return profile


def ensure_demo_profile(db: Session) -> FinancialProfile:
    """Ensure the synthetic Rahul Sharma demo profile exists in SQLite."""
    existing = (
        db.query(FinancialProfile)
        .filter(FinancialProfile.is_demo.is_(True))
        .order_by(FinancialProfile.id.asc())
        .first()
    )
    if existing:
        return existing

    demo = build_profile_from_payload(DEMO_PROFILE_PAYLOAD)
    db.add(demo)
    db.commit()
    db.refresh(demo)
    return demo


def reset_demo_profile(db: Session) -> FinancialProfile:
    """Reset (or recreate) Rahul Sharma's synthetic demo profile to exact defaults."""
    existing_demos = db.query(FinancialProfile).filter(FinancialProfile.is_demo.is_(True)).all()
    for demo in existing_demos:
        db.delete(demo)
    db.commit()

    fresh_demo = build_profile_from_payload(DEMO_PROFILE_PAYLOAD)
    db.add(fresh_demo)
    db.commit()
    db.refresh(fresh_demo)
    return fresh_demo
