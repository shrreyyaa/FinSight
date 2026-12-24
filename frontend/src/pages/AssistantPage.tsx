import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bot, Cpu, Send, Sparkles, Trash2, User } from 'lucide-react';
import { api } from '../api/client';
import { DisclaimerBanner } from '../components/DisclaimerBanner';
import { ErrorPanel, PageSkeleton } from '../components/LoadingState';
import { useProfile } from '../context/ProfileContext';
import type { AssistantMessage, CreditHealthAnalysis } from '../types/finsight';
import { formatINR, formatPercent } from '../utils/format';

/** Safe lightweight inline markdown renderer (no dangerouslySetInnerHTML). */
function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|_[^_]+_|\*[^*]+\*)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-[#0B1F3A]">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (
      (tok.startsWith('_') && tok.endsWith('_')) ||
      (tok.startsWith('*') && tok.endsWith('*'))
    ) {
      return (
        <em key={i} className="italic text-slate-600">
          {tok.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

const FormattedMessage: React.FC<{ content: string }> = ({ content }) => {
  const blocks = content.split(/\n\n+/);
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-slate-700">
      {blocks.map((block, bIdx) => {
        const lines = block.split('\n').filter((l) => l.trim() !== '');
        const isBulletList = lines.every((l) => /^[-•*]\s+/.test(l.trim()));
        const isNumberedList = lines.every((l) => /^\d+\.\s+/.test(l.trim()));

        if (isBulletList) {
          return (
            <ul key={bIdx} className="list-disc pl-5 space-y-1">
              {lines.map((line, lIdx) => (
                <li key={lIdx}>{renderInline(line.trim().replace(/^[-•*]\s+/, ''))}</li>
              ))}
            </ul>
          );
        }
        if (isNumberedList) {
          return (
            <ol key={bIdx} className="list-decimal pl-5 space-y-1">
              {lines.map((line, lIdx) => (
                <li key={lIdx}>{renderInline(line.trim().replace(/^\d+\.\s+/, ''))}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={bIdx}>
            {lines.map((line, lIdx) => (
              <React.Fragment key={lIdx}>
                {renderInline(line)}
                {lIdx < lines.length - 1 && <br />}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
};

export const AssistantPage: React.FC = () => {
  const { activeProfile } = useProfile();
  const navigate = useNavigate();
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [suggested, setSuggested] = useState<string[]>([]);
  const [mode, setMode] = useState<'llm' | 'deterministic'>('deterministic');
  const [providerLabel, setProviderLabel] = useState('Rule-Based Financial Engine (Offline Fallback)');
  const [disclaimer, setDisclaimer] = useState<string>('');
  const [analysis, setAnalysis] = useState<CreditHealthAnalysis | null>(null);

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);

  const load = async () => {
    if (!activeProfile) return;
    setLoading(true);
    setError(null);
    try {
      const [historyResp, analysisResp] = await Promise.all([
        api.getAssistantHistory(activeProfile.id),
        api.getAnalysis(activeProfile.id),
      ]);
      setMessages(historyResp.messages);
      setSuggested(historyResp.suggested_questions);
      setMode(historyResp.mode);
      setProviderLabel(historyResp.provider_label);
      setDisclaimer(historyResp.disclaimer);
      setAnalysis(analysisResp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load FinSight Assistant.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [activeProfile?.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const sendQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed || !activeProfile || sending) return;
    setSending(true);
    setError(null);
    setInput('');

    const tempUserId = -Date.now();
    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        role: 'user',
        content: trimmed,
        source: 'user',
        created_at: new Date().toISOString(),
      },
    ]);

    try {
      const resp = await api.askAssistant(activeProfile.id, trimmed);
      setProviderLabel(resp.provider_label);
      setMode(resp.source);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempUserId),
        {
          id: resp.user_message_id ?? tempUserId,
          role: 'user',
          content: trimmed,
          source: 'user',
          created_at: new Date().toISOString(),
        },
        {
          id: resp.assistant_message_id ?? tempUserId - 1,
          role: 'assistant',
          content: resp.answer,
          source: resp.source,
          created_at: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempUserId));
      setError(err instanceof Error ? err.message : 'Failed to get response.');
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    if (!activeProfile) return;
    try {
      await api.clearAssistantHistory(activeProfile.id);
      setMessages([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear history.');
    }
  };

  if (loading && !analysis) return <PageSkeleton cards={2} showCharts={false} />;
  if (error && !analysis) return <ErrorPanel message={error} onRetry={load} />;
  if (!activeProfile) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="page-title">FinSight AI Assistant</h1>
          <p className="page-subtitle">
            Educational explanations grounded strictly in{' '}
            <strong className="text-[#0B1F3A]">{activeProfile.name}</strong>’s actual metrics and
            repayment engine calculations.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border ${
              mode === 'llm'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-white text-slate-700 border-[#D5DDE7]'
            }`}
          >
            {mode === 'llm' ? <Sparkles className="h-3.5 w-3.5" /> : <Cpu className="h-3.5 w-3.5" />}
            {providerLabel}
          </span>
          {messages.length > 0 && (
            <button type="button" onClick={handleClear} className="btn-secondary py-1.5 px-3 text-xs">
              <Trash2 className="h-3.5 w-3.5" />
              Clear Chat
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Chat Panel */}
        <section className="card-surface lg:col-span-8 flex flex-col min-h-[420px] h-[calc(100vh-20rem)] max-h-[640px] overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto py-4">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-[#0F766E] ring-1 ring-teal-200/70">
                  <Bot className="h-6 w-6" />
                </span>
                <h2 className="mt-4 font-display text-lg font-bold text-[#0B1F3A]">
                  Ask about your debt &amp; credit health
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                  Answers pull verified figures from FinSight’s rule engine and repayment schedules.
                  No synthetic scores or bureau claims are invented.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {suggested.slice(0, 4).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendQuestion(q)}
                      className="rounded-xl border border-[#DCE4EE] bg-[#F8FAFC] px-3 py-2 text-xs font-medium text-[#0B1F3A] hover:border-teal-300 hover:bg-teal-50/70 transition-colors cursor-pointer text-left"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'assistant' && (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0B1F3A] text-teal-300 mt-0.5">
                      <Bot className="h-4 w-4" />
                    </span>
                  )}
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                      msg.role === 'user'
                        ? 'bg-[#0F766E] text-white text-sm'
                        : 'bg-[#F8FAFC] border border-[#E4EAF1] text-slate-800'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <p className="leading-relaxed">{msg.content}</p>
                    ) : (
                      <>
                        <FormattedMessage content={msg.content} />
                        <p className="mt-2.5 pt-2 border-t border-slate-200/70 text-[10px] text-slate-400">
                          {msg.source === 'llm'
                            ? 'LLM explanation using live profile context • Educational only'
                            : 'Deterministic rule-engine explanation • Educational only, not financial advice'}
                        </p>
                      </>
                    )}
                  </div>
                  {msg.role === 'user' && (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-[#0F766E] ring-1 ring-inset ring-teal-200/70 mt-0.5">
                      <User className="h-4 w-4" />
                    </span>
                  )}
                </div>
              ))
            )}

            {sending && (
              <div className="flex gap-3 items-center text-xs text-slate-500">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0B1F3A] text-teal-300">
                  <Bot className="h-4 w-4" />
                </span>
                <span>Analyzing your profile metrics…</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {error && (
            <div
              role="alert"
              className="mx-4 mb-2 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800"
            >
              {error}
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="border-t border-[#E4EAF1] bg-white p-3.5 flex items-center gap-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask e.g. 'What happens if I add ₹4,000 more per month?'"
              className="field-input flex-1 bg-[#F8FAFC] focus:bg-white"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              className="btn-primary py-2.5 px-4"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Ask</span>
            </button>
          </form>
        </section>

        {/* Live Context Sidebar */}
        <aside className="lg:col-span-4 space-y-4">
          {analysis && (
            <div className="card-surface p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="eyebrow">Active Profile Context</p>
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E] hover:text-[#0D9488] cursor-pointer"
                >
                  Dashboard
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Total Debt</span>
                  <span className="font-bold text-[#0B1F3A] tabular-nums">
                    {formatINR(analysis.metrics.total_outstanding_debt)}
                  </span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Credit Utilization</span>
                  <span className="font-bold text-[#0B1F3A] tabular-nums">
                    {analysis.metrics.total_credit_limit > 0
                      ? formatPercent(analysis.metrics.credit_utilization_pct)
                      : 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">DTI Ratio</span>
                  <span className="font-bold text-[#0B1F3A] tabular-nums">
                    {formatPercent(analysis.metrics.debt_to_income_pct)}
                  </span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Repayment Budget</span>
                  <span className="font-bold text-[#0F766E] tabular-nums">
                    {formatINR(analysis.metrics.monthly_repayment_budget)}/mo
                  </span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-600">Delayed Payments</span>
                  <span className="font-bold text-[#0B1F3A] tabular-nums">
                    {analysis.metrics.delayed_payments_12m}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="card-surface p-5 space-y-3">
            <p className="eyebrow">Suggested Questions</p>
            <div className="space-y-2">
              {suggested.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendQuestion(q)}
                  disabled={sending}
                  className="w-full text-left rounded-xl border border-[#E4EAF1] bg-[#F8FAFC] px-3 py-2.5 text-xs font-medium text-slate-700 hover:border-teal-300 hover:bg-teal-50/60 hover:text-[#0B1F3A] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>

      <DisclaimerBanner text={disclaimer || undefined} compact />
    </div>
  );
};
