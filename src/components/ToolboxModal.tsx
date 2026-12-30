import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Check,
  Columns2,
  Copy,
  MessageSquareReply,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import type { SavedCreationPayload } from '../lib/types';
import { MarkdownRenderer } from './MarkdownRenderer';

export type ToolboxTab = 'arena' | 'script' | 'reply' | 'finance';

interface ToolboxModalProps {
  open: boolean;
  initialTab?: ToolboxTab;
  onClose: () => void;
  onSendToChat: (prompt: string) => void;
  onShowToast: (msg: string) => void;
  onSaveCreation?: (creation: SavedCreationPayload) => void;
  onLimitReached?: (used?: number) => void;
  onRequireAuth?: () => void;
}

function formatINR(value: number): string {
  if (!Number.isFinite(value)) return '₹0';
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export const ToolboxModal: React.FC<ToolboxModalProps> = ({
  open,
  initialTab = 'arena',
  onClose,
  onSendToChat,
  onShowToast,
  onSaveCreation,
  onLimitReached,
  onRequireAuth,
}) => {
  const [tab, setTab] = useState<ToolboxTab>(initialTab);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Sync tab when opened with a specific initialTab
  React.useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
    }
  }, [open, initialTab]);

  // Arena state
  const [arenaPrompt, setArenaPrompt] = useState('');
  const [compareMode, setCompareMode] = useState<'crisp_vs_deep' | 'en_vs_hinglish'>('crisp_vs_deep');
  const [arenaResult, setArenaResult] = useState<{
    left: { label: string; text: string };
    right: { label: string; text: string };
  } | null>(null);

  // Script Studio state
  const [scriptTopic, setScriptTopic] = useState('');
  const [scriptPlatform, setScriptPlatform] = useState('Instagram Reel / Shorts');
  const [scriptVibe, setScriptVibe] = useState('High-Energy');
  const [scriptResult, setScriptResult] = useState('');

  // Reply Drafter state
  const [replyInput, setReplyInput] = useState('');
  const [replyTone, setReplyTone] = useState('Polite & Professional');
  const [replyLang, setReplyLang] = useState('Hinglish');
  const [replyResult, setReplyResult] = useState('');

  // Finance Snapshot state
  const [finMode, setFinMode] = useState<'emi' | 'sip' | 'gst'>('emi');
  const [amount, setAmount] = useState('500000');
  const [rate, setRate] = useState('9.5');
  const [years, setYears] = useState('5');
  const [financeAdvice, setFinanceAdvice] = useState('');

  const finCalc = useMemo(() => {
    const P = Math.max(0, Number(amount) || 0);
    const R = Math.max(0, Number(rate) || 0);
    const Y = Math.max(0.1, Number(years) || 1);
    if (finMode === 'emi') {
      const n = Math.round(Y * 12);
      const r = R / 12 / 100;
      const emi = r === 0 ? P / n : (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
      const total = emi * n;
      const interest = Math.max(0, total - P);
      return {
        primaryLabel: 'Monthly EMI',
        primaryValue: formatINR(emi),
        sub1Label: 'Total Interest',
        sub1Value: formatINR(interest),
        sub2Label: 'Total Payable',
        sub2Value: formatINR(total),
        summary: `Loan EMI plan: Principal ${formatINR(P)}, rate ${R}% p.a., tenure ${Y} yrs -> EMI ${formatINR(emi)}/month, total interest ${formatINR(interest)}, total payable ${formatINR(total)}.`,
      };
    }
    if (finMode === 'sip') {
      const n = Math.round(Y * 12);
      const r = R / 12 / 100;
      const future = r === 0 ? P * n : P * ((Math.pow(1 + r, n) - 1) / r) * (1 + r);
      const invested = P * n;
      const gain = Math.max(0, future - invested);
      return {
        primaryLabel: 'Projected Value',
        primaryValue: formatINR(future),
        sub1Label: 'Total Invested',
        sub1Value: formatINR(invested),
        sub2Label: 'Estimated Returns',
        sub2Value: formatINR(gain),
        summary: `SIP plan: ${formatINR(P)}/month at ${R}% expected return for ${Y} yrs -> Invested ${formatINR(invested)}, estimated returns ${formatINR(gain)}, final value ${formatINR(future)}.`,
      };
    }
    // GST
    const gstAmt = (P * R) / 100;
    return {
      primaryLabel: 'Total with GST',
      primaryValue: formatINR(P + gstAmt),
      sub1Label: 'Base Amount',
      sub1Value: formatINR(P),
      sub2Label: `GST (${R}%)`,
      sub2Value: formatINR(gstAmt),
      summary: `GST calculation: Base ${formatINR(P)}, GST rate ${R}% -> GST amount ${formatINR(gstAmt)}, total invoice ${formatINR(P + gstAmt)}.`,
    };
  }, [amount, finMode, rate, years]);

  if (!open) return null;

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
      onShowToast('Copied to clipboard');
    } catch {
      onShowToast('Unable to copy');
    }
  };

  const authHeaders = async () => {
    const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const handleApiError = (status: number, data: { error?: string; code?: string; used?: number }) => {
    if (status === 401) {
      onShowToast(data.error || 'Please sign in to use EVARADO Toolbox.');
      onClose();
      onRequireAuth?.();
      return;
    }
    if (status === 429 && data.code === 'DAILY_LIMIT_EXCEEDED' && onLimitReached) {
      onLimitReached(data.used);
    }
    setError(data.error || 'Something went wrong. Please try again.');
  };

  const runArena = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!arenaPrompt.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/arena', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({ prompt: arenaPrompt.trim(), compareMode }),
      });
      const data = await res.json();
      if (!res.ok) {
        handleApiError(res.status, data);
        return;
      }
      setArenaResult({ left: data.left, right: data.right });
      onSaveCreation?.({
        kind: 'toolbox',
        title: `Arena: ${arenaPrompt.trim().slice(0, 60)}`,
        prompt: arenaPrompt.trim(),
        summary: [
          `### Answer Arena Comparison`,
          `#### ${data.left?.label || 'Option A'}\n${data.left?.text || ''}`,
          `\n#### ${data.right?.label || 'Option B'}\n${data.right?.text || ''}`,
        ].join('\n\n'),
      });
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const runToolkit = async (
    tool: 'script' | 'reply' | 'finance',
    payload: { input: string; optionA?: string; optionB?: string }
  ) => {
    if (!payload.input.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/toolkit', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({ tool, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        handleApiError(res.status, data);
        return;
      }
      const resultText = typeof data.result === 'string' ? data.result : '';
      if (tool === 'script') setScriptResult(resultText);
      if (tool === 'reply') setReplyResult(resultText);
      if (tool === 'finance') setFinanceAdvice(resultText);
      if (resultText.trim()) {
        const label =
          tool === 'script'
            ? 'Viral Script'
            : tool === 'reply'
              ? 'Smart Reply'
              : 'Finance Tips';
        onSaveCreation?.({
          kind: 'toolbox',
          title: `${label}: ${payload.input.trim().slice(0, 55)}`,
          prompt: payload.input.trim(),
          summary: `### ${label}\n\n${resultText}`,
        });
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const tabs: Array<{ id: ToolboxTab; label: string; icon: React.ReactNode }> = [
    { id: 'arena', label: 'Answer Arena', icon: <Columns2 className="h-4 w-4" /> },
    { id: 'script', label: 'Viral Script', icon: <Video className="h-4 w-4" /> },
    { id: 'reply', label: 'Smart Reply', icon: <MessageSquareReply className="h-4 w-4" /> },
    { id: 'finance', label: 'EMI / SIP / GST', icon: <Calculator className="h-4 w-4" /> },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="EVARADO Toolbox"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-[#0f0f11]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.08] px-5 py-4 sm:px-6 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-[#1a73e8] dark:text-[#f4f4f5]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                EVARADO Toolbox
              </h2>
              <p className="text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                Side-by-side Answer Arena, Viral Scripts, Reply Drafter & INR Calculators
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close toolbox"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex gap-1 overflow-x-auto border-b border-black/[0.06] bg-[#f8fafd] px-4 py-2 dark:border-white/[0.06] dark:bg-[#18191a]">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setError(null);
                }}
                className={`flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#d3e3fd] text-[#041e49] dark:bg-[#27272a] dark:text-[#f4f4f5]'
                    : 'text-[#444746] hover:bg-[#e8edf4] dark:text-[#d4d4d8] dark:hover:bg-[#222225]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
          {error && (
            <div className="rounded-xl bg-[#fce8e6] px-4 py-2.5 text-xs text-[#8c1d18] dark:bg-[#3c2322] dark:text-[#f6aea9]">
              {error}
            </div>
          )}

          {/* Tab 1: Answer Arena */}
          {tab === 'arena' && (
            <div className="space-y-4">
              <form onSubmit={(e) => void runArena(e)} className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCompareMode('crisp_vs_deep')}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      compareMode === 'crisp_vs_deep'
                        ? 'bg-[#1f1f1f] text-white dark:bg-[#f4f4f5] dark:text-black'
                        : 'bg-[#f0f4f9] text-[#444746] dark:bg-[#1c1c1f] dark:text-[#d4d4d8]'
                    }`}
                  >
                    Fast & Crisp vs Deep & Strategic
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareMode('en_vs_hinglish')}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      compareMode === 'en_vs_hinglish'
                        ? 'bg-[#1f1f1f] text-white dark:bg-[#f4f4f5] dark:text-black'
                        : 'bg-[#f0f4f9] text-[#444746] dark:bg-[#1c1c1f] dark:text-[#d4d4d8]'
                    }`}
                  >
                    English vs Desi Hinglish
                  </button>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <input
                    type="text"
                    value={arenaPrompt}
                    onChange={(e) => setArenaPrompt(e.target.value)}
                    placeholder="Ask once, compare 2 styles side-by-side..."
                    className="min-w-0 flex-1 rounded-2xl bg-[#f8fafd] px-4 py-3 text-sm text-[#1f1f1f] placeholder-[#5f6368] ring-1 ring-black/10 outline-none focus:ring-2 focus:ring-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:placeholder-[#9aa0a6] dark:ring-white/10"
                  />
                  <button
                    type="submit"
                    disabled={loading || !arenaPrompt.trim()}
                    className="shrink-0 rounded-2xl bg-[#1a73e8] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[#1557b0] disabled:opacity-55 dark:bg-[#f4f4f5] dark:text-black"
                  >
                    {loading ? 'Comparing...' : 'Compare'}
                  </button>
                </div>
              </form>

              {arenaResult && (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {[
                    { key: 'left', data: arenaResult.left },
                    { key: 'right', data: arenaResult.right },
                  ].map(({ key, data }) => (
                    <div
                      key={key}
                      className="flex flex-col rounded-2xl border border-black/[0.08] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-[#1c1c1f]/60"
                    >
                      <div className="mb-2.5 flex items-center justify-between border-b border-black/[0.06] pb-2 dark:border-white/[0.08]">
                        <span className="text-xs font-semibold text-[#1a73e8] dark:text-[#f4f4f5]">
                          {data.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyText(data.text, key)}
                          className="inline-flex items-center gap-1 text-xs text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-[#e3e3e3]"
                        >
                          {copiedKey === key ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          <span>Copy</span>
                        </button>
                      </div>
                      <div className="flex-1 text-sm">
                        <MarkdownRenderer content={data.text} />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSendToChat(`Expand on this (${data.label}):\n${arenaPrompt}`);
                          onClose();
                        }}
                        className="mt-3 inline-flex w-fit items-center gap-1 text-xs font-medium text-[#1a73e8] hover:underline dark:text-[#f4f4f5]"
                      >
                        <span>Continue in chat</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Viral Script Studio */}
          {tab === 'script' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select
                  value={scriptPlatform}
                  onChange={(e) => setScriptPlatform(e.target.value)}
                  className="rounded-xl bg-[#f8fafd] px-3.5 py-2.5 text-sm text-[#1f1f1f] ring-1 ring-black/10 outline-none dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:ring-white/10"
                >
                  <option>Instagram Reel / Shorts</option>
                  <option>YouTube Video (5-8 min)</option>
                  <option>LinkedIn Post</option>
                </select>
                <select
                  value={scriptVibe}
                  onChange={(e) => setScriptVibe(e.target.value)}
                  className="rounded-xl bg-[#f8fafd] px-3.5 py-2.5 text-sm text-[#1f1f1f] ring-1 ring-black/10 outline-none dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:ring-white/10"
                >
                  <option>High-Energy</option>
                  <option>Desi Funny (Hinglish)</option>
                  <option>Educational & Clean</option>
                  <option>Storytelling</option>
                </select>
              </div>
              <textarea
                value={scriptTopic}
                onChange={(e) => setScriptTopic(e.target.value)}
                rows={3}
                placeholder="Topic (e.g. '3 free AI apps students ko use karni chahiye')"
                className="w-full rounded-2xl bg-[#f8fafd] p-4 text-sm text-[#1f1f1f] placeholder-[#5f6368] ring-1 ring-black/10 outline-none focus:ring-2 focus:ring-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:placeholder-[#9aa0a6] dark:ring-white/10"
              />
              <button
                type="button"
                disabled={loading || !scriptTopic.trim()}
                onClick={() =>
                  void runToolkit('script', {
                    input: scriptTopic,
                    optionA: scriptPlatform,
                    optionB: scriptVibe,
                  })
                }
                className="rounded-full bg-[#1a73e8] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1557b0] disabled:opacity-55 dark:bg-[#f4f4f5] dark:text-black"
              >
                {loading ? 'Writing script...' : 'Generate Viral Script'}
              </button>

              {scriptResult && (
                <div className="rounded-2xl border border-black/[0.08] bg-[#f8fafd] p-5 dark:border-white/[0.08] dark:bg-[#1c1c1f]/60">
                  <div className="mb-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => void copyText(scriptResult, 'script')}
                      className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-medium text-[#1f1f1f] ring-1 ring-black/10 dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:ring-white/15"
                    >
                      {copiedKey === 'script' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>Copy Script</span>
                    </button>
                  </div>
                  <MarkdownRenderer content={scriptResult} />
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Smart Reply Drafter */}
          {tab === 'reply' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select
                  value={replyTone}
                  onChange={(e) => setReplyTone(e.target.value)}
                  className="rounded-xl bg-[#f8fafd] px-3.5 py-2.5 text-sm text-[#1f1f1f] ring-1 ring-black/10 outline-none dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:ring-white/10"
                >
                  <option>Polite & Professional</option>
                  <option>Firm & Clear Boundary</option>
                  <option>Warm & Friendly</option>
                  <option>Witty & Light</option>
                </select>
                <select
                  value={replyLang}
                  onChange={(e) => setReplyLang(e.target.value)}
                  className="rounded-xl bg-[#f8fafd] px-3.5 py-2.5 text-sm text-[#1f1f1f] ring-1 ring-black/10 outline-none dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:ring-white/10"
                >
                  <option>Hinglish</option>
                  <option>English</option>
                  <option>Hindi</option>
                </select>
              </div>
              <textarea
                value={replyInput}
                onChange={(e) => setReplyInput(e.target.value)}
                rows={4}
                placeholder="Paste the WhatsApp message, client email, or tricky text you received..."
                className="w-full rounded-2xl bg-[#f8fafd] p-4 text-sm text-[#1f1f1f] placeholder-[#5f6368] ring-1 ring-black/10 outline-none focus:ring-2 focus:ring-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:placeholder-[#9aa0a6] dark:ring-white/10"
              />
              <button
                type="button"
                disabled={loading || !replyInput.trim()}
                onClick={() =>
                  void runToolkit('reply', {
                    input: replyInput,
                    optionA: replyTone,
                    optionB: replyLang,
                  })
                }
                className="rounded-full bg-[#1a73e8] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1557b0] disabled:opacity-55 dark:bg-[#f4f4f5] dark:text-black"
              >
                {loading ? 'Drafting replies...' : 'Draft 2 Ready Replies'}
              </button>

              {replyResult && (
                <div className="rounded-2xl border border-black/[0.08] bg-[#f8fafd] p-5 dark:border-white/[0.08] dark:bg-[#1c1c1f]/60">
                  <div className="mb-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => void copyText(replyResult, 'reply')}
                      className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-medium text-[#1f1f1f] ring-1 ring-black/10 dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:ring-white/15"
                    >
                      {copiedKey === 'reply' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>Copy</span>
                    </button>
                  </div>
                  <MarkdownRenderer content={replyResult} />
                </div>
              )}
            </div>
          )}

          {/* Tab 4: EMI / SIP / GST INR Snapshot */}
          {tab === 'finance' && (
            <div className="space-y-4">
              <div className="flex gap-2">
                {(
                  [
                    { id: 'emi', label: 'Loan EMI' },
                    { id: 'sip', label: 'SIP Growth' },
                    { id: 'gst', label: 'GST Calc' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setFinMode(item.id);
                      setFinanceAdvice('');
                      if (item.id === 'emi') {
                        setAmount('500000');
                        setRate('9.5');
                        setYears('5');
                      } else if (item.id === 'sip') {
                        setAmount('5000');
                        setRate('12');
                        setYears('10');
                      } else {
                        setAmount('10000');
                        setRate('18');
                      }
                    }}
                    className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
                      finMode === item.id
                        ? 'bg-[#1f1f1f] text-white dark:bg-[#f4f4f5] dark:text-black'
                        : 'bg-[#f0f4f9] text-[#444746] dark:bg-[#1c1c1f] dark:text-[#d4d4d8]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                  <span>
                    {finMode === 'emi'
                      ? 'Loan Amount (₹)'
                      : finMode === 'sip'
                        ? 'Monthly SIP (₹)'
                        : 'Base Amount (₹)'}
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full rounded-xl bg-[#f8fafd] px-3.5 py-2.5 text-sm tabular-nums text-[#1f1f1f] ring-1 ring-black/10 outline-none dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:ring-white/10"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                  <span>{finMode === 'gst' ? 'GST Rate (%)' : 'Annual Rate (%)'}</span>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={rate}
                    onChange={(e) => setRate(e.target.value)}
                    className="w-full rounded-xl bg-[#f8fafd] px-3.5 py-2.5 text-sm tabular-nums text-[#1f1f1f] ring-1 ring-black/10 outline-none dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:ring-white/10"
                  />
                </label>
                {finMode !== 'gst' && (
                  <label className="space-y-1 text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                    <span>Duration (Years)</span>
                    <input
                      type="number"
                      min="1"
                      max="40"
                      value={years}
                      onChange={(e) => setYears(e.target.value)}
                      className="w-full rounded-xl bg-[#f8fafd] px-3.5 py-2.5 text-sm tabular-nums text-[#1f1f1f] ring-1 ring-black/10 outline-none dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:ring-white/10"
                    />
                  </label>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-[#eaf2ff] p-4 dark:bg-[#1c1c1f]">
                  <p className="text-xs text-[#444746] dark:text-[#f4f4f5]">{finCalc.primaryLabel}</p>
                  <p className="mt-1 font-display tabular-nums text-2xl font-bold text-[#041e49] dark:text-white">
                    {finCalc.primaryValue}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f8fafd] p-4 dark:bg-[#1c1c1f]">
                  <p className="text-xs text-[#5f6368] dark:text-[#a1a1aa]">{finCalc.sub1Label}</p>
                  <p className="mt-1 font-display tabular-nums text-xl font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    {finCalc.sub1Value}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f8fafd] p-4 dark:bg-[#1c1c1f]">
                  <p className="text-xs text-[#5f6368] dark:text-[#a1a1aa]">{finCalc.sub2Label}</p>
                  <p className="mt-1 font-display tabular-nums text-xl font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    {finCalc.sub2Value}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void runToolkit('finance', { input: finCalc.summary })}
                className="rounded-full bg-[#1a73e8] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1557b0] disabled:opacity-55 dark:bg-[#f4f4f5] dark:text-black"
              >
                {loading ? 'Analyzing...' : 'Get AI Optimization Tips'}
              </button>

              {financeAdvice && (
                <div className="rounded-2xl border border-black/[0.08] bg-[#f8fafd] p-5 dark:border-white/[0.08] dark:bg-[#1c1c1f]/60">
                  <MarkdownRenderer content={financeAdvice} />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
