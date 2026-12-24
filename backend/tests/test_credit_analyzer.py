"""Unit tests for credit health calculations and rule-based diagnostics."""

from __future__ import annotations

import pytest

from backend.seed_data import DEMO_PROFILE_PAYLOAD, build_profile_from_payload
from backend.services.credit_analyzer import (
    analyze_profile,
    compute_credit_utilization_pct,
    compute_dti_pct,
)


def _make_demo():
    profile = build_profile_from_payload(DEMO_PROFILE_PAYLOAD)
    profile.id = 1
    for i, c in enumerate(profile.credit_cards, start=1):
        c.id = i
    for i, l in enumerate(profile.loans, start=1):
        l.id = i
    return profile


def test_credit_utilization_calculations():
    assert compute_credit_utilization_pct(40_000, 60_000) == pytest.approx(66.67, abs=0.01)
    assert compute_credit_utilization_pct(0, 50_000) == 0.0
    assert compute_credit_utilization_pct(10_000, 0) == 0.0
    assert compute_credit_utilization_pct(70_000, 50_000) == pytest.approx(140.0, abs=0.01)


def test_dti_calculations():
    assert compute_dti_pct(17_000, 60_000) == pytest.approx(28.33, abs=0.01)
    assert compute_dti_pct(0, 60_000) == 0.0
    assert compute_dti_pct(10_000, 0) == 0.0


def test_rahul_demo_profile_metrics_and_rules():
    profile = _make_demo()
    analysis = analyze_profile(profile)
    m = analysis.metrics

    assert m.total_credit_limit == 60_000.0
    assert m.total_credit_card_balance == 40_000.0
    assert m.credit_utilization_pct == pytest.approx(66.67, abs=0.01)
    assert m.total_loan_balance == 210_000.0
    assert m.total_outstanding_debt == 250_000.0
    assert m.total_monthly_obligations == 17_000.0
    assert m.debt_to_income_pct == pytest.approx(28.33, abs=0.01)
    assert m.monthly_surplus_before_debt == 35_000.0
    assert m.available_extra_repayment == 5_000.0
    assert m.remaining_after_budget == 13_000.0
    assert m.credit_score == 640
    assert "not calculated" in m.credit_score_note.lower()

    factor_map = {f.id: f for f in analysis.risk_factors}
    assert set(factor_map.keys()) == {
        "credit_utilization",
        "payment_history",
        "debt_to_income",
        "debt_burden",
        "credit_enquiries",
        "interest_burden",
    }
    assert factor_map["credit_utilization"].severity == "high"
    assert factor_map["payment_history"].severity == "high"
    assert factor_map["debt_to_income"].severity == "moderate"
    assert factor_map["credit_enquiries"].severity == "moderate"
    assert factor_map["interest_burden"].severity == "critical"  # 36% APR card
    assert factor_map["debt_burden"].severity == "low"
    assert analysis.overall_posture == "Needs Immediate Attention"
    # Priorities strictly ascending from 1 to 6
    assert [f.priority for f in analysis.risk_factors] == [1, 2, 3, 4, 5, 6]


def test_healthy_profile_without_credit_score():
    profile = build_profile_from_payload(
        {
            "name": "Healthy User",
            "is_demo": False,
            "monthly_income": 100_000,
            "monthly_essential_expenses": 35_000,
            "monthly_repayment_budget": 15_000,
            "credit_score": None,
            "recent_enquiries": 0,
            "delayed_payments_12m": 0,
            "credit_cards": [
                {
                    "name": "Cashback Card",
                    "credit_limit": 200_000,
                    "outstanding_balance": 10_000,
                    "annual_interest_rate": 10.0,
                    "minimum_payment": 1_000,
                }
            ],
            "loans": [],
        }
    )
    profile.id = 2
    profile.credit_cards[0].id = 1

    analysis = analyze_profile(profile)
    assert analysis.metrics.credit_score is None
    assert "does not generate synthetic" in analysis.metrics.credit_score_note.lower()
    assert analysis.overall_posture == "Healthy Financial Indicators"
    assert all(f.severity == "low" for f in analysis.risk_factors)


def test_over_limit_and_shortfall_profile():
    profile = build_profile_from_payload(
        {
            "name": "Stressed User",
            "is_demo": False,
            "monthly_income": 30_000,
            "monthly_essential_expenses": 20_000,
            "monthly_repayment_budget": 5_000,
            "credit_score": 520,
            "recent_enquiries": 6,
            "delayed_payments_12m": 4,
            "credit_cards": [
                {
                    "name": "Maxed Card",
                    "credit_limit": 20_000,
                    "outstanding_balance": 22_000,
                    "annual_interest_rate": 42.0,
                    "minimum_payment": 3_000,
                }
            ],
            "loans": [
                {
                    "name": "Personal Loan",
                    "outstanding_principal": 150_000,
                    "annual_interest_rate": 16.0,
                    "monthly_emi": 15_000,
                    "remaining_tenure_months": 12,
                }
            ],
        }
    )
    profile.id = 3
    profile.credit_cards[0].id = 1
    profile.loans[0].id = 1

    analysis = analyze_profile(profile)
    factor_map = {f.id: f for f in analysis.risk_factors}
    assert analysis.metrics.credit_utilization_pct == pytest.approx(110.0, abs=0.01)
    assert analysis.metrics.credit_utilization_status == "Over limit"
    assert analysis.metrics.budget_covers_minimums is False
    assert analysis.metrics.budget_shortfall == pytest.approx(13_000.0)
    assert factor_map["credit_utilization"].severity == "critical"
    assert factor_map["payment_history"].severity == "critical"
    assert factor_map["debt_to_income"].severity == "critical"  # 18k/30k = 60%
    assert factor_map["debt_burden"].severity == "critical"
    assert factor_map["credit_enquiries"].severity == "high"
    assert factor_map["interest_burden"].severity == "critical"
