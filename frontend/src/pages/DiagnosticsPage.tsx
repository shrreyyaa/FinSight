import React, { useEffect, useState } from 'react';
import { ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { api } from '../api/client';
import { DisclaimerBanner } from '../components/DisclaimerBanner';
import { EmptyState, ErrorPanel, PageSkeleton } from '../components/LoadingState';
import { StatusBadge } from '../components/StatusBadge';
import { useProfile } from '../context/ProfileContext';
import type { CreditHealthAnalysis, SeverityLevel } from '../types/finsight';

const FILTER_OPTIONS: { value: 'all' | SeverityLevel; label: string }[] = [
  { value: 'all', label: 'All Checks' },
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'low', label: 'Low / Healthy' },
];

export const DiagnosticsPage: React.FC = () => {
  const { activeProfile } = useProfile();
  const [analysis, setAnalysis] = useState<CreditHealthAnalysis | null>(null);
  const [filter, setFilter] = useState<'all' | SeverityLevel>('all');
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
      setError(err instanceof Error ? err.message : 'Unable to load diagnostic rules.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [activeProfile?.id]);

  if (loading && !analysis) return <PageSkeleton cards={4} showCharts={false} />;
  if (error && !analysis) return <ErrorPanel message={error} onRetry={load} />;
  if (!analysis) return null;

  const filtered =
    filter === 'all'
      ? analysis.risk_factors
      : analysis.risk_factors.filter((r) => r.severity === filter);

  const severityCards = [
    {
      key: 'critical' as const,
      label: 'Critical',
      style: 'bg-rose-50/80 border-rose-200 text-rose-800',
      activeRing: 'ring-2 ring-rose-500',
    },
    {
      key: 'high' as const,
      label: 'High Risk',
      style: 'bg-orange-50/80 border-orange-200 text-orange-800',
      activeRing: 'ring-2 ring-orange-500',
    },
    {
      key: 'moderate' as const,
      label: 'Moderate',
      style: 'bg-amber-50/80 border-amber-200 text-amber-800',
      activeRing: 'ring-2 ring-amber-500',
    },
    {
      key: 'low' as const,
      label: 'Healthy / Low',
      style: 'bg-emerald-50/80 border-emerald-200 text-emerald-800',
      activeRing: 'ring-2 ring-emerald-500',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Credit Health Diagnostic Engine</h1>
          <p className="page-subtitle max-w-2xl">
            Six transparent, rule-based indicators evaluating{' '}
            <strong className="text-[#0B1F3A]">{analysis.profile_name}</strong>. These checks
            highlight financial risk areas without reproducing any bureau’s proprietary model.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-xl bg-teal-50 border border-teal-200 px-3.5 py-2 text-xs font-semibold text-[#0F766E] self-start md:self-auto">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          Overall: {analysis.overall_posture}
        </div>
      </div>

      {/* Interactive Severity Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {severityCards.map((item) => {
          const isSelected = filter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(isSelected ? 'all' : item.key)}
              className={`rounded-2xl border p-4 text-left transition-all cursor-pointer ${item.style} ${
                isSelected ? item.activeRing : 'hover:opacity-90'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider opacity-85">
                  {item.label}
                </p>
                {isSelected && (
                  <span className="text-[10px] font-bold uppercase tracking-wider underline">
                    Active
                  </span>
                )}
              </div>
              <p className="mt-1.5 font-display text-2xl font-bold tabular-nums">
                {analysis.severity_counts[item.key]}
              </p>
            </button>
          );
        })}
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 mr-1 text-xs font-semibold text-slate-500">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Filter:
        </span>
        {FILTER_OPTIONS.map((opt) => {
          const count =
            opt.value === 'all'
              ? analysis.risk_factors.length
              : analysis.severity_counts[opt.value];
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setFilter(opt.value)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                filter === opt.value
                  ? 'bg-[#0B1F3A] text-white'
                  : 'bg-white text-slate-600 border border-[#D5DDE7] hover:bg-slate-50'
              }`}
            >
              {opt.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Diagnostic Cards */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No checks match this severity"
          description="Try switching back to all diagnostic rules to inspect every financial indicator."
          action={
            <button type="button" onClick={() => setFilter('all')} className="btn-secondary">
              Show All Checks
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((factor) => (
            <article key={factor.id} className="card-surface p-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-6 px-2 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-[#0B1F3A] tabular-nums">
                      Priority #{factor.priority}
                    </span>
                    <StatusBadge
                      variant={factor.severity}
                      label={factor.severity.toUpperCase()}
                    />
                    <span className="text-xs font-medium text-slate-500">{factor.category}</span>
                  </div>
                  <h2 className="font-display text-lg font-bold text-[#0B1F3A]">{factor.name}</h2>
                </div>

                <div className="sm:text-right shrink-0 rounded-xl bg-[#F8FAFC] border border-[#E4EAF1] px-4 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500">{factor.metric_label}</p>
                  <p className="font-display text-lg font-bold text-[#0B1F3A] tabular-nums">
                    {factor.metric_value}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="card-subtle p-4">
                  <p className="eyebrow">Analysis &amp; Potential Impact</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
                    {factor.explanation}
                  </p>
                </div>
                <div className="rounded-xl bg-teal-50/60 border border-teal-100 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">
                    Recommended Action
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#0B1F3A]">
                    {factor.recommended_action}
                  </p>
                </div>
              </div>

              <p className="mt-4 text-[11px] text-slate-500 font-medium">
                Rule basis: {factor.rule_basis}
              </p>
            </article>
          ))}
        </div>
      )}

      <DisclaimerBanner text={analysis.disclaimer} compact />
    </div>
  );
};
