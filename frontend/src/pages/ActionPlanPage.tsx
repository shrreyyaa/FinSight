import React, { useEffect, useState } from 'react';
import { CheckCircle2, Circle, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import { DisclaimerBanner } from '../components/DisclaimerBanner';
import { EmptyState, ErrorPanel, PageSkeleton } from '../components/LoadingState';
import { StatusBadge } from '../components/StatusBadge';
import { useProfile } from '../context/ProfileContext';
import type { RecommendationItem, RecommendationsResponse } from '../types/finsight';
import { formatINR } from '../utils/format';

const PRIORITY_BADGE_MAP: Record<
  RecommendationItem['priority_label'],
  'critical' | 'high' | 'medium' | 'low'
> = {
  Critical: 'critical',
  High: 'high',
  Medium: 'medium',
  Low: 'low',
};

export const ActionPlanPage: React.FC = () => {
  const { activeProfile } = useProfile();
  const [data, setData] = useState<RecommendationsResponse | null>(null);
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [loading, setLoading] = useState(true);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!activeProfile) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await api.getRecommendations(activeProfile.id);
      setData(resp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load action plan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [activeProfile?.id]);

  const handleToggle = async (item: RecommendationItem) => {
    if (!activeProfile) return;
    setTogglingKey(item.key);
    try {
      const updated = await api.toggleRecommendation(
        activeProfile.id,
        item.key,
        !item.is_completed
      );
      setData(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update checklist item.');
    } finally {
      setTogglingKey(null);
    }
  };

  if (loading && !data) return <PageSkeleton cards={4} showCharts={false} />;
  if (error && !data) return <ErrorPanel message={error} onRetry={load} />;
  if (!data) return null;

  const progressPct =
    data.total_count > 0 ? Math.round((data.completed_count / data.total_count) * 100) : 0;

  const visibleItems = data.recommendations.filter((item) => {
    if (filter === 'pending') return !item.is_completed;
    if (filter === 'completed') return item.is_completed;
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Personalized Action Plan</h1>
        <p className="page-subtitle">
          Prioritized recommendations derived from{' '}
          <strong className="text-[#0B1F3A]">{data.profile_name}</strong>’s balances, APRs,
          utilization, and payment history. Checklist progress saves locally.
        </p>
      </div>

      {/* Progress Bar Card */}
      <div className="card-surface p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="eyebrow">Action Plan Progress</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#0B1F3A] tabular-nums">
              {data.completed_count} of {data.total_count} completed
            </p>
          </div>
          <span className="inline-flex items-center self-start sm:self-auto rounded-full bg-teal-50 px-3.5 py-1.5 text-sm font-bold text-[#0F766E] ring-1 ring-inset ring-teal-200 tabular-nums">
            {progressPct}%
          </span>
        </div>

        <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-[#0F766E] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {(
            [
              { value: 'all', label: `All (${data.total_count})` },
              { value: 'pending', label: `Pending (${data.total_count - data.completed_count})` },
              { value: 'completed', label: `Completed (${data.completed_count})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setFilter(tab.value)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                filter === tab.value
                  ? 'bg-[#0B1F3A] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Error Toast */}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800"
        >
          {error}
        </div>
      )}

      {/* Checklist */}
      {visibleItems.length === 0 ? (
        <EmptyState
          title={
            filter === 'pending'
              ? 'All action items completed'
              : filter === 'completed'
                ? 'No items completed yet'
                : 'No recommendations available'
          }
          description={
            filter === 'pending'
              ? 'Every prioritized recommendation for this profile has been checked off.'
              : 'Switch filters to review all personalized steps.'
          }
          action={
            filter !== 'all' ? (
              <button type="button" onClick={() => setFilter('all')} className="btn-secondary">
                Show All Recommendations
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {visibleItems.map((item) => (
            <article
              key={item.key}
              className={`card-surface p-5 sm:p-6 transition-colors ${
                item.is_completed ? 'bg-slate-50/75' : 'bg-white'
              }`}
            >
              <div className="flex items-start gap-4">
                <button
                  type="button"
                  onClick={() => handleToggle(item)}
                  disabled={togglingKey === item.key}
                  aria-pressed={item.is_completed}
                  aria-label={
                    item.is_completed
                      ? `Mark "${item.title}" as incomplete`
                      : `Mark "${item.title}" as completed`
                  }
                  className="mt-0.5 shrink-0 rounded-full p-0.5 text-slate-300 hover:text-[#0F766E] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {item.is_completed ? (
                    <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                  ) : (
                    <Circle className="h-6 w-6" />
                  )}
                </button>

                <div className="flex-1 min-w-0 space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-5 px-1.5 items-center justify-center rounded bg-slate-100 text-[11px] font-bold text-[#0B1F3A] tabular-nums">
                          #{item.priority}
                        </span>
                        <StatusBadge
                          variant={PRIORITY_BADGE_MAP[item.priority_label]}
                          label={item.priority_label}
                        />
                        <span className="text-xs font-medium text-slate-500">{item.category}</span>
                      </div>
                      <h2
                        className={`font-display text-base sm:text-lg font-bold ${
                          item.is_completed ? 'line-through text-slate-400' : 'text-[#0B1F3A]'
                        }`}
                      >
                        {item.title}
                      </h2>
                    </div>

                    {item.calculable_savings !== null && item.calculable_savings > 0 && (
                      <div className="shrink-0 self-start inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-800 tabular-nums">
                        <Sparkles className="h-3.5 w-3.5" />
                        Est. {formatINR(item.calculable_savings, 0)}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs leading-relaxed">
                    <div className="card-subtle p-3.5">
                      <p className="eyebrow text-[10px]">Identified Issue</p>
                      <p className="mt-1 text-slate-700">{item.identified_issue}</p>
                      <p className="mt-2.5 eyebrow text-[10px]">Why It Matters</p>
                      <p className="mt-1 text-slate-600">{item.reason}</p>
                    </div>

                    <div className="rounded-xl bg-teal-50/55 border border-teal-100 p-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">
                        Recommended Action
                      </p>
                      <p className="mt-1 text-[#0B1F3A] font-medium">{item.recommended_action}</p>
                      <p className="mt-2.5 text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">
                        Expected Benefit
                      </p>
                      <p className="mt-1 text-slate-700">{item.expected_benefit}</p>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <DisclaimerBanner text={data.disclaimer} compact />
    </div>
  );
};
