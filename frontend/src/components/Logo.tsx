import React from 'react';

interface LogoProps {
  compact?: boolean;
  dark?: boolean;
}

export const Logo: React.FC<LogoProps> = ({ compact = false, dark = false }) => {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0B1F3A] text-white shadow-sm ring-1 ring-white/10">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M4 17.5L9.2 12.3L13 15.6L20 7.5"
            stroke="#2DD4BF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M15.8 7.5H20V11.7"
            stroke="#2DD4BF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="4" y="20" width="16" height="1.5" rx="0.75" fill="#94A3B8" opacity="0.55" />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span
            className={`font-display text-lg font-bold tracking-tight ${
              dark ? 'text-white' : 'text-[#0B1F3A]'
            }`}
          >
            Fin<span className={dark ? 'text-teal-300' : 'text-[#0F766E]'}>Sight</span>
          </span>
          <span
            className={`mt-0.5 text-[10px] font-medium tracking-wider uppercase ${
              dark ? 'text-slate-300' : 'text-slate-500'
            }`}
          >
            Credit Health
          </span>
        </div>
      )}
    </div>
  );
};
