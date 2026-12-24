import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard as CardIcon,
  Landmark,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { DisclaimerBanner } from '../components/DisclaimerBanner';
import { EmptyState, PageSkeleton } from '../components/LoadingState';
import { StatusBadge } from '../components/StatusBadge';
import { useProfile } from '../context/ProfileContext';
import type { CreditCard, Loan, ProfilePayload } from '../types/finsight';
import { formatINR } from '../utils/format';

interface CardFormRow {
  name: string;
  credit_limit: string;
  outstanding_balance: string;
  annual_interest_rate: string;
  minimum_payment: string;
}

interface LoanFormRow {
  name: string;
  outstanding_principal: string;
  annual_interest_rate: string;
  monthly_emi: string;
  remaining_tenure_months: string;
}

const toCardRow = (c: CreditCard): CardFormRow => ({
  name: c.name,
  credit_limit: String(c.credit_limit),
  outstanding_balance: String(c.outstanding_balance),
  annual_interest_rate: String(c.annual_interest_rate),
  minimum_payment: String(c.minimum_payment),
});

const toLoanRow = (l: Loan): LoanFormRow => ({
  name: l.name,
  outstanding_principal: String(l.outstanding_principal),
  annual_interest_rate: String(l.annual_interest_rate),
  monthly_emi: String(l.monthly_emi),
  remaining_tenure_months: String(l.remaining_tenure_months),
});

export const OnboardingPage: React.FC = () => {
  const {
    profiles,
    activeProfile,
    loading: profileLoading,
    refreshProfiles,
    loadDemoProfile,
    resetDemoProfile,
  } = useProfile();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [monthlyIncome, setMonthlyIncome] = useState('');
  const [essentialExpenses, setEssentialExpenses] = useState('');
  const [repaymentBudget, setRepaymentBudget] = useState('');
  const [creditScore, setCreditScore] = useState('');
  const [recentEnquiries, setRecentEnquiries] = useState('0');
  const [delayedPayments, setDelayedPayments] = useState('0');
  const [cards, setCards] = useState<CardFormRow[]>([]);
  const [loans, setLoans] = useState<LoanFormRow[]>([]);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const hydrateFromProfile = (p: NonNullable<typeof activeProfile>) => {
    setName(p.name);
    setMonthlyIncome(String(p.monthly_income));
    setEssentialExpenses(String(p.monthly_essential_expenses));
    setRepaymentBudget(String(p.monthly_repayment_budget));
    setCreditScore(p.credit_score !== null ? String(p.credit_score) : '');
    setRecentEnquiries(String(p.recent_enquiries));
    setDelayedPayments(String(p.delayed_payments_12m));
    setCards(p.credit_cards.map(toCardRow));
    setLoans(p.loans.map(toLoanRow));
  };

  useEffect(() => {
    if (activeProfile) {
      hydrateFromProfile(activeProfile);
    }
  }, [activeProfile]);

  const handleLoadSample = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const demo = await loadDemoProfile();
      hydrateFromProfile(demo);
      setSuccessMsg('Loaded Rahul Sharma’s synthetic demo profile.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load sample profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const demo = await resetDemoProfile();
      hydrateFromProfile(demo);
      setSuccessMsg('Demo profile restored to default Rahul Sharma figures.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not reset demo profile.');
    } finally {
      setSaving(false);
    }
  };

  const parsePositiveOrZero = (raw: string, label: string, allowZero = true): number => {
    const trimmed = raw.trim();
    if (trimmed === '') {
      throw new Error(`${label} is required.`);
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num)) {
      throw new Error(`${label} must be a valid number.`);
    }
    if (allowZero ? num < 0 : num <= 0) {
      throw new Error(`${label} must be ${allowZero ? '0 or greater' : 'greater than 0'}.`);
    }
    return num;
  };

  const buildPayload = (): ProfilePayload => {
    if (!name.trim()) {
      throw new Error('Profile name is required.');
    }
    const income = parsePositiveOrZero(monthlyIncome, 'Monthly income', false);
    const expenses = parsePositiveOrZero(essentialExpenses, 'Monthly essential expenses', true);
    const budget = parsePositiveOrZero(repaymentBudget, 'Monthly repayment budget', true);

    let parsedScore: number | null = null;
    if (creditScore.trim() !== '') {
      const scoreVal = Number(creditScore.trim());
      if (!Number.isInteger(scoreVal) || scoreVal < 300 || scoreVal > 900) {
        throw new Error('Credit score must be a whole number between 300 and 900 (or left blank).');
      }
      parsedScore = scoreVal;
    }

    const enquiries = parsePositiveOrZero(recentEnquiries, 'Recent credit enquiries', true);
    if (!Number.isInteger(enquiries) || enquiries > 100) {
      throw new Error('Recent credit enquiries must be a whole number between 0 and 100.');
    }

    const delays = parsePositiveOrZero(delayedPayments, 'Delayed payments (last 12 months)', true);
    if (!Number.isInteger(delays) || delays > 100) {
      throw new Error('Delayed payments must be a whole number between 0 and 100.');
    }

    const parsedCards = cards.map((c, idx) => {
      const labelPrefix = `Credit card #${idx + 1}`;
      if (!c.name.trim()) throw new Error(`${labelPrefix}: card name is required.`);
      const limit = parsePositiveOrZero(c.credit_limit, `${labelPrefix} credit limit`, false);
      const balance = parsePositiveOrZero(
        c.outstanding_balance,
        `${labelPrefix} outstanding balance`,
        true
      );
      const apr = parsePositiveOrZero(c.annual_interest_rate, `${labelPrefix} APR`, true);
      if (apr > 100) throw new Error(`${labelPrefix} APR cannot exceed 100%.`);
      const minPay = parsePositiveOrZero(c.minimum_payment, `${labelPrefix} minimum payment`, true);
      return {
        name: c.name.trim(),
        credit_limit: limit,
        outstanding_balance: balance,
        annual_interest_rate: apr,
        minimum_payment: minPay,
      };
    });

    const parsedLoans = loans.map((l, idx) => {
      const labelPrefix = `Loan #${idx + 1}`;
      if (!l.name.trim()) throw new Error(`${labelPrefix}: loan name is required.`);
      const principal = parsePositiveOrZero(
        l.outstanding_principal,
        `${labelPrefix} outstanding principal`,
        true
      );
      const apr = parsePositiveOrZero(l.annual_interest_rate, `${labelPrefix} APR`, true);
      if (apr > 100) throw new Error(`${labelPrefix} APR cannot exceed 100%.`);
      const emi = parsePositiveOrZero(l.monthly_emi, `${labelPrefix} monthly EMI`, true);
      const tenure = parsePositiveOrZero(
        l.remaining_tenure_months,
        `${labelPrefix} remaining tenure`,
        true
      );
      if (!Number.isInteger(tenure) || tenure > 600) {
        throw new Error(`${labelPrefix} remaining tenure must be a whole number (0–600 months).`);
      }
      return {
        name: l.name.trim(),
        outstanding_principal: principal,
        annual_interest_rate: apr,
        monthly_emi: emi,
        remaining_tenure_months: tenure,
      };
    });

    return {
      name: name.trim(),
      is_demo: activeProfile?.is_demo ?? false,
      monthly_income: income,
      monthly_essential_expenses: expenses,
      monthly_repayment_budget: budget,
      credit_score: parsedScore,
      recent_enquiries: enquiries,
      delayed_payments_12m: delays,
      credit_cards: parsedCards,
      loans: parsedLoans,
    };
  };

  const handleSave = async (mode: 'update' | 'new') => {
    setErrorMsg(null);
    setSuccessMsg(null);
    let payload: ProfilePayload;
    try {
      payload = buildPayload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Please check your input values.');
      return;
    }

    setSaving(true);
    try {
      if (mode === 'update' && activeProfile) {
        const updated = await api.updateProfile(activeProfile.id, {
          ...payload,
          is_demo: activeProfile.is_demo,
        });
        await refreshProfiles(updated.id);
        setSuccessMsg('Profile updated! Navigating to your Financial Health Dashboard…');
      } else {
        const created = await api.createProfile({
          ...payload,
          is_demo: false,
        });
        await refreshProfiles(created.id);
        setSuccessMsg('New profile saved! Navigating to your Financial Health Dashboard…');
      }
      setTimeout(() => navigate('/dashboard'), 600);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCurrent = async () => {
    if (!activeProfile || activeProfile.is_demo) return;
    setErrorMsg(null);
    setSaving(true);
    try {
      await api.deleteProfile(activeProfile.id);
      await refreshProfiles();
      setSuccessMsg('Custom profile deleted.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete profile.');
    } finally {
      setSaving(false);
    }
  };

  if (profileLoading && !activeProfile) {
    return <PageSkeleton cards={4} showCharts={false} />;
  }

  // Live preview totals
  const liveIncome = Number(monthlyIncome) || 0;
  const liveExpenses = Number(essentialExpenses) || 0;
  const liveBudget = Number(repaymentBudget) || 0;
  const liveDebt =
    cards.reduce((s, c) => s + (Number(c.outstanding_balance) || 0), 0) +
    loans.reduce((s, l) => s + (Number(l.outstanding_principal) || 0), 0);
  const liveMinimums =
    cards.reduce(
      (s, c) => s + ((Number(c.outstanding_balance) || 0) > 0 ? Number(c.minimum_payment) || 0 : 0),
      0
    ) +
    loans.reduce(
      (s, l) => s + ((Number(l.outstanding_principal) || 0) > 0 ? Number(l.monthly_emi) || 0 : 0),
      0
    );

  const addCardRow = () =>
    setCards((prev) => [
      ...prev,
      {
        name: `Credit Card ${prev.length + 1}`,
        credit_limit: '50000',
        outstanding_balance: '0',
        annual_interest_rate: '36',
        minimum_payment: '0',
      },
    ]);

  const addLoanRow = () =>
    setLoans((prev) => [
      ...prev,
      {
        name: `Loan ${prev.length + 1}`,
        outstanding_principal: '0',
        annual_interest_rate: '12',
        monthly_emi: '0',
        remaining_tenure_months: '12',
      },
    ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="page-title">Financial Profile Onboarding</h1>
          <p className="page-subtitle">
            Enter monthly cash flow, credit cards, and loans — or explore with Rahul Sharma’s
            synthetic sample profile.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleLoadSample}
            disabled={saving}
            className="btn-teal-soft"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Load Rahul Sharma Sample
          </button>
          <button
            type="button"
            onClick={handleResetDemo}
            disabled={saving}
            className="btn-secondary"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo Data
          </button>
        </div>
      </div>

      {activeProfile?.is_demo && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs text-[#0B1F3A]">
          <div className="flex items-center gap-2.5 flex-wrap">
            <StatusBadge variant="demo" label="Synthetic Demo" />
            <span>
              Viewing user-provided demo assumptions for <strong>Rahul Sharma</strong>. You can
              modify fields and save as a new custom profile anytime.
            </span>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <CheckCircle2 className="h-4.5 w-4.5 shrink-0 mt-0.5 text-emerald-600" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Live summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-surface p-4.5">
          <p className="eyebrow">Total Debt</p>
          <p className="mt-1.5 font-display text-xl font-bold text-[#0B1F3A] tabular-nums">
            {formatINR(liveDebt)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {cards.length} card{cards.length === 1 ? '' : 's'} • {loans.length} loan
            {loans.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="card-surface p-4.5">
          <p className="eyebrow">Combined Minimums</p>
          <p className="mt-1.5 font-display text-xl font-bold text-[#0B1F3A] tabular-nums">
            {formatINR(liveMinimums)}/mo
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Card mins + scheduled EMIs</p>
        </div>
        <div className="card-surface p-4.5">
          <p className="eyebrow">Income − Essentials</p>
          <p
            className={`mt-1.5 font-display text-xl font-bold tabular-nums ${
              liveIncome - liveExpenses <= 0 ? 'text-rose-700' : 'text-[#0F766E]'
            }`}
          >
            {formatINR(liveIncome - liveExpenses)}/mo
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Pre-debt monthly surplus</p>
        </div>
        <div className="card-surface p-4.5">
          <p className="eyebrow">Extra Above Minimums</p>
          <p
            className={`mt-1.5 font-display text-xl font-bold tabular-nums ${
              liveBudget < liveMinimums && liveDebt > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {formatINR(liveBudget - liveMinimums)}/mo
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {liveBudget < liveMinimums && liveDebt > 0
              ? 'Budget below minimums'
              : 'Available for target debt'}
          </p>
        </div>
      </div>

      {/* Personal Financial Information */}
      <section className="card-surface p-6">
        <div className="border-b border-slate-100 pb-4 mb-5">
          <h2 className="section-title text-lg">Personal Financial Information</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Do not enter PAN, Aadhaar, bank account numbers, or credit bureau credentials.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <label className="field-label">
            <span>Profile Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Ananya Verma"
              className="field-input mt-1.5"
            />
          </label>

          <label className="field-label">
            <span>Monthly Income (₹)</span>
            <input
              type="number"
              min="1"
              step="100"
              value={monthlyIncome}
              onChange={(e) => setMonthlyIncome(e.target.value)}
              placeholder="60000"
              className="field-input mt-1.5 tabular-nums"
            />
          </label>

          <label className="field-label">
            <span>Monthly Essential Expenses (₹)</span>
            <input
              type="number"
              min="0"
              step="100"
              value={essentialExpenses}
              onChange={(e) => setEssentialExpenses(e.target.value)}
              placeholder="25000"
              className="field-input mt-1.5 tabular-nums"
            />
          </label>

          <label className="field-label">
            <span>Monthly Debt Repayment Budget (₹)</span>
            <input
              type="number"
              min="0"
              step="100"
              value={repaymentBudget}
              onChange={(e) => setRepaymentBudget(e.target.value)}
              placeholder="22000"
              className="field-input mt-1.5 tabular-nums"
            />
            <span className="mt-1.5 block font-normal text-[11px] text-slate-400">
              Combined cash committed across minimums, EMIs, and extra repayments.
            </span>
          </label>

          <label className="field-label">
            <span>
              Current Credit Score <span className="font-normal text-slate-400">(optional)</span>
            </span>
            <input
              type="number"
              min="300"
              max="900"
              step="1"
              value={creditScore}
              onChange={(e) => setCreditScore(e.target.value)}
              placeholder="300–900"
              className="field-input mt-1.5 tabular-nums"
            />
            <span className="mt-1.5 block font-normal text-[11px] text-slate-400">
              Displayed as user-provided input only; never computed by FinSight.
            </span>
          </label>

          <div className="grid grid-cols-2 gap-3.5">
            <label className="field-label">
              <span>Recent Enquiries</span>
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                value={recentEnquiries}
                onChange={(e) => setRecentEnquiries(e.target.value)}
                className="field-input mt-1.5 tabular-nums"
              />
            </label>
            <label className="field-label">
              <span>Delayed (12m)</span>
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                value={delayedPayments}
                onChange={(e) => setDelayedPayments(e.target.value)}
                className="field-input mt-1.5 tabular-nums"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Credit Cards */}
      <section className="card-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 mb-5">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-[#0F766E] ring-1 ring-inset ring-teal-200/70">
              <CardIcon className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="section-title text-lg">Credit Cards</h2>
              <p className="text-xs text-slate-500">
                Add one or more revolving credit card accounts.
              </p>
            </div>
          </div>
          <button type="button" onClick={addCardRow} className="btn-teal-soft">
            <Plus className="h-3.5 w-3.5" />
            Add Credit Card
          </button>
        </div>

        {cards.length === 0 ? (
          <EmptyState
            icon={CardIcon}
            title="No credit cards added"
            description="Include revolving card accounts so FinSight can compute utilization and high-APR interest costs."
            action={
              <button type="button" onClick={addCardRow} className="btn-teal-soft">
                <Plus className="h-3.5 w-3.5" />
                Add Credit Card
              </button>
            }
          />
        ) : (
          <div className="space-y-4">
            {cards.map((card, idx) => {
              const lim = Number(card.credit_limit) || 0;
              const bal = Number(card.outstanding_balance) || 0;
              const cardUtil = lim > 0 ? (bal / lim) * 100 : 0;
              const cardTone =
                cardUtil > 75
                  ? 'critical'
                  : cardUtil > 50
                    ? 'high'
                    : cardUtil > 30
                      ? 'moderate'
                      : 'low';

              return (
                <div key={idx} className="card-subtle p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-xs font-bold text-[#0B1F3A]">
                        Card #{idx + 1}
                      </span>
                      {lim > 0 && (
                        <StatusBadge
                          variant={cardTone}
                          label={`${cardUtil.toFixed(1)}% utilized`}
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setCards((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove ${card.name}`}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                    <label className="field-label lg:col-span-1">
                      <span className="text-[11px]">Card Name</span>
                      <input
                        type="text"
                        value={card.name}
                        onChange={(e) =>
                          setCards((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item
                            )
                          )
                        }
                        className="field-input mt-1 text-sm py-2"
                      />
                    </label>
                    <label className="field-label">
                      <span className="text-[11px]">Credit Limit (₹)</span>
                      <input
                        type="number"
                        min="1"
                        value={card.credit_limit}
                        onChange={(e) =>
                          setCards((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, credit_limit: e.target.value } : item
                            )
                          )
                        }
                        className="field-input mt-1 text-sm py-2 tabular-nums"
                      />
                    </label>
                    <label className="field-label">
                      <span className="text-[11px]">Outstanding Balance (₹)</span>
                      <input
                        type="number"
                        min="0"
                        value={card.outstanding_balance}
                        onChange={(e) =>
                          setCards((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, outstanding_balance: e.target.value } : item
                            )
                          )
                        }
                        className="field-input mt-1 text-sm py-2 tabular-nums"
                      />
                    </label>
                    <label className="field-label">
                      <span className="text-[11px]">Annual Interest Rate (%)</span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        value={card.annual_interest_rate}
                        onChange={(e) =>
                          setCards((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, annual_interest_rate: e.target.value } : item
                            )
                          )
                        }
                        className="field-input mt-1 text-sm py-2 tabular-nums"
                      />
                    </label>
                    <label className="field-label">
                      <span className="text-[11px]">Minimum Monthly Payment (₹)</span>
                      <input
                        type="number"
                        min="0"
                        value={card.minimum_payment}
                        onChange={(e) =>
                          setCards((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, minimum_payment: e.target.value } : item
                            )
                          )
                        }
                        className="field-input mt-1 text-sm py-2 tabular-nums"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Loans */}
      <section className="card-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 mb-5">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-[#0B1F3A] ring-1 ring-inset ring-slate-200">
              <Landmark className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="section-title text-lg">Loans</h2>
              <p className="text-xs text-slate-500">
                Include personal, consumer, education, auto, or other installment loans.
              </p>
            </div>
          </div>
          <button type="button" onClick={addLoanRow} className="btn-secondary py-2">
            <Plus className="h-3.5 w-3.5" />
            Add Loan
          </button>
        </div>

        {loans.length === 0 ? (
          <EmptyState
            icon={Landmark}
            title="No installment loans added"
            description="Add fixed-EMI loans to include them in your DTI ratio and payoff comparison."
            action={
              <button type="button" onClick={addLoanRow} className="btn-secondary">
                <Plus className="h-3.5 w-3.5" />
                Add Loan
              </button>
            }
          />
        ) : (
          <div className="space-y-4">
            {loans.map((loan, idx) => (
              <div key={idx} className="card-subtle p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-bold text-[#0B1F3A]">Loan #{idx + 1}</span>
                    <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                      {formatINR(Number(loan.outstanding_principal) || 0)} •{' '}
                      {(Number(loan.annual_interest_rate) || 0).toFixed(1)}% APR
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLoans((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label={`Remove ${loan.name}`}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                  <label className="field-label">
                    <span className="text-[11px]">Loan Name</span>
                    <input
                      type="text"
                      value={loan.name}
                      onChange={(e) =>
                        setLoans((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, name: e.target.value } : item
                          )
                        )
                      }
                      className="field-input mt-1 text-sm py-2"
                    />
                  </label>
                  <label className="field-label">
                    <span className="text-[11px]">Outstanding Principal (₹)</span>
                    <input
                      type="number"
                      min="0"
                      value={loan.outstanding_principal}
                      onChange={(e) =>
                        setLoans((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, outstanding_principal: e.target.value }
                              : item
                          )
                        )
                      }
                      className="field-input mt-1 text-sm py-2 tabular-nums"
                    />
                  </label>
                  <label className="field-label">
                    <span className="text-[11px]">Annual Interest Rate (%)</span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={loan.annual_interest_rate}
                      onChange={(e) =>
                        setLoans((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, annual_interest_rate: e.target.value }
                              : item
                          )
                        )
                      }
                      className="field-input mt-1 text-sm py-2 tabular-nums"
                    />
                  </label>
                  <label className="field-label">
                    <span className="text-[11px]">Monthly EMI (₹)</span>
                    <input
                      type="number"
                      min="0"
                      value={loan.monthly_emi}
                      onChange={(e) =>
                        setLoans((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, monthly_emi: e.target.value } : item
                          )
                        )
                      }
                      className="field-input mt-1 text-sm py-2 tabular-nums"
                    />
                  </label>
                  <label className="field-label">
                    <span className="text-[11px]">Remaining Tenure (Months)</span>
                    <input
                      type="number"
                      min="0"
                      max="600"
                      value={loan.remaining_tenure_months}
                      onChange={(e) =>
                        setLoans((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, remaining_tenure_months: e.target.value }
                              : item
                          )
                        )
                      }
                      className="field-input mt-1 text-sm py-2 tabular-nums"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Bottom Sticky-Feeling Save Bar */}
      <div className="card-surface p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {activeProfile && !activeProfile.is_demo && (
            <button
              type="button"
              onClick={handleDeleteCurrent}
              disabled={saving}
              className="btn-danger-outline"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Profile
            </button>
          )}
          <span className="text-xs text-slate-500">
            {profiles.length} saved profile{profiles.length === 1 ? '' : 's'} stored locally in
            SQLite.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {activeProfile && (
            <button
              type="button"
              onClick={() => handleSave('update')}
              disabled={saving}
              className="btn-secondary py-2.5 px-4"
            >
              <Save className="h-4 w-4" />
              {activeProfile.is_demo ? 'Update Demo & Analyze' : 'Save Changes & Analyze'}
            </button>
          )}
          <button
            type="button"
            onClick={() => handleSave('new')}
            disabled={saving}
            className="btn-primary py-2.5 px-5"
          >
            <Plus className="h-4 w-4" />
            Save as New Profile
          </button>
        </div>
      </div>

      <DisclaimerBanner compact />
    </div>
  );
};
