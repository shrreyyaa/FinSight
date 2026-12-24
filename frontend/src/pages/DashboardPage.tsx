import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CreditCard,
  Gauge,
  IndianRupee,
  Percent,
  Search,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api/client';
import { ChartTooltipCard } from '../components/ChartTooltip';
import { CreditUtilizationGauge } from '../components/CreditUtilizationGauge';
import { DisclaimerBanner } from '../components/DisclaimerBanner';
import { EmptyState, ErrorPanel, PageSkeleton } from '../components/LoadingState';
import { MetricCard } from '../components/MetricCard';
import { StatusBadge } from '../components/StatusBadge';
import { useProfile } from '../context/ProfileContext';
import type { CreditHealthAnalysis, SeverityLevel } from '../types/finsight';
import { CHART_COLORS, formatINR, formatINRCompact, formatPercent } from '../utils/format';

export const DashboardPage: React.FC = () => {
  const { activeProfile } = useProfile();
  const navigate = useNavigate();
  const [analysis, setAnalysis] = useState<CreditHealthAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!activeProfile) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAnalysis(activeProfile.id);
      setAnalysis(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard analysis.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [activeProfile?.id]);

  if (loading && !analysis) return <PageSkeleton cards={8} showCharts />;
  if (error && !analysis) return <ErrorPanel message={error} onRetry={load} />;
  if (!analysis) return null;

  const { metrics, account_breakdown, risk_factors } = analysis;

  const pieData = account_breakdown
    .filter((a) => a.balance > 0)
    .map((a) => ({
      name: a.name,
      shortName: a.name.replace(' (Demo)', ''),
      accountType: a.account_type === 'credit_card' ? 'Credit Card' : 'Loan',
      value: a.balance,
      share: a.share_of_debt_pct,
      apr: a.annual_interest_rate,
      monthlyInterest: a.estimated_monthly_interest,
    }));

  const barData = account_breakdown.map((a) => ({
    name: a.name.replace(' (Demo)', ''),
    fullName: a.name,
    accountType: a.account_type === 'credit_card' ? 'Credit Card' : 'Loan',
    balance: a.balance,
    share: a.share_of_debt_pct,
    monthlyObligation: a.monthly_obligation,
    apr: a.annual_interest_rate,
    monthlyInterest: a.estimated_monthly_interest,
  }));

  const postureTone: SeverityLevel =
    analysis.severity_counts.critical > 0
      ? 'critical'
      : analysis.severity_counts.high > 0
        ? 'high'
        : analysis.severity_counts.moderate > 0
          ? 'moderate'
          : 'low';

  const postureBorderColor =
    postureTone === 'critical'
      ? 'border-l-rose-600'
      : postureTone === 'high'
        ? 'border-l-orange-500'
        : postureTone === 'moderate'
          ? 'border-l-amber-500'
          : 'border-l-emerald-600';

  const dtiSeverity: SeverityLevel =
    metrics.debt_to_income_pct > 50
      ? 'critical'
      : metrics.debt_to_income_pct > 36
        ? 'high'
        : metrics.debt_to_income_pct > 20
          ? 'moderate'
          : 'low';

  const dtiLabel =
    dtiSeverity === 'critical'
      ? 'Stretched'
      : dtiSeverity === 'high'
        ? 'High'
        : dtiSeverity === 'moderate'
          ? 'Moderate'
          : 'Healthy';

  const utilSeverity: SeverityLevel =
    metrics.credit_utilization_pct > 75
      ? 'critical'
      : metrics.credit_utilization_pct > 50
        ? 'high'
        : metrics.credit_utilization_pct > 30
          ? 'moderate'
          : 'low';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="page-title">Financial Health Dashboard</h1>
            {analysis.is_demo && <StatusBadge variant="demo" label="Synthetic Demo" size="sm" />}
          </div>
          <p className="page-subtitle">
            Active snapshot for <strong className="text-[#0B1F3A]">{analysis.profile_name}</strong>{' '}
            • {metrics.active_account_count} active debt account
            {metrics.active_account_count === 1 ? '' : 's'} • Weighted average APR{' '}
            <strong className="text-[#0B1F3A] tabular-nums">
              {formatPercent(metrics.weighted_average_apr)}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/simulator')}
            className="btn-secondary"
          >
            What-If Simulator
          </button>
          <button
            type="button"
            onClick={() => navigate('/optimizer')}
            className="btn-primary"
          >
            Compare Repayment Plans
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Diagnostic Posture Banner */}
      <section
        aria-label="Diagnostic summary"
        className={`card-surface p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-l-4 ${postureBorderColor}`}
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="eyebrow">Rule-Based Diagnostic Posture</span>
            <StatusBadge variant={postureTone} label={analysis.overall_posture} size="sm" />
          </div>
          <p className="text-sm text-slate-700 leading-relaxed max-w-3xl">
            {analysis.posture_summary}
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/diagnostics')}
          className="flex flex-wrap items-center gap-2 shrink-0 text-xs font-semibold cursor-pointer group"
          title="Open detailed rule diagnostics"
        >
          <span className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-rose-700 ring-1 ring-inset ring-rose-200/80 tabular-nums">
            {analysis.severity_counts.critical} Critical
          </span>
          <span className="rounded-lg bg-orange-50 px-2.5 py-1.5 text-orange-700 ring-1 ring-inset ring-orange-200/80 tabular-nums">
            {analysis.severity_counts.high} High
          </span>
          <span className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-amber-800 ring-1 ring-inset ring-amber-200/80 tabular-nums">
            {analysis.severity_counts.moderate} Moderate
          </span>
          <span className="inline-flex items-center gap-1 pl-1 text-[#0F766E] group-hover:translate-x-0.5 transition-transform">
            Details
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>
      </section>

      {/* Primary KPI Grid (8 core indicators) */}
      <section aria-label="Key financial indicators">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <MetricCard
            label="Credit Score (Input)"
            value={metrics.credit_score !== null ? String(metrics.credit_score) : 'Not Provided'}
            subtitle={
              metrics.credit_score !== null
                ? 'User-entered illustrative value — not calculated by FinSight.'
                : 'Optional input. FinSight never generates synthetic scores.'
            }
            icon={Gauge}
            tone="teal"
            badge={<StatusBadge variant="neutral" label="User Input" showDot={false} />}
          />
          <MetricCard
            label="Credit Utilization"
            value={
              metrics.total_credit_limit > 0 ? formatPercent(metrics.credit_utilization_pct) : 'N/A'
            }
            subtitle={
              metrics.total_credit_limit > 0
                ? `${formatINR(metrics.total_credit_card_balance)} of ${formatINR(metrics.total_credit_limit)} limit`
                : 'No credit cards reported'
            }
            icon={Percent}
            tone={
              metrics.credit_utilization_pct > 50
                ? 'danger'
                : metrics.credit_utilization_pct > 30
                  ? 'warning'
                  : 'emerald'
            }
            badge={
              metrics.total_credit_limit > 0 ? (
                <StatusBadge
                  variant={utilSeverity}
                  label={metrics.credit_utilization_status}
                  showDot={false}
                />
              ) : null
            }
          />
          <MetricCard
            label="Total Outstanding Debt"
            value={formatINR(metrics.total_outstanding_debt)}
            subtitle={`${formatINR(metrics.total_credit_card_balance)} cards • ${formatINR(metrics.total_loan_balance)} loans`}
            icon={IndianRupee}
            tone="default"
          />
          <MetricCard
            label="Monthly EMI & Minimums"
            value={formatINR(metrics.total_monthly_obligations)}
            subtitle={`Est. monthly interest: ${formatINR(metrics.estimated_monthly_interest)}/mo`}
            icon={CreditCard}
            tone="default"
          />
          <MetricCard
            label="Debt-to-Income Ratio"
            value={formatPercent(metrics.debt_to_income_pct)}
            subtitle={`${formatINR(metrics.total_monthly_obligations)} ÷ ${formatINR(metrics.monthly_income)} income`}
            icon={ShieldAlert}
            tone={
              metrics.debt_to_income_pct > 36
                ? 'danger'
                : metrics.debt_to_income_pct > 20
                  ? 'warning'
                  : 'emerald'
            }
            badge={<StatusBadge variant={dtiSeverity} label={dtiLabel} showDot={false} />}
          />
          <MetricCard
            label="Repayment Capacity"
            value={
              metrics.budget_covers_minimums
                ? formatINR(metrics.available_extra_repayment)
                : `-${formatINR(metrics.budget_shortfall)}`
            }
            subtitle={
              metrics.budget_covers_minimums
                ? `Extra above minimums (budget ${formatINR(metrics.monthly_repayment_budget)}/mo)`
                : `Budget is ${formatINR(metrics.budget_shortfall)} below required minimums`
            }
            icon={Wallet}
            tone={metrics.budget_covers_minimums ? 'emerald' : 'danger'}
            badge={
              <StatusBadge
                variant={metrics.budget_covers_minimums ? 'low' : 'critical'}
                label={metrics.budget_covers_minimums ? 'Covered' : 'Shortfall'}
                showDot={false}
              />
            }
          />
          <MetricCard
            label="Delayed Payments (12m)"
            value={String(metrics.delayed_payments_12m)}
            subtitle={
              metrics.delayed_payments_12m > 0
                ? 'Enable autopay to protect payment history.'
                : 'No delayed payments reported in 12 months.'
            }
            icon={CalendarClock}
            tone={metrics.delayed_payments_12m > 0 ? 'warning' : 'emerald'}
            badge={
              <StatusBadge
                variant={
                  metrics.delayed_payments_12m >= 3
                    ? 'critical'
                    : metrics.delayed_payments_12m >= 1
                      ? 'high'
                      : 'low'
                }
                label={metrics.delayed_payments_12m === 0 ? 'On-time' : 'Flagged'}
                showDot={false}
              />
            }
          />
          <MetricCard
            label="Recent Credit Enquiries"
            value={String(metrics.recent_enquiries)}
            subtitle={
              metrics.recent_enquiries >= 3
                ? 'Pause new credit applications for 6–12 months.'
                : 'Normal credit application activity.'
            }
            icon={Search}
            tone={metrics.recent_enquiries >= 3 ? 'warning' : 'teal'}
            badge={
              <StatusBadge
                variant={
                  metrics.recent_enquiries >= 5
                    ? 'high'
                    : metrics.recent_enquiries >= 3
                      ? 'moderate'
                      : 'low'
                }
                label={
                  metrics.recent_enquiries >= 5
                    ? 'Frequent'
                    : metrics.recent_enquiries >= 3
                      ? 'Moderate'
                      : 'Low'
                }
                showDot={false}
              />
            }
          />
        </div>
      </section>

      {/* Charts Row 1: Debt Distribution + Utilization Gauge */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="card-surface p-6 lg:col-span-7 flex flex-col">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="section-title">Debt Distribution by Account</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Share of total outstanding balance across active credit cards and loans.
              </p>
            </div>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-[#0B1F3A] tabular-nums">
              {formatINR(metrics.total_outstanding_debt)}
            </span>
          </div>

          {pieData.length === 0 ? (
            <div className="mt-4 flex-1 flex items-center">
              <div className="w-full">
                <EmptyState
                  title="No active debt balances"
                  description="All reported accounts have ₹0 outstanding balance."
                  action={
                    <button
                      type="button"
                      onClick={() => navigate('/onboarding')}
                      className="btn-secondary text-xs py-1.5"
                    >
                      Review Accounts
                    </button>
                  }
                />
              </div>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-5 items-center flex-1">
              <div className="relative h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={86}
                      paddingAngle={2.5}
                      stroke="none"
                    >
                      {pieData.map((entry, idx) => (
                        <Cell
                          key={entry.name}
                          fill={CHART_COLORS[idx % CHART_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const item = payload[0].payload as (typeof pieData)[number];
                        const idx = pieData.findIndex((d) => d.name === item.name);
                        return (
                          <ChartTooltipCard
                            title={item.shortName}
                            subtitle={`${item.accountType} • ${item.apr.toFixed(1)}% APR`}
                            rows={[
                              {
                                label: 'Outstanding',
                                value: formatINR(item.value),
                                color: CHART_COLORS[Math.max(0, idx) % CHART_COLORS.length],
                              },
                              { label: 'Share of Debt', value: `${item.share.toFixed(1)}%` },
                              {
                                label: 'Est. Monthly Interest',
                                value: `${formatINR(item.monthlyInterest)}/mo`,
                              },
                            ]}
                          />
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Total Debt
                  </span>
                  <span className="mt-0.5 font-display text-base font-bold text-[#0B1F3A] tabular-nums">
                    {formatINRCompact(metrics.total_outstanding_debt)}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                {pieData.map((item, idx) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[#F8FAFC] px-3.5 py-2.5 border border-[#E4EAF1]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#0B1F3A]">
                          {item.shortName}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {item.apr.toFixed(1)}% APR
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-bold text-[#0B1F3A] tabular-nums">
                        {formatINR(item.value)}
                      </div>
                      <div className="text-[11px] font-medium text-slate-500 tabular-nums">
                        {item.share.toFixed(1)}%
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="card-surface p-6 lg:col-span-5 flex flex-col justify-between">
          <div>
            <h2 className="section-title">Credit Utilization Indicator</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Total revolving card balance relative to combined credit limits (30% benchmark shown).
            </p>
          </div>
          <div className="mt-5">
            <CreditUtilizationGauge
              utilizationPct={metrics.credit_utilization_pct}
              used={metrics.total_credit_card_balance}
              limit={metrics.total_credit_limit}
              status={metrics.credit_utilization_status}
            />
          </div>
        </section>
      </div>

      {/* Charts Row 2: Outstanding Balances & Monthly Debt Obligations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="card-surface p-6">
          <h2 className="section-title">Outstanding Balances by Account</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Principal and revolving balances currently accruing interest.
          </p>
          <div className="mt-5 h-64">
            {barData.length === 0 ? (
              <EmptyState
                title="No accounts added"
                description="Add a credit card or loan in your financial profile to compare balances."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} margin={{ top: 8, right: 12, left: 4, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EDF2F7" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatINRCompact(Number(v))}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(15, 118, 110, 0.05)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const item = payload[0].payload as (typeof barData)[number];
                      return (
                        <ChartTooltipCard
                          title={item.name}
                          subtitle={`${item.accountType} • ${item.apr.toFixed(1)}% APR`}
                          rows={[
                            {
                              label: 'Outstanding Balance',
                              value: formatINR(item.balance),
                              color: item.apr >= 25 ? '#0F766E' : '#0B1F3A',
                            },
                            { label: 'Share of Debt', value: `${item.share.toFixed(1)}%` },
                            {
                              label: 'Est. Monthly Interest',
                              value: `${formatINR(item.monthlyInterest)}/mo`,
                            },
                          ]}
                        />
                      );
                    }}
                  />
                  <Bar dataKey="balance" radius={[8, 8, 0, 0]} maxBarSize={56}>
                    {barData.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={CHART_COLORS[idx % CHART_COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="card-surface p-6">
          <h2 className="section-title">Monthly Debt Obligations</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Required minimum card payment and scheduled loan EMIs per month.
          </p>
          <div className="mt-5 h-64">
            {barData.length === 0 ? (
              <EmptyState
                title="No monthly obligations"
                description="Add accounts with EMIs or minimum payments to view monthly commitments."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} margin={{ top: 8, right: 12, left: 4, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EDF2F7" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatINRCompact(Number(v))}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(13, 148, 136, 0.06)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const item = payload[0].payload as (typeof barData)[number];
                      const principalCover = Math.max(
                        0,
                        item.monthlyObligation - item.monthlyInterest
                      );
                      return (
                        <ChartTooltipCard
                          title={item.name}
                          subtitle={`${item.accountType} • ${item.apr.toFixed(1)}% APR`}
                          rows={[
                            {
                              label: 'Required Payment',
                              value: `${formatINR(item.monthlyObligation)}/mo`,
                              color: '#0D9488',
                            },
                            {
                              label: 'Est. Monthly Interest',
                              value: `${formatINR(item.monthlyInterest)}/mo`,
                            },
                            {
                              label: 'Toward Principal',
                              value: `${formatINR(principalCover)}/mo`,
                            },
                          ]}
                        />
                      );
                    }}
                  />
                  <Bar
                    dataKey="monthlyObligation"
                    fill="#0D9488"
                    radius={[8, 8, 0, 0]}
                    maxBarSize={56}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Diagnostic Highlights */}
      <section className="card-surface p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50 text-orange-600 ring-1 ring-inset ring-orange-200/70">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div>
              <h2 className="section-title">Credit Health Diagnostic Highlights</h2>
              <p className="text-xs text-slate-500">
                Top 3 prioritized findings from FinSight’s 6-rule transparent engine.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/diagnostics')}
            className="btn-teal-soft py-1.5 px-3 text-xs self-start sm:self-auto"
          >
            View all 6 rule checks
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {risk_factors.slice(0, 3).map((factor) => (
            <div
              key={factor.id}
              className="card-subtle p-4.5 flex flex-col justify-between gap-3.5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-5 px-1.5 items-center justify-center rounded bg-white text-[10px] font-bold text-[#0B1F3A] ring-1 ring-slate-200 tabular-nums">
                      P{factor.priority}
                    </span>
                    <StatusBadge
                      variant={factor.severity}
                      label={factor.severity.toUpperCase()}
                    />
                  </div>
                  <span className="text-xs font-bold text-[#0B1F3A] tabular-nums">
                    {factor.metric_value}
                  </span>
                </div>
                <h3 className="mt-3 text-sm font-bold text-[#0B1F3A]">{factor.name}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {factor.explanation}
                </p>
              </div>
              <div className="rounded-lg bg-white border border-[#E4EAF1] px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">
                  Recommended Step
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#0B1F3A]">
                  {factor.recommended_action}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <DisclaimerBanner text={analysis.disclaimer} compact />
    </div>
  );
};
