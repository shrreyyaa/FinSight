export type SeverityLevel = 'critical' | 'high' | 'moderate' | 'low';
export type StrategyType = 'snowball' | 'avalanche';

export interface CreditCard {
  id?: number;
  name: string;
  credit_limit: number;
  outstanding_balance: number;
  annual_interest_rate: number;
  minimum_payment: number;
}

export interface Loan {
  id?: number;
  name: string;
  outstanding_principal: number;
  annual_interest_rate: number;
  monthly_emi: number;
  remaining_tenure_months: number;
}

export interface FinancialProfile {
  id: number;
  name: string;
  is_demo: boolean;
  monthly_income: number;
  monthly_essential_expenses: number;
  monthly_repayment_budget: number;
  credit_score: number | null;
  recent_enquiries: number;
  delayed_payments_12m: number;
  created_at: string;
  updated_at: string;
  credit_cards: CreditCard[];
  loans: Loan[];
}

export interface ProfilePayload {
  name: string;
  is_demo?: boolean;
  monthly_income: number;
  monthly_essential_expenses: number;
  monthly_repayment_budget: number;
  credit_score: number | null;
  recent_enquiries: number;
  delayed_payments_12m: number;
  credit_cards: Omit<CreditCard, 'id'>[];
  loans: Omit<Loan, 'id'>[];
}

export interface AccountBreakdown {
  account_id: string;
  name: string;
  account_type: 'credit_card' | 'loan';
  balance: number;
  share_of_debt_pct: number;
  annual_interest_rate: number;
  monthly_obligation: number;
  estimated_monthly_interest: number;
  credit_limit: number | null;
  utilization_pct: number | null;
  remaining_tenure_months: number | null;
}

export interface RiskFactor {
  id: string;
  name: string;
  category: string;
  severity: SeverityLevel;
  priority: number;
  metric_label: string;
  metric_value: string;
  explanation: string;
  recommended_action: string;
  rule_basis: string;
}

export interface FinancialMetrics {
  credit_score: number | null;
  credit_score_note: string;
  total_credit_limit: number;
  total_credit_card_balance: number;
  credit_utilization_pct: number;
  credit_utilization_status: string;
  total_loan_balance: number;
  total_outstanding_debt: number;
  total_card_min_payments: number;
  total_loan_emis: number;
  total_monthly_obligations: number;
  debt_to_income_pct: number;
  debt_to_annual_income_pct: number;
  months_of_income_in_debt: number;
  monthly_income: number;
  monthly_essential_expenses: number;
  monthly_repayment_budget: number;
  monthly_surplus_before_debt: number;
  available_extra_repayment: number;
  remaining_after_budget: number;
  estimated_monthly_interest: number;
  weighted_average_apr: number;
  highest_apr: number;
  delayed_payments_12m: number;
  recent_enquiries: number;
  active_account_count: number;
  budget_covers_minimums: boolean;
  budget_shortfall: number;
}

export interface CreditHealthAnalysis {
  profile_id: number;
  profile_name: string;
  is_demo: boolean;
  overall_posture: string;
  posture_summary: string;
  severity_counts: Record<SeverityLevel, number>;
  metrics: FinancialMetrics;
  account_breakdown: AccountBreakdown[];
  risk_factors: RiskFactor[];
  disclaimer: string;
}

export interface AccountPayoffSummary {
  account_id: string;
  name: string;
  account_type: 'credit_card' | 'loan';
  initial_balance: number;
  lump_sum_applied: number;
  starting_balance_after_lump_sum: number;
  annual_interest_rate: number;
  min_payment: number;
  payoff_order: number;
  payoff_month: number | null;
  payoff_date: string | null;
  total_interest_paid: number;
  total_amount_paid: number;
  status: 'paid_off_already' | 'cleared_by_lump_sum' | 'repaid' | 'unpaid';
}

export interface MonthlySnapshot {
  month: number;
  label: string;
  total_balance: number;
  interest_this_month: number;
  principal_this_month: number;
  payment_this_month: number;
  cumulative_interest: number;
  cumulative_paid: number;
  account_balances: Record<string, number>;
}

export interface StrategyResult {
  strategy: StrategyType;
  strategy_label: string;
  description: string;
  feasible: boolean;
  infeasibility_reason: string | null;
  monthly_budget: number;
  lump_sum_applied: number;
  combined_minimum_payments: number;
  initial_extra_payment: number;
  months_to_debt_free: number | null;
  debt_free_date: string | null;
  total_principal_repaid: number;
  total_interest_paid: number;
  monthly_payments_total: number;
  total_amount_repaid: number;
  repayment_order: string[];
  accounts: AccountPayoffSummary[];
  schedule: MonthlySnapshot[];
  warnings: string[];
}

export interface OptimizationComparison {
  profile_id: number;
  profile_name: string;
  monthly_budget_used: number;
  lump_sum_used: number;
  snowball: StrategyResult;
  avalanche: StrategyResult;
  recommended_strategy: StrategyType | null;
  interest_savings_with_avalanche: number;
  months_difference: number;
  comparison_summary: string;
  disclaimer: string;
}

export interface SimulationDelta {
  months_saved: number | null;
  interest_saved: number | null;
  total_repayment_difference: number | null;
  remaining_debt_after_lump_sum: number;
  effective_monthly_budget: number;
  monthly_budget_change: number;
  exceeds_monthly_surplus: boolean;
  surplus_gap: number;
}

export interface SimulationResult {
  profile_id: number;
  profile_name: string;
  strategy: StrategyType;
  baseline: StrategyResult;
  simulated: StrategyResult;
  delta: SimulationDelta;
  monthly_surplus_before_debt: number;
  insight: string;
  disclaimer: string;
}

export interface RecommendationItem {
  key: string;
  priority: number;
  priority_label: 'Critical' | 'High' | 'Medium' | 'Low';
  category: string;
  title: string;
  identified_issue: string;
  reason: string;
  recommended_action: string;
  expected_benefit: string;
  calculable_savings: number | null;
  is_completed: boolean;
}

export interface RecommendationsResponse {
  profile_id: number;
  profile_name: string;
  total_count: number;
  completed_count: number;
  recommendations: RecommendationItem[];
  disclaimer: string;
}

export interface AssistantMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  source: string;
  created_at: string;
}

export interface AssistantHistoryResponse {
  profile_id: number;
  mode: 'llm' | 'deterministic';
  provider_label: string;
  messages: AssistantMessage[];
  suggested_questions: string[];
  disclaimer: string;
}

export interface AssistantAskResponse {
  profile_id: number;
  question: string;
  answer: string;
  source: 'llm' | 'deterministic';
  provider_label: string;
  suggested_questions: string[];
  disclaimer: string;
  user_message_id: number | null;
  assistant_message_id: number | null;
}
