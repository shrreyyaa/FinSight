import React from 'react';
import { formatINR } from '../utils/format';
import { StatusBadge } from './StatusBadge';

interface CreditUtilizationGaugeProps {
  utilizationPct: number;
  used: number;
  limit: number;
  status: string;
}

export const CreditUtilizationGauge: React.FC<CreditUtilizationGaugeProps> = ({
  utilizationPct,
  used,
  limit,
  status,
}) => {
  const clamped = Math.min(100, Math.max(0, utilizationPct));
  const radius = 78;
  const stroke = 14;
  const circumference = Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  let strokeColor = '#059669';
  let textColor = 'text-emerald-700';
  let badgeVariant: 'low' | 'moderate' | 'high' | 'critical' = 'low';

  if (utilizationPct > 75) {
    strokeColor = '#BE123C';
    textColor = 'text-rose-700';
    badgeVariant = 'critical';
  } else if (utilizationPct > 50) {
    strokeColor = '#C2410C';
    textColor = 'text-orange-700';
    badgeVariant = 'high';
  } else if (utilizationPct > 30) {
    strokeColor = '#B45309';
    textColor = 'text-amber-700';
    badgeVariant = 'moderate';
  }

  const targetAt30 = limit > 0 ? limit * 0.3 : 0;
  const paydownTo30 = Math.max(0, used - targetAt30);

  // 30% benchmark marker coordinates (rendered on top of value arc)
  const benchAngle = Math.PI - 0.3 * Math.PI;
  const bx1 = 100 + (radius - 11) * Math.cos(benchAngle);
  const by1 = 98 - (radius - 11) * Math.sin(benchAngle);
  const bx2 = 100 + (radius + 11) * Math.cos(benchAngle);
  const by2 = 98 - (radius + 11) * Math.sin(benchAngle);
  const blx = 100 + (radius + 23) * Math.cos(benchAngle);
  const bly = 98 - (radius + 21) * Math.sin(benchAngle);

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-60 h-32 flex items-end justify-center">
        <svg viewBox="0 0 200 116" className="w-full h-full overflow-visible" role="img" aria-label={`Credit utilization ${limit > 0 ? `${utilizationPct.toFixed(1)}%` : 'not applicable'}`}>
          {/* Background track */}
          <path
            d="M 22 98 A 78 78 0 0 1 178 98"
            fill="none"
            stroke="#E5EAF1"
            strokeWidth={stroke}
            strokeLinecap="round"
          />
          {/* Value arc (hidden at 0% to avoid stray round cap dot) */}
          {limit > 0 && clamped > 0 && (
            <path
              d="M 22 98 A 78 78 0 0 1 178 98"
              fill="none"
              stroke={strokeColor}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          )}
          {/* 30% benchmark marker drawn above arc so it stays crisp */}
          {limit > 0 && (
            <g>
              <line
                x1={bx1}
                y1={by1}
                x2={bx2}
                y2={by2}
                stroke="#0B1F3A"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <text
                x={blx - 4}
                y={bly}
                textAnchor="middle"
                className="fill-[#0B1F3A] text-[8.5px] font-bold"
              >
                30%
              </text>
            </g>
          )}
          {/* Micro scale anchors */}
          <text x="22" y="113" textAnchor="middle" className="fill-slate-400 text-[8.5px] font-medium">
            0%
          </text>
          <text x="178" y="113" textAnchor="middle" className="fill-slate-400 text-[8.5px] font-medium">
            100%
          </text>
        </svg>

        <div className="absolute bottom-3 text-center">
          <div className={`font-display text-3xl font-bold tabular-nums leading-none ${textColor}`}>
            {limit > 0 ? `${utilizationPct.toFixed(1)}%` : 'N/A'}
          </div>
          {limit > 0 ? (
            <div className="mt-1.5">
              <StatusBadge variant={badgeVariant} label={status} showDot={false} />
            </div>
          ) : (
            <div className="mt-1 text-xs font-medium text-slate-500">{status}</div>
          )}
        </div>
      </div>

      <div className="mt-4 w-full divide-y divide-slate-100 border-t border-slate-100 text-xs">
        <div className="flex justify-between py-2 text-slate-600">
          <span>Card balance used</span>
          <span className="font-semibold text-[#0B1F3A] tabular-nums">{formatINR(used)}</span>
        </div>
        <div className="flex justify-between py-2 text-slate-600">
          <span>Total credit limit</span>
          <span className="font-semibold text-[#0B1F3A] tabular-nums">{formatINR(limit)}</span>
        </div>
        {limit > 0 && (
          <div className="flex justify-between py-2 text-slate-600">
            <span>{paydownTo30 > 0 ? 'Paydown needed for 30%' : 'Buffer below 30%'}</span>
            <span
              className={`font-semibold tabular-nums ${
                paydownTo30 > 0 ? 'text-orange-700' : 'text-emerald-700'
              }`}
            >
              {paydownTo30 > 0
                ? formatINR(paydownTo30)
                : formatINR(Math.max(0, targetAt30 - used))}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
