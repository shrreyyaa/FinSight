import React from 'react';
import { Info } from 'lucide-react';

interface DisclaimerBannerProps {
  text?: string;
  compact?: boolean;
}

export const DisclaimerBanner: React.FC<DisclaimerBannerProps> = ({ text, compact = false }) => {
  const defaultText =
    'Informational prototype only — FinSight displays synthetic demo or user-entered data and transparent rule-based calculations. It does not connect to CIBIL or any credit bureau, does not generate or predict official credit scores, and is not regulated financial advice.';

  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl border border-[#E4EAF1] bg-white/80 text-slate-600 ${
        compact ? 'px-4 py-2.5 text-[11px]' : 'px-4 py-3 text-xs'
      }`}
    >
      <Info className="h-4 w-4 shrink-0 text-[#0F766E] mt-0.5" />
      <p className="leading-relaxed">{text ?? defaultText}</p>
    </div>
  );
};
