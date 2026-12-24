"""Pydantic schemas for request validation and API responses."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


# --- Financial Account Schemas ---


class CreditCardBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    credit_limit: float = Field(..., gt=0, le=100_000_000)
    outstanding_balance: float = Field(..., ge=0, le=100_000_000)
    annual_interest_rate: float = Field(..., ge=0, le=100)
    minimum_payment: float = Field(..., ge=0, le=100_000_000)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Card name cannot be blank.")
        return cleaned


class CreditCardCreate(CreditCardBase):
    pass


class CreditCardOut(CreditCardBase):
    id: int
    model_config = ConfigDict(from_attributes=True)


class LoanBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    outstanding_principal: float = Field(..., ge=0, le=500_000_000)
    annual_interest_rate: float = Field(..., ge=0, le=100)
    monthly_emi: float = Field(..., ge=0, le=50_000_000)
    remaining_tenure_months: int = Field(..., ge=0, le=600)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Loan name cannot be blank.")
        return cleaned


class LoanCreate(LoanBase):
    pass


class LoanOut(LoanBase):
    id: int
    model_config = ConfigDict(from_attributes=True)


# --- Profile Schemas ---


class ProfileBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    is_demo: bool = False
    monthly_income: float = Field(..., gt=0, le=100_000_000)
    monthly_essential_expenses: float = Field(..., ge=0, le=100_000_000)
    monthly_repayment_budget: float = Field(..., ge=0, le=100_000_000)
    credit_score: int | None = Field(default=None, ge=300, le=900)
    recent_enquiries: int = Field(default=0, ge=0, le=100)
    delayed_payments_12m: int = Field(default=0, ge=0, le=100)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Profile name cannot be blank.")
        return cleaned


class ProfileCreate(ProfileBase):
    credit_cards: list[CreditCardCreate] = Field(default_factory=list, max_length=30)
    loans: list[LoanCreate] = Field(default_factory=list, max_length=30)


class ProfileOut(ProfileBase):
    id: int
    created_at: datetime
    updated_at: datetime
    credit_cards: list[CreditCardOut] = Field(default_factory=list)
    loans: list[LoanOut] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


# --- Credit Health Analysis Schemas ---


SeverityLevel = Literal["critical", "high", "moderate", "low"]


class AccountBreakdown(BaseModel):
    account_id: str
    name: str
    account_type: Literal["credit_card", "loan"]
    balance: float
    share_of_debt_pct: float
    annual_interest_rate: float
    monthly_obligation: float
    estimated_monthly_interest: float
    credit_limit: float | None = None
    utilization_pct: float | None = None
    remaining_tenure_months: int | None = None


class RiskFactor(BaseModel):
    id: str
    name: str
    category: str
    severity: SeverityLevel
    priority: int
    metric_label: str
    metric_value: str
    explanation: str
    recommended_action: str
    rule_basis: str


class FinancialMetrics(BaseModel):
    credit_score: int | None
    credit_score_note: str
    total_credit_limit: float
    total_credit_card_balance: float
    credit_utilization_pct: float
    credit_utilization_status: str
    total_loan_balance: float
    total_outstanding_debt: float
    total_card_min_payments: float
    total_loan_emis: float
    total_monthly_obligations: float
    debt_to_income_pct: float
    debt_to_annual_income_pct: float
    months_of_income_in_debt: float
    monthly_income: float
    monthly_essential_expenses: float
    monthly_repayment_budget: float
    monthly_surplus_before_debt: float
    available_extra_repayment: float
    remaining_after_budget: float
    estimated_monthly_interest: float
    weighted_average_apr: float
    highest_apr: float
    delayed_payments_12m: int
    recent_enquiries: int
    active_account_count: int
    budget_covers_minimums: bool
    budget_shortfall: float


class CreditHealthAnalysis(BaseModel):
    profile_id: int
    profile_name: str
    is_demo: bool
    overall_posture: str
    posture_summary: str
    severity_counts: dict[str, int]
    metrics: FinancialMetrics
    account_breakdown: list[AccountBreakdown]
    risk_factors: list[RiskFactor]
    disclaimer: str


# --- Debt Optimizer & Repayment Engine Schemas ---


StrategyType = Literal["snowball", "avalanche"]


class AccountPayoffSummary(BaseModel):
    account_id: str
    name: str
    account_type: Literal["credit_card", "loan"]
    initial_balance: float
    lump_sum_applied: float
    starting_balance_after_lump_sum: float
    annual_interest_rate: float
    min_payment: float
    payoff_order: int
    payoff_month: int | None
    payoff_date: str | None
    total_interest_paid: float
    total_amount_paid: float
    status: Literal["paid_off_already", "cleared_by_lump_sum", "repaid", "unpaid"]


class MonthlySnapshot(BaseModel):
    month: int
    label: str
    total_balance: float
    interest_this_month: float
    principal_this_month: float
    payment_this_month: float
    cumulative_interest: float
    cumulative_paid: float
    account_balances: dict[str, float]


class StrategyResult(BaseModel):
    strategy: StrategyType
    strategy_label: str
    description: str
    feasible: bool
    infeasibility_reason: str | None = None
    monthly_budget: float
    lump_sum_applied: float
    combined_minimum_payments: float
    initial_extra_payment: float
    months_to_debt_free: int | None = None
    debt_free_date: str | None = None
    total_principal_repaid: float
    total_interest_paid: float
    monthly_payments_total: float
    total_amount_repaid: float
    repayment_order: list[str]
    accounts: list[AccountPayoffSummary]
    schedule: list[MonthlySnapshot]
    warnings: list[str] = Field(default_factory=list)


class OptimizationRequest(BaseModel):
    profile_id: int | None = None
    monthly_budget: float | None = Field(default=None, ge=0, le=100_000_000)
    lump_sum: float = Field(default=0.0, ge=0, le=100_000_000)
    include_full_schedule: bool = True


class OptimizationComparison(BaseModel):
    profile_id: int
    profile_name: str
    monthly_budget_used: float
    lump_sum_used: float
    snowball: StrategyResult
    avalanche: StrategyResult
    recommended_strategy: StrategyType | None
    interest_savings_with_avalanche: float
    months_difference: int
    comparison_summary: str
    disclaimer: str


# --- What-If Simulator Schemas ---


class SimulationRequest(BaseModel):
    profile_id: int | None = None
    strategy: StrategyType = "avalanche"
    monthly_budget: float | None = Field(default=None, ge=0, le=100_000_000)
    additional_monthly_payment: float = Field(default=0.0, ge=0, le=100_000_000)
    lump_sum_payment: float = Field(default=0.0, ge=0, le=100_000_000)


class SimulationDelta(BaseModel):
    months_saved: int | None
    interest_saved: float | None
    total_repayment_difference: float | None
    remaining_debt_after_lump_sum: float
    effective_monthly_budget: float
    monthly_budget_change: float
    exceeds_monthly_surplus: bool
    surplus_gap: float


class SimulationResult(BaseModel):
    profile_id: int
    profile_name: str
    strategy: StrategyType
    baseline: StrategyResult
    simulated: StrategyResult
    delta: SimulationDelta
    monthly_surplus_before_debt: float
    insight: str
    disclaimer: str


# --- Recommendations Schemas ---


class RecommendationItem(BaseModel):
    key: str
    priority: int
    priority_label: Literal["Critical", "High", "Medium", "Low"]
    category: str
    title: str
    identified_issue: str
    reason: str
    recommended_action: str
    expected_benefit: str
    calculable_savings: float | None = None
    is_completed: bool = False


class RecommendationsResponse(BaseModel):
    profile_id: int
    profile_name: str
    total_count: int
    completed_count: int
    recommendations: list[RecommendationItem]
    disclaimer: str


class RecommendationToggleRequest(BaseModel):
    profile_id: int | None = None
    is_completed: bool


# --- AI Assistant Schemas ---


class AssistantAskRequest(BaseModel):
    profile_id: int | None = None
    question: str = Field(..., min_length=1, max_length=1500)

    @field_validator("question")
    @classmethod
    def _strip_question(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Question cannot be blank.")
        return cleaned


class AssistantMessageOut(BaseModel):
    id: int
    role: Literal["user", "assistant"]
    content: str
    source: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AssistantAskResponse(BaseModel):
    profile_id: int
    question: str
    answer: str
    source: Literal["llm", "deterministic"]
    provider_label: str
    suggested_questions: list[str]
    disclaimer: str
    user_message_id: int | None = None
    assistant_message_id: int | None = None


class AssistantHistoryResponse(BaseModel):
    profile_id: int
    mode: Literal["llm", "deterministic"]
    provider_label: str
    messages: list[AssistantMessageOut]
    suggested_questions: list[str]
    disclaimer: str
