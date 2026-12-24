"""Personalized recommendation engine backed by real FinSight calculations."""

from __future__ import annotations

from sqlalchemy.orm import Session

from ..models import FinancialProfile, RecommendationProgress
from ..schemas import RecommendationItem, RecommendationsResponse
from .credit_analyzer import analyze_profile
from .formatting import FINANCIAL_DISCLAIMER, format_inr
from .repayment_engine import compare_strategies, profile_to_debts, run_repayment_strategy


def generate_recommendations(
    profile: FinancialProfile,
    db: Session | None = None,
) -> RecommendationsResponse:
    """Build non-redundant, prioritized, actionable recommendations grounded in profile math."""
    analysis = analyze_profile(profile)
    metrics = analysis.metrics
    comparison = compare_strategies(profile, include_full_schedule=False)
    debts = profile_to_debts(profile)

    completed_keys: set[str] = set()
    if db is not None:
        rows = (
            db.query(RecommendationProgress)
            .filter(
                RecommendationProgress.profile_id == profile.id,
                RecommendationProgress.is_completed.is_(True),
            )
            .all()
        )
        completed_keys = {row.recommendation_key for row in rows}

    raw_items: list[dict] = []
    seen_keys: set[str] = set()

    def _add(item: dict) -> None:
        key = item["key"]
        if key not in seen_keys:
            seen_keys.add(key)
            raw_items.append(item)

    # 1. Cover minimum payments if budget is below combined minimums
    if metrics.total_outstanding_debt > 0 and not metrics.budget_covers_minimums:
        _add(
            {
                "key": "cover_minimum_payments",
                "rank": 10,
                "priority_label": "Critical",
                "category": "Cash Flow Protection",
                "title": "Close the minimum-payment gap immediately",
                "identified_issue": (
                    f"Monthly repayment budget ({format_inr(metrics.monthly_repayment_budget)}) is "
                    f"{format_inr(metrics.budget_shortfall)} below combined minimum obligations "
                    f"({format_inr(metrics.total_monthly_obligations)})."
                ),
                "reason": (
                    "Paying less than minimum obligations triggers late fees, penalty APRs, and "
                    "negative payment-history marks."
                ),
                "recommended_action": (
                    f"Free up at least {format_inr(metrics.budget_shortfall)}/month from discretionary "
                    "spending or contact lenders proactively about temporary restructuring."
                ),
                "expected_benefit": "Avoids immediate missed-payment fees and stabilizes account standing.",
                "calculable_savings": None,
            }
        )

    # 2. Unsustainable repayment budget (exceeds income - essentials)
    if metrics.total_outstanding_debt > 0 and metrics.monthly_surplus_before_debt <= 0:
        _add(
            {
                "key": "stabilize_monthly_cash_flow",
                "rank": 12,
                "priority_label": "Critical",
                "category": "Cash Flow Protection",
                "title": "Restore positive monthly cash flow before essentials",
                "identified_issue": (
                    f"Essential expenses ({format_inr(metrics.monthly_essential_expenses)}) equal or "
                    f"exceed monthly income ({format_inr(metrics.monthly_income)}), leaving ₹0/month "
                    "for debt service."
                ),
                "reason": (
                    "Funding debt repayments without post-essential cash surplus risks depleting "
                    "savings or relying on new high-APR credit."
                ),
                "recommended_action": (
                    "Audit recurring essential expenses, pause optional outflows, and review lender "
                    "moratorium or tenure-extension options until cash flow turns positive."
                ),
                "expected_benefit": "Prevents debt spiraling from shortfall borrowing.",
                "calculable_savings": None,
            }
        )
    elif (
        metrics.total_outstanding_debt > 0
        and metrics.budget_covers_minimums
        and metrics.monthly_repayment_budget > metrics.monthly_surplus_before_debt
    ):
        overrun = metrics.monthly_repayment_budget - metrics.monthly_surplus_before_debt
        _add(
            {
                "key": "align_sustainable_repayment_budget",
                "rank": 22,
                "priority_label": "High",
                "category": "Cash Flow Sustainability",
                "title": "Re-align debt budget to fit monthly surplus",
                "identified_issue": (
                    f"Your planned debt budget ({format_inr(metrics.monthly_repayment_budget)}/mo) "
                    f"exceeds income minus essentials ({format_inr(metrics.monthly_surplus_before_debt)}/mo) "
                    f"by {format_inr(overrun)}."
                ),
                "reason": (
                    "An over-committed monthly budget can drain emergency reserves and cause sudden "
                    "payment misses when routine bills fluctuate."
                ),
                "recommended_action": (
                    f"Trim monthly debt allocation to at most {format_inr(metrics.monthly_surplus_before_debt)}/mo "
                    "unless the difference is intentionally funded from dedicated savings."
                ),
                "expected_benefit": "Keeps your repayment plan sustainable month after month without cash crunches.",
                "calculable_savings": None,
            }
        )

    # 3. High credit utilization (>30%)
    if metrics.total_credit_limit > 0 and metrics.credit_utilization_pct > 30:
        paydown_needed = max(
            0.0, metrics.total_credit_card_balance - 0.30 * metrics.total_credit_limit
        )
        avg_card_apr = (
            sum(
                float(c.outstanding_balance) * float(c.annual_interest_rate)
                for c in profile.credit_cards
            )
            / metrics.total_credit_card_balance
            if metrics.total_credit_card_balance > 0
            else 0.0
        )
        monthly_int_saved = paydown_needed * (avg_card_apr / 100.0 / 12.0)
        if metrics.credit_utilization_pct > 75:
            priority_lbl = "Critical"
            rank = 15
        elif metrics.credit_utilization_pct > 50:
            priority_lbl = "High"
            rank = 25
        else:
            priority_lbl = "Medium"
            rank = 45

        _add(
            {
                "key": "reduce_credit_utilization",
                "rank": rank,
                "priority_label": priority_lbl,
                "category": "Credit Utilization",
                "title": "Reduce credit card utilization below 30%",
                "identified_issue": (
                    f"Revolving utilization is {metrics.credit_utilization_pct:.1f}% "
                    f"({format_inr(metrics.total_credit_card_balance)} of "
                    f"{format_inr(metrics.total_credit_limit)} total limit)."
                ),
                "reason": (
                    "High revolving utilization reduces available liquidity cushion and is commonly "
                    "treated as an elevated credit-risk signal by lenders."
                ),
                "recommended_action": (
                    f"Pay down roughly {format_inr(paydown_needed)} across credit card balances "
                    "and pause discretionary card purchases until utilization stays under 30%."
                ),
                "expected_benefit": (
                    f"Reduces annual revolving interest by roughly {format_inr(monthly_int_saved * 12)}/year "
                    f"(~{format_inr(monthly_int_saved)}/month) at your average card APR. "
                    "Credit-score impact varies by bureau and is not guaranteed."
                    if monthly_int_saved > 0
                    else "Lowers reliance on revolving credit limits. Credit-score outcomes are not guaranteed."
                ),
                "calculable_savings": round(monthly_int_saved * 12, 2) if monthly_int_saved > 0 else None,
            }
        )

    # 4. Delayed payments -> autopay & reminders (severity matches credit_analyzer)
    if metrics.delayed_payments_12m > 0:
        is_critical_delays = metrics.delayed_payments_12m >= 3
        _add(
            {
                "key": "setup_payment_reminders",
                "rank": 14 if is_critical_delays else 24,
                "priority_label": "Critical" if is_critical_delays else "High",
                "category": "Payment Consistency",
                "title": "Automate minimum payments & due-date reminders",
                "identified_issue": (
                    f"{metrics.delayed_payments_12m} delayed "
                    f"{'payments were' if metrics.delayed_payments_12m != 1 else 'payment was'} "
                    "reported in the past 12 months."
                ),
                "reason": (
                    "Late payments incur avoidable fees, risk losing card interest-free periods, "
                    "and negatively affect repayment track records."
                ),
                "recommended_action": (
                    "Enable autopay/NACH mandates for minimum dues on every card and loan EMI, "
                    "and set a calendar alert 5 days before each due date."
                ),
                "expected_benefit": (
                    "Prevents future late-payment fees and timing misses. Future credit-score "
                    "changes are not guaranteed."
                ),
                "calculable_savings": None,
            }
        )
    elif metrics.active_account_count > 0:
        _add(
            {
                "key": "maintain_minimum_payments",
                "rank": 65,
                "priority_label": "Low",
                "category": "Payment Consistency",
                "title": "Maintain on-time payments across all active accounts",
                "identified_issue": (
                    f"Zero delayed payments reported across {metrics.active_account_count} active "
                    "account(s) — keep this safeguard intact."
                ),
                "reason": "Even a single missed EMI or card due date adds fees and weakens repayment consistency.",
                "recommended_action": (
                    "Keep autopay active for at least minimum obligations and verify debit alerts monthly."
                ),
                "expected_benefit": "Preserves fee-free, on-time execution across your entire payoff schedule.",
                "calculable_savings": None,
            }
        )

    # 5. High-interest debt priority (>= 18% APR)
    active_accounts = [a for a in analysis.account_breakdown if a.balance > 0]
    if active_accounts:
        highest = max(active_accounts, key=lambda a: a.annual_interest_rate)
        if highest.annual_interest_rate >= 18:
            is_very_high_apr = highest.annual_interest_rate >= 30
            aval_match = next(
                (a for a in comparison.avalanche.accounts if a.account_id == highest.account_id),
                None,
            )
            if metrics.available_extra_repayment > 0:
                action_text = (
                    f"Direct all {format_inr(metrics.available_extra_repayment)}/month of extra "
                    f"repayment capacity to {highest.name} while paying minimums on other accounts, "
                    "and avoid adding new purchases to it."
                )
            else:
                action_text = (
                    f"Pay minimums on all accounts, stop new charges on {highest.name}, and roll "
                    "any freed cash or windfalls directly into its principal."
                )

            if comparison.avalanche.feasible and aval_match and aval_match.payoff_month is not None:
                benefit_text = (
                    f"Retires this {highest.annual_interest_rate:.1f}% APR balance in "
                    f"{aval_match.payoff_month} month{'s' if aval_match.payoff_month != 1 else ''} "
                    f"({aval_match.payoff_date}), eliminating ~{format_inr(highest.estimated_monthly_interest)}/month "
                    "in starting interest drag."
                )
            else:
                benefit_text = (
                    f"Stops compounding on your costliest debt (~{format_inr(highest.estimated_monthly_interest)}/month "
                    "currently)."
                )

            _add(
                {
                    "key": "prioritize_high_interest_debt",
                    "rank": 16 if is_very_high_apr else 28,
                    "priority_label": "Critical" if is_very_high_apr else "High",
                    "category": "Interest Optimization",
                    "title": f"Target {highest.name} ({highest.annual_interest_rate:.1f}% APR) first",
                    "identified_issue": (
                        f"{highest.name} carries a {highest.annual_interest_rate:.1f}% APR on "
                        f"{format_inr(highest.balance)}, generating roughly "
                        f"{format_inr(highest.estimated_monthly_interest)}/month in interest alone."
                    ),
                    "reason": (
                        "High-APR balances compound rapidly; clearing them early cuts total interest "
                        "faster than spreading extra cash across lower-rate loans."
                    ),
                    "recommended_action": action_text,
                    "expected_benefit": benefit_text,
                    "calculable_savings": None,
                }
            )

    # 6. High Debt-to-Income ratio (>36%) when minimums are covered
    if metrics.debt_to_income_pct > 36 and metrics.budget_covers_minimums:
        is_crit_dti = metrics.debt_to_income_pct > 50
        _add(
            {
                "key": "lower_debt_to_income_ratio",
                "rank": 18 if is_crit_dti else 32,
                "priority_label": "Critical" if is_crit_dti else "High",
                "category": "Cash Flow Flexibility",
                "title": "Lower monthly debt obligations relative to income",
                "identified_issue": (
                    f"Required minimums and EMIs absorb {metrics.debt_to_income_pct:.1f}% of gross "
                    f"monthly income ({format_inr(metrics.total_monthly_obligations)} / "
                    f"{format_inr(metrics.monthly_income)})."
                ),
                "reason": (
                    "When fixed debt commitments exceed 36% of gross income, emergency flexibility "
                    "and savings capacity tighten significantly."
                ),
                "recommended_action": (
                    "Avoid taking on any new EMIs or BNPL plans until at least one active debt "
                    "account is paid off and recurring obligations drop below 36% of income."
                ),
                "expected_benefit": (
                    "Frees up fixed monthly cash flow once the first targeted account closes."
                ),
                "calculable_savings": None,
            }
        )

    # 7. Avalanche vs Snowball strategy optimization (distinct from single-account APR targeting)
    if (
        comparison.avalanche.feasible
        and comparison.snowball.feasible
        and comparison.avalanche.repayment_order != comparison.snowball.repayment_order
        and comparison.interest_savings_with_avalanche > 50.0
    ):
        _add(
            {
                "key": "adopt_avalanche_strategy",
                "rank": 42,
                "priority_label": "Medium",
                "category": "Repayment Strategy",
                "title": "Sequence all payoffs using Debt Avalanche",
                "identified_issue": (
                    f"Following Snowball order ({' → '.join(comparison.snowball.repayment_order)}) "
                    f"costs {format_inr(comparison.interest_savings_with_avalanche, 2)} more in "
                    "total interest than Avalanche order."
                ),
                "reason": (
                    "Once your highest-APR debt clears, rolling payments into the next highest-APR "
                    "loan rather than the smallest-balance loan preserves maximum interest savings."
                ),
                "recommended_action": (
                    f"Follow the full Avalanche rollover sequence: "
                    f"{' → '.join(comparison.avalanche.repayment_order)}."
                ),
                "expected_benefit": (
                    f"Saves {format_inr(comparison.interest_savings_with_avalanche, 2)} in total "
                    f"interest versus Snowball (debt-free in {comparison.avalanche.months_to_debt_free} months)."
                ),
                "calculable_savings": round(comparison.interest_savings_with_avalanche, 2),
            }
        )

    # 8. Extra repayment boost calculated via real repayment engine (kept within monthly surplus)
    if (
        comparison.avalanche.feasible
        and metrics.total_outstanding_debt > 0
        and metrics.remaining_after_budget >= 1000
    ):
        extra_boost = min(3000.0, float(int(metrics.remaining_after_budget // 1000) * 1000))
        if extra_boost >= 1000.0:
            boosted = run_repayment_strategy(
                debts,
                monthly_budget=metrics.monthly_repayment_budget + extra_boost,
                strategy="avalanche",
                include_full_schedule=False,
            )
            if boosted.feasible and comparison.avalanche.months_to_debt_free is not None:
                saved_int = round(
                    comparison.avalanche.total_interest_paid - boosted.total_interest_paid, 2
                )
                saved_mo = comparison.avalanche.months_to_debt_free - (
                    boosted.months_to_debt_free or 0
                )
                if saved_int > 100:
                    _add(
                        {
                            "key": "accelerate_monthly_repayment",
                            "rank": 48,
                            "priority_label": "Medium",
                            "category": "Cash Flow Allocation",
                            "title": f"Test adding {format_inr(extra_boost)}/month from your surplus",
                            "identified_issue": (
                                f"You have {format_inr(metrics.remaining_after_budget)}/month "
                                "unallocated after essentials and your current debt budget."
                            ),
                            "reason": (
                                "A modest recurring principal top-up cuts compounding duration while "
                                "preserving a monthly cash cushion."
                            ),
                            "recommended_action": (
                                f"Keep an emergency reserve, then test raising your monthly debt "
                                f"budget from {format_inr(metrics.monthly_repayment_budget)} to "
                                f"{format_inr(metrics.monthly_repayment_budget + extra_boost)} in the "
                                "What-If Simulator."
                            ),
                            "expected_benefit": (
                                f"Saves {format_inr(saved_int, 2)} in interest"
                                + (
                                    f" and brings your debt-free date {saved_mo} "
                                    f"month{'s' if saved_mo > 1 else ''} earlier."
                                    if saved_mo > 0
                                    else "."
                                )
                            ),
                            "calculable_savings": saved_int,
                        }
                    )

    # 9. Recent credit enquiries (>= 3)
    if metrics.recent_enquiries >= 3:
        is_high_enq = metrics.recent_enquiries >= 5
        _add(
            {
                "key": "pause_new_credit_applications",
                "rank": 34 if is_high_enq else 52,
                "priority_label": "High" if is_high_enq else "Medium",
                "category": "Credit Activity",
                "title": "Avoid unnecessary new credit applications",
                "identified_issue": f"{metrics.recent_enquiries} recent credit enquiries reported.",
                "reason": (
                    "Frequent applications for cards or loans in a short window can signal credit "
                    "urgency to lenders and tighten approval terms."
                ),
                "recommended_action": (
                    "Pause new credit card, BNPL, and personal loan applications for 6–12 months "
                    "while reducing current balances."
                ),
                "expected_benefit": (
                    "Lets recent enquiries age naturally and prevents additional revolving debt."
                ),
                "calculable_savings": None,
            }
        )

    # 10. Credit report hygiene (when profile has credit history signals)
    if (
        metrics.active_account_count > 0
        or metrics.recent_enquiries > 0
        or metrics.delayed_payments_12m > 0
        or metrics.credit_score is not None
    ):
        _add(
            {
                "key": "review_credit_report_entries",
                "rank": 70,
                "priority_label": "Low",
                "category": "Credit Hygiene",
                "title": "Review credit report for inaccurate entries",
                "identified_issue": (
                    "Reporting errors such as duplicate accounts, incorrect late-payment flags, "
                    "or outdated balances can distort lender evaluations if uncorrected."
                ),
                "reason": (
                    "Periodically checking your official bureau report through authorized channels "
                    "helps catch factual inaccuracies early."
                ),
                "recommended_action": (
                    "Download your report directly from an authorized credit bureau (outside FinSight), "
                    "verify balances, payment statuses, and enquiries, and dispute verifiable mistakes."
                ),
                "expected_benefit": (
                    "Ensures future reviews rely on accurate records. No score change is guaranteed."
                ),
                "calculable_savings": None,
            }
        )

    # 11. Maintain older credit accounts responsibly (if user holds credit cards)
    if profile.credit_cards:
        _add(
            {
                "key": "maintain_older_accounts",
                "rank": 75,
                "priority_label": "Low",
                "category": "Account Longevity",
                "title": "Maintain older low-fee credit accounts responsibly",
                "identified_issue": (
                    "Closing a credit card immediately shrinks your combined credit limit and can "
                    "push utilization higher on remaining cards."
                ),
                "reason": (
                    "Keeping an established no-annual-fee card open with small, auto-paid, "
                    "on-time charges preserves available limit and account history."
                ),
                "recommended_action": (
                    "Once revolving balances are cleared, consider keeping your oldest fee-free "
                    "card open only if spending stays disciplined and paid in full monthly."
                ),
                "expected_benefit": "Helps keep future utilization lower by preserving total credit limit.",
                "calculable_savings": None,
            }
        )

    # 12. Zero active debts fallback recommendation
    if metrics.active_account_count == 0:
        _add(
            {
                "key": "build_debt_free_reserve",
                "rank": 60,
                "priority_label": "Low",
                "category": "Financial Resilience",
                "title": "Grow an emergency cash buffer to stay debt-free",
                "identified_issue": (
                    "You currently carry ₹0 active debt across cards and loans."
                ),
                "reason": (
                    "Without an emergency cash reserve, unexpected medical or household costs often "
                    "force high-APR credit card borrowing."
                ),
                "recommended_action": (
                    "Direct part of your monthly surplus toward a liquid reserve covering 3–6 months "
                    "of essential expenses."
                ),
                "expected_benefit": "Protects your debt-free position without relying on future credit.",
                "calculable_savings": None,
            }
        )

    raw_items.sort(key=lambda item: item["rank"])
    recommendations: list[RecommendationItem] = []
    for idx, item in enumerate(raw_items, start=1):
        recommendations.append(
            RecommendationItem(
                key=item["key"],
                priority=idx,
                priority_label=item["priority_label"],
                category=item["category"],
                title=item["title"],
                identified_issue=item["identified_issue"],
                reason=item["reason"],
                recommended_action=item["recommended_action"],
                expected_benefit=item["expected_benefit"],
                calculable_savings=item["calculable_savings"],
                is_completed=item["key"] in completed_keys,
            )
        )

    completed_count = sum(1 for r in recommendations if r.is_completed)
    return RecommendationsResponse(
        profile_id=profile.id,
        profile_name=profile.name,
        total_count=len(recommendations),
        completed_count=completed_count,
        recommendations=recommendations,
        disclaimer=FINANCIAL_DISCLAIMER,
    )
