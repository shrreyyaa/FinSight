import React from 'react';

export interface TooltipRow {
  label: string;
  value: string;
  color?: string;
  hint?: string;
}

interface ChartTooltipCardProps {
  title?: string;
  subtitle?: string;
  rows: TooltipRow[];
  footer?: string;
}

export const ChartTooltipCard: React.FC<ChartTooltipCardProps> = ({
  title,
  subtitle,
  rows,
  footer,
}) => (
  <div className="min-w-[185px] rounded-xl border border-[#DCE4EE] bg-white/98 px-3.5 py-2.5 shadow-lg shadow-slate-900/8 backdrop-blur-xs">
    {title && (
      <div className="border-b border-slate-100 pb-1.5 mb-2">
        <p className="text-xs font-bold text-[#0B1F3A] leading-tight">{title}</p>
        {subtitle && <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p>}
      </div>
    )}
    <div className="space-y-1.5">
      {rows.map((row) => (
        <div key={row.label} className="flex items-center justify-between gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            {row.color && (
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: row.color }}
              />
            )}
            <span>{row.label}</span>
          </span>
          <span className="font-bold text-[#0B1F3A] tabular-nums whitespace-nowrap">
            {row.value}
          </span>
        </div>
      ))}
    </div>
    {footer && (
      <p className="mt-2 border-t border-slate-100 pt-1.5 text-[11px] font-medium text-[#0F766E] tabular-nums">
        {footer}
      </p>
    )}
  </div>
);
