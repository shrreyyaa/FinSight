import React from 'react';
import type { SeverityLevel } from '../types/finsight';

const STYLES: Record<string, string> = {
  critical: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/90',
  high: 'bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-200/90',
  moderate: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200/90',
  medium: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200/90',
  low: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/90',
  healthy: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/90',
  demo: 'bg-teal-50 text-[#0F766E] ring-1 ring-inset ring-teal-200/90',
  neutral: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200',
};

const DOTS: Record<string, string> = {
  critical: 'bg-rose-600',
  high: 'bg-orange-500',
  moderate: 'bg-amber-500',
  medium: 'bg-amber-500',
  low: 'bg-emerald-600',
  healthy: 'bg-emerald-600',
  demo: 'bg-[#0F766E]',
  neutral: 'bg-slate-500',
};

interface StatusBadgeProps {
  variant: SeverityLevel | 'medium' | 'healthy' | 'demo' | 'neutral';
  label: string;
  showDot?: boolean;
  size?: 'xs' | 'sm';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  variant,
  label,
  showDot = true,
  size = 'xs',
}) => {
  const key = variant.toLowerCase();
  const sizing =
    size === 'sm' ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[11px]';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold tracking-wide whitespace-nowrap ${sizing} ${
        STYLES[key] ?? STYLES.neutral
      }`}
    >
      {showDot && (
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOTS[key] ?? DOTS.neutral}`} />
      )}
      {label}
    </span>
  );
};
