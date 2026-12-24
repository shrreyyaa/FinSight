"""Tests for diagnostic grammar/edge cases, recommendation quality, and AI assistant consistency."""

from __future__ import annotations

import urllib.error

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.database import Base, get_db
from backend.main import app
from backend.seed_data import DEMO_PROFILE_PAYLOAD, build_profile_from_payload, ensure_demo_profile
from backend.services.ai_assistant import _build_context_summary, answer_question
from backend.services.credit_analyzer import analyze_profile
from backend.services.formatting import format_inr
from backend.services.recommendation_engine import generate_recommendations
from backend.services.repayment_engine import compare_strategies, profile_to_debts, run_repayment_strategy

FORBIDDEN_SCORE_PROMISES = (
    "will increase your credit score",
    "will raise your score",
    "guaranteed to improve your score",
    "guarantees a higher credit score",
    "boost your score by",
    "raise your cibil score",
)


def _attach_ids(profile, profile_id: int = 1):
    profile.id = profile_id
    for i, c in enumerate(profile.credit_cards, start=1):
        c.id = i
    for i, l in enumerate(profile.loans, start=1):
        l.id = i
    return profile


def _make_demo():
    return _attach_ids(build_profile_from_payload(DEMO_PROFILE_PAYLOAD), 1)


def _make_zero_debt_profile():
    return _attach_ids(
        build_profile_from_payload(
            {
                "name": "Zero Debt User",
                "is_demo": False,
                "monthly_income": 75_000,
                "monthly_essential_expenses": 30_000,
                "monthly_repayment_budget": 0,
                "credit_score": None,
                "recent_enquiries": 0,
                "delayed_payments_12m": 0,
                "credit_cards": [],
                "loans": [],
            }
        ),
        2,
    )


def _make_over_budget_profile():
    return _attach_ids(
        build_profile_from_payload(
            {
                "name": "Over Budget User",
                "is_demo": False,
                "monthly_income": 50_000,
                "monthly_essential_expenses": 35_000,
                "monthly_repayment_budget": 22_000,  # exceeds 15,000 surplus
                "credit_score": 680,
                "recent_enquiries": 1,
                "delayed_payments_12m": 1,
                "credit_cards": [
                    {
                        "name": "Everyday Card",
                        "credit_limit": 80_000,
                        "outstanding_balance": 20_000,
                        "annual_interest_rate": 36.0,
                        "minimum_payment": 1_500,
                    }
                ],
                "loans": [
                    {
                        "name": "Bike Loan",
                        "outstanding_principal": 40_000,
                        "annual_interest_rate": 12.0,
                        "monthly_emi": 3_500,
                        "remaining_tenure_months": 12,
                    }
                ],
            }
        ),
        3,
    )


def _make_high_dti_only_profile():
    return _attach_ids(
        build_profile_from_payload(
            {
                "name": "High DTI Only",
                "is_demo": False,
                "monthly_income": 40_000,
                "monthly_essential_expenses": 10_000,
                "monthly_repayment_budget": 25_000,
                "credit_score": None,
                "recent_enquiries": 2,
                "delayed_payments_12m": 1,
                "credit_cards": [],
                "loans": [
                    {
                        "name": "Consolidation Loan",
                        "outstanding_principal": 220_000,
                        "annual_interest_rate": 11.0,
                        "monthly_emi": 22_000,
                        "remaining_tenure_months": 11,
                    }
                ],
            }
        ),
        4,
    )


# --- Diagnostic Engine Edge Cases ---


def test_diagnostic_grammar_singular_and_two_enquiries():
    profile = _make_high_dti_only_profile()
    analysis = analyze_profile(profile)
    factor_map = {f.id: f for f in analysis.risk_factors}

    assert "enquiryies" not in factor_map["credit_enquiries"].explanation.lower()
    assert "2 recent credit enquiries were" in factor_map["credit_enquiries"].explanation
    assert "1 delayed payment was" in factor_map["payment_history"].explanation
    # Summary should reflect actual critical/high factors (DTI, payment history), not card utilization
    assert "credit utilization" not in analysis.posture_summary.lower()
    assert "debt-to-income ratio" in analysis.posture_summary.lower()


def test_diagnostic_zero_debt_profile():
    profile = _make_zero_debt_profile()
    analysis = analyze_profile(profile)
    factor_map = {f.id: f for f in analysis.risk_factors}

    assert analysis.metrics.total_outstanding_debt == 0.0
    assert analysis.overall_posture == "Healthy Financial Indicators"
    assert "₹0 active debt" in factor_map["debt_burden"].explanation
    assert "₹45,000/month" in factor_map["debt_burden"].explanation


# --- Recommendation Engine Audit ---


def test_recommendations_complete_non_redundant_and_no_score_promises():
    for profile in (
        _make_demo(),
        _make_zero_debt_profile(),
        _make_over_budget_profile(),
        _make_high_dti_only_profile(),
    ):
        recs = generate_recommendations(profile)
        keys = [r.key for r in recs.recommendations]
        titles = [r.title for r in recs.recommendations]

        assert len(keys) == len(set(keys)), "Duplicate recommendation keys detected"
        assert len(titles) == len(set(titles)), "Duplicate recommendation titles detected"
        assert [r.priority for r in recs.recommendations] == list(
            range(1, len(recs.recommendations) + 1)
        )

        for r in recs.recommendations:
            assert r.identified_issue.strip()
            assert r.reason.strip()
            assert r.recommended_action.strip()
            assert r.expected_benefit.strip()
            combined = " ".join(
                [r.title, r.identified_issue, r.reason, r.recommended_action, r.expected_benefit]
            ).lower()
            for phrase in FORBIDDEN_SCORE_PROMISES:
                assert phrase not in combined


def test_rahul_recommendations_do_not_double_count_avalanche_savings():
    recs = generate_recommendations(_make_demo())
    by_key = {r.key: r for r in recs.recommendations}

    assert "prioritize_high_interest_debt" in by_key
    assert "adopt_avalanche_strategy" in by_key
    # High-interest debt focuses on monthly interest drag & payoff month of that card,
    # whereas adopt_avalanche_strategy owns the ₹106.17 Snowball-vs-Avalanche saving.
    assert by_key["prioritize_high_interest_debt"].calculable_savings is None
    assert by_key["adopt_avalanche_strategy"].calculable_savings == pytest.approx(106.17, abs=0.01)


def test_zero_debt_and_over_budget_recommendations():
    zero_recs = generate_recommendations(_make_zero_debt_profile())
    zero_keys = {r.key for r in zero_recs.recommendations}
    assert "build_debt_free_reserve" in zero_keys
    assert "maintain_minimum_payments" not in zero_keys
    assert "reduce_credit_utilization" not in zero_keys
    assert "adopt_avalanche_strategy" not in zero_keys

    over_recs = generate_recommendations(_make_over_budget_profile())
    over_keys = {r.key for r in over_recs.recommendations}
    assert "align_sustainable_repayment_budget" in over_keys
    assert "accelerate_monthly_repayment" not in over_keys


# --- AI Assistant Context, Fallback & Consistency ---


def test_ai_context_summary_includes_profile_analysis_and_comparison():
    profile = _make_demo()
    analysis = analyze_profile(profile)
    comparison = compare_strategies(profile, include_full_schedule=False)
    recs = generate_recommendations(profile)
    summary = _build_context_summary(analysis, comparison, recs)

    assert "Rahul Sharma" in summary
    assert "66.7%" in summary
    assert "28.3%" in summary
    assert "Debt Avalanche" in summary or "Avalanche:" in summary
    assert "₹22,144.06" in summary
    assert "₹22,250.23" in summary
    assert "₹106.17" in summary
    assert "Rewards Credit Card (Demo)" in summary


def test_ai_answers_never_contradict_backend_calculations(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    profile = _make_demo()
    analysis = analyze_profile(profile)
    comp = compare_strategies(profile, include_full_schedule=False)
    debts = profile_to_debts(profile)

    # 1. Snowball vs Avalanche matches compare_strategies()
    ans_cmp, src_cmp, _ = answer_question(profile, "Compare Debt Snowball vs Debt Avalanche for me")
    assert src_cmp == "deterministic"
    assert format_inr(comp.avalanche.total_interest_paid, 2) in ans_cmp
    assert format_inr(comp.snowball.total_interest_paid, 2) in ans_cmp
    assert format_inr(comp.interest_savings_with_avalanche, 2) in ans_cmp
    assert f"{comp.avalanche.months_to_debt_free} months" in ans_cmp

    # 2. Extra ₹4,000/mo matches run_repayment_strategy()
    sim_4k = run_repayment_strategy(debts, monthly_budget=26_000, strategy="avalanche", include_full_schedule=False)
    ans_4k, _, _ = answer_question(profile, "What happens if I add ₹4,000 more per month?")
    saved_4k = round(comp.avalanche.total_interest_paid - sim_4k.total_interest_paid, 2)
    assert format_inr(sim_4k.total_interest_paid, 2) in ans_4k
    assert format_inr(saved_4k, 2) in ans_4k
    assert f"{sim_4k.months_to_debt_free} months" in ans_4k

    # 3. Lump sum ₹25,000 matches run_repayment_strategy(lump_sum=25000)
    sim_lump = run_repayment_strategy(
        debts, monthly_budget=22_000, strategy="avalanche", lump_sum=25_000, include_full_schedule=False
    )
    ans_lump, _, _ = answer_question(profile, "What if I make a ₹25,000 lump sum payment?")
    assert format_inr(sim_lump.total_interest_paid, 2) in ans_lump
    assert f"{sim_lump.months_to_debt_free} months" in ans_lump

    # 4. Utilization matches metrics (66.7% and ₹22,000 to reach 30%)
    ans_util, _, _ = answer_question(profile, "Why does credit utilization matter?")
    assert f"{analysis.metrics.credit_utilization_pct:.1f}%" in ans_util
    assert "₹22,000" in ans_util

    # 5. DTI & cash flow matches metrics
    ans_dti, _, _ = answer_question(profile, "How is my DTI ratio and monthly budget?")
    assert f"{analysis.metrics.debt_to_income_pct:.1f}%" in ans_dti
    assert format_inr(analysis.metrics.available_extra_repayment) in ans_dti
    assert format_inr(analysis.metrics.remaining_after_budget) in ans_dti

    # 6. No score promises in any answer
    for text in (ans_cmp, ans_4k, ans_lump, ans_util, ans_dti):
        lower = text.lower()
        for phrase in FORBIDDEN_SCORE_PROMISES:
            assert phrase not in lower


def test_ai_extra_payment_rescues_infeasible_baseline(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    profile = _make_demo()
    profile.monthly_repayment_budget = 10_000.0  # below ₹17,000 minimums -> infeasible baseline

    ans, src, _ = answer_question(profile, "What happens if I add ₹12,000 more per month?")
    assert src == "deterministic"
    assert "infeasible" in ans.lower()
    assert "₹22,000" in ans
    assert "13 months" in ans
    assert "₹22,144.06" in ans


def test_ai_zero_debt_profile_and_llm_network_fallback(monkeypatch):
    # Test zero-debt answers don't hallucinate debt timelines
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    zero = _make_zero_debt_profile()
    ans_zero, _, _ = answer_question(zero, "Compare Debt Snowball vs Debt Avalanche")
    assert "₹0" in ans_zero
    ans_zero_extra, _, _ = answer_question(zero, "What happens if I add ₹5,000 more per month?")
    assert "₹0" in ans_zero_extra

    # Test graceful fallback when OPENAI_API_KEY is configured but network fails
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-invalid")

    def _raise_url_error(*_args, **_kwargs):
        raise urllib.error.URLError("offline test")

    monkeypatch.setattr("urllib.request.urlopen", _raise_url_error)
    demo = _make_demo()
    fallback_ans, fallback_src, fallback_label = answer_question(
        demo, "Which debt should I prioritize first?"
    )
    assert fallback_src == "deterministic"
    assert "Offline Fallback" in fallback_label
    assert "Rewards Credit Card (Demo)" in fallback_ans
    assert "₹106.17" in fallback_ans


def test_patch_unknown_recommendation_key_returns_404():
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    TestingSessionLocal = sessionmaker(
        bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    Base.metadata.create_all(bind=test_engine)

    with TestingSessionLocal() as db:
        ensure_demo_profile(db)

    def _override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as client:
        demo_id = client.get("/api/profiles/demo").json()["id"]
        res = client.patch(
            "/api/recommendations/nonexistent_action_key",
            json={"profile_id": demo_id, "is_completed": True},
        )
        assert res.status_code == 404
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=test_engine)
