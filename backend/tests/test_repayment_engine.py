"""Unit tests for the month-by-month Debt Snowball & Avalanche repayment engine."""

from __future__ import annotations

from datetime import date

import pytest

from backend.seed_data import DEMO_PROFILE_PAYLOAD, build_profile_from_payload
from backend.services.repayment_engine import (
    DebtAccount,
    compare_strategies,
    run_repayment_strategy,
)


def _make_demo():
    profile = build_profile_from_payload(DEMO_PROFILE_PAYLOAD)
    profile.id = 1
    for i, c in enumerate(profile.credit_cards, start=1):
        c.id = i
    for i, l in enumerate(profile.loans, start=1):
        l.id = i
    return profile


def test_single_debt_manual_amortization():
    # Manual check: balance=10,000, APR=12% (1%/mo), budget=5,100
    # Month 1: interest=100, due=10,100, pay=5,100 -> bal=5,000
    # Month 2: interest=50, due=5,050, pay=5,050 -> bal=0
    debt = DebtAccount("d1", "Test Card", "credit_card", 10_000, 10_000, 12.0, 1_000)
    result = run_repayment_strategy(
        [debt],
        monthly_budget=5_100,
        strategy="avalanche",
        base_date=date(2026, 1, 1),
    )
    assert result.feasible is True
    assert result.months_to_debt_free == 2
    assert result.total_interest_paid == pytest.approx(150.0, abs=0.01)
    assert result.total_principal_repaid == pytest.approx(10_000.0, abs=0.01)
    assert result.total_amount_repaid == pytest.approx(10_150.0, abs=0.01)
    assert result.schedule[-1].total_balance == 0.0
    assert result.debt_free_date == "Mar 2026"


def test_zero_interest_loan_exact_payoff():
    debt = DebtAccount("l1", "No-Cost EMI", "loan", 12_000, 12_000, 0.0, 1_000)
    result = run_repayment_strategy([debt], monthly_budget=1_000, strategy="snowball")
    assert result.feasible is True
    assert result.months_to_debt_free == 12
    assert result.total_interest_paid == 0.0
    assert result.total_amount_repaid == pytest.approx(12_000.0, abs=0.01)
    assert all(snap.total_balance >= 0.0 for snap in result.schedule)


def test_already_paid_off_account_excluded_from_minimums():
    debts = [
        DebtAccount("c0", "Zero Card", "credit_card", 0, 0, 36.0, 2_000),
        DebtAccount("l1", "Small Loan", "loan", 10_000, 10_000, 0.0, 2_500),
    ]
    result = run_repayment_strategy(debts, monthly_budget=2_500, strategy="snowball")
    assert result.feasible is True
    assert result.combined_minimum_payments == 2_500.0
    assert result.months_to_debt_free == 4
    statuses = {a.account_id: a.status for a in result.accounts}
    assert statuses["c0"] == "paid_off_already"
    assert statuses["l1"] == "repaid"


def test_rahul_snowball_vs_avalanche_ordering_and_savings():
    profile = _make_demo()
    comp = compare_strategies(profile, base_date=date(2026, 12, 1))

    assert comp.snowball.feasible is True
    assert comp.avalanche.feasible is True

    # Snowball: smallest balance first -> Card (40k) -> Consumer (60k) -> Personal (150k)
    assert comp.snowball.repayment_order == [
        "Rewards Credit Card (Demo)",
        "Consumer Loan (Demo)",
        "Personal Loan (Demo)",
    ]
    # Avalanche: highest APR first -> Card (36%) -> Personal (14%) -> Consumer (12%)
    assert comp.avalanche.repayment_order == [
        "Rewards Credit Card (Demo)",
        "Personal Loan (Demo)",
        "Consumer Loan (Demo)",
    ]

    # Avalanche must pay strictly less (or equal) interest than Snowball
    assert comp.avalanche.total_interest_paid < comp.snowball.total_interest_paid
    assert comp.interest_savings_with_avalanche == pytest.approx(
        comp.snowball.total_interest_paid - comp.avalanche.total_interest_paid, abs=0.02
    )
    assert comp.recommended_strategy == "avalanche"

    # Mathematical consistency checks for both strategies
    for res in (comp.snowball, comp.avalanche):
        assert res.total_amount_repaid == pytest.approx(
            res.total_principal_repaid + res.total_interest_paid, abs=0.05
        )
        assert res.total_principal_repaid == pytest.approx(250_000.0, abs=0.05)
        assert res.schedule[-1].total_balance == 0.0
        for snap in res.schedule:
            assert snap.total_balance >= 0.0
            for bal in snap.account_balances.values():
                assert bal >= 0.0


def test_snowball_and_avalanche_diverge_on_mixed_debts():
    debts = [
        DebtAccount("small_low", "Small Low APR", "loan", 20_000, 20_000, 6.0, 2_000),
        DebtAccount("big_high", "Big High APR", "credit_card", 100_000, 100_000, 30.0, 4_000),
    ]
    snow = run_repayment_strategy(debts, monthly_budget=10_000, strategy="snowball")
    aval = run_repayment_strategy(debts, monthly_budget=10_000, strategy="avalanche")

    assert snow.feasible and aval.feasible
    assert snow.repayment_order == ["Small Low APR", "Big High APR"]
    assert aval.repayment_order == ["Big High APR", "Small Low APR"]
    assert aval.total_interest_paid < snow.total_interest_paid
    assert aval.months_to_debt_free <= snow.months_to_debt_free  # type: ignore[operator]


def test_infeasible_zero_budget():
    debts = [DebtAccount("c1", "Card", "credit_card", 30_000, 30_000, 36.0, 1_500)]
    res = run_repayment_strategy(debts, monthly_budget=0, strategy="avalanche")
    assert res.feasible is False
    assert res.months_to_debt_free is None
    assert res.debt_free_date is None
    assert "greater than" in (res.infeasibility_reason or "").lower()


def test_infeasible_below_minimums():
    profile = _make_demo()
    # Combined minimums = 17,000; test 12,000
    comp = compare_strategies(profile, monthly_budget=12_000)
    assert comp.snowball.feasible is False
    assert comp.avalanche.feasible is False
    assert comp.recommended_strategy is None
    assert comp.avalanche.months_to_debt_free is None
    assert "5,000" in (comp.avalanche.infeasibility_reason or "")


def test_infeasible_negative_amortization():
    # Balance 100,000 @ 36% APR => month 1 interest = 3,000. Min = 2,000, budget = 2,500 (< 3,000)
    debts = [DebtAccount("c1", "High APR Card", "credit_card", 100_000, 100_000, 36.0, 2_000)]
    res = run_repayment_strategy(debts, monthly_budget=2_500, strategy="avalanche")
    assert res.feasible is False
    assert res.months_to_debt_free is None
    assert "interest" in (res.infeasibility_reason or "").lower()


def test_lump_sum_and_excess_lump_sum():
    debts = [DebtAccount("c1", "Card", "credit_card", 40_000, 40_000, 36.0, 2_000)]
    partial = run_repayment_strategy(debts, monthly_budget=5_000, strategy="avalanche", lump_sum=15_000)
    assert partial.feasible is True
    assert partial.lump_sum_applied == 15_000.0
    assert partial.total_amount_repaid == pytest.approx(
        partial.total_principal_repaid + partial.total_interest_paid, abs=0.05
    )

    excess = run_repayment_strategy(debts, monthly_budget=5_000, strategy="avalanche", lump_sum=60_000)
    assert excess.feasible is True
    assert excess.months_to_debt_free == 0
    assert excess.lump_sum_applied == 40_000.0
    assert excess.total_interest_paid == 0.0
    assert len(excess.warnings) == 1
