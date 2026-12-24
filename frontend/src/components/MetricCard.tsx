import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface MetricCardProps {
  label: string;
  value: string;
  subtitle?: string;
  icon?: LucideIcon;
  tone?: 'default' | 'teal' | 'warning' | 'danger' | 'emerald';
  badge?: React.ReactNode;
}

const TONE_ICON_STYLES: Record<NonNullable<MetricCardProps['tone']>, string> = {
  default: 'bg-slate-100 text-[#0B1F3A] ring-1 ring-inset ring-slate-200/70',
  teal: 'bg-teal-50 text-[#0F766E] ring-1 ring-inset ring-teal-200/60',
  emerald: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/60',
  warning: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200/60',
  danger: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/60',
};

const TONE_VALUE_COLOR: Record<NonNullable<MetricCardProps['tone']>, string> = {
  default: 'text-[#0B1F3A]',
  teal: 'text-[#0B1F3A]',
  emerald: 'text-[#0B1F3A]',
  warning: 'text-[#0B1F3A]',
  danger: 'text-rose-700',
};

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  subtitle,
  icon: Icon,
  tone = 'default',
  badge,
}) => {
  return (
    <div className="card-surface p-5 h-full flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-3">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 leading-snug pt-0.5">
          {label}
        </span>
        {Icon && (
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${TONE_ICON_STYLES[tone]}`}
          >
            <Icon className="h-4 w-4" strokeWidth={2} />
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p
            className={`font-display text-2xl font-bold tracking-tight tabular-nums leading-none ${TONE_VALUE_COLOR[tone]}`}
          >
            {value}
          </p>
          {badge}
        </div>
        {subtitle && (
          <p className="text-xs leading-relaxed text-slate-500">{subtitle}</p>
        )}
      </div>
    </div>
  );
};
