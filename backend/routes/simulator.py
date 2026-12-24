"""What-if financial repayment simulator routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas import SimulationDelta, SimulationRequest, SimulationResult
from ..services.formatting import FINANCIAL_DISCLAIMER, format_inr
from ..services.repayment_engine import profile_to_debts, run_repayment_strategy
from .helpers import resolve_profile

router = APIRouter(prefix="/api/simulator", tags=["simulator"])


@router.post("/run", response_model=SimulationResult)
def run_simulation(
    payload: SimulationRequest,
    db: Session = Depends(get_db),
) -> SimulationResult:
    """Compare the user's baseline repayment plan against a modified what-if scenario."""
    profile = resolve_profile(db, payload.profile_id)
    debts = profile_to_debts(profile)

    base_budget = float(profile.monthly_repayment_budget)
    chosen_budget = (
        base_budget if payload.monthly_budget is None else float(payload.monthly_budget)
    )
    effective_budget = chosen_budget + float(payload.additional_monthly_payment)
    lump_sum = float(payload.lump_sum_payment)

    baseline = run_repayment_strategy(
        debts,
        monthly_budget=base_budget,
        strategy=payload.strategy,
        lump_sum=0.0,
        include_full_schedule=True,
    )
    simulated = run_repayment_strategy(
        debts,
        monthly_budget=effective_budget,
        strategy=payload.strategy,
        lump_sum=lump_sum,
        include_full_schedule=True,
    )

    surplus = float(profile.monthly_income) - float(profile.monthly_essential_expenses)
    exceeds_surplus = effective_budget > surplus + 1e-6
    surplus_gap = max(0.0, effective_budget - surplus)

    total_debt = sum(d.initial_balance for d in debts)
    remaining_after_lump = max(0.0, total_debt - simulated.lump_sum_applied)

    months_saved: int | None = None
    interest_saved: float | None = None
    total_repayment_diff: float | None = None

    if baseline.feasible and simulated.feasible:
        months_saved = (baseline.months_to_debt_free or 0) - (simulated.months_to_debt_free or 0)
        interest_saved = round(baseline.total_interest_paid - simulated.total_interest_paid, 2)
        total_repayment_diff = round(baseline.total_amount_repaid - simulated.total_amount_repaid, 2)

        if interest_saved > 1.0 and months_saved > 0:
            insight = (
                f"This scenario saves {format_inr(interest_saved, 2)} in interest and clears your "
                f"debt {months_saved} month{'s' if months_saved > 1 else ''} faster than your baseline "
                f"plan ({simulated.debt_free_date} vs {baseline.debt_free_date})."
            )
        elif interest_saved > 1.0:
            insight = (
                f"This scenario saves {format_inr(interest_saved, 2)} in cumulative interest with "
                f"the same {simulated.months_to_debt_free}-month debt-free timeline."
            )
        elif interest_saved < -1.0:
            insight = (
                f"Lowering the monthly repayment pace adds {format_inr(abs(interest_saved), 2)} "
                f"in interest and extends repayment by {abs(months_saved)} month(s)."
            )
        else:
            insight = "The modified scenario matches your baseline interest cost and timeline."
    elif not simulated.feasible:
        insight = simulated.infeasibility_reason or "The simulated scenario is not feasible."
    else:
        insight = (
            f"Your baseline plan was infeasible, whereas this scenario becomes feasible and reaches "
            f"debt-free in {simulated.months_to_debt_free} months ({simulated.debt_free_date}) with "
            f"{format_inr(simulated.total_interest_paid, 2)} total interest."
        )

    if exceeds_surplus:
        insight += (
            f" Note: {format_inr(effective_budget)}/month exceeds your income-minus-essentials "
            f"surplus ({format_inr(surplus)}) by {format_inr(surplus_gap)}."
        )

    return SimulationResult(
        profile_id=profile.id,
        profile_name=profile.name,
        strategy=payload.strategy,
        baseline=baseline,
        simulated=simulated,
        delta=SimulationDelta(
            months_saved=months_saved,
            interest_saved=interest_saved,
            total_repayment_difference=total_repayment_diff,
            remaining_debt_after_lump_sum=round(remaining_after_lump, 2),
            effective_monthly_budget=round(effective_budget, 2),
            monthly_budget_change=round(effective_budget - base_budget, 2),
            exceeds_monthly_surplus=exceeds_surplus,
            surplus_gap=round(surplus_gap, 2),
        ),
        monthly_surplus_before_debt=round(surplus, 2),
        insight=insight,
        disclaimer=FINANCIAL_DISCLAIMER,
    )
