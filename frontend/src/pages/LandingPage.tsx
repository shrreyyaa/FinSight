import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bot,
  Calculator,
  CheckCircle2,
  CheckSquare,
  Scale,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { StatusBadge } from '../components/StatusBadge';
import { useProfile } from '../context/ProfileContext';
import { formatINR } from '../utils/format';

const FEATURES = [
  {
    icon: Activity,
    title: 'Credit Health Diagnostics',
    description:
      'Transparent rule-based analysis across credit utilization, payment history, DTI, debt burden, enquiries, and APR exposure.',
  },
  {
    icon: Scale,
    title: 'Debt Snowball vs Avalanche',
    description:
      'Month-by-month repayment simulation comparing quickest-win balance payoffs against lowest total interest cost.',
  },
  {
    icon: Calculator,
    title: 'What-If Repayment Simulator',
    description:
      'Test higher monthly budgets, recurring add-ons, and one-time lump sums to inspect exact timeline and interest shifts.',
  },
  {
    icon: CheckSquare,
    title: 'Personalized Action Plan',
    description:
      'Prioritized, checkable financial steps with quantified interest savings wherever calculations can be verified.',
  },
  {
    icon: Bot,
    title: 'Context-Aware AI Assistant',
    description:
      'Ask why risk flags appeared or how extra payments help. Runs offline deterministically or with an optional LLM API key.',
  },
  {
    icon: ShieldCheck,
    title: 'Privacy-First & Transparent',
    description:
      'Never asks for PAN, Aadhaar, or bank credentials. Never invents synthetic bureau scores or unverified predictions.',
  },
];

const STEPS = [
  {
    num: '01',
    title: 'Enter profile or load demo data',
    description:
      'Add income, expenses, credit cards, and loans — or explore immediately using Rahul Sharma’s synthetic sample profile.',
  },
  {
    num: '02',
    title: 'Review diagnostics & optimize',
    description:
      'Inspect rule-based risk indicators and compare month-by-month Snowball and Avalanche repayment schedules.',
  },
  {
    num: '03',
    title: 'Simulate & follow your plan',
    description:
      'Adjust repayment budgets in real time, track your prioritized action checklist, and ask FinSight AI for clarity.',
  },
];

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { loadDemoProfile } = useProfile();
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  const handleAnalyzeClick = () => {
    navigate('/onboarding');
  };

  const handleExploreDemo = async () => {
    setLoadingDemo(true);
    setDemoError(null);
    try {
      await loadDemoProfile();
      navigate('/dashboard');
    } catch (err) {
      setDemoError(
        err instanceof Error
          ? err.message
          : 'Unable to reach FinSight backend. Please confirm FastAPI is running on port 8000.'
      );
    } finally {
      setLoadingDemo(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#0B1F3A] flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-[#E4EAF1] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Logo />
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-[#0B1F3A] transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-[#0B1F3A] transition-colors">
              How It Works
            </a>
            <a href="#methodology" className="hover:text-[#0B1F3A] transition-colors">
              Transparency
            </a>
          </nav>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleExploreDemo}
              disabled={loadingDemo}
              className="hidden sm:inline-flex btn-secondary py-2 px-3.5"
            >
              {loadingDemo ? 'Loading…' : 'Open Demo'}
            </button>
            <button
              type="button"
              onClick={handleAnalyzeClick}
              className="btn-primary py-2 px-4"
            >
              Get Started
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="bg-gradient-to-b from-[#F6F9FB] via-white to-white pt-14 pb-20 sm:pt-20 sm:pb-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50/85 px-3 py-1 text-xs font-semibold text-[#0F766E]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Transparent Rules • Real Amortization Math • No Bureau Logins
              </div>

              <h1 className="mt-6 font-display text-4xl sm:text-5xl lg:text-[3.35rem] font-extrabold tracking-tight text-[#0B1F3A] leading-[1.08]">
                Take Control of Your Financial Health.
              </h1>

              <p className="mt-5 max-w-xl text-base sm:text-[17px] leading-relaxed text-slate-600">
                Understand what drives your credit risk, compare real month-by-month debt repayment
                strategies, simulate extra payments, and follow an actionable plan built around
                your actual numbers.
              </p>

              {demoError && (
                <div
                  role="alert"
                  className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                  <span>{demoError}</span>
                </div>
              )}

              <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
                <button
                  type="button"
                  onClick={handleAnalyzeClick}
                  className="btn-primary py-3.5 px-6 text-sm"
                >
                  Analyze My Financial Health
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleExploreDemo}
                  disabled={loadingDemo}
                  className="btn-secondary py-3.5 px-5 text-sm"
                >
                  {loadingDemo ? 'Loading Demo…' : 'Explore Rahul Sharma Demo'}
                </button>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  100% local SQLite prototype
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Zero paid API keys required
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  No synthetic credit scores
                </span>
              </div>
            </div>

            {/* Clean Fintech Preview Card (Illustrative Synthetic Demo Summary) */}
            <div className="lg:col-span-5">
              <div className="card-surface p-6 shadow-xl shadow-slate-900/5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <p className="eyebrow text-[10px]">Sample Snapshot</p>
                    <p className="mt-0.5 font-display text-base font-bold text-[#0B1F3A]">
                      Rahul Sharma
                    </p>
                  </div>
                  <StatusBadge variant="demo" label="Synthetic Demo" size="sm" />
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3.5">
                  <div className="card-subtle p-3.5">
                    <p className="text-[11px] font-medium text-slate-500">Total Debt</p>
                    <p className="mt-1 font-display text-xl font-bold text-[#0B1F3A] tabular-nums">
                      {formatINR(250000)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">3 active accounts</p>
                  </div>
                  <div className="rounded-xl bg-orange-50/75 border border-orange-200/75 p-3.5">
                    <p className="text-[11px] font-medium text-orange-800">Credit Utilization</p>
                    <p className="mt-1 font-display text-xl font-bold text-orange-700 tabular-nums">
                      66.7%
                    </p>
                    <p className="mt-1 text-[11px] text-orange-700/85">Above 30% guide</p>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-[#E4EAF1] p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#0B1F3A]">
                      Monthly Repayment Allocation
                    </span>
                    <span className="font-bold text-[#0F766E] tabular-nums">
                      {formatINR(22000)}/mo
                    </span>
                  </div>
                  <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 flex">
                    <div className="h-full bg-[#0B1F3A]" style={{ width: '45.5%' }} />
                    <div className="h-full bg-slate-400" style={{ width: '22.7%' }} />
                    <div className="h-full bg-rose-500" style={{ width: '9.1%' }} />
                    <div className="h-full bg-[#0D9488]" style={{ width: '22.7%' }} />
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#0B1F3A]" />
                      Personal EMI
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-slate-400" />
                      Consumer EMI
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-rose-500" />
                      Card Min
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#0D9488]" />
                      Extra ₹5k
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between rounded-xl bg-teal-50/75 border border-teal-200/70 px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <TrendingDown className="h-4.5 w-4.5 text-[#0F766E]" />
                    <span className="text-xs font-medium text-[#0B1F3A]">
                      Priority #1: Clear 36% APR Card
                    </span>
                  </div>
                  <span className="text-xs font-bold text-[#0F766E] tabular-nums">13 mo plan</span>
                </div>

                <p className="mt-4 text-[10px] leading-relaxed text-slate-400">
                  Illustrative synthetic figures only. Score input (640) is user-provided, not
                  computed by FinSight.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Overview */}
      <section id="features" className="py-20 bg-[#F6F8FA] border-y border-[#E4EAF1]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-[#0F766E]">
              Platform Capabilities
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0B1F3A]">
              Built for clarity, mathematical accuracy, and better habits
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
              Every insight is tied back to your real monthly cash flow, balances, and interest
              rates — with transparent rule definitions instead of black-box guesses.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map(({ icon: Icon, title, description }) => (
              <div key={title} className="card-surface p-6 flex flex-col">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-[#0F766E] ring-1 ring-inset ring-teal-200/70">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-display text-base font-bold text-[#0B1F3A]">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-20 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <p className="text-xs font-bold uppercase tracking-widest text-[#0F766E]">
              How It Works
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0B1F3A]">
              From raw balances to a concrete payoff plan
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
            {STEPS.map((step) => (
              <div key={step.num} className="card-subtle p-7 flex flex-col">
                <span className="inline-flex w-fit items-center rounded-lg bg-teal-50 px-2.5 py-1 font-display text-xs font-bold text-[#0F766E] ring-1 ring-inset ring-teal-200/70 tabular-nums">
                  STEP {step.num}
                </span>
                <h3 className="mt-4 font-display text-lg font-bold text-[#0B1F3A]">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Transparency Notice */}
      <section id="methodology" className="py-16 bg-[#0B1F3A] text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-teal-300">
              Our Commitment to Honesty
            </p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight">
              Transparent math. Zero fabricated credit scores.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              FinSight is an educational decision-support prototype. It never claims to replicate
              CIBIL or proprietary bureau formulas, never predicts official score changes, and
              surfaces infeasible repayment budgets openly instead of showing misleading debt-free
              dates.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAnalyzeClick}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-teal-400 px-6 py-3.5 text-sm font-semibold text-[#061426] hover:bg-teal-300 transition-colors cursor-pointer"
          >
            Analyze My Financial Health
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-[#E4EAF1] bg-white py-10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <Logo />
            <p className="text-xs text-slate-500">
              FinSight Prototype • React, TypeScript, FastAPI &amp; SQLite
            </p>
          </div>
          <p className="text-xs leading-relaxed text-slate-500 border-t border-slate-100 pt-4">
            <strong>Disclaimer:</strong> FinSight uses synthetic demonstration data or user-entered
            assumptions for educational financial planning only. It does not connect to CIBIL or
            other credit bureaus, does not verify financial data, does not request sensitive IDs
            (PAN/Aadhaar/bank credentials), and does not constitute regulated financial, tax, or
            legal advice.
          </p>
        </div>
      </footer>
    </div>
  );
};
