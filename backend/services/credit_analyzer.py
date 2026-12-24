"""Transparent rule-based credit health diagnostic engine."""

from __future__ import annotations

from ..models import FinancialProfile
from ..schemas import (
    AccountBreakdown,
    CreditHealthAnalysis,
    FinancialMetrics,
    RiskFactor,
    SeverityLevel,
)
from .formatting import FINANCIAL_DISCLAIMER, format_inr

_SEVERITY_RANK: dict[SeverityLevel, int] = {
    "critical": 0,
    "high": 1,
    "moderate": 2,
    "low": 3,
}


def compute_credit_utilization_pct(total_balance: float, total_limit: float) -> float:
    """Return credit utilization ratio as a percentage (0 if no credit limit)."""
    if total_limit <= 0:
        return 0.0
    return round((total_balance / total_limit) * 100.0, 2)


def compute_dti_pct(monthly_debt_obligations: float, monthly_income: float) -> float:
    """Return debt-to-income ratio as a percentage."""
    if monthly_income <= 0:
        return 0.0
    return round((monthly_debt_obligations / monthly_income) * 100.0, 2)


def _utilization_label(utilization_pct: float, total_limit: float) -> str:
    if total_limit <= 0:
        return "No credit cards"
    if utilization_pct > 100:
        return "Over limit"
    if utilization_pct > 75:
        return "Very high"
    if utilization_pct > 50:
        return "High"
    if utilization_pct > 30:
        return "Moderate"
    if utilization_pct > 10:
        return "Healthy"
    return "Excellent"


def _compute_metrics_and_accounts(
    profile: FinancialProfile,
) -> tuple[FinancialMetrics, list[AccountBreakdown]]:
    total_cc_limit = sum(float(c.credit_limit) for c in profile.credit_cards)
    total_cc_balance = sum(float(c.outstanding_balance) for c in profile.credit_cards)
    total_cc_min = sum(
        float(c.minimum_payment) for c in profile.credit_cards if float(c.outstanding_balance) > 0
    )

    total_loan_balance = sum(float(loan.outstanding_principal) for loan in profile.loans)
    total_loan_emis = sum(
        float(loan.monthly_emi) for loan in profile.loans if float(loan.outstanding_principal) > 0
    )

    total_debt = total_cc_balance + total_loan_balance
    total_obligations = total_cc_min + total_loan_emis
    utilization_pct = compute_credit_utilization_pct(total_cc_balance, total_cc_limit)
    dti_pct = compute_dti_pct(total_obligations, float(profile.monthly_income))

    annual_income = float(profile.monthly_income) * 12.0
    debt_to_annual_income_pct = round((total_debt / annual_income) * 100.0, 2) if annual_income > 0 else 0.0
    months_of_income = round(total_debt / float(profile.monthly_income), 2) if profile.monthly_income > 0 else 0.0

    monthly_income = float(profile.monthly_income)
    essential_expenses = float(profile.monthly_essential_expenses)
    repayment_budget = float(profile.monthly_repayment_budget)
    surplus_before_debt = monthly_income - essential_expenses
    available_extra = max(0.0, repayment_budget - total_obligations)
    remaining_after_budget = surplus_before_debt - repayment_budget
    budget_covers_minimums = repayment_budget + 1e-6 >= total_obligations
    budget_shortfall = max(0.0, total_obligations - repayment_budget)

    accounts: list[AccountBreakdown] = []
    weighted_apr_numerator = 0.0
    monthly_interest_total = 0.0
    highest_apr = 0.0
    active_count = 0

    for card in profile.credit_cards:
        bal = float(card.outstanding_balance)
        limit = float(card.credit_limit)
        apr = float(card.annual_interest_rate)
        monthly_int = round(bal * (apr / 100.0 / 12.0), 2)
        if bal > 0:
            active_count += 1
            weighted_apr_numerator += bal * apr
            monthly_interest_total += bal * (apr / 100.0 / 12.0)
            highest_apr = max(highest_apr, apr)
        accounts.append(
            AccountBreakdown(
                account_id=f"card-{card.id}",
                name=card.name,
                account_type="credit_card",
                balance=round(bal, 2),
                share_of_debt_pct=round((bal / total_debt) * 100.0, 2) if total_debt > 0 else 0.0,
                annual_interest_rate=round(apr, 2),
                monthly_obligation=round(float(card.minimum_payment) if bal > 0 else 0.0, 2),
                estimated_monthly_interest=monthly_int,
                credit_limit=round(limit, 2),
                utilization_pct=round((bal / limit) * 100.0, 2) if limit > 0 else 0.0,
            )
        )

    for loan in profile.loans:
        bal = float(loan.outstanding_principal)
        apr = float(loan.annual_interest_rate)
        monthly_int = round(bal * (apr / 100.0 / 12.0), 2)
        if bal > 0:
            active_count += 1
            weighted_apr_numerator += bal * apr
            monthly_interest_total += bal * (apr / 100.0 / 12.0)
            highest_apr = max(highest_apr, apr)
        accounts.append(
            AccountBreakdown(
                account_id=f"loan-{loan.id}",
                name=loan.name,
                account_type="loan",
                balance=round(bal, 2),
                share_of_debt_pct=round((bal / total_debt) * 100.0, 2) if total_debt > 0 else 0.0,
                annual_interest_rate=round(apr, 2),
                monthly_obligation=round(float(loan.monthly_emi) if bal > 0 else 0.0, 2),
                estimated_monthly_interest=monthly_int,
                remaining_tenure_months=int(loan.remaining_tenure_months),
            )
        )

    weighted_apr = round(weighted_apr_numerator / total_debt, 2) if total_debt > 0 else 0.0
    score_note = (
        "User-provided illustrative value (not calculated, predicted, or verified by FinSight)."
        if profile.credit_score is not None
        else "Optional field not provided. FinSight does not generate synthetic credit scores."
    )

    metrics = FinancialMetrics(
        credit_score=profile.credit_score,
        credit_score_note=score_note,
        total_credit_limit=round(total_cc_limit, 2),
        total_credit_card_balance=round(total_cc_balance, 2),
        credit_utilization_pct=utilization_pct,
        credit_utilization_status=_utilization_label(utilization_pct, total_cc_limit),
        total_loan_balance=round(total_loan_balance, 2),
        total_outstanding_debt=round(total_debt, 2),
        total_card_min_payments=round(total_cc_min, 2),
        total_loan_emis=round(total_loan_emis, 2),
        total_monthly_obligations=round(total_obligations, 2),
        debt_to_income_pct=dti_pct,
        debt_to_annual_income_pct=debt_to_annual_income_pct,
        months_of_income_in_debt=months_of_income,
        monthly_income=round(monthly_income, 2),
        monthly_essential_expenses=round(essential_expenses, 2),
        monthly_repayment_budget=round(repayment_budget, 2),
        monthly_surplus_before_debt=round(surplus_before_debt, 2),
        available_extra_repayment=round(available_extra, 2),
        remaining_after_budget=round(remaining_after_budget, 2),
        estimated_monthly_interest=round(monthly_interest_total, 2),
        weighted_average_apr=weighted_apr,
        highest_apr=round(highest_apr, 2),
        delayed_payments_12m=int(profile.delayed_payments_12m),
        recent_enquiries=int(profile.recent_enquiries),
        active_account_count=active_count,
        budget_covers_minimums=budget_covers_minimums,
        budget_shortfall=round(budget_shortfall, 2),
    )
    return metrics, accounts


def _build_risk_factors(
    metrics: FinancialMetrics, accounts: list[AccountBreakdown]
) -> list[RiskFactor]:
    factors: list[RiskFactor] = []

    # 1. Credit Utilization
    util = metrics.credit_utilization_pct
    if metrics.total_credit_limit <= 0:
        util_sev: SeverityLevel = "low"
        util_expl = (
            "No active credit card limits were reported, so revolving credit utilization is not "
            "currently contributing to risk."
        )
        util_action = "If you open a credit card later, aim to keep reported balances below 30% of the limit."
        util_val = "N/A"
    elif util > 75:
        target_paydown = max(0.0, metrics.total_credit_card_balance - 0.30 * metrics.total_credit_limit)
        util_sev = "critical"
        util_expl = (
            f"You are using {util:.1f}% of your total credit card limit "
            f"({format_inr(metrics.total_credit_card_balance)} of {format_inr(metrics.total_credit_limit)}). "
            "Very high revolving utilization signals stretched short-term liquidity and is commonly "
            "viewed negatively by lenders."
        )
        util_action = (
            f"Prioritize paying down roughly {format_inr(target_paydown)} in card balances to bring "
            "utilization down to the commonly cited 30% threshold."
        )
        util_val = f"{util:.1f}%"
    elif util > 50:
        target_paydown = max(0.0, metrics.total_credit_card_balance - 0.30 * metrics.total_credit_limit)
        util_sev = "high"
        util_expl = (
            f"Credit utilization is {util:.1f}% "
            f"({format_inr(metrics.total_credit_card_balance)} of {format_inr(metrics.total_credit_limit)}), "
            "well above the 30% benchmark commonly associated with lower revolving-credit risk."
        )
        util_action = (
            f"Direct extra repayments toward your credit card balance. Reducing it by about "
            f"{format_inr(target_paydown)} would lower utilization to 30%."
        )
        util_val = f"{util:.1f}%"
    elif util > 30:
        target_paydown = max(0.0, metrics.total_credit_card_balance - 0.30 * metrics.total_credit_limit)
        util_sev = "moderate"
        util_expl = (
            f"Credit utilization is {util:.1f}%, slightly above the 30% guideline. While manageable, "
            "bringing balances lower gives you more cushion against unexpected expenses."
        )
        util_action = (
            f"Pay down about {format_inr(target_paydown)} to move under 30% utilization, or make a "
            "mid-cycle payment before your statement closes."
        )
        util_val = f"{util:.1f}%"
    else:
        util_sev = "low"
        util_expl = (
            f"Credit utilization is {util:.1f}% "
            f"({format_inr(metrics.total_credit_card_balance)} of {format_inr(metrics.total_credit_limit)}), "
            "which is within the commonly recommended 30% range."
        )
        util_action = "Continue paying statement balances in full where possible to keep utilization low."
        util_val = f"{util:.1f}%"

    factors.append(
        RiskFactor(
            id="credit_utilization",
            name="Credit Utilization",
            category="Revolving Credit",
            severity=util_sev,
            priority=0,
            metric_label="Utilization Ratio",
            metric_value=util_val,
            explanation=util_expl,
            recommended_action=util_action,
            rule_basis="Rule thresholds: <=30% Low, 30–50% Moderate, 50–75% High, >75% Critical.",
        )
    )

    # 2. Payment History
    delays = metrics.delayed_payments_12m
    if delays >= 3:
        pay_sev: SeverityLevel = "critical"
        pay_expl = (
            f"{delays} delayed payments were reported in the last 12 months. Repeated late payments "
            "are typically one of the strongest warning signs in credit reviews and trigger late fees "
            "plus compounding interest."
        )
        pay_action = (
            "Set up autopay for at least minimum amounts due immediately and build a calendar reminder "
            "5 days before every due date."
        )
    elif delays >= 1:
        pay_sev = "high"
        pay_expl = (
            f"{delays} delayed {'payments were' if delays != 1 else 'payment was'} reported in the last 12 months. "
            "Even one or two recent delays can indicate cash-flow timing friction and weigh on future "
            "creditworthiness evaluations."
        )
        pay_action = (
            "Enable autopay/NACH mandates for all minimum payments and EMIs, keep a small due-date buffer "
            "in your primary bank account, and check reports for any billing errors."
        )
    else:
        pay_sev = "low"
        pay_expl = (
            "No delayed payments were reported in the last 12 months. Consistent on-time repayment is "
            "a foundational habit for healthy credit management."
        )
        pay_action = "Maintain automated payments and review monthly statements for billing accuracy."

    factors.append(
        RiskFactor(
            id="payment_history",
            name="Payment History",
            category="Repayment Consistency",
            severity=pay_sev,
            priority=0,
            metric_label="Delayed Payments (12m)",
            metric_value=f"{delays}",
            explanation=pay_expl,
            recommended_action=pay_action,
            rule_basis="Rule thresholds: 0 Low, 1–2 High, 3+ Critical (last 12 months).",
        )
    )

    # 3. Debt-to-Income Ratio (DTI)
    dti = metrics.debt_to_income_pct
    if dti > 50:
        dti_sev: SeverityLevel = "critical"
        dti_expl = (
            f"Minimum monthly debt obligations ({format_inr(metrics.total_monthly_obligations)}) absorb "
            f"{dti:.1f}% of your gross monthly income ({format_inr(metrics.monthly_income)}), leaving "
            "very limited margin for living expenses or shocks."
        )
        dti_action = (
            "Avoid adding any new debt, prioritize clearing revolving high-interest balances, and "
            "evaluate restructuring or expense trimming if cash flow is strained."
        )
    elif dti > 36:
        dti_sev = "high"
        dti_expl = (
            f"Your required monthly debt obligations take {dti:.1f}% of gross monthly income "
            f"({format_inr(metrics.total_monthly_obligations)} / {format_inr(metrics.monthly_income)}). "
            "Above 36%, flexibility for savings and emergencies narrows quickly."
        )
        dti_action = (
            "Freeze new borrowing and channel surplus cash toward clearing one monthly EMI or "
            "high-cost card balance to lower recurring obligations."
        )
    elif dti > 20:
        dti_sev = "moderate"
        dti_expl = (
            f"Required monthly debt payments consume {dti:.1f}% of gross income "
            f"({format_inr(metrics.total_monthly_obligations)} / {format_inr(metrics.monthly_income)}). "
            "This is manageable, though clearing one account would meaningfully boost monthly cash flow."
        )
        dti_action = (
            "Keep new fixed obligations on hold until total EMIs and card minimums fall below 20% of income."
        )
    else:
        dti_sev = "low"
        dti_expl = (
            f"Your debt-to-income ratio is {dti:.1f}% "
            f"({format_inr(metrics.total_monthly_obligations)} / {format_inr(metrics.monthly_income)}), "
            "indicating healthy room between income and required obligations."
        )
        dti_action = "Preserve this margin by saving surplus cash and avoiding unnecessary installment debt."

    factors.append(
        RiskFactor(
            id="debt_to_income",
            name="Debt-to-Income Ratio",
            category="Cash Flow",
            severity=dti_sev,
            priority=0,
            metric_label="DTI Ratio",
            metric_value=f"{dti:.1f}%",
            explanation=dti_expl,
            recommended_action=dti_action,
            rule_basis="Rule thresholds: <=20% Low, 20–36% Moderate, 36–50% High, >50% Critical.",
        )
    )

    # 4. Debt Burden & Repayment Capacity
    debt_annual_pct = metrics.debt_to_annual_income_pct
    if metrics.total_outstanding_debt <= 0:
        if metrics.monthly_surplus_before_debt <= 0:
            burden_sev: SeverityLevel = "high"
            burden_expl = (
                f"You currently have ₹0 active debt, though essential expenses "
                f"({format_inr(metrics.monthly_essential_expenses)}) equal or exceed monthly income "
                f"({format_inr(metrics.monthly_income)}), leaving no monthly savings buffer."
            )
            burden_action = "Review essential costs or income buffer so unexpected expenses do not force new borrowing."
        else:
            burden_sev = "low"
            burden_expl = (
                f"You currently carry ₹0 active debt balances, with "
                f"{format_inr(metrics.monthly_surplus_before_debt)}/month available after essential expenses."
            )
            burden_action = "Keep building an emergency reserve so future expenses do not require high-APR debt."
    elif metrics.total_outstanding_debt > 0 and not metrics.budget_covers_minimums:
        burden_sev: SeverityLevel = "critical"
        burden_expl = (
            f"Your monthly repayment budget ({format_inr(metrics.monthly_repayment_budget)}) is "
            f"{format_inr(metrics.budget_shortfall)} below combined minimum obligations "
            f"({format_inr(metrics.total_monthly_obligations)}). Without covering minimums, accounts "
            "face missed-payment risk and growing fees."
        )
        burden_action = (
            f"Increase the monthly debt budget by at least {format_inr(metrics.budget_shortfall)} by "
            "trimming non-essential spending or speaking with lenders about revised repayment terms."
        )
    elif metrics.monthly_surplus_before_debt <= 0:
        burden_sev = "critical"
        burden_expl = (
            f"Essential expenses ({format_inr(metrics.monthly_essential_expenses)}) equal or exceed "
            f"monthly income ({format_inr(metrics.monthly_income)}), leaving zero cash surplus for debt repayment."
        )
        burden_action = "Stabilize monthly cash flow immediately through essential-cost review or income support."
    elif metrics.monthly_repayment_budget > metrics.monthly_surplus_before_debt:
        burden_sev = "high"
        burden_expl = (
            f"Your planned repayment budget ({format_inr(metrics.monthly_repayment_budget)}) exceeds "
            f"your income minus essentials ({format_inr(metrics.monthly_surplus_before_debt)}), which "
            "may be unsustainable without dipping into savings."
        )
        burden_action = (
            f"Align your repayment budget within {format_inr(metrics.monthly_surplus_before_debt)} "
            "or reduce essential expenses so payments remain sustainable."
        )
    elif debt_annual_pct > 100:
        burden_sev = "high"
        burden_expl = (
            f"Total outstanding debt ({format_inr(metrics.total_outstanding_debt)}) exceeds one full "
            f"year of gross income ({debt_annual_pct:.1f}% of annual income)."
        )
        burden_action = (
            "Follow a structured payoff plan and direct windfalls (bonuses, refunds) to accelerate "
            "principal reduction."
        )
    elif debt_annual_pct > 40 or (
        metrics.total_outstanding_debt > 0 and metrics.available_extra_repayment <= 0
    ):
        burden_sev = "moderate"
        burden_expl = (
            f"Total debt equals {debt_annual_pct:.1f}% of annual income ({metrics.months_of_income_in_debt:.1f} "
            f"months of gross income) with {format_inr(metrics.available_extra_repayment)}/month extra "
            "capacity above minimum obligations."
        )
        burden_action = (
            "Consider dedicating part of your remaining cash cushion to extra principal payments so "
            "total debt trends steadily downward."
        )
    else:
        burden_sev = "low"
        burden_expl = (
            f"Total debt ({format_inr(metrics.total_outstanding_debt)}) is {debt_annual_pct:.1f}% of "
            f"annual income ({metrics.months_of_income_in_debt:.1f} months), and your budget provides "
            f"{format_inr(metrics.available_extra_repayment)}/month above minimum obligations while keeping "
            f"{format_inr(metrics.remaining_after_budget)}/month cushion."
        )
        burden_action = "Stay consistent with your repayment budget and maintain an emergency cash buffer."

    factors.append(
        RiskFactor(
            id="debt_burden",
            name="Debt Burden & Capacity",
            category="Overall Leverage",
            severity=burden_sev,
            priority=0,
            metric_label="Debt / Annual Income",
            metric_value=f"{debt_annual_pct:.1f}%",
            explanation=burden_expl,
            recommended_action=burden_action,
            rule_basis=(
                "Evaluates debt-to-annual-income ratio plus whether repayment budget covers minimums "
                "and fits inside income minus essential expenses."
            ),
        )
    )

    # 5. Credit Enquiries
    enq = metrics.recent_enquiries
    if enq >= 5:
        enq_sev: SeverityLevel = "high"
        enq_expl = (
            f"{enq} recent credit enquiries indicate frequent credit applications, which lenders may "
            "interpret as elevated credit-seeking behavior."
        )
        enq_action = "Pause new card and loan applications for the next 6–12 months to let recent enquiries age."
    elif enq >= 3:
        enq_sev = "moderate"
        enq_expl = (
            f"{enq} recent credit enquiries were reported. A cluster of applications in a short period "
            "can raise cautious questions during new credit reviews."
        )
        enq_action = "Avoid applying for new credit lines until existing balances and utilization improve."
    elif enq >= 1:
        enq_sev = "low"
        enq_expl = (
            f"{enq} recent credit {'enquiries were' if enq != 1 else 'enquiry was'} "
            "reported — a modest level that generally signals normal borrowing activity."
        )
        enq_action = "Continue spacing out credit applications and apply only when genuinely needed."
    else:
        enq_sev = "low"
        enq_expl = "No recent credit enquiries were reported, avoiding any application-velocity risk indicator."
        enq_action = "Keep new applications selective and purposeful."

    factors.append(
        RiskFactor(
            id="credit_enquiries",
            name="Recent Credit Enquiries",
            category="Credit Activity",
            severity=enq_sev,
            priority=0,
            metric_label="Recent Enquiries",
            metric_value=f"{enq}",
            explanation=enq_expl,
            recommended_action=enq_action,
            rule_basis="Rule thresholds: 0–2 Low, 3–4 Moderate, 5+ High.",
        )
    )

    # 6. Interest Burden
    active_accounts = [a for a in accounts if a.balance > 0]
    highest_account = max(active_accounts, key=lambda a: a.annual_interest_rate, default=None)
    if highest_account is None:
        int_sev: SeverityLevel = "low"
        int_expl = "You currently have no active interest-bearing debt balances."
        int_action = "Stay debt-free or avoid carrying revolving balances."
        int_val = "0.0%"
    elif highest_account.annual_interest_rate >= 30:
        int_sev = "critical"
        int_expl = (
            f"{highest_account.name} carries a very high {highest_account.annual_interest_rate:.1f}% "
            f"annual interest rate on {format_inr(highest_account.balance)}, costing roughly "
            f"{format_inr(highest_account.estimated_monthly_interest)} in monthly interest alone. "
            f"Across all debts, estimated monthly interest is {format_inr(metrics.estimated_monthly_interest)}."
        )
        int_action = (
            f"Direct every extra rupee toward {highest_account.name} first (avalanche priority) and "
            "avoid adding new spending to revolving high-APR balances."
        )
        int_val = f"{highest_account.annual_interest_rate:.1f}% max APR"
    elif highest_account.annual_interest_rate >= 18 or metrics.weighted_average_apr >= 18:
        int_sev = "high"
        int_expl = (
            f"Your highest active interest rate is {highest_account.annual_interest_rate:.1f}% "
            f"({highest_account.name}), with a weighted average APR of {metrics.weighted_average_apr:.1f}% "
            f"and ~{format_inr(metrics.estimated_monthly_interest)}/month in interest."
        )
        int_action = (
            f"Target extra payments toward {highest_account.name} and compare whether a lower-rate "
            "balance transfer or consolidation makes sense (without adding fees)."
        )
        int_val = f"{highest_account.annual_interest_rate:.1f}% max APR"
    elif highest_account.annual_interest_rate >= 13 or metrics.weighted_average_apr >= 13:
        int_sev = "moderate"
        int_expl = (
            f"Your highest APR is {highest_account.annual_interest_rate:.1f}% ({highest_account.name}) "
            f"and your weighted average APR is {metrics.weighted_average_apr:.1f}%, costing roughly "
            f"{format_inr(metrics.estimated_monthly_interest)}/month."
        )
        int_action = "Direct surplus repayments toward your highest-APR balance to trim cumulative interest."
        int_val = f"{metrics.weighted_average_apr:.1f}% avg APR"
    else:
        int_sev = "low"
        int_expl = (
            f"Your weighted average APR is {metrics.weighted_average_apr:.1f}% (max "
            f"{highest_account.annual_interest_rate:.1f}%), indicating comparatively low borrowing costs "
            f"(~{format_inr(metrics.estimated_monthly_interest)}/month)."
        )
        int_action = "Continue paying scheduled EMIs on time and apply spare cash where it adds the most security."
        int_val = f"{metrics.weighted_average_apr:.1f}% avg APR"

    factors.append(
        RiskFactor(
            id="interest_burden",
            name="Interest Rate Burden",
            category="Cost of Debt",
            severity=int_sev,
            priority=0,
            metric_label="Interest Profile",
            metric_value=int_val,
            explanation=int_expl,
            recommended_action=int_action,
            rule_basis="Rule thresholds on highest/weighted APR: <13% Low, 13–18% Moderate, 18–30% High, >=30% Critical.",
        )
    )

    factors.sort(key=lambda f: _SEVERITY_RANK[f.severity])
    for idx, factor in enumerate(factors, start=1):
        factor.priority = idx

    return factors


def analyze_profile(profile: FinancialProfile) -> CreditHealthAnalysis:
    """Run the full transparent rule-based credit health diagnostic on a profile."""
    metrics, accounts = _compute_metrics_and_accounts(profile)
    risk_factors = _build_risk_factors(metrics, accounts)

    severity_counts = {"critical": 0, "high": 0, "moderate": 0, "low": 0}
    for factor in risk_factors:
        severity_counts[factor.severity] += 1

    high_or_crit_names = [
        f.name.lower() for f in risk_factors if f.severity in ("critical", "high")
    ]
    if severity_counts["critical"] >= 1 or severity_counts["high"] >= 2:
        posture = "Needs Immediate Attention"
        focus_list = ", ".join(high_or_crit_names[:3]) if high_or_crit_names else "flagged indicators"
        summary = (
            f"{severity_counts['critical']} critical and {severity_counts['high']} high-severity "
            f"indicators were flagged by FinSight's transparent rule engine. Addressing {focus_list} "
            "should take top priority."
        )
    elif severity_counts["high"] == 1:
        posture = "Elevated Risk"
        summary = (
            "One high-severity risk indicator needs focused action alongside ongoing monitoring "
            f"of {severity_counts['moderate']} moderate watchpoint(s)."
        )
    elif severity_counts["moderate"] >= 2:
        posture = "Moderate Watchlist"
        summary = (
            f"No critical or high flags, though {severity_counts['moderate']} moderate indicators "
            "suggest room to tighten utilization, borrowing costs, or monthly cash flow."
        )
    elif severity_counts["moderate"] == 1:
        posture = "Balanced — Minor Watchpoint"
        summary = "Your profile looks mostly steady with one moderate area worth improving."
    else:
        posture = "Healthy Financial Indicators"
        summary = "All rule-based credit health indicators are currently in the low-risk range."

    return CreditHealthAnalysis(
        profile_id=profile.id,
        profile_name=profile.name,
        is_demo=profile.is_demo,
        overall_posture=posture,
        posture_summary=summary,
        severity_counts=severity_counts,
        metrics=metrics,
        account_breakdown=accounts,
        risk_factors=risk_factors,
        disclaimer=FINANCIAL_DISCLAIMER,
    )
