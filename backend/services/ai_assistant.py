"""FinSight AI Assistant with optional LLM integration and deterministic fallback."""

from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.request

from ..models import FinancialProfile
from ..schemas import (
    CreditHealthAnalysis,
    OptimizationComparison,
    RecommendationsResponse,
    StrategyType,
)
from .credit_analyzer import analyze_profile
from .formatting import FINANCIAL_DISCLAIMER, format_inr
from .recommendation_engine import generate_recommendations
from .repayment_engine import compare_strategies, profile_to_debts, run_repayment_strategy

SUGGESTED_QUESTIONS = [
    "Why does my profile have risk factors right now?",
    "Compare Debt Snowball vs Debt Avalanche for me",
    "Which debt should I prioritize first?",
    "Why does credit utilization matter and how much should I pay down?",
    "What happens if I add ₹3,000 more per month?",
    "How healthy is my DTI ratio and monthly cash flow?",
]


def get_llm_status() -> tuple[str, str]:
    """Detect whether an optional LLM API key is configured in environment variables."""
    if os.getenv("OPENAI_API_KEY", "").strip():
        model = os.getenv("LLM_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini"
        return "llm", f"LLM Connected ({model})"
    if os.getenv("GEMINI_API_KEY", "").strip():
        model = os.getenv("GEMINI_MODEL", "gemini-2.0-flash").strip() or "gemini-2.0-flash"
        return "llm", f"Gemini Connected ({model})"
    return "deterministic", "Rule-Based Financial Engine (Offline Fallback)"


def _build_context_summary(
    analysis: CreditHealthAnalysis,
    comparison: OptimizationComparison,
    recs: RecommendationsResponse,
) -> str:
    m = analysis.metrics
    aval_by_id = {a.account_id: a for a in comparison.avalanche.accounts}
    snow_by_id = {a.account_id: a for a in comparison.snowball.accounts}

    lines = [
        f"Profile: {analysis.profile_name} ({'Synthetic Demo Data' if analysis.is_demo else 'User-Entered Data'})",
        f"Monthly income: {format_inr(m.monthly_income)}, Essential expenses: {format_inr(m.monthly_essential_expenses)}, "
        f"Surplus before debt: {format_inr(m.monthly_surplus_before_debt)}, Monthly repayment budget: {format_inr(m.monthly_repayment_budget)}, "
        f"Remaining cushion after budget: {format_inr(m.remaining_after_budget)}",
        f"Total outstanding debt: {format_inr(m.total_outstanding_debt)}, Total monthly minimums/EMIs: {format_inr(m.total_monthly_obligations)}, "
        f"DTI: {m.debt_to_income_pct:.1f}%, Budget covers minimums: {m.budget_covers_minimums} "
        f"(extra above minimums: {format_inr(m.available_extra_repayment)}/mo, shortfall: {format_inr(m.budget_shortfall)}/mo)",
        f"Weighted average APR: {m.weighted_average_apr:.1f}%, Highest APR: {m.highest_apr:.1f}%, Est. monthly interest: {format_inr(m.estimated_monthly_interest)}",
        f"Credit utilization: {m.credit_utilization_pct:.1f}% ({format_inr(m.total_credit_card_balance)} / {format_inr(m.total_credit_limit)})",
        f"Delayed payments (12m): {m.delayed_payments_12m}, Recent enquiries: {m.recent_enquiries}",
        f"User-provided credit score (illustrative only, NOT computed by FinSight): {m.credit_score if m.credit_score is not None else 'Not provided'}",
        f"Overall diagnostic posture (rule-based, NOT a bureau score): {analysis.overall_posture}",
        "Accounts:",
    ]
    for a in analysis.account_breakdown:
        aval_acct = aval_by_id.get(a.account_id)
        snow_acct = snow_by_id.get(a.account_id)
        payoff_info = ""
        if aval_acct and aval_acct.payoff_month is not None:
            payoff_info += f", Avalanche payoff month {aval_acct.payoff_month} ({aval_acct.payoff_date})"
        if snow_acct and snow_acct.payoff_month is not None:
            payoff_info += f", Snowball payoff month {snow_acct.payoff_month} ({snow_acct.payoff_date})"
        lines.append(
            f"- {a.name} ({a.account_type}): balance {format_inr(a.balance)}, APR {a.annual_interest_rate:.1f}%, "
            f"min/EMI {format_inr(a.monthly_obligation)}, est monthly interest {format_inr(a.estimated_monthly_interest)}{payoff_info}"
        )

    lines.append("Diagnostic Risk Factors:")
    for r in analysis.risk_factors:
        lines.append(
            f"- P{r.priority} [{r.severity.upper()}] {r.name} ({r.metric_value}): {r.explanation} | Action: {r.recommended_action}"
        )

    lines.append("Repayment Strategy Comparison:")
    if comparison.snowball.feasible:
        lines.append(
            f"- Snowball: feasible=True, months={comparison.snowball.months_to_debt_free} ({comparison.snowball.debt_free_date}), "
            f"interest={format_inr(comparison.snowball.total_interest_paid, 2)}, total_repaid={format_inr(comparison.snowball.total_amount_repaid, 2)}, "
            f"order={' -> '.join(comparison.snowball.repayment_order)}"
        )
    else:
        lines.append(
            f"- Snowball: feasible=False, reason={comparison.snowball.infeasibility_reason}"
        )

    if comparison.avalanche.feasible:
        lines.append(
            f"- Avalanche: feasible=True, months={comparison.avalanche.months_to_debt_free} ({comparison.avalanche.debt_free_date}), "
            f"interest={format_inr(comparison.avalanche.total_interest_paid, 2)}, total_repaid={format_inr(comparison.avalanche.total_amount_repaid, 2)}, "
            f"order={' -> '.join(comparison.avalanche.repayment_order)}"
        )
    else:
        lines.append(
            f"- Avalanche: feasible=False, reason={comparison.avalanche.infeasibility_reason}"
        )

    lines.append(
        f"- Comparison summary: {comparison.comparison_summary} | Avalanche interest savings: {format_inr(comparison.interest_savings_with_avalanche, 2)}"
    )

    lines.append("Prioritized Recommendations:")
    for item in recs.recommendations:
        lines.append(
            f"- #{item.priority} [{item.priority_label}] {item.title}: {item.identified_issue} -> {item.recommended_action} ({item.expected_benefit})"
        )
    return "\n".join(lines)


def _call_openai_compatible(question: str, context: str) -> str | None:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        return None
    base_url = os.getenv("LLM_API_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    model = os.getenv("LLM_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini"

    system_prompt = (
        "You are FinSight, an educational financial health assistant. Use ONLY the verified numbers "
        "in the user profile context below and never contradict the calculated metrics or repayment outcomes. "
        "Never invent credit scores, bureau formulas, or debt-free dates when a plan is infeasible, "
        "and never promise or guarantee credit-score increases. "
        "Clearly note that suggestions are educational and not regulated financial advice. "
        "Format amounts in INR (₹) and stay concise, accurate, and structured."
    )
    payload = {
        "model": model,
        "temperature": 0.2,
        "max_tokens": 550,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"PROFILE CONTEXT:\n{context}\n\nUSER QUESTION:\n{question}"},
        ],
    }
    req = urllib.request.Request(
        f"{base_url}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            text = data["choices"][0]["message"]["content"].strip()
            return text or None
    except (urllib.error.URLError, KeyError, IndexError, TimeoutError, json.JSONDecodeError, ValueError):
        return None


def _call_gemini(question: str, context: str) -> str | None:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None
    model = os.getenv("GEMINI_MODEL", "gemini-2.0-flash").strip() or "gemini-2.0-flash"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    prompt = (
        "You are FinSight, an educational financial health assistant. Rely strictly on the verified "
        "profile numbers below and never contradict them. Do not fabricate credit scores, bureau data, "
        "or debt-free dates when a plan is infeasible, and never promise credit-score increases. "
        "Keep the tone calm, practical, and concise. Use INR (₹). Remind the user that this is "
        "educational information, not guaranteed financial advice.\n\n"
        f"PROFILE CONTEXT:\n{context}\n\nUSER QUESTION:\n{question}"
    )
    payload = {"contents": [{"parts": [{"text": prompt}]}]}
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
            return text or None
    except (urllib.error.URLError, KeyError, IndexError, TimeoutError, json.JSONDecodeError, ValueError):
        return None


def _extract_extra_amount(question: str) -> float | None:
    """Extract a rupee amount mentioned in a user's extra-payment question."""
    matches = re.findall(r"(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)", question, flags=re.IGNORECASE)
    if not matches:
        matches = re.findall(r"\b(\d{1,2}(?:,\d{2,3})+|\d{3,7})\b", question)
    if not matches:
        return None
    try:
        val = float(matches[0].replace(",", ""))
        return val if 100 <= val <= 10_000_000 else None
    except ValueError:
        return None


def _deterministic_answer(
    question: str,
    profile: FinancialProfile,
    analysis: CreditHealthAnalysis,
    comparison: OptimizationComparison,
    recs: RecommendationsResponse,
) -> str:
    q = question.lower()
    m = analysis.metrics
    active_accounts = [a for a in analysis.account_breakdown if a.balance > 0]
    highest_apr_acct = max(active_accounts, key=lambda a: a.annual_interest_rate, default=None)
    smallest_acct = min(active_accounts, key=lambda a: a.balance, default=None)

    # 1. Extra repayment / lump-sum what-if simulation
    if any(
        kw in q
        for kw in ["extra", "add ", "more per month", "lump sum", "lump-sum", "additional", "boost"]
    ):
        if not active_accounts:
            return (
                f"You currently have **₹0** in active debt balances for **{analysis.profile_name}**, "
                "so extra debt repayments are not needed. Consider directing surplus cash toward an "
                "emergency reserve."
            )

        extra = _extract_extra_amount(question) or 3000.0
        debts = profile_to_debts(profile)
        chosen_strategy: StrategyType = "snowball" if "snowball" in q else "avalanche"
        strategy_name = "Debt Snowball" if chosen_strategy == "snowball" else "Debt Avalanche"
        base = comparison.snowball if chosen_strategy == "snowball" else comparison.avalanche

        is_lump = "lump" in q or "one-time" in q or "one time" in q or "bonus" in q
        if is_lump:
            sim = run_repayment_strategy(
                debts,
                monthly_budget=m.monthly_repayment_budget,
                strategy=chosen_strategy,
                lump_sum=extra,
                include_full_schedule=False,
            )
            if base.feasible and sim.feasible:
                saved_int = max(0.0, base.total_interest_paid - sim.total_interest_paid)
                saved_mo = (base.months_to_debt_free or 0) - (sim.months_to_debt_free or 0)
                return (
                    f"Using your live profile in the **{strategy_name}** engine, applying a one-time "
                    f"**{format_inr(extra)}** lump-sum payment upfront reduces estimated total interest from "
                    f"**{format_inr(base.total_interest_paid, 2)}** to **{format_inr(sim.total_interest_paid, 2)}** "
                    f"— saving **{format_inr(saved_int, 2)}**.\n\n"
                    f"- Baseline timeline: **{base.months_to_debt_free} months** ({base.debt_free_date})\n"
                    f"- With {format_inr(extra)} lump sum: **{sim.months_to_debt_free} months** ({sim.debt_free_date})"
                    + (f" (**{saved_mo} month{'s' if saved_mo != 1 else ''} faster**)" if saved_mo > 0 else "")
                    + "\n\n_Educational projection based on current inputs; verify on the What-If Simulator page._"
                )
            if not base.feasible and sim.feasible:
                return (
                    f"Your baseline budget ({format_inr(m.monthly_repayment_budget)}/mo) was infeasible "
                    f"({base.infeasibility_reason}), **but** applying a **{format_inr(extra)}** upfront lump sum "
                    f"makes **{strategy_name}** feasible — reaching debt-free in **{sim.months_to_debt_free} months** "
                    f"({sim.debt_free_date}) with **{format_inr(sim.total_interest_paid, 2)}** total interest."
                )
            return (
                f"Even with a **{format_inr(extra)}** lump-sum payment under **{strategy_name}**, "
                f"the monthly plan remains infeasible: {sim.infeasibility_reason}"
            )

        new_budget = m.monthly_repayment_budget + extra
        sim = run_repayment_strategy(
            debts,
            monthly_budget=new_budget,
            strategy=chosen_strategy,
            include_full_schedule=False,
        )
        surplus_note = (
            f"Note: **{format_inr(new_budget)}/mo** exceeds your income-minus-essentials surplus "
            f"({format_inr(m.monthly_surplus_before_debt)}/mo) by "
            f"{format_inr(new_budget - m.monthly_surplus_before_debt)}, so verify affordability before committing."
            if new_budget > m.monthly_surplus_before_debt
            else f"Your remaining monthly cushion after essentials and debt payments would be "
            f"**{format_inr(m.monthly_surplus_before_debt - new_budget)}/mo**."
        )

        if base.feasible and sim.feasible:
            saved_int = max(0.0, base.total_interest_paid - sim.total_interest_paid)
            saved_mo = (base.months_to_debt_free or 0) - (sim.months_to_debt_free or 0)
            return (
                f"Adding **{format_inr(extra)}/month** (raising your **{strategy_name}** budget from "
                f"{format_inr(m.monthly_repayment_budget)} to **{format_inr(new_budget)}**) "
                f"cuts estimated interest from **{format_inr(base.total_interest_paid, 2)}** to "
                f"**{format_inr(sim.total_interest_paid, 2)}** — saving **{format_inr(saved_int, 2)}**.\n\n"
                f"- Baseline timeline: **{base.months_to_debt_free} months** ({base.debt_free_date})\n"
                f"- Simulated timeline: **{sim.months_to_debt_free} months** ({sim.debt_free_date})"
                + (f" (**{saved_mo} month{'s' if saved_mo != 1 else ''} faster**)" if saved_mo > 0 else "")
                + f"\n\n{surplus_note}"
            )
        if not base.feasible and sim.feasible:
            return (
                f"Your baseline budget ({format_inr(m.monthly_repayment_budget)}/mo) was infeasible because "
                f"{base.infeasibility_reason}\n\n"
                f"Adding **{format_inr(extra)}/month** (raising the **{strategy_name}** budget to "
                f"**{format_inr(new_budget)}/mo**) makes repayment feasible: debt-free in "
                f"**{sim.months_to_debt_free} months** ({sim.debt_free_date}) with "
                f"**{format_inr(sim.total_interest_paid, 2)}** in total interest.\n\n{surplus_note}"
            )
        return (
            f"Even after adding **{format_inr(extra)}/month** (budget **{format_inr(new_budget)}/mo**), "
            f"the plan remains infeasible: {sim.infeasibility_reason}"
        )

    # 2. Snowball vs Avalanche comparison
    if any(kw in q for kw in ["snowball", "avalanche", "compare", "difference between", "vs"]):
        if not active_accounts:
            return (
                f"**{analysis.profile_name}** currently has **₹0** in active debt, so neither Snowball "
                "nor Avalanche repayment schedules are required."
            )
        if not comparison.snowball.feasible or not comparison.avalanche.feasible:
            return (
                "Before comparing Snowball and Avalanche timelines, your monthly repayment budget "
                f"({format_inr(comparison.monthly_budget_used)}/mo) needs adjustment: "
                f"{comparison.comparison_summary}"
            )
        return (
            f"Here is the live month-by-month comparison for **{analysis.profile_name}** at "
            f"**{format_inr(comparison.monthly_budget_used)}/month**:\n\n"
            f"- **Debt Avalanche** (highest APR first): {' → '.join(comparison.avalanche.repayment_order)}\n"
            f"  Timeline: **{comparison.avalanche.months_to_debt_free} months** ({comparison.avalanche.debt_free_date}) | "
            f"Interest: **{format_inr(comparison.avalanche.total_interest_paid, 2)}** | "
            f"Total repaid: **{format_inr(comparison.avalanche.total_amount_repaid, 2)}**\n"
            f"- **Debt Snowball** (smallest balance first): {' → '.join(comparison.snowball.repayment_order)}\n"
            f"  Timeline: **{comparison.snowball.months_to_debt_free} months** ({comparison.snowball.debt_free_date}) | "
            f"Interest: **{format_inr(comparison.snowball.total_interest_paid, 2)}** | "
            f"Total repaid: **{format_inr(comparison.snowball.total_amount_repaid, 2)}**\n\n"
            f"**Bottom line:** {comparison.comparison_summary}\n\n"
            "Avalanche mathematically minimizes total interest cost, while Snowball targets the smallest "
            "balance first for an earlier closed account."
        )

    # 3. Which debt to prioritize first
    if any(kw in q for kw in ["priorit", "first", "pay off first", "which debt", "target", "focus"]):
        if not active_accounts:
            return "You currently have no active debt balances to prioritize."

        if not m.budget_covers_minimums:
            lines = [
                f"Your current repayment budget (**{format_inr(m.monthly_repayment_budget)}/mo**) is "
                f"**{format_inr(m.budget_shortfall)}/mo** below combined required minimums "
                f"(**{format_inr(m.total_monthly_obligations)}/mo**). First, close that minimum-payment gap "
                "so no account accrues late penalties. Once minimums are covered, prioritize:"
            ]
        else:
            lines = [
                f"With **{format_inr(m.available_extra_repayment)}/month** available above required minimums "
                f"({format_inr(m.total_monthly_obligations)}/mo), keep paying minimums on every account first, "
                "then direct extra cash to a single target:"
            ]

        aval_by_id = {a.account_id: a for a in comparison.avalanche.accounts}
        snow_by_id = {a.account_id: a for a in comparison.snowball.accounts}

        if highest_apr_acct:
            aval_info = aval_by_id.get(highest_apr_acct.account_id)
            eta = (
                f" — projected clear in **{aval_info.payoff_month} months** ({aval_info.payoff_date})"
                if comparison.avalanche.feasible and aval_info and aval_info.payoff_month is not None
                else ""
            )
            lines.append(
                f"- **Interest-saving priority (Avalanche):** **{highest_apr_acct.name}** "
                f"({format_inr(highest_apr_acct.balance)} at **{highest_apr_acct.annual_interest_rate:.1f}% APR**, "
                f"~{format_inr(highest_apr_acct.estimated_monthly_interest)}/month in interest{eta})."
            )
        if smallest_acct and (not highest_apr_acct or smallest_acct.account_id != highest_apr_acct.account_id):
            snow_info = snow_by_id.get(smallest_acct.account_id)
            eta = (
                f" — projected clear in **{snow_info.payoff_month} months** ({snow_info.payoff_date})"
                if comparison.snowball.feasible and snow_info and snow_info.payoff_month is not None
                else ""
            )
            lines.append(
                f"- **Quick-win priority (Snowball):** **{smallest_acct.name}** "
                f"({format_inr(smallest_acct.balance)} at {smallest_acct.annual_interest_rate:.1f}% APR{eta})."
            )
        elif smallest_acct:
            lines.append(
                f"- Conveniently, **{smallest_acct.name}** is both your smallest balance and highest APR, "
                "so Snowball and Avalanche agree on your first target."
            )

        if comparison.avalanche.feasible and comparison.interest_savings_with_avalanche > 1:
            lines.append(
                f"\nAcross the full payoff schedule, Debt Avalanche saves "
                f"**{format_inr(comparison.interest_savings_with_avalanche, 2)}** in total interest compared with Snowball."
            )
        return "\n".join(lines)

    # 4. Credit utilization
    if any(kw in q for kw in ["utiliz", "credit card limit", "30%", "revolving"]):
        if m.total_credit_limit <= 0:
            return (
                "Credit utilization is total credit card balance divided by total credit limits. "
                "No credit cards are currently in your profile, so utilization is not flagged."
            )
        to_30 = max(0.0, m.total_credit_card_balance - 0.30 * m.total_credit_limit)
        to_10 = max(0.0, m.total_credit_card_balance - 0.10 * m.total_credit_limit)
        return (
            f"Your current credit utilization is **{m.credit_utilization_pct:.1f}%** "
            f"({format_inr(m.total_credit_card_balance)} of {format_inr(m.total_credit_limit)}).\n\n"
            "**Why it matters:**\n"
            "- High utilization signals heavy reliance on revolving credit and typically leaves less "
            "buffer for unexpected expenses.\n"
            "- Revolving card interest rates are usually steep (your highest active APR is "
            f"**{m.highest_apr:.1f}%**).\n\n"
            "**Concrete benchmarks for your profile:**\n"
            f"- To reach **30% utilization**: reduce card balance by **{format_inr(to_30)}** "
            f"(down to {format_inr(0.30 * m.total_credit_limit)}).\n"
            f"- To reach **10% utilization**: reduce card balance by **{format_inr(to_10)}** "
            f"(down to {format_inr(0.10 * m.total_credit_limit)}).\n\n"
            "_Note: Keeping utilization lower is a sound financial habit, though FinSight cannot "
            "guarantee specific credit-score increases._"
        )

    # 5. DTI, monthly budget, and cash-flow affordability
    if any(
        kw in q
        for kw in ["dti", "debt-to-income", "debt to income", "cash flow", "budget", "surplus", "afford", "shortfall"]
    ):
        capacity_line = (
            f"- **Extra repayment above minimums:** **{format_inr(m.available_extra_repayment)}/mo** "
            f"(your budget of {format_inr(m.monthly_repayment_budget)}/mo covers {format_inr(m.total_monthly_obligations)}/mo in minimums/EMIs)."
            if m.budget_covers_minimums
            else f"- **Minimum-payment shortfall:** **{format_inr(m.budget_shortfall)}/mo** "
            f"(your budget of {format_inr(m.monthly_repayment_budget)}/mo is below {format_inr(m.total_monthly_obligations)}/mo in required obligations)."
        )
        cushion_line = (
            f"- **Monthly cushion after debt budget:** **{format_inr(m.remaining_after_budget)}/mo**"
            if m.remaining_after_budget >= 0
            else f"- **Budget overrun warning:** Your planned debt budget exceeds income minus essentials by "
            f"**{format_inr(abs(m.remaining_after_budget))}/mo**."
        )
        return (
            f"Here is the live cash-flow and DTI breakdown for **{analysis.profile_name}**:\n\n"
            f"- **Debt-to-Income (DTI) ratio:** **{m.debt_to_income_pct:.1f}%** "
            f"({format_inr(m.total_monthly_obligations)} required obligations ÷ {format_inr(m.monthly_income)} gross income)\n"
            f"- **Pre-debt surplus (income − essentials):** **{format_inr(m.monthly_surplus_before_debt)}/mo**\n"
            f"{capacity_line}\n"
            f"{cushion_line}\n\n"
            "_Educational summary based solely on your entered figures; not regulated financial advice._"
        )

    # 6. Interest cost / APR breakdown
    if any(kw in q for kw in ["interest", "apr", "costing", "most expensive", "highest rate"]):
        if not active_accounts:
            return "You currently carry ₹0 active debt balances, so no interest is accruing."
        sorted_aprs = sorted(active_accounts, key=lambda a: a.annual_interest_rate, reverse=True)
        acct_lines = [
            f"- **{a.name}:** **{a.annual_interest_rate:.1f}% APR** on {format_inr(a.balance)} "
            f"(~{format_inr(a.estimated_monthly_interest)}/month in interest)"
            for a in sorted_aprs
        ]
        aval_line = (
            f"Under **Debt Avalanche**, clearing them in APR order takes **{comparison.avalanche.months_to_debt_free} months** "
            f"({comparison.avalanche.debt_free_date}) with **{format_inr(comparison.avalanche.total_interest_paid, 2)}** total interest."
            if comparison.avalanche.feasible
            else f"Current budget feasibility note: {comparison.avalanche.infeasibility_reason}"
        )
        return (
            f"Your weighted average APR is **{m.weighted_average_apr:.1f}%** across **{len(sorted_aprs)}** "
            f"active account(s), costing roughly **{format_inr(m.estimated_monthly_interest)}/month** in starting interest:\n\n"
            + "\n".join(acct_lines)
            + f"\n\n{aval_line}"
        )

    # 7. Action plan / recommendations
    if any(kw in q for kw in ["recommend", "action plan", "what should i do", "next step", "steps"]):
        if not recs.recommendations:
            return "No active recommendations were generated for this profile."
        lines = [
            f"Here are the top prioritized steps generated for **{analysis.profile_name}** "
            f"({recs.completed_count} of {recs.total_count} marked complete):\n"
        ]
        for item in recs.recommendations[:4]:
            savings_note = (
                f" *(Est. {format_inr(item.calculable_savings, 2)})*"
                if item.calculable_savings is not None and item.calculable_savings > 0
                else ""
            )
            lines.append(
                f"{item.priority}. **[{item.priority_label}] {item.title}{savings_note}:** {item.recommended_action}"
            )
        lines.append("\n_Educational action items only; future credit-score changes are not guaranteed._")
        return "\n".join(lines)

    # 8. Delayed payments / enquiries / score / credit habits
    if any(kw in q for kw in ["delay", "late", "enquir", "habit", "score", "cibil", "improve"]):
        score_line = (
            f"Your user-entered illustrative score is **{m.credit_score}** (not calculated or verified by FinSight). "
            if m.credit_score is not None
            else "No credit score was entered, and FinSight never invents synthetic bureau scores. "
        )
        util_line = (
            f"2. **Revolving utilization ({m.credit_utilization_pct:.1f}%):** Bring card balances below 30% "
            "of total limits when possible.\n"
            if m.total_credit_limit > 0
            else "2. **Revolving credit:** No credit cards reported; if you use cards later, keep balances under 30% of the limit.\n"
        )
        return (
            f"{score_line}Here are the practical habits most relevant to your profile:\n\n"
            f"1. **Payment consistency ({m.delayed_payments_12m} delayed in 12m):** Turn on autopay for "
            "minimum dues and keep reminders 5 days ahead of every billing cycle.\n"
            f"{util_line}"
            f"3. **Application pacing ({m.recent_enquiries} recent enquiries):** Pause non-essential credit "
            "applications for 6–12 months.\n"
            "4. **Report hygiene:** Check official credit reports periodically for duplicate accounts or "
            "incorrect late-payment flags.\n"
            "5. **Account longevity:** Avoid hastily closing older fee-free cards once paid down, since "
            "that reduces total credit limit.\n\n"
            "_Remember: No tool can guarantee credit-score increases or replicate proprietary bureau formulas._"
        )

    # 9. Default: comprehensive diagnostic & repayment posture overview
    flagged = [r for r in analysis.risk_factors if r.severity in ("critical", "high", "moderate")]
    lines = [
        f"Here is a transparent breakdown of **{analysis.profile_name}'s** rule-based diagnostic "
        f"(overall posture: **{analysis.overall_posture}**, not an official credit score):\n"
    ]
    if not flagged:
        lines.append("All six diagnostic rules currently fall in the **Low** severity range.")
    else:
        for r in flagged:
            lines.append(
                f"- **[{r.severity.upper()}] {r.name} ({r.metric_value}):** {r.explanation}"
            )
    if active_accounts:
        if comparison.avalanche.feasible:
            lines.append(
                f"\n**Repayment outlook:** At **{format_inr(m.monthly_repayment_budget)}/mo**, Debt Avalanche clears "
                f"**{format_inr(m.total_outstanding_debt)}** in **{comparison.avalanche.months_to_debt_free} months** "
                f"({comparison.avalanche.debt_free_date}) with **{format_inr(comparison.avalanche.total_interest_paid, 2)}** total interest."
            )
        else:
            lines.append(f"\n**Repayment outlook:** {comparison.avalanche.infeasibility_reason}")
    if recs.recommendations:
        top = recs.recommendations[0]
        lines.append(
            f"\n**Highest-priority next step:** {top.title} — {top.recommended_action}"
        )
    lines.append(
        "\n_Educational summary based on your profile calculations; not regulated financial advice._"
    )
    return "\n".join(lines)


def answer_question(
    profile: FinancialProfile,
    question: str,
) -> tuple[str, str, str]:
    """
    Generate an educational answer grounded in real profile calculations.

    Returns (answer_text, source ['llm'|'deterministic'], provider_label).
    """
    analysis = analyze_profile(profile)
    comparison = compare_strategies(profile, include_full_schedule=False)
    recs = generate_recommendations(profile)
    context = _build_context_summary(analysis, comparison, recs)

    mode, label = get_llm_status()
    if mode == "llm":
        llm_reply = _call_openai_compatible(question, context) or _call_gemini(question, context)
        if llm_reply:
            return llm_reply, "llm", label

    fallback = _deterministic_answer(question, profile, analysis, comparison, recs)
    return fallback, "deterministic", "Rule-Based Financial Engine (Offline Fallback)"
