import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Gift,
  Loader2,
  Share2,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { CREDIT_COSTS, FREE_MONTHLY_LIMIT } from '../lib/types';
import { CreditSymbol } from './CreditSymbol';

interface ReferralGrantItem {
  id: string;
  credits: number;
  kind: 'referral' | 'milestone_10';
  grantedAt: number;
  expiresAt: number;
}

interface ReferralSummaryData {
  code: string;
  totalReferrals: number;
  activeBonusCredits: number;
  nextMilestoneCount: number;
  nextMilestoneRemaining: number;
  earliestExpiry: number | null;
  referredByCode: string | null;
  grants: ReferralGrantItem[];
  plan: 'free' | 'pro';
  monthly: {
    month: string;
    used: number;
    baseLimit: number | null;
    bonusCredits: number;
    bonusExpiresAt: number | null;
    limit: number | null;
    remaining: number | null;
  };
}

interface ReferralModalProps {
  open: boolean;
  onClose: () => void;
  isSignedIn: boolean;
  onRequireAuth: () => void;
  onShowToast: (msg: string) => void;
  onUsageUpdated: () => void;
}

export const ReferralModal: React.FC<ReferralModalProps> = ({
  open,
  onClose,
  isSignedIn,
  onRequireAuth,
  onShowToast,
  onUsageUpdated,
}) => {
  const [data, setData] = useState<ReferralSummaryData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [claimCode, setClaimCode] = useState('');
  const [claiming, setClaiming] = useState(false);

  const loadReferralData = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) return;
    setLoading(true);
    setError(null);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/referral', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = (await res.json()) as ReferralSummaryData & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Could not load referral dashboard.');
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load referral details.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && isSignedIn) {
      void loadReferralData();
    }
  }, [open, isSignedIn, loadReferralData]);

  if (!open) return null;

  const shareUrl =
    data?.code && typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${data.code}`
      : '';

  const copyText = async (text: string, type: 'code' | 'link') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'code') {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1800);
        onShowToast('Referral code copied');
      } else {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 1800);
        onShowToast('Referral invite link copied');
      }
    } catch {
      onShowToast('Could not copy');
    }
  };

  const handleShare = async () => {
    if (!shareUrl || !data?.code) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join EVARADO',
          text: `Join EVARADO using my referral code ${data.code}! Get 1,000 free monthly credits for AI chat, images, videos & websites.`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    void copyText(shareUrl, 'link');
  };

  const handleClaimCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = claimCode.trim().toUpperCase();
    if (!clean) return;
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      onClose();
      onRequireAuth();
      return;
    }
    setClaiming(true);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/referral/claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: clean }),
      });
      const json = (await res.json()) as { error?: string; referrerCode?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Could not claim referral code.');
      }
      onShowToast(`Referral linked to ${json.referrerCode || clean}!`);
      setClaimCode('');
      await loadReferralData();
      onUsageUpdated();
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Unable to apply referral code.');
    } finally {
      setClaiming(false);
    }
  };

  const totalReferrals = data?.totalReferrals ?? 0;
  const milestoneCycleCount = totalReferrals % 10;
  const milestoneProgressPct =
    totalReferrals > 0 && milestoneCycleCount === 0 ? 100 : (milestoneCycleCount / 10) * 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Refer and Earn Credits"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10 dark:bg-[#0f0f11] dark:ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.08] px-6 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#eaf2ff] text-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]">
              <Gift className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                Refer Friends & Earn Credits
              </h2>
              <p className="text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                50 credits per referral · 600 credits at 10 referrals (valid 1 month in Free plan)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close referral modal"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-6">
          {!isSignedIn ? (
            <div className="rounded-2xl bg-[#f8fafd] p-6 text-center ring-1 ring-black/[0.06] dark:bg-[#1c1c1f] dark:ring-white/10">
              <Users className="mx-auto mb-3 h-8 w-8 text-[#1a73e8] dark:text-[#f4f4f5]" />
              <h3 className="text-sm font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                Sign in to unlock your referral link
              </h3>
              <p className="mt-1 text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                Get 1,000 free monthly credits plus 50 credits for every friend (600 credits on 10 referrals, valid for 30 days).
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequireAuth();
                }}
                className="mt-4 rounded-full bg-[#1a73e8] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
              >
                Sign in / Create account
              </button>
            </div>
          ) : loading && !data ? (
            <div className="flex items-center justify-center py-12 text-xs text-[#5f6368] dark:text-[#a1a1aa]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading your referral rewards...
            </div>
          ) : error ? (
            <div className="rounded-2xl bg-[#fce8e6] p-4 text-xs text-[#8c1d18] dark:bg-[#3c2322] dark:text-[#f2b8b5]">
              {error}
            </div>
          ) : (
            <>
              {/* Summary Tiles */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-[#f8fafd] p-4 ring-1 ring-black/[0.06] dark:bg-[#1c1c1f] dark:ring-white/10">
                  <div className="text-[11px] font-medium text-[#5f6368] dark:text-[#a1a1aa]">
                    Monthly Base Credits
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 font-display text-lg font-bold text-[#1f1f1f] dark:text-white">
                    <CreditSymbol size={16} />
                    <span>
                      {data?.plan === 'pro' ? 'Unlimited' : `${FREE_MONTHLY_LIMIT.toLocaleString()}/mo`}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                    Auto-renews every month
                  </div>
                </div>

                <div className="rounded-2xl bg-[#eaf2ff] p-4 ring-1 ring-[#1a73e8]/25 dark:bg-[#1c1c1f] dark:ring-white/[0.25]/30">
                  <div className="text-[11px] font-medium text-[#041e49] dark:text-[#f4f4f5]">
                    Active Referral Bonus
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 font-display text-lg font-bold text-[#1a73e8] dark:text-[#f4f4f5]">
                    <Sparkles className="h-4 w-4" />
                    <span>+{(data?.activeBonusCredits ?? 0).toLocaleString()} credits</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[#444746] dark:text-[#d4d4d8]">
                    <Clock className="h-3 w-3" />
                    <span>
                      {data?.earliestExpiry
                        ? `Valid until ${new Date(data.earliestExpiry).toLocaleDateString()}`
                        : 'Valid 1 month when earned'}
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#f8fafd] p-4 ring-1 ring-black/[0.06] dark:bg-[#1c1c1f] dark:ring-white/10">
                  <div className="text-[11px] font-medium text-[#5f6368] dark:text-[#a1a1aa]">
                    Verified Referrals
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 font-display text-lg font-bold text-[#1f1f1f] dark:text-white">
                    <Users className="h-4 w-4 text-[#188038] dark:text-[#81c995]" />
                    <span>{totalReferrals}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                    {data?.nextMilestoneRemaining === 10 && totalReferrals > 0
                      ? '600 credits milestone unlocked!'
                      : `${data?.nextMilestoneRemaining ?? 10} more for 600 bonus`}
                  </div>
                </div>
              </div>

              {/* 10-Referral Milestone Progress */}
              <div className="rounded-2xl bg-[#f8fafd] p-4 ring-1 ring-black/[0.06] dark:bg-[#1c1c1f] dark:ring-white/10">
                <div className="flex items-center justify-between text-xs font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                  <span>10-Referral 600 Credits Milestone</span>
                  <span className="tabular-nums text-[#1a73e8] dark:text-[#f4f4f5]">
                    {totalReferrals > 0 && milestoneCycleCount === 0 ? 10 : milestoneCycleCount} / 10
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.12]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#1a73e8] to-[#0ea5a4] transition-all duration-300"
                    style={{ width: `${milestoneProgressPct}%` }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                  Earn <strong>50 credits</strong> on every single referral (1 to 9), and hit{' '}
                  <strong>600 total credits</strong> automatically on your 10th referral. Referral credits stay active for 1 month on the Free plan.
                </p>
              </div>

              {/* Share Box */}
              {data?.code && (
                <div className="space-y-2.5 rounded-2xl border border-[#1a73e8]/25 bg-[#eaf2ff]/50 p-4 dark:border-white/[0.24]/25 dark:bg-[#1c1c1f]/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-medium text-[#444746] dark:text-[#d4d4d8]">
                        Your Referral Code
                      </div>
                      <div className="font-mono text-lg font-bold tracking-wider text-[#1a73e8] dark:text-[#f4f4f5]">
                        {data.code}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void copyText(data.code, 'code')}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-medium text-[#1f1f1f] shadow-sm ring-1 ring-black/10 hover:bg-[#f8fafd] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:ring-white/15"
                      >
                        {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShare()}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#1a73e8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        <span>Share Invite Link</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-white/80 px-3 py-2 text-[11px] text-[#5f6368] dark:bg-[#0f0f11]/80 dark:text-[#a1a1aa]">
                    <span className="truncate font-mono">{shareUrl}</span>
                    <button
                      type="button"
                      onClick={() => void copyText(shareUrl, 'link')}
                      className="shrink-0 font-semibold text-[#1a73e8] hover:underline dark:text-[#f4f4f5]"
                    >
                      {copiedLink ? 'Copied' : 'Copy link'}
                    </button>
                  </div>
                </div>
              )}

              {/* Claim a friend's referral code if not already linked */}
              {!data?.referredByCode ? (
                <form
                  onSubmit={(e) => void handleClaimCode(e)}
                  className="rounded-2xl bg-[#f8fafd] p-4 ring-1 ring-black/[0.06] dark:bg-[#1c1c1f] dark:ring-white/10"
                >
                  <label className="mb-1.5 block text-xs font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                    Joined via a friend? Enter their referral code
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={claimCode}
                      onChange={(e) => setClaimCode(e.target.value.toUpperCase())}
                      placeholder="e.g. CHK8A4F19"
                      maxLength={16}
                      className="min-h-[40px] flex-1 rounded-xl border border-black/10 bg-white px-3 font-mono text-xs uppercase text-[#1f1f1f] outline-none focus:ring-2 focus:ring-[#1a73e8] dark:border-white/10 dark:bg-black dark:text-[#f4f4f5]"
                    />
                    <button
                      type="submit"
                      disabled={claiming || !claimCode.trim()}
                      className="rounded-xl bg-[#1f1f1f] px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-[#f4f4f5] dark:text-black"
                    >
                      {claiming ? 'Linking...' : 'Apply'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="rounded-xl bg-[#e6f4ea] px-4 py-2.5 text-xs text-[#137333] dark:bg-[#133822] dark:text-[#81c995]">
                  Referred by code <strong className="font-mono">{data.referredByCode}</strong>
                </div>
              )}

              {/* Credit Cost Breakdown */}
              <div className="rounded-2xl border border-black/[0.06] p-4 dark:border-white/[0.08]">
                <h3 className="mb-2.5 text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                  How Monthly Credits Work (Free Plan)
                </h3>
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div className="rounded-xl bg-[#f8fafd] px-3 py-2 dark:bg-[#1c1c1f]">
                    <div className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">AI Chat</div>
                    <div className="font-semibold text-[#1f1f1f] dark:text-white">
                      {CREDIT_COSTS.chat} credit
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#f8fafd] px-3 py-2 dark:bg-[#1c1c1f]">
                    <div className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">Image Gen</div>
                    <div className="font-semibold text-[#1f1f1f] dark:text-white">
                      {CREDIT_COSTS.image} credits
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#f8fafd] px-3 py-2 dark:bg-[#1c1c1f]">
                    <div className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">Video (≤10s)</div>
                    <div className="font-semibold text-[#1f1f1f] dark:text-white">
                      {CREDIT_COSTS.video} credits
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#f8fafd] px-3 py-2 dark:bg-[#1c1c1f]">
                    <div className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">Website Gen</div>
                    <div className="font-semibold text-[#1f1f1f] dark:text-white">
                      {CREDIT_COSTS.website} credits
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
