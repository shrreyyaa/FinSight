import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  RotateCcw,
  Sparkles,
  TrendingDown,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api/client';
import { ChartTooltipCard } from '../components/ChartTooltip';
import { DisclaimerBanner } from '../components/DisclaimerBanner';
import { EmptyState, ErrorPanel, PageSkeleton } from '../components/LoadingState';
import { StatusBadge } from '../components/StatusBadge';
import { useProfile } from '../context/ProfileContext';
import type { OptimizationComparison, StrategyResult } from '../types/finsight';
import { formatINR, formatINRCompact, formatMonths } from '../utils/format';

export const OptimizerPage: React.FC = () => {
  const { activeProfile } = useProfile();
  const [budgetInput, setBudgetInput] = useState('');
  const [lumpSumInput, setLumpSumInput] = useState('0');
  const [comparison, setComparison] = useState<OptimizationComparison | null>(null);
  const [activeTab, setActiveTab] = useState<'avalanche' | 'snowball'>('avalanche');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchComparison = async (budgetOverride?: number, lumpOverride?: number) => {
    if (!activeProfile) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.compareStrategies({
        profile_id: activeProfile.id,
        monthly_budget: budgetOverride,
        lump_sum: lumpOverride ?? 0,
      });
      setComparison(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not run repayment optimizer.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!activeProfile) return;
    setBudgetInput(String(activeProfile.monthly_repayment_budget));
    setLumpSumInput('0');
    void fetchComparison(activeProfile.monthly_repayment_budget, 0);
  }, [activeProfile?.id]);

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    const budget = Number(budgetInput);
    const lump = Number(lumpSumInput);
    if (!Number.isFinite(budget) || budget < 0) {
      setError('Monthly repayment budget must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(lump) || lump < 0) {
      setError('Optional lump-sum payment must be 0 or greater.');
      return;
    }
    void fetchComparison(budget, lump);
  };

  const handleReset = () => {
    if (!activeProfile) return;
    setBudgetInput(String(activeProfile.monthly_repayment_budget));
    setLumpSumInput('0');
    void fetchComparison(activeProfile.monthly_repayment_budget, 0);
  };

  const chartData = useMemo(() => {
    if (!comparison || !comparison.snowball.feasible || !comparison.avalanche.feasible) {
      return [];
    }
    const maxLen = Math.max(
      comparison.snowball.schedule.length,
      comparison.avalanche.schedule.length
    );
    const rows = [];
    for (let i = 0; i < maxLen; i += 1) {
      const snowSnap = comparison.snowball.schedule[i];
      const avalSnap = comparison.avalanche.schedule[i];
      rows.push({
        label: avalSnap?.label ?? snowSnap?.label ?? `M${i}`,
        month: i,
        Snowball: snowSnap ? snowSnap.total_balance : 0,
        Avalanche: avalSnap ? avalSnap.total_balance : 0,
      });
    }
    return rows;
  }, [comparison]);

  if (loading && !comparison) return <PageSkeleton cards={2} showCharts />;
  if (error && !comparison) return <ErrorPanel message={error} onRetry={handleReset} />;
  if (!comparison) return null;

  const selectedResult: StrategyResult =
    activeTab === 'avalanche' ? comparison.avalanche : comparison.snowball;
  const bothFeasible = comparison.snowball.feasible && comparison.avalanche.feasible;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Debt Optimization Engine</h1>
        <p className="page-subtitle">
          Genuine month-by-month comparison between <strong>Debt Snowball</strong> and{' '}
          <strong>Debt Avalanche</strong> with automatic payment rollover as each account clears.
        </p>
      </div>

      {/* Controls Bar */}
      <form
        onSubmit={handleApply}
        className="card-surface p-5 flex flex-col md:flex-row md:items-end gap-4"
      >
        <label className="field-label flex-1">
          <span>Monthly Repayment Budget (₹)</span>
          <input
            type="number"
            min="0"
            step="500"
            value={budgetInput}
            onChange={(e) => setBudgetInput(e.target.value)}
            className="field-input mt-1.5 font-semibold tabular-nums"
          />
        </label>
        <label className="field-label flex-1">
          <span>Optional Upfront Lump Sum (₹)</span>
          <input
            type="number"
            min="0"
            step="1000"
            value={lumpSumInput}
            onChange={(e) => setLumpSumInput(e.target.value)}
            className="field-input mt-1.5 font-semibold tabular-nums"
          />
        </label>
        <div className="flex items-center gap-2.5">
          <button type="submit" disabled={loading} className="btn-primary py-2.5 px-5">
            {loading ? 'Recalculating…' : 'Compare'}
          </button>
          <button type="button" onClick={handleReset} className="btn-secondary py-2.5 px-4">
            <RotateCcw className="h-4 w-4" />
            Reset
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {/* Comparison Verdict or Infeasibility Alert */}
      {bothFeasible ? (
        <div className="rounded-2xl border border-teal-200 bg-teal-50/75 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#0F766E] ring-1 ring-teal-200/70">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">
                Optimization Verdict
              </p>
              <p className="mt-1 text-sm font-semibold text-[#0B1F3A]">
                {comparison.comparison_summary}
              </p>
            </div>
          </div>
          <div className="shrink-0 rounded-xl bg-white px-4 py-2.5 border border-teal-100 sm:text-right">
            <p className="text-[11px] font-medium text-slate-500">Avalanche Interest Savings</p>
            <p className="font-display text-lg font-bold text-[#0F766E] tabular-nums">
              {formatINR(comparison.interest_savings_with_avalanche, 2)}
            </p>
          </div>
        </div>
      ) : (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-5 flex items-start gap-3.5"
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
          <div>
            <h2 className="font-display text-sm font-bold text-rose-900">
              Repayment Plan Currently Infeasible
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-rose-800">
              {comparison.comparison_summary}
            </p>
            <p className="mt-2 text-xs text-rose-700">
              FinSight refuses to display a fake debt-free date when your budget cannot cover
              minimum payments or monthly accrued interest.
            </p>
          </div>
        </div>
      )}

      {/* Side-by-Side Strategy Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {(
          [
            {
              key: 'snowball' as const,
              data: comparison.snowball,
              accent: 'border-t-4 border-t-[#0B1F3A]',
              badge:
                comparison.recommended_strategy === 'snowball'
                  ? { variant: 'low' as const, label: 'Lowest Cost' }
                  : { variant: 'neutral' as const, label: 'Smallest Balance First' },
            },
            {
              key: 'avalanche' as const,
              data: comparison.avalanche,
              accent: 'border-t-4 border-t-[#0F766E]',
              badge:
                comparison.recommended_strategy === 'avalanche'
                  ? { variant: 'demo' as const, label: 'Recommended • Lowest Interest' }
                  : { variant: 'neutral' as const, label: 'Highest APR First' },
            },
          ]
        ).map(({ key, data, accent, badge }) => (
          <section key={key} className={`card-surface p-6 ${accent} flex flex-col justify-between`}>
            <div>
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-xl font-bold text-[#0B1F3A]">
                    {data.strategy_label}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">{data.description}</p>
                </div>
                <StatusBadge variant={badge.variant} label={badge.label} showDot={false} />
              </div>

              {data.feasible ? (
                <>
                  <div className="mt-5 grid grid-cols-2 gap-3.5">
                    <div className="card-subtle p-3.5">
                      <p className="text-[11px] font-medium text-slate-500">Debt-Free Timeline</p>
                      <p className="mt-1 font-display text-lg font-bold text-[#0B1F3A] tabular-nums">
                        {formatMonths(data.months_to_debt_free)}
                      </p>
                      <p className="text-[11px] text-slate-500">Est. {data.debt_free_date}</p>
                    </div>
                    <div className="card-subtle p-3.5">
                      <p className="text-[11px] font-medium text-slate-500">Total Interest Paid</p>
                      <p className="mt-1 font-display text-lg font-bold text-[#0B1F3A] tabular-nums">
                        {formatINR(data.total_interest_paid, 2)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Principal: {formatINR(data.total_principal_repaid)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between rounded-xl border border-[#E4EAF1] bg-white px-4 py-2.5 text-xs">
                    <span className="font-medium text-slate-600">Total Amount Repaid</span>
                    <span className="font-bold text-[#0B1F3A] tabular-nums">
                      {formatINR(data.total_amount_repaid, 2)}
                    </span>
                  </div>

                  <div className="mt-5">
                    <p className="eyebrow">Repayment Priority Order</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {data.repayment_order.map((acctName, idx) => (
                        <React.Fragment key={acctName}>
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-[#0B1F3A]">
                            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white text-[10px] font-bold text-[#0F766E] ring-1 ring-slate-200">
                              {idx + 1}
                            </span>
                            {acctName.replace(' (Demo)', '')}
                          </span>
                          {idx < data.repayment_order.length - 1 && (
                            <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>

                  {data.warnings.length > 0 && (
                    <div className="mt-4 space-y-1.5">
                      {data.warnings.map((w, idx) => (
                        <p
                          key={idx}
                          className="rounded-lg bg-amber-50 border border-amber-200/80 px-3 py-2 text-[11px] leading-relaxed text-amber-900"
                        >
                          {w}
                        </p>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50/80 p-4 text-xs text-rose-800 space-y-2">
                  <p className="font-bold">Cannot calculate debt-free date</p>
                  <p className="leading-relaxed">{data.infeasibility_reason}</p>
                  <p className="tabular-nums font-medium">
                    Combined minimums: {formatINR(data.combined_minimum_payments)}/mo
                  </p>
                </div>
              )}
            </div>

            {data.feasible && (
              <div className="mt-5 pt-4 border-t border-slate-100 flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`text-xs font-semibold cursor-pointer transition-colors ${
                    activeTab === key
                      ? 'text-[#0F766E]'
                      : 'text-slate-500 hover:text-[#0B1F3A]'
                  }`}
                >
                  {activeTab === key ? 'Showing in table below ✓' : 'Inspect payoff schedule ↓'}
                </button>
              </div>
            )}
          </section>
        ))}
      </div>

      {/* Balance Payoff Trajectory Chart */}
      {bothFeasible && (
        <section className="card-surface p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="section-title flex items-center gap-2">
                <TrendingDown className="h-4.5 w-4.5 text-[#0F766E]" />
                Month-by-Month Balance Trajectory
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Remaining combined debt balance under both strategies until ₹0.
              </p>
            </div>
          </div>

          {chartData.length <= 1 ? (
            <div className="mt-4">
              <EmptyState
                title="No multi-month schedule needed"
                description="All active debt balances are already ₹0 or cleared by your upfront lump sum."
              />
            </div>
          ) : (
            <div className="mt-5 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 10, right: 20, left: 6, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EDF2F7" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    tickFormatter={(v) => formatINRCompact(Number(v))}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as (typeof chartData)[number];
                      const diff = pt.Snowball - pt.Avalanche;
                      return (
                        <ChartTooltipCard
                          title={`${pt.label} (Month ${pt.month})`}
                          rows={[
                            {
                              label: 'Debt Avalanche',
                              value: formatINR(pt.Avalanche, 2),
                              color: '#0F766E',
                            },
                            {
                              label: 'Debt Snowball',
                              value: formatINR(pt.Snowball, 2),
                              color: '#0B1F3A',
                            },
                          ]}
                          footer={
                            Math.abs(diff) > 1
                              ? diff > 0
                                ? `Avalanche balance lower by ${formatINR(diff, 2)}`
                                : `Snowball balance lower by ${formatINR(Math.abs(diff), 2)}`
                              : 'Balances match at this month'
                          }
                        />
                      );
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="Snowball"
                    stroke="#0B1F3A"
                    strokeWidth={2.2}
                    strokeDasharray="6 4"
                    dot={false}
                    activeDot={{ r: 5 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="Avalanche"
                    stroke="#0F766E"
                    strokeWidth={2.6}
                    dot={false}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      )}

      {/* Account-Level Payoff Table */}
      <section className="card-surface p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="section-title">Account-Level Payoff Breakdown</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Individual payoff dates, interest paid, and total repaid for each account.
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200/70 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setActiveTab('avalanche')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'avalanche'
                  ? 'bg-white text-[#0F766E] shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              Avalanche
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('snowball')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'snowball'
                  ? 'bg-white text-[#0B1F3A] shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              Snowball
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 pr-4">Order</th>
                <th className="py-3 pr-4">Account</th>
                <th className="py-3 pr-4 text-right">Starting Balance</th>
                <th className="py-3 pr-4 text-right">APR</th>
                <th className="py-3 pr-4 text-right">Min / EMI</th>
                <th className="py-3 pr-4 text-right">Interest Paid</th>
                <th className="py-3 pr-4 text-right">Total Repaid</th>
                <th className="py-3 text-right">Payoff Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {selectedResult.accounts.map((acct) => (
                <tr key={acct.account_id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3.5 pr-4 font-bold text-[#0F766E] tabular-nums">
                    #{acct.payoff_order}
                  </td>
                  <td className="py-3.5 pr-4">
                    <p className="font-semibold text-[#0B1F3A]">{acct.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {acct.account_type === 'credit_card' ? 'Credit Card' : 'Loan'}
                      {acct.lump_sum_applied > 0
                        ? ` • Lump sum ${formatINR(acct.lump_sum_applied)}`
                        : ''}
                    </p>
                  </td>
                  <td className="py-3.5 pr-4 text-right font-medium text-[#0B1F3A] tabular-nums">
                    {formatINR(acct.initial_balance)}
                  </td>
                  <td className="py-3.5 pr-4 text-right tabular-nums text-slate-700">
                    {acct.annual_interest_rate.toFixed(1)}%
                  </td>
                  <td className="py-3.5 pr-4 text-right tabular-nums text-slate-700">
                    {formatINR(acct.min_payment)}
                  </td>
                  <td className="py-3.5 pr-4 text-right font-medium text-slate-800 tabular-nums">
                    {formatINR(acct.total_interest_paid, 2)}
                  </td>
                  <td className="py-3.5 pr-4 text-right font-semibold text-[#0B1F3A] tabular-nums">
                    {formatINR(acct.total_amount_paid, 2)}
                  </td>
                  <td className="py-3.5 text-right whitespace-nowrap">
                    {acct.status === 'paid_off_already' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Paid Off
                      </span>
                    ) : acct.status === 'cleared_by_lump_sum' ? (
                      <StatusBadge variant="demo" label="Cleared Upfront" showDot={false} />
                    ) : acct.payoff_date ? (
                      <span className="text-xs font-semibold text-[#0B1F3A] tabular-nums">
                        {acct.payoff_date} ({acct.payoff_month}m)
                      </span>
                    ) : (
                      <StatusBadge variant="critical" label="Unpaid" showDot={false} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <DisclaimerBanner text={comparison.disclaimer} compact />
    </div>
  );
};
