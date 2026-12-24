import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RotateCcw, Sparkles, TrendingDown } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api/client';
import { ChartTooltipCard } from '../components/ChartTooltip';
import { DisclaimerBanner } from '../components/DisclaimerBanner';
import { ErrorPanel, PageSkeleton } from '../components/LoadingState';
import { StatusBadge } from '../components/StatusBadge';
import { useProfile } from '../context/ProfileContext';
import type { SimulationResult, StrategyType } from '../types/finsight';
import { formatINR, formatINRCompact, formatMonths } from '../utils/format';

function sliderTrackStyle(value: number, max: number): React.CSSProperties {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return {
    background: `linear-gradient(to right, #0F766E 0%, #0F766E ${pct}%, #E2E8F0 ${pct}%, #E2E8F0 100%)`,
  };
}

export const SimulatorPage: React.FC = () => {
  const { activeProfile } = useProfile();

  const [strategy, setStrategy] = useState<StrategyType>('avalanche');
  const [monthlyBudget, setMonthlyBudget] = useState<number>(22000);
  const [additionalMonthly, setAdditionalMonthly] = useState<number>(3000);
  const [lumpSum, setLumpSum] = useState<number>(0);

  const [result, setResult] = useState<SimulationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeProfile) return;
    setMonthlyBudget(activeProfile.monthly_repayment_budget);
    setAdditionalMonthly(3000);
    setLumpSum(0);
    setStrategy('avalanche');
  }, [activeProfile?.id]);

  useEffect(() => {
    if (!activeProfile) return;
    const handle = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await api.runSimulation({
          profile_id: activeProfile.id,
          strategy,
          monthly_budget: Math.max(0, monthlyBudget),
          additional_monthly_payment: Math.max(0, additionalMonthly),
          lump_sum_payment: Math.max(0, lumpSum),
        });
        setResult(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to run simulation.');
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => window.clearTimeout(handle);
  }, [activeProfile?.id, strategy, monthlyBudget, additionalMonthly, lumpSum]);

  const totalDebt = useMemo(() => {
    if (!activeProfile) return 250000;
    return (
      activeProfile.credit_cards.reduce((s, c) => s + c.outstanding_balance, 0) +
      activeProfile.loans.reduce((s, l) => s + l.outstanding_principal, 0)
    );
  }, [activeProfile]);

  const maxBudgetSlider = Math.max(
    60000,
    Math.ceil((activeProfile?.monthly_income ?? 60000) / 5000) * 5000
  );
  const maxLumpSlider = Math.max(50000, Math.ceil(totalDebt / 10000) * 10000);

  const chartData = useMemo(() => {
    if (!result) return [];
    const baseSched = result.baseline.feasible ? result.baseline.schedule : [];
    const simSched = result.simulated.feasible ? result.simulated.schedule : [];
    const maxLen = Math.max(baseSched.length, simSched.length);
    const rows = [];
    for (let i = 0; i < maxLen; i += 1) {
      rows.push({
        month: i,
        label: baseSched[i]?.label ?? simSched[i]?.label ?? `M${i}`,
        Baseline: baseSched[i] ? baseSched[i].total_balance : 0,
        Simulated: simSched[i] ? simSched[i].total_balance : 0,
      });
    }
    return rows;
  }, [result]);

  const handleReset = () => {
    if (!activeProfile) return;
    setMonthlyBudget(activeProfile.monthly_repayment_budget);
    setAdditionalMonthly(0);
    setLumpSum(0);
  };

  if (loading && !result) return <PageSkeleton cards={3} showCharts />;
  if (error && !result) return <ErrorPanel message={error} />;
  if (!result || !activeProfile) return null;

  const { baseline, simulated, delta } = result;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="page-title">What-If Financial Simulator</h1>
          <p className="page-subtitle">
            Adjust monthly repayment budget, extra monthly contributions, or one-time lump sums to
            model exact outcomes from FinSight’s amortization engine.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200/80">
            <button
              type="button"
              onClick={() => setStrategy('avalanche')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                strategy === 'avalanche'
                  ? 'bg-white text-[#0F766E] shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              Avalanche
            </button>
            <button
              type="button"
              onClick={() => setStrategy('snowball')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                strategy === 'snowball'
                  ? 'bg-white text-[#0B1F3A] shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              Snowball
            </button>
          </div>
          <button type="button" onClick={handleReset} className="btn-secondary py-2 px-3.5">
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Main Simulator Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls Panel */}
        <section className="card-surface p-6 lg:col-span-5 space-y-6">
          <div className="border-b border-slate-100 pb-3.5">
            <h2 className="section-title">Scenario Controls</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Baseline budget:{' '}
              <strong className="text-[#0B1F3A] tabular-nums">
                {formatINR(activeProfile.monthly_repayment_budget)}/mo
              </strong>{' '}
              • Pre-debt surplus:{' '}
              <strong className="text-[#0B1F3A] tabular-nums">
                {formatINR(result.monthly_surplus_before_debt)}/mo
              </strong>
            </p>
          </div>

          {/* Quick Scenario Presets */}
          <div>
            <p className="eyebrow mb-2">Quick Scenarios</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setMonthlyBudget(activeProfile.monthly_repayment_budget);
                  setAdditionalMonthly(0);
                  setLumpSum(0);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-300 hover:bg-teal-50 cursor-pointer"
              >
                Baseline
              </button>
              <button
                type="button"
                onClick={() => {
                  setMonthlyBudget(activeProfile.monthly_repayment_budget);
                  setAdditionalMonthly(3000);
                  setLumpSum(0);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-300 hover:bg-teal-50 cursor-pointer"
              >
                +₹3,000/mo
              </button>
              <button
                type="button"
                onClick={() => {
                  setMonthlyBudget(activeProfile.monthly_repayment_budget);
                  setAdditionalMonthly(5000);
                  setLumpSum(20000);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-300 hover:bg-teal-50 cursor-pointer"
              >
                +₹5k/mo &amp; ₹20k lump
              </button>
            </div>
          </div>

          {/* Monthly Repayment Budget */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="sim-budget" className="text-xs font-semibold text-slate-700">
                Base Monthly Repayment Budget
              </label>
              <input
                id="sim-budget"
                type="number"
                min="0"
                step="500"
                value={monthlyBudget}
                onChange={(e) => setMonthlyBudget(Math.max(0, Number(e.target.value) || 0))}
                className="w-28 rounded-lg border border-[#D5DDE7] px-2.5 py-1 text-right text-sm font-bold text-[#0B1F3A] tabular-nums focus:border-[#0F766E] focus:outline-none"
              />
            </div>
            <input
              type="range"
              className="finsight-slider"
              style={sliderTrackStyle(monthlyBudget, maxBudgetSlider)}
              min={0}
              max={maxBudgetSlider}
              step={500}
              value={Math.min(monthlyBudget, maxBudgetSlider)}
              onChange={(e) => setMonthlyBudget(Number(e.target.value))}
            />
            <div className="flex justify-between text-[10px] font-medium text-slate-400 tabular-nums">
              <span>₹0</span>
              <span>{formatINRCompact(maxBudgetSlider)}</span>
            </div>
          </div>

          {/* Additional Monthly Repayment */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="sim-additional" className="text-xs font-semibold text-slate-700">
                Additional Monthly Repayment
              </label>
              <input
                id="sim-additional"
                type="number"
                min="0"
                step="500"
                value={additionalMonthly}
                onChange={(e) => setAdditionalMonthly(Math.max(0, Number(e.target.value) || 0))}
                className="w-28 rounded-lg border border-[#D5DDE7] px-2.5 py-1 text-right text-sm font-bold text-[#0F766E] tabular-nums focus:border-[#0F766E] focus:outline-none"
              />
            </div>
            <input
              type="range"
              className="finsight-slider"
              style={sliderTrackStyle(additionalMonthly, 25000)}
              min={0}
              max={25000}
              step={500}
              value={Math.min(additionalMonthly, 25000)}
              onChange={(e) => setAdditionalMonthly(Number(e.target.value))}
            />
            <div className="flex justify-between text-[10px] font-medium text-slate-400 tabular-nums">
              <span>+₹0</span>
              <span>+₹25k/mo</span>
            </div>
          </div>

          {/* Lump-sum Payment */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="sim-lump" className="text-xs font-semibold text-slate-700">
                Optional One-Time Lump Sum
              </label>
              <input
                id="sim-lump"
                type="number"
                min="0"
                step="1000"
                value={lumpSum}
                onChange={(e) => setLumpSum(Math.max(0, Number(e.target.value) || 0))}
                className="w-28 rounded-lg border border-[#D5DDE7] px-2.5 py-1 text-right text-sm font-bold text-[#0B1F3A] tabular-nums focus:border-[#0F766E] focus:outline-none"
              />
            </div>
            <input
              type="range"
              className="finsight-slider"
              style={sliderTrackStyle(lumpSum, maxLumpSlider)}
              min={0}
              max={maxLumpSlider}
              step={2000}
              value={Math.min(lumpSum, maxLumpSlider)}
              onChange={(e) => setLumpSum(Number(e.target.value))}
            />
            <div className="flex justify-between text-[10px] font-medium text-slate-400 tabular-nums">
              <span>₹0</span>
              <span>{formatINRCompact(maxLumpSlider)}</span>
            </div>
          </div>

          <div className="card-subtle p-4 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-600">Effective Monthly Payment</span>
              <span className="font-bold text-[#0B1F3A] tabular-nums">
                {formatINR(delta.effective_monthly_budget)}/mo
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Change vs Baseline</span>
              <span
                className={`font-bold tabular-nums ${
                  delta.monthly_budget_change >= 0 ? 'text-[#0F766E]' : 'text-rose-700'
                }`}
              >
                {delta.monthly_budget_change >= 0 ? '+' : ''}
                {formatINR(delta.monthly_budget_change)}/mo
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Debt Remaining After Lump Sum</span>
              <span className="font-bold text-[#0B1F3A] tabular-nums">
                {formatINR(delta.remaining_debt_after_lump_sum)}
              </span>
            </div>
          </div>

          {delta.exceeds_monthly_surplus && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <span className="leading-relaxed">
                Effective budget exceeds your income minus essentials (
                {formatINR(result.monthly_surplus_before_debt)}) by{' '}
                <strong>{formatINR(delta.surplus_gap)}</strong>.
              </span>
            </div>
          )}
        </section>

        {/* Results Panel */}
        <div className="lg:col-span-7 space-y-6">
          {/* Insight Banner */}
          <div
            className={`rounded-2xl border p-4.5 flex items-start gap-3 ${
              simulated.feasible
                ? 'border-teal-200 bg-teal-50/75 text-[#0B1F3A]'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            {simulated.feasible ? (
              <Sparkles className="h-5 w-5 shrink-0 text-[#0F766E] mt-0.5" />
            ) : (
              <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
            )}
            <div className="flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">
                  {simulated.strategy_label} Projection
                </span>
                {loading && <span className="text-[11px] text-slate-500">Recalculating…</span>}
              </div>
              <p className="mt-1 text-sm font-medium leading-relaxed">{result.insight}</p>
            </div>
          </div>

          {/* Side-by-Side Comparison Table Card */}
          <section className="card-surface p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="section-title">Original vs Simulated Comparison</h2>
              <StatusBadge
                variant={simulated.feasible ? 'low' : 'critical'}
                label={simulated.feasible ? 'Feasible Plan' : 'Infeasible'}
              />
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 text-left">Metric</th>
                    <th className="py-2.5 text-right">Original Plan</th>
                    <th className="py-2.5 text-right text-[#0F766E]">Simulated Plan</th>
                    <th className="py-2.5 text-right">Impact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  <tr>
                    <td className="py-3 font-medium text-slate-700">Debt-Free Date</td>
                    <td className="py-3 text-right text-slate-600">
                      {baseline.feasible ? baseline.debt_free_date : 'Infeasible'}
                    </td>
                    <td className="py-3 text-right font-bold text-[#0B1F3A]">
                      {simulated.feasible ? simulated.debt_free_date : 'Infeasible'}
                    </td>
                    <td className="py-3 text-right font-semibold text-[#0F766E]">
                      {delta.months_saved !== null
                        ? delta.months_saved > 0
                          ? `${delta.months_saved} mo faster`
                          : delta.months_saved < 0
                            ? `${Math.abs(delta.months_saved)} mo slower`
                            : 'No change'
                        : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 font-medium text-slate-700">Payoff Duration</td>
                    <td className="py-3 text-right text-slate-600">
                      {baseline.feasible ? formatMonths(baseline.months_to_debt_free) : '—'}
                    </td>
                    <td className="py-3 text-right font-bold text-[#0B1F3A]">
                      {simulated.feasible ? formatMonths(simulated.months_to_debt_free) : '—'}
                    </td>
                    <td className="py-3 text-right text-slate-500">
                      {delta.months_saved !== null
                        ? `${delta.months_saved >= 0 ? '-' : '+'}${Math.abs(delta.months_saved)} mo`
                        : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 font-medium text-slate-700">Estimated Interest Cost</td>
                    <td className="py-3 text-right text-slate-600">
                      {baseline.feasible ? formatINR(baseline.total_interest_paid, 2) : '—'}
                    </td>
                    <td className="py-3 text-right font-bold text-[#0B1F3A]">
                      {simulated.feasible ? formatINR(simulated.total_interest_paid, 2) : '—'}
                    </td>
                    <td
                      className={`py-3 text-right font-semibold ${
                        (delta.interest_saved ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {delta.interest_saved !== null
                        ? delta.interest_saved >= 0
                          ? `Save ${formatINR(delta.interest_saved, 2)}`
                          : `+${formatINR(Math.abs(delta.interest_saved), 2)}`
                        : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 font-medium text-slate-700">Total Amount Repaid</td>
                    <td className="py-3 text-right text-slate-600">
                      {baseline.feasible ? formatINR(baseline.total_amount_repaid, 2) : '—'}
                    </td>
                    <td className="py-3 text-right font-bold text-[#0B1F3A]">
                      {simulated.feasible ? formatINR(simulated.total_amount_repaid, 2) : '—'}
                    </td>
                    <td
                      className={`py-3 text-right font-semibold ${
                        (delta.total_repayment_difference ?? 0) >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {delta.total_repayment_difference !== null
                        ? delta.total_repayment_difference >= 0
                          ? `-${formatINR(delta.total_repayment_difference, 2)}`
                          : `+${formatINR(Math.abs(delta.total_repayment_difference), 2)}`
                        : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 font-medium text-slate-700">
                      Remaining Debt (After Lump Sum)
                    </td>
                    <td className="py-3 text-right text-slate-600">{formatINR(totalDebt)}</td>
                    <td className="py-3 text-right font-bold text-[#0B1F3A]">
                      {formatINR(delta.remaining_debt_after_lump_sum)}
                    </td>
                    <td className="py-3 text-right font-semibold text-[#0F766E]">
                      {simulated.lump_sum_applied > 0
                        ? `-${formatINR(simulated.lump_sum_applied)}`
                        : '₹0'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Chart */}
          {chartData.length > 0 && (
            <section className="card-surface p-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="section-title flex items-center gap-2">
                    <TrendingDown className="h-4.5 w-4.5 text-[#0F766E]" />
                    Remaining Balance Projection
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Baseline repayment trajectory compared with your simulated scenario.
                  </p>
                </div>
              </div>

              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                    <defs>
                      <linearGradient id="simFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0D9488" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#0D9488" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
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
                        const diff = pt.Baseline - pt.Simulated;
                        return (
                          <ChartTooltipCard
                            title={`${pt.label} (Month ${pt.month})`}
                            rows={[
                              ...(baseline.feasible
                                ? [
                                    {
                                      label: 'Original Plan',
                                      value: formatINR(pt.Baseline, 2),
                                      color: '#64748B',
                                    },
                                  ]
                                : []),
                              ...(simulated.feasible
                                ? [
                                    {
                                      label: 'Simulated Plan',
                                      value: formatINR(pt.Simulated, 2),
                                      color: '#0F766E',
                                    },
                                  ]
                                : []),
                            ]}
                            footer={
                              baseline.feasible && simulated.feasible && Math.abs(diff) > 1
                                ? diff > 0
                                  ? `Debt lower by ${formatINR(diff, 2)}`
                                  : `Debt higher by ${formatINR(Math.abs(diff), 2)}`
                                : undefined
                            }
                          />
                        );
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    {baseline.feasible && (
                      <Area
                        type="monotone"
                        dataKey="Baseline"
                        stroke="#64748B"
                        strokeWidth={2}
                        strokeDasharray="5 4"
                        fill="none"
                      />
                    )}
                    {simulated.feasible && (
                      <Area
                        type="monotone"
                        dataKey="Simulated"
                        stroke="#0F766E"
                        strokeWidth={2.5}
                        fill="url(#simFill)"
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}
        </div>
      </div>

      <DisclaimerBanner text={result.disclaimer} compact />
    </div>
  );
};
