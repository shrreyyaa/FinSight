import React from 'react';
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export const PageSkeleton: React.FC<{ cards?: number; showCharts?: boolean }> = ({
  cards = 4,
  showCharts = true,
}) => (
  <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading content">
    <div className="space-y-2">
      <div className="h-7 w-64 rounded-lg bg-slate-200/80" />
      <div className="h-4 w-96 max-w-full rounded-md bg-slate-200/60" />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {Array.from({ length: cards }).map((_, i) => (
        <div key={i} className="card-surface p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="h-3 w-24 rounded bg-slate-200/80" />
            <div className="h-8 w-8 rounded-lg bg-slate-200/70" />
          </div>
          <div className="space-y-2">
            <div className="h-7 w-28 rounded bg-slate-200/80" />
            <div className="h-3 w-40 rounded bg-slate-200/60" />
          </div>
        </div>
      ))}
    </div>
    {showCharts && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="card-surface p-6 lg:col-span-7 h-72 bg-white">
          <div className="h-4 w-44 rounded bg-slate-200/80" />
          <div className="mt-6 h-48 rounded-xl bg-slate-100" />
        </div>
        <div className="card-surface p-6 lg:col-span-5 h-72 bg-white">
          <div className="h-4 w-40 rounded bg-slate-200/80" />
          <div className="mt-6 h-48 rounded-xl bg-slate-100" />
        </div>
      </div>
    )}
  </div>
);

export const LoadingPanel: React.FC<{ label?: string }> = ({ label = 'Loading financial data…' }) => (
  <div className="space-y-3">
    <p className="sr-only">{label}</p>
    <PageSkeleton />
  </div>
);

export const ErrorPanel: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = 'Unable to load FinSight data', message, onRetry }) => (
  <div
    role="alert"
    className="rounded-2xl border border-rose-200 bg-rose-50/75 p-6 text-rose-950"
  >
    <div className="flex items-start gap-3.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-rose-600 ring-1 ring-rose-200">
        <AlertCircle className="h-5 w-5" />
      </span>
      <div className="flex-1 min-w-0">
        <h3 className="font-display text-sm font-bold text-rose-900">{title}</h3>
        <p className="mt-1 text-xs leading-relaxed text-rose-800">{message}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-3.5 btn-secondary text-xs py-1.5 px-3 border-rose-200 text-rose-800 hover:bg-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try again
          </button>
        )}
      </div>
    </div>
  </div>
);

export const EmptyState: React.FC<{
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon: Icon = Inbox, title, description, action }) => (
  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-10 text-center flex flex-col items-center justify-center">
    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-slate-400 ring-1 ring-slate-200">
      <Icon className="h-5 w-5" />
    </span>
    <h3 className="mt-3.5 font-display text-sm font-bold text-[#0B1F3A]">{title}</h3>
    <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);
