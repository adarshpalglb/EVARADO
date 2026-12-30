import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  KeyRound,
  LogIn,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { FREE_DAILY_LIMIT, PlanTier } from '../lib/types';

export interface DeveloperApiKeyItem {
  id: string;
  label: string;
  keyPrefix: string;
  plan: PlanTier;
  createdAt: number;
  lastUsedAt: number | null;
  requestCount: number;
  revoked: boolean;
}

interface ApiKeysModalProps {
  open: boolean;
  onClose: () => void;
  isSignedIn: boolean;
  plan: PlanTier;
  onSignIn: () => void;
  onOpenUpgrade: () => void;
  onShowToast: (msg: string) => void;
}

export const ApiKeysModal: React.FC<ApiKeysModalProps> = ({
  open,
  onClose,
  isSignedIn,
  plan,
  onSignIn,
  onOpenUpgrade,
  onShowToast,
}) => {
  const [keys, setKeys] = useState<DeveloperApiKeyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);

  const getIdToken = useCallback(async () => {
    const u = auth.currentUser;
    if (!u) return null;
    return u.getIdToken();
  }, []);

  const fetchKeys = useCallback(async () => {
    if (!isSignedIn) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Please sign in again.');
      const res = await fetch('/api/keys', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not load API keys.');
      setKeys(Array.isArray(data.keys) ? data.keys : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch API keys.');
    } finally {
      setLoading(false);
    }
  }, [getIdToken, isSignedIn]);

  useEffect(() => {
    if (open && isSignedIn) {
      void fetchKeys();
    }
    if (!open) {
      setNewlyCreatedKey(null);
      setCopiedKey(false);
      setError(null);
    }
  }, [open, isSignedIn, fetchKeys]);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Please sign in again.');
      const res = await fetch('/api/keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ label: label.trim() || 'My App Key' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to generate API key.');
      setNewlyCreatedKey(data.fullKey || null);
      setLabel('');
      setCopiedKey(false);
      if (data.key) {
        setKeys((prev) => [data.key as DeveloperApiKeyItem, ...prev]);
      }
      onShowToast('New EVARADO API key generated');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create API key.');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Please sign in again.');
      const res = await fetch(`/api/keys/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not revoke key.');
      setKeys((prev) => prev.map((k) => (k.id === id ? { ...k, revoked: true } : k)));
      onShowToast('API key revoked');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke key.');
    } finally {
      setRevokingId(null);
    }
  };

  const copyText = async (value: string, type: 'key' | 'curl') => {
    try {
      await navigator.clipboard.writeText(value);
      if (type === 'key') {
        setCopiedKey(true);
        window.setTimeout(() => setCopiedKey(false), 2000);
      } else {
        setCopiedCurl(true);
        window.setTimeout(() => setCopiedCurl(false), 2000);
      }
      onShowToast('Copied to clipboard');
    } catch {
      onShowToast('Unable to copy');
    }
  };

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-ovysha-app.com';
  const curlExample = `curl -X POST "${origin}/api/v1/chat" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${newlyCreatedKey || 'ovy_live_YOUR_KEY'}" \\
  -d '{"prompt":"Hello EVARADO!","model":"flash"}'`;

  const activeKeys = keys.filter((k) => !k.revoked);
  const revokedKeys = keys.filter((k) => k.revoked);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="EVARADO Developer API Keys"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-[#0f0f11]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.08] px-6 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-[#1a73e8] dark:text-[#f4f4f5]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                EVARADO API Keys
              </h2>
              <p className="text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                {plan === 'pro'
                  ? 'Pro Plan · Unlimited monthly API requests'
                  : `Free Plan · ${FREE_DAILY_LIMIT.toLocaleString()} monthly credits (1/chat) shared across chats & API`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close API keys modal"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-6">
          {!isSignedIn ? (
            <div className="flex flex-col items-center justify-center rounded-2xl bg-[#f8fafd] px-6 py-10 text-center dark:bg-[#1c1c1f]">
              <KeyRound className="mb-3 h-9 w-9 text-[#1a73e8] dark:text-[#f4f4f5]" />
              <h3 className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                Sign in to generate API keys
              </h3>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#5f6368] dark:text-[#a1a1aa]">
                Connect your Google account to create secure, revocable <code className="rounded bg-black/[0.06] px-1.5 py-0.5 font-mono text-[11px] dark:bg-white/[0.1]">ovy_live_</code> keys for integrating EVARADO into your own apps, bots, or scripts.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="mt-5 flex items-center gap-2 rounded-full bg-[#1a73e8] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
              >
                <LogIn className="h-4 w-4" />
                <span>Sign in with Google</span>
              </button>
            </div>
          ) : (
            <>
              {/* Newly generated key one-time reveal */}
              {newlyCreatedKey && (
                <div className="rounded-2xl bg-[#e6f4ea] p-4 ring-1 ring-[#188038]/25 dark:bg-[#162d20] dark:ring-[#81c995]/30">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#137333] dark:text-[#81c995]" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#137333] dark:text-[#81c995]">
                        Save this API key now — it will only be shown once
                      </p>
                      <div className="mt-2 flex items-center gap-2 rounded-xl bg-white px-3 py-2 font-mono text-xs text-[#1f1f1f] ring-1 ring-black/10 dark:bg-black dark:text-[#f4f4f5] dark:ring-white/15">
                        <span className="min-w-0 flex-1 select-all truncate">{newlyCreatedKey}</span>
                        <button
                          type="button"
                          onClick={() => void copyText(newlyCreatedKey, 'key')}
                          className="flex shrink-0 items-center gap-1 rounded-lg bg-[#1a73e8] px-2.5 py-1 font-sans text-xs font-medium text-white hover:bg-[#1557b0]"
                        >
                          {copiedKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          <span>{copiedKey ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Create form */}
              <form
                onSubmit={(e) => void handleCreate(e)}
                className="flex flex-col gap-2.5 rounded-2xl bg-[#f8fafd] p-4 sm:flex-row sm:items-center dark:bg-[#1c1c1f]"
              >
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  maxLength={60}
                  placeholder="Key label (e.g. Android App, WhatsApp Bot)"
                  aria-label="API key label"
                  className="min-w-0 flex-1 rounded-xl bg-white px-3.5 py-2.5 text-sm text-[#1f1f1f] placeholder-[#5f6368] ring-1 ring-black/10 outline-none focus:ring-2 focus:ring-[#1a73e8] dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:placeholder-[#9aa0a6] dark:ring-white/15"
                />
                <button
                  type="submit"
                  disabled={creating}
                  className="flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#1a73e8] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1557b0] disabled:opacity-60 dark:bg-[#f4f4f5] dark:text-black dark:hover:bg-white"
                >
                  <Plus className="h-4 w-4" />
                  <span>{creating ? 'Generating...' : 'Generate Key'}</span>
                </button>
              </form>

              {error && (
                <p className="rounded-xl bg-[#fce8e6] px-3.5 py-2.5 text-xs text-[#8c1d18] dark:bg-[#3c2322] dark:text-[#f6aea9]">
                  {error}
                </p>
              )}

              {/* Active Keys List */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-semibold tracking-wide text-[#444746] uppercase dark:text-[#d4d4d8]">
                    Active keys ({activeKeys.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => void fetchKeys()}
                    className="flex items-center gap-1 text-xs font-medium text-[#1a73e8] hover:underline dark:text-[#f4f4f5]"
                  >
                    <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                {loading && keys.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                    Loading your API keys...
                  </p>
                ) : activeKeys.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-black/15 py-6 text-center text-xs text-[#5f6368] dark:border-white/15 dark:text-[#a1a1aa]">
                    No active API keys yet. Create your first key above to start calling EVARADO.
                  </p>
                ) : (
                  <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-black/[0.08] dark:divide-white/[0.08] dark:border-white/[0.08]">
                    {activeKeys.map((k) => (
                      <div
                        key={k.id}
                        className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 dark:bg-[#0f0f11]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                              {k.label}
                            </span>
                            <span className="rounded bg-[#e8f0fe] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]">
                              {k.keyPrefix}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] tabular-nums text-[#5f6368] dark:text-[#a1a1aa]">
                            Created {new Date(k.createdAt).toLocaleDateString()} · {k.requestCount}{' '}
                            {k.requestCount === 1 ? 'request' : 'requests'}
                            {k.lastUsedAt
                              ? ` · Last used ${new Date(k.lastUsedAt).toLocaleDateString()}`
                              : ' · Never used'}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={revokingId === k.id}
                          onClick={() => void handleRevoke(k.id)}
                          className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-[#b3261e] transition-colors hover:bg-[#fce8e6] disabled:opacity-50 dark:text-[#f28b82] dark:hover:bg-[#3c2322]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Revoke</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {revokedKeys.length > 0 && (
                  <p className="mt-2 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                    {revokedKeys.length} revoked {revokedKeys.length === 1 ? 'key' : 'keys'} hidden.
                  </p>
                )}
              </div>

              {/* Quickstart snippet */}
              <div className="rounded-2xl bg-[#131314] p-4 text-[#e3e3e3]">
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#c4c7c5]">
                    <Code2 className="h-3.5 w-3.5 text-[#8ab4f8]" />
                    <span>Quickstart (cURL)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(curlExample, 'curl')}
                    className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20"
                  >
                    {copiedCurl ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedCurl ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="custom-scrollbar overflow-x-auto font-mono text-[11.5px] leading-relaxed text-[#c2e7ff]">
                  <code>{curlExample}</code>
                </pre>
              </div>

              {plan === 'free' && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#eaf2ff] px-4 py-3 text-xs text-[#041e49] dark:bg-[#1c1c1f] dark:text-[#e4e4e7]">
                  <span>
                    Need more than <strong>{FREE_DAILY_LIMIT.toLocaleString()}</strong> credits/month? Upgrade to EVARADO Pro for unlimited access.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenUpgrade();
                    }}
                    className="rounded-full bg-[#1a73e8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
                  >
                    Upgrade to Pro
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
