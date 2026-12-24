"""Month-by-month Debt Snowball and Debt Avalanche repayment engine."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from ..models import FinancialProfile
from ..schemas import (
    AccountPayoffSummary,
    MonthlySnapshot,
    OptimizationComparison,
    StrategyResult,
    StrategyType,
)
from .formatting import FINANCIAL_DISCLAIMER, format_inr

EPSILON = 1e-6
MAX_MONTHS = 600  # 50 years hard safety cap


@dataclass
class DebtAccount:
    """Normalized mutable debt account used inside month-by-month simulation."""

    account_id: str
    name: str
    account_type: str  # "credit_card" | "loan"
    initial_balance: float
    balance: float
    apr: float
    min_payment: float
    lump_sum_applied: float = 0.0
    total_interest_paid: float = 0.0
    total_paid_monthly: float = 0.0
    payoff_month: int | None = None
    status: str = "unpaid"


def _add_months(base: date, months: int) -> str:
    """Return 'Mon YYYY' formatted date string after adding `months` calendar months."""
    year = base.year + (base.month - 1 + months) // 12
    month = (base.month - 1 + months) % 12 + 1
    return date(year, month, 1).strftime("%b %Y")


def _sort_key(debt: DebtAccount, strategy: StrategyType) -> tuple:
    if strategy == "snowball":
        # Smallest remaining balance first; tie-break by highest APR, then stable id
        return (debt.balance, -debt.apr, debt.account_id)
    # Avalanche: highest APR first; tie-break by smallest balance, then stable id
    return (-debt.apr, debt.balance, debt.account_id)


def profile_to_debts(profile: FinancialProfile) -> list[DebtAccount]:
    """Convert a SQLAlchemy FinancialProfile into normalized DebtAccount objects."""
    debts: list[DebtAccount] = []
    for card in profile.credit_cards:
        bal = max(0.0, float(card.outstanding_balance))
        debts.append(
            DebtAccount(
                account_id=f"card-{card.id}",
                name=card.name,
                account_type="credit_card",
                initial_balance=bal,
                balance=bal,
                apr=max(0.0, float(card.annual_interest_rate)),
                min_payment=max(0.0, float(card.minimum_payment)),
            )
        )
    for loan in profile.loans:
        bal = max(0.0, float(loan.outstanding_principal))
        debts.append(
            DebtAccount(
                account_id=f"loan-{loan.id}",
                name=loan.name,
                account_type="loan",
                initial_balance=bal,
                balance=bal,
                apr=max(0.0, float(loan.annual_interest_rate)),
                min_payment=max(0.0, float(loan.monthly_emi)),
            )
        )
    return debts


def _build_account_summaries(
    debts: list[DebtAccount],
    order_ids: list[str],
    base_date: date,
) -> list[AccountPayoffSummary]:
    order_map = {aid: idx + 1 for idx, aid in enumerate(order_ids)}
    summaries: list[AccountPayoffSummary] = []
    for d in sorted(debts, key=lambda x: order_map.get(x.account_id, 999)):
        payoff_date = _add_months(base_date, d.payoff_month) if d.payoff_month is not None else None
        total_repaid_acct = d.lump_sum_applied + d.total_paid_monthly
        summaries.append(
            AccountPayoffSummary(
                account_id=d.account_id,
                name=d.name,
                account_type=d.account_type,  # type: ignore[arg-type]
                initial_balance=round(d.initial_balance, 2),
                lump_sum_applied=round(d.lump_sum_applied, 2),
                starting_balance_after_lump_sum=round(max(0.0, d.initial_balance - d.lump_sum_applied), 2),
                annual_interest_rate=round(d.apr, 2),
                min_payment=round(d.min_payment, 2),
                payoff_order=order_map.get(d.account_id, 999),
                payoff_month=d.payoff_month,
                payoff_date=payoff_date,
                total_interest_paid=round(d.total_interest_paid, 2),
                total_amount_paid=round(total_repaid_acct, 2),
                status=d.status,  # type: ignore[arg-type]
            )
        )
    return summaries


def run_repayment_strategy(
    raw_debts: list[DebtAccount],
    monthly_budget: float,
    strategy: StrategyType,
    lump_sum: float = 0.0,
    include_full_schedule: bool = True,
    base_date: date | None = None,
) -> StrategyResult:
    """
    Simulate month-by-month debt repayment using Snowball or Avalanche.

    Guarantees:
    - Balances never drop below zero.
    - Total principal repaid + total interest paid == total amount repaid (within rounding).
    - Paid-off accounts (initial balance 0 or cleared by lump sum) require no minimums.
    - Infeasible budgets (<= 0, below minimums, or unable to reduce balance/interest) return
      `feasible=False` with a transparent reason rather than a fabricated debt-free date.
    """
    start_date = base_date or date.today().replace(day=1)
    strategy_label = "Debt Snowball" if strategy == "snowball" else "Debt Avalanche"
    description = (
        "Prioritizes the smallest outstanding balance first for faster account payoffs, "
        "rolling each cleared payment into the next smallest debt."
        if strategy == "snowball"
        else "Prioritizes the highest annual interest rate (APR) first to minimize total "
        "interest paid, rolling each cleared payment into the next highest-APR debt."
    )

    # Deep copy mutable debts so callers can safely reuse inputs
    debts = [
        DebtAccount(
            account_id=d.account_id,
            name=d.name,
            account_type=d.account_type,
            initial_balance=max(0.0, float(d.initial_balance)),
            balance=max(0.0, float(d.initial_balance)),
            apr=max(0.0, float(d.apr)),
            min_payment=max(0.0, float(d.min_payment)),
        )
        for d in raw_debts
    ]

    warnings: list[str] = []

    # Mark already paid-off accounts
    for d in debts:
        if d.initial_balance <= EPSILON:
            d.balance = 0.0
            d.payoff_month = 0
            d.status = "paid_off_already"

    # Reject negative/invalid inputs defensively
    clean_budget = float(monthly_budget)
    clean_lump_sum = max(0.0, float(lump_sum))

    # Apply upfront lump sum in strategy priority order
    lump_sum_used = 0.0
    if clean_lump_sum > EPSILON:
        remaining_lump = clean_lump_sum
        for d in sorted([x for x in debts if x.balance > EPSILON], key=lambda x: _sort_key(x, strategy)):
            if remaining_lump <= EPSILON:
                break
            applied = min(d.balance, remaining_lump)
            d.balance = max(0.0, d.balance - applied)
            d.lump_sum_applied += applied
            lump_sum_used += applied
            remaining_lump -= applied
            if d.balance <= EPSILON:
                d.balance = 0.0
                d.payoff_month = 0
                d.status = "cleared_by_lump_sum"
        if remaining_lump > 0.01:
            warnings.append(
                f"Your lump-sum payment exceeded total outstanding debt by {format_inr(remaining_lump)}; "
                f"only {format_inr(lump_sum_used)} was applied."
            )

    active_debts = [d for d in debts if d.balance > EPSILON]
    initial_priority_order = [d.account_id for d in sorted(active_debts, key=lambda x: _sort_key(x, strategy))]
    already_cleared_order = [
        d.account_id for d in debts if d.balance <= EPSILON
    ]

    combined_minimums = sum(d.min_payment for d in active_debts)
    total_starting_principal = sum(d.initial_balance for d in debts)

    # Edge case: no active debt remaining (already paid off or fully cleared by lump sum)
    if not active_debts:
        schedule = [
            MonthlySnapshot(
                month=0,
                label=_add_months(start_date, 0),
                total_balance=0.0,
                interest_this_month=0.0,
                principal_this_month=round(lump_sum_used, 2),
                payment_this_month=round(lump_sum_used, 2),
                cumulative_interest=0.0,
                cumulative_paid=round(lump_sum_used, 2),
                account_balances={d.account_id: 0.0 for d in debts},
            )
        ]
        summaries = _build_account_summaries(debts, already_cleared_order, start_date)
        return StrategyResult(
            strategy=strategy,
            strategy_label=strategy_label,
            description=description,
            feasible=True,
            monthly_budget=round(max(0.0, clean_budget), 2),
            lump_sum_applied=round(lump_sum_used, 2),
            combined_minimum_payments=0.0,
            initial_extra_payment=round(max(0.0, clean_budget), 2),
            months_to_debt_free=0,
            debt_free_date=_add_months(start_date, 0),
            total_principal_repaid=round(lump_sum_used, 2),
            total_interest_paid=0.0,
            monthly_payments_total=0.0,
            total_amount_repaid=round(lump_sum_used, 2),
            repayment_order=[d.name for d in debts if d.lump_sum_applied > 0]
            or [d.name for d in debts],
            accounts=summaries,
            schedule=schedule if include_full_schedule else schedule[:1],
            warnings=warnings,
        )

    # Edge case: zero or negative monthly budget
    if clean_budget <= EPSILON:
        summaries = _build_account_summaries(debts, initial_priority_order + already_cleared_order, start_date)
        return StrategyResult(
            strategy=strategy,
            strategy_label=strategy_label,
            description=description,
            feasible=False,
            infeasibility_reason=(
                "Monthly repayment budget must be greater than ₹0 to pay down remaining debt of "
                f"{format_inr(sum(d.balance for d in active_debts))}."
            ),
            monthly_budget=round(clean_budget, 2),
            lump_sum_applied=round(lump_sum_used, 2),
            combined_minimum_payments=round(combined_minimums, 2),
            initial_extra_payment=0.0,
            total_principal_repaid=round(lump_sum_used, 2),
            total_interest_paid=0.0,
            monthly_payments_total=0.0,
            total_amount_repaid=round(lump_sum_used, 2),
            repayment_order=[d.name for d in sorted(active_debts, key=lambda x: _sort_key(x, strategy))],
            accounts=summaries,
            schedule=[],
            warnings=warnings,
        )

    # Edge case: budget below combined minimum required payments
    if clean_budget + EPSILON < combined_minimums:
        shortfall = combined_minimums - clean_budget
        summaries = _build_account_summaries(debts, initial_priority_order + already_cleared_order, start_date)
        return StrategyResult(
            strategy=strategy,
            strategy_label=strategy_label,
            description=description,
            feasible=False,
            infeasibility_reason=(
                f"Monthly repayment budget ({format_inr(clean_budget)}) is {format_inr(shortfall)} "
                f"below your combined minimum monthly payments ({format_inr(combined_minimums)}). "
                "Increase the monthly budget to at least cover all minimums before optimizing."
            ),
            monthly_budget=round(clean_budget, 2),
            lump_sum_applied=round(lump_sum_used, 2),
            combined_minimum_payments=round(combined_minimums, 2),
            initial_extra_payment=0.0,
            total_principal_repaid=round(lump_sum_used, 2),
            total_interest_paid=0.0,
            monthly_payments_total=0.0,
            total_amount_repaid=round(lump_sum_used, 2),
            repayment_order=[d.name for d in sorted(active_debts, key=lambda x: _sort_key(x, strategy))],
            accounts=summaries,
            schedule=[],
            warnings=warnings,
        )

    # Warn if any individual debt's minimum payment alone does not cover its first-month interest
    for d in active_debts:
        first_month_interest = d.balance * (d.apr / 100.0 / 12.0)
        if d.min_payment + EPSILON < first_month_interest:
            warnings.append(
                f"{d.name}'s minimum payment ({format_inr(d.min_payment)}) is below its first-month "
                f"interest ({format_inr(first_month_interest)}); extra repayment allocation is needed "
                "to prevent balance growth."
            )

    initial_extra = max(0.0, clean_budget - combined_minimums)
    total_after_lump = sum(d.balance for d in active_debts)

    schedule: list[MonthlySnapshot] = [
        MonthlySnapshot(
            month=0,
            label=_add_months(start_date, 0),
            total_balance=round(total_after_lump, 2),
            interest_this_month=0.0,
            principal_this_month=round(lump_sum_used, 2),
            payment_this_month=round(lump_sum_used, 2),
            cumulative_interest=0.0,
            cumulative_paid=round(lump_sum_used, 2),
            account_balances={d.account_id: round(d.balance, 2) for d in debts},
        )
    ]

    cumulative_interest = 0.0
    cumulative_monthly_paid = 0.0
    payoff_sequence: list[str] = []
    month = 0
    non_shrinking_months = 0
    prev_total_balance = total_after_lump
    infeasible_reason: str | None = None

    while any(d.balance > EPSILON for d in debts):
        month += 1
        current_active = [d for d in debts if d.balance > EPSILON]

        # Step 1: Accrue monthly interest
        accrued_this_month: dict[str, float] = {}
        total_interest_this_month = 0.0
        for d in current_active:
            monthly_rate = d.apr / 100.0 / 12.0
            interest = d.balance * monthly_rate if monthly_rate > 0 else 0.0
            accrued_this_month[d.account_id] = interest
            d.balance += interest
            d.total_interest_paid += interest
            total_interest_this_month += interest

        # Check immediate single-step negative amortization impossibility:
        # If even the full budget cannot cover this month's interest across all accounts,
        # check whether interest is growing or stalled.
        remaining_budget = clean_budget
        payments_this_month: dict[str, float] = {d.account_id: 0.0 for d in current_active}

        # Step 2: Pay minimum required payment on each active debt
        for d in current_active:
            min_due = min(d.balance, d.min_payment)
            pay = min(min_due, remaining_budget)
            d.balance = max(0.0, d.balance - pay)
            payments_this_month[d.account_id] += pay
            d.total_paid_monthly += pay
            remaining_budget = max(0.0, remaining_budget - pay)

        # Step 3: Allocate extra/rolled-over budget in strategy priority order
        if remaining_budget > EPSILON:
            for d in sorted(
                [x for x in current_active if x.balance > EPSILON],
                key=lambda x: _sort_key(x, strategy),
            ):
                if remaining_budget <= EPSILON:
                    break
                extra_pay = min(d.balance, remaining_budget)
                d.balance = max(0.0, d.balance - extra_pay)
                payments_this_month[d.account_id] += extra_pay
                d.total_paid_monthly += extra_pay
                remaining_budget = max(0.0, remaining_budget - extra_pay)

        # Step 4: Mark newly cleared accounts
        for d in current_active:
            if d.balance <= EPSILON:
                d.balance = 0.0
                if d.payoff_month is None:
                    d.payoff_month = month
                    d.status = "repaid"
                    payoff_sequence.append(d.account_id)

        month_paid = sum(payments_this_month.values())
        month_principal = month_paid - total_interest_this_month
        cumulative_interest += total_interest_this_month
        cumulative_monthly_paid += month_paid
        new_total_balance = sum(d.balance for d in debts)

        schedule.append(
            MonthlySnapshot(
                month=month,
                label=_add_months(start_date, month),
                total_balance=round(new_total_balance, 2),
                interest_this_month=round(total_interest_this_month, 2),
                principal_this_month=round(month_principal, 2),
                payment_this_month=round(month_paid, 2),
                cumulative_interest=round(cumulative_interest, 2),
                cumulative_paid=round(lump_sum_used + cumulative_monthly_paid, 2),
                account_balances={d.account_id: round(d.balance, 2) for d in debts},
            )
        )

        # Infeasibility detection: total debt growing or failing to shrink
        if new_total_balance + EPSILON >= prev_total_balance:
            non_shrinking_months += 1
        else:
            non_shrinking_months = 0
        prev_total_balance = new_total_balance

        if month == 1 and clean_budget + EPSILON <= total_interest_this_month:
            infeasible_reason = (
                f"Your monthly repayment budget ({format_inr(clean_budget)}) does not exceed monthly "
                f"interest accrued ({format_inr(total_interest_this_month)}). Balances would grow rather "
                "than decrease over time."
            )
            break

        if non_shrinking_months >= 3:
            infeasible_reason = (
                f"Your monthly repayment budget ({format_inr(clean_budget)}) cannot keep up with "
                f"compounding interest ({format_inr(total_interest_this_month)}/month currently), so "
                "the total balance does not decrease."
            )
            break

        if month >= MAX_MONTHS:
            infeasible_reason = (
                f"At {format_inr(clean_budget)}/month, the debt is not cleared within 50 years "
                f"({MAX_MONTHS} months). Remaining balance after 50 years: {format_inr(new_total_balance)}. "
                "Increase your monthly repayment budget to reach a realistic debt-free date."
            )
            break

    if infeasible_reason is not None:
        ordered_ids = payoff_sequence + [
            aid for aid in initial_priority_order if aid not in payoff_sequence
        ] + already_cleared_order
        summaries = _build_account_summaries(debts, ordered_ids, start_date)
        return StrategyResult(
            strategy=strategy,
            strategy_label=strategy_label,
            description=description,
            feasible=False,
            infeasibility_reason=infeasible_reason,
            monthly_budget=round(clean_budget, 2),
            lump_sum_applied=round(lump_sum_used, 2),
            combined_minimum_payments=round(combined_minimums, 2),
            initial_extra_payment=round(initial_extra, 2),
            total_principal_repaid=round(total_starting_principal - sum(d.balance for d in debts), 2),
            total_interest_paid=round(cumulative_interest, 2),
            monthly_payments_total=round(cumulative_monthly_paid, 2),
            total_amount_repaid=round(lump_sum_used + cumulative_monthly_paid, 2),
            repayment_order=[
                next(d.name for d in debts if d.account_id == aid)
                for aid in ordered_ids
                if aid in initial_priority_order
            ],
            accounts=summaries,
            schedule=schedule if include_full_schedule else schedule[:12],
            warnings=warnings,
        )

    # All debts successfully paid off!
    ordered_ids = (
        payoff_sequence
        + [aid for aid in initial_priority_order if aid not in payoff_sequence]
        + [aid for aid in already_cleared_order if aid not in payoff_sequence]
    )
    summaries = _build_account_summaries(debts, ordered_ids, start_date)
    # Build user-facing repayment order (accounts that were active after lump sum, in payoff order)
    repayment_names = [
        next(d.name for d in debts if d.account_id == aid)
        for aid in initial_priority_order
    ]
    # Note if actual payoff order differed from initial priority due to scheduled EMIs
    if payoff_sequence and payoff_sequence != initial_priority_order:
        actual_names = [next(d.name for d in debts if d.account_id == aid) for aid in payoff_sequence]
        warnings.append(
            f"Priority target order was {' → '.join(repayment_names)}; actual payoff completion "
            f"order was {' → '.join(actual_names)} because smaller EMIs finished earlier."
        )

    total_interest_rounded = round(cumulative_interest, 2)
    total_monthly_rounded = round(cumulative_monthly_paid, 2)
    total_principal_rounded = round(total_starting_principal, 2)
    total_repaid_rounded = round(lump_sum_used + cumulative_monthly_paid, 2)

    return StrategyResult(
        strategy=strategy,
        strategy_label=strategy_label,
        description=description,
        feasible=True,
        monthly_budget=round(clean_budget, 2),
        lump_sum_applied=round(lump_sum_used, 2),
        combined_minimum_payments=round(combined_minimums, 2),
        initial_extra_payment=round(initial_extra, 2),
        months_to_debt_free=month,
        debt_free_date=_add_months(start_date, month),
        total_principal_repaid=total_principal_rounded,
        total_interest_paid=total_interest_rounded,
        monthly_payments_total=total_monthly_rounded,
        total_amount_repaid=total_repaid_rounded,
        repayment_order=repayment_names,
        accounts=summaries,
        schedule=schedule if include_full_schedule else schedule[:1],
        warnings=warnings,
    )


def compare_strategies(
    profile: FinancialProfile,
    monthly_budget: float | None = None,
    lump_sum: float = 0.0,
    include_full_schedule: bool = True,
    base_date: date | None = None,
) -> OptimizationComparison:
    """Compare Debt Snowball and Debt Avalanche side by side for a profile."""
    budget = float(profile.monthly_repayment_budget) if monthly_budget is None else float(monthly_budget)
    debts = profile_to_debts(profile)

    snowball = run_repayment_strategy(
        debts,
        monthly_budget=budget,
        strategy="snowball",
        lump_sum=lump_sum,
        include_full_schedule=include_full_schedule,
        base_date=base_date,
    )
    avalanche = run_repayment_strategy(
        debts,
        monthly_budget=budget,
        strategy="avalanche",
        lump_sum=lump_sum,
        include_full_schedule=include_full_schedule,
        base_date=base_date,
    )

    if not snowball.feasible or not avalanche.feasible:
        return OptimizationComparison(
            profile_id=profile.id,
            profile_name=profile.name,
            monthly_budget_used=round(budget, 2),
            lump_sum_used=round(max(0.0, lump_sum), 2),
            snowball=snowball,
            avalanche=avalanche,
            recommended_strategy=None,
            interest_savings_with_avalanche=0.0,
            months_difference=0,
            comparison_summary=(
                avalanche.infeasibility_reason
                or snowball.infeasibility_reason
                or "The current monthly repayment budget cannot produce a feasible payoff plan."
            ),
            disclaimer=FINANCIAL_DISCLAIMER,
        )

    interest_savings = round(snowball.total_interest_paid - avalanche.total_interest_paid, 2)
    months_diff = (snowball.months_to_debt_free or 0) - (avalanche.months_to_debt_free or 0)

    if interest_savings > 1.0:
        recommended: StrategyType = "avalanche"
        summary = (
            f"Debt Avalanche saves {format_inr(interest_savings, 2)} in interest compared with "
            f"Debt Snowball"
        )
        if months_diff > 0:
            summary += f" and finishes {months_diff} month{'s' if months_diff > 1 else ''} earlier."
        elif months_diff < 0:
            summary += (
                f", though Snowball clears the final balance {abs(months_diff)} month(s) sooner."
            )
        else:
            summary += f" with the same {avalanche.months_to_debt_free}-month payoff timeline."
    elif interest_savings < -1.0:
        recommended = "snowball"
        summary = (
            f"Debt Snowball saves {format_inr(abs(interest_savings), 2)} in this specific account mix "
            "and clears smaller balances sooner."
        )
    else:
        recommended = "avalanche"
        summary = (
            "Both strategies produce virtually the same interest cost and debt-free timeline "
            f"({avalanche.months_to_debt_free} months) because your priority order overlaps."
        )

    return OptimizationComparison(
        profile_id=profile.id,
        profile_name=profile.name,
        monthly_budget_used=round(budget, 2),
        lump_sum_used=round(max(0.0, lump_sum), 2),
        snowball=snowball,
        avalanche=avalanche,
        recommended_strategy=recommended,
        interest_savings_with_avalanche=interest_savings,
        months_difference=months_diff,
        comparison_summary=summary,
        disclaimer=FINANCIAL_DISCLAIMER,
    )
