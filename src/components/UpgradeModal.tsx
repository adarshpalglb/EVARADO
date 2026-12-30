import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Crown,
  ExternalLink,
  Gift,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { FREE_DAILY_LIMIT, PlanTier } from '../lib/types';
import { CreditSymbol } from './CreditSymbol';

interface UpgradeModalProps {
  open: boolean;
  onClose: () => void;
  plan: PlanTier;
  billingCycle: 'monthly' | 'annual';
  onChangeCycle: (cycle: 'monthly' | 'annual') => void;
  onShowToast?: (msg: string) => void;
  onPlanActivated?: (plan: PlanTier) => void;
  onOpenPolicy?: (tab: 'privacy' | 'terms' | 'refund' | 'pricing' | 'contact') => void;
  onRequireAuth?: () => void;
  onOpenPlayStore?: () => void;
  limitReached?: boolean;
}

interface DigitalGoodsItemDetails {
  itemId: string;
  title?: string;
  description?: string;
  price?: {
    currency: string;
    value: string;
  };
}

interface DigitalGoodsPurchaseDetails {
  itemId: string;
  purchaseToken: string;
}

interface DigitalGoodsService {
  getDetails: (itemIds: string[]) => Promise<DigitalGoodsItemDetails[]>;
  listPurchases?: () => Promise<DigitalGoodsPurchaseDetails[]>;
  consume?: (purchaseToken: string) => Promise<void>;
}

interface BillingStatusResponse {
  provider?: string;
  configured?: boolean;
  packageName?: string;
  skus?: {
    monthly?: string;
    annual?: string;
  };
}

declare global {
  interface Window {
    getDigitalGoodsService?: (serviceProvider: string) => Promise<DigitalGoodsService>;
  }
}

const PLAY_BILLING_METHOD = 'https://play.google.com/billing';
const DEFAULT_MONTHLY_SKU = 'chanakya_pro_monthly';
const DEFAULT_ANNUAL_SKU = 'chanakya_pro_annual';

function formatPlayPrice(
  price?: { currency: string; value: string },
  fallback?: string
): string {
  if (!price?.currency || !price?.value) return fallback || '';
  const num = Number(price.value);
  if (!Number.isFinite(num)) return fallback || `${price.currency} ${price.value}`;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: price.currency,
      maximumFractionDigits: Number.isInteger(num) ? 0 : 2,
    }).format(num);
  } catch {
    return `${price.currency} ${price.value}`;
  }
}

function readJsonSafe<T>(res: Response): Promise<T> {
  return res
    .text()
    .then((raw) => {
      try {
        return (raw ? JSON.parse(raw) : {}) as T;
      } catch {
        return {} as T;
      }
    })
    .catch(() => ({} as T));
}

function GooglePlayBadge({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4285F4"
        d="M3.61 1.814L13.793 12 3.61 22.186a1.75 1.75 0 0 1-.61-1.334V3.148c0-.517.224-.987.61-1.334z"
      />
      <path
        fill="#34A853"
        d="M17.213 8.58l-3.42 3.42 3.42 3.42 3.86-2.203c.72-.412.72-1.422 0-1.834l-3.86-2.203z"
      />
      <path
        fill="#FBBC04"
        d="M3.61 22.186L13.793 12l3.42 3.42-11.497 6.564c-.74.422-1.56.392-2.106.202z"
      />
      <path
        fill="#EA4335"
        d="M17.213 8.58L5.716 2.016c-.546-.312-1.366-.342-2.106-.202L13.793 12l3.42-3.42z"
      />
    </svg>
  );
}

export const UpgradeModal: React.FC<UpgradeModalProps> = ({
  open,
  onClose,
  plan,
  billingCycle,
  onChangeCycle,
  onShowToast,
  onPlanActivated,
  onOpenPolicy,
  onRequireAuth,
  onOpenPlayStore,
  limitReached = false,
}) => {
  const [serverConfigured, setServerConfigured] = useState<boolean | null>(null);
  const [skus, setSkus] = useState({
    monthly: DEFAULT_MONTHLY_SKU,
    annual: DEFAULT_ANNUAL_SKU,
  });
  const [playAvailable, setPlayAvailable] = useState<boolean | null>(null);
  const [playPrices, setPlayPrices] = useState<Record<string, { currency: string; value: string }>>(
    {}
  );
  const serviceRef = useRef<DigitalGoodsService | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [giftCode, setGiftCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    let cancelled = false;

    const init = async () => {
      let monthlySku = DEFAULT_MONTHLY_SKU;
      let annualSku = DEFAULT_ANNUAL_SKU;

      try {
        const res = await fetch('/api/billing/status', { cache: 'no-store' });
        const data = await readJsonSafe<BillingStatusResponse>(res);
        if (!cancelled) {
          setServerConfigured(Boolean(data.configured));
          if (data.skus?.monthly) monthlySku = data.skus.monthly;
          if (data.skus?.annual) annualSku = data.skus.annual;
          setSkus({ monthly: monthlySku, annual: annualSku });
        }
      } catch {
        if (!cancelled) {
          setServerConfigured(false);
        }
      }

      if (typeof window.getDigitalGoodsService !== 'function') {
        serviceRef.current = null;
        if (!cancelled) setPlayAvailable(false);
        return;
      }

      try {
        const service = await window.getDigitalGoodsService(PLAY_BILLING_METHOD);
        if (cancelled) return;
        serviceRef.current = service;
        setPlayAvailable(Boolean(service));

        if (service && typeof service.getDetails === 'function') {
          const details = await service.getDetails([monthlySku, annualSku]).catch(() => []);
          if (!cancelled && Array.isArray(details) && details.length > 0) {
            const nextPrices: Record<string, { currency: string; value: string }> = {};
            for (const item of details) {
              if (item?.itemId && item?.price?.currency && item?.price?.value) {
                nextPrices[item.itemId] = item.price;
              }
            }
            setPlayPrices(nextPrices);
          }
        }
      } catch {
        serviceRef.current = null;
        if (!cancelled) setPlayAvailable(false);
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const isAnnual = billingCycle === 'annual';
  const activeSku = isAnnual ? skus.annual : skus.monthly;
  const activePlayPrice = playPrices[activeSku];
  const monthlyPlayPrice = playPrices[skus.monthly];
  const annualPlayPrice = playPrices[skus.annual];

  const monthlyFallback = '₹299';
  const annualMonthlyFallback = '₹199';
  const annualTotalFallback = '₹2,390';

  const proDisplayPrice = isAnnual
    ? annualPlayPrice
      ? formatPlayPrice(annualPlayPrice, annualTotalFallback)
      : annualMonthlyFallback
    : formatPlayPrice(monthlyPlayPrice, monthlyFallback);

  const proPeriod = isAnnual
    ? annualPlayPrice
      ? '/year via Google Play'
      : `/mo (billed ${annualTotalFallback}/yr)`
    : '/month via Google Play';

  const chargeLabel = formatPlayPrice(
    activePlayPrice,
    isAnnual ? annualTotalFallback : monthlyFallback
  );

  const verifyWithServer = async (productId: string, purchaseToken: string) => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('Please sign in first to verify your Google Play purchase.');
    }

    let idToken = await currentUser.getIdToken();
    let verifyRes = await fetch('/api/billing/google-play/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ productId, purchaseToken }),
    });

    if (verifyRes.status === 401) {
      idToken = await currentUser.getIdToken(true);
      verifyRes = await fetch('/api/billing/google-play/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ productId, purchaseToken }),
      });
    }

    const verified = await readJsonSafe<{ ok?: boolean; error?: string }>(verifyRes);
    if (!verifyRes.ok || !verified.ok) {
      throw new Error(
        verified.error || 'Could not verify your Google Play subscription right now.'
      );
    }
    return true;
  };

  const handleGooglePlaySubscribe = async () => {
    setError(null);
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      onShowToast?.('Please sign in and verify your email first to subscribe with Google Play.');
      onClose();
      onRequireAuth?.();
      return;
    }

    if (!playAvailable || typeof window.PaymentRequest !== 'function') {
      setError(
        'Google Play payment sheet opens inside the EVARADO Android app from Google Play Store. Please open the app from Play Store to subscribe.'
      );
      return;
    }

    setBusy(true);
    try {
      const paymentMethods: PaymentMethodData[] = [
        {
          supportedMethods: PLAY_BILLING_METHOD,
          data: { sku: activeSku },
        },
      ];

      const paymentDetails: PaymentDetailsInit = {
        total: {
          label: isAnnual ? 'EVARADO Pro (Annual)' : 'EVARADO Pro (Monthly)',
          amount: {
            currency: activePlayPrice?.currency || 'INR',
            value: activePlayPrice?.value || (isAnnual ? '2390.00' : '299.00'),
          },
        },
      };

      const request = new PaymentRequest(paymentMethods, paymentDetails);
      const paymentResponse = await request.show();
      const details = (paymentResponse.details || {}) as { purchaseToken?: string };
      const purchaseToken =
        typeof details.purchaseToken === 'string' ? details.purchaseToken.trim() : '';

      if (!purchaseToken) {
        await paymentResponse.complete('fail').catch(() => undefined);
        throw new Error('Google Play did not return a valid purchase token.');
      }

      try {
        await verifyWithServer(activeSku, purchaseToken);
        await paymentResponse.complete('success').catch(() => undefined);
        onPlanActivated?.('pro');
        onShowToast?.('EVARADO Pro activated via Google Play! Enjoy unlimited access.');
        onClose();
      } catch (verifyErr) {
        await paymentResponse.complete('fail').catch(() => undefined);
        throw verifyErr;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (/abort|cancel/i.test(msg)) {
        setError('Google Play purchase was cancelled.');
      } else {
        setError(msg || 'Could not complete Google Play subscription.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestorePurchases = async () => {
    setError(null);
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      onShowToast?.('Please sign in first to restore your Google Play subscription.');
      onClose();
      onRequireAuth?.();
      return;
    }

    const service = serviceRef.current;
    if (!service || typeof service.listPurchases !== 'function') {
      setError(
        'To restore a Google Play subscription, open EVARADO from the Google Play Store on your Android device.'
      );
      return;
    }

    setRestoring(true);
    try {
      const purchases = await service.listPurchases();
      const validSkus = new Set([skus.monthly, skus.annual]);
      const matching = (purchases || []).filter(
        (p) => p?.itemId && p?.purchaseToken && validSkus.has(p.itemId)
      );

      if (matching.length === 0) {
        setError('No active EVARADO Pro subscription found on this Google Play account.');
        return;
      }

      let restored = false;
      let lastErr = '';
      for (const p of matching) {
        try {
          await verifyWithServer(p.itemId, p.purchaseToken);
          restored = true;
          break;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : 'Verification failed.';
        }
      }

      if (restored) {
        onPlanActivated?.('pro');
        onShowToast?.('Google Play subscription restored! EVARADO Pro is active.');
        onClose();
      } else {
        setError(lastErr || 'Could not verify any active Google Play subscription.');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach Google Play to restore purchases.'
      );
    } finally {
      setRestoring(false);
    }
  };

  const handleRedeemGiftCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      onShowToast?.('Please sign in first to redeem a gift code.');
      onClose();
      onRequireAuth?.();
      return;
    }
    const clean = giftCode.trim().toUpperCase();
    if (!clean) {
      setError('Please enter a gift or promo code.');
      return;
    }
    setRedeeming(true);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/billing/redeem-code', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: clean }),
      });
      const data = await readJsonSafe<{ ok?: boolean; code?: string; alreadyActive?: boolean; error?: string }>(res);
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not redeem gift code.');
      }
      setGiftCode('');
      onPlanActivated?.('pro');
      onShowToast?.(
        data.alreadyActive
          ? `Code ${data.code || clean} is already active on your account!`
          : `Gift code ${data.code || clean} applied! EVARADO Pro is now active.`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not redeem gift code.');
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="EVARADO Pro plans"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-[#0f0f11] dark:ring-1 dark:ring-white/[0.1]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-black/[0.08] px-6 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Crown className="h-5 w-5 text-[#b06000] dark:text-[#fdd663]" />
            <h2 className="font-display text-lg font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
              Upgrade to EVARADO Pro
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upgrade modal"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="custom-scrollbar flex-1 overflow-y-auto p-6">
          {limitReached && plan === 'free' && (
            <div className="mb-5 rounded-2xl bg-[#fce8e6] px-4 py-3 text-xs leading-relaxed text-[#8c1d18] dark:bg-[#2a1414] dark:text-[#f6aea9]">
              You have used all{' '}
              <strong className="inline-flex items-center gap-1 font-semibold">
                <CreditSymbol size={12} />
                {FREE_DAILY_LIMIT.toLocaleString()}
              </strong>{' '}
              monthly credits (plus any referral bonus). Refer friends (+50 credits each, 600 at 10
              referrals) or subscribe to <strong className="font-semibold">EVARADO Pro</strong>{' '}
              via Google Play for unlimited access.
            </div>
          )}

          {/* Billing Cycle Controls + Play Badge */}
          <div className="mb-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#f0f4f9] px-3.5 py-1.5 text-xs font-medium text-[#1f1f1f] dark:bg-[#1c1c1f] dark:text-[#e4e4e7]">
              <GooglePlayBadge className="h-4 w-4 shrink-0" />
              <span>Google Play Billing</span>
            </div>

            <div className="flex items-center gap-1 rounded-full bg-[#f0f4f9] p-1 dark:bg-[#1c1c1f]">
              <button
                type="button"
                onClick={() => onChangeCycle('monthly')}
                className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
                  !isAnnual
                    ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-black dark:text-[#f4f4f5]'
                    : 'text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-[#e3e3e3]'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => onChangeCycle('annual')}
                className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
                  isAnnual
                    ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-black dark:text-[#f4f4f5]'
                    : 'text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-[#e3e3e3]'
                }`}
              >
                Annual · Save 33%
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Free tier */}
            <div className="flex flex-col justify-between rounded-2xl bg-[#f8fafd] p-5 dark:bg-[#161618]">
              <div>
                <div className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                  Free
                </div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="font-display tabular-nums text-2xl font-bold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    ₹0
                  </span>
                  <span className="text-xs text-[#5f6368] dark:text-[#a1a1aa]">forever</span>
                </div>
                <ul className="mt-4 space-y-2.5 text-xs text-[#444746] dark:text-[#d4d4d8]">
                  <li className="flex items-start gap-2">
                    <CreditSymbol size={14} className="mt-0.5" />
                    <span>{FREE_DAILY_LIMIT.toLocaleString()} credits / month (renews monthly)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#188038] dark:text-[#81c995]" />
                    <span>Chat, Image, Video, Song &amp; Notes PDF</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#188038] dark:text-[#81c995]" />
                    <span>Refer friends: +50 credits / +600 at 10 (30d)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#188038] dark:text-[#81c995]" />
                    <span>Camera, Image Lab &amp; document uploads</span>
                  </li>
                </ul>
              </div>

              <div className="mt-5 rounded-full bg-white py-2.5 text-center text-xs font-medium text-[#5f6368] ring-1 ring-black/10 dark:bg-[#09090b] dark:text-[#a1a1aa] dark:ring-white/15">
                {plan === 'free' ? 'Current plan' : 'Free tier'}
              </div>
            </div>

            {/* Pro tier */}
            <div className="flex flex-col justify-between rounded-2xl bg-[#eaf2ff] p-5 ring-1 ring-[#1a73e8]/30 dark:bg-[#161618] dark:ring-white/25">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-display text-base font-semibold text-[#041e49] dark:text-[#f4f4f5]">
                    EVARADO Pro
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1a73e8] dark:text-[#f4f4f5]">
                    <GooglePlayBadge className="h-3.5 w-3.5" />
                    Play
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-1">
                  <span className="font-display tabular-nums text-2xl font-bold text-[#041e49] dark:text-white">
                    {proDisplayPrice}
                  </span>
                  <span className="text-xs text-[#444746] dark:text-[#d4d4d8]">{proPeriod}</span>
                </div>
                <ul className="mt-4 space-y-2.5 text-xs text-[#041e49] dark:text-[#f4f4f5]">
                  <li className="flex items-start gap-2">
                    <CreditSymbol size={14} className="mt-0.5" />
                    <span>Unlimited monthly credits (Chat, Image, Video, Sites)</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]" />
                    <span>Deep Thinking &amp; Paid App Builder model</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]" />
                    <span>Live Website Hosting &amp; completely ad-free experience</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <GooglePlayBadge className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>Pay with UPI, Google Pay, Cards or Play Balance</span>
                  </li>
                </ul>
              </div>

              {plan === 'pro' ? (
                <div className="mt-5 w-full rounded-full bg-[#188038]/12 py-2.5 text-center text-xs font-semibold text-[#188038] dark:bg-[#81c995]/15 dark:text-[#81c995]">
                  Pro active
                </div>
              ) : playAvailable ? (
                <button
                  type="button"
                  onClick={() => void handleGooglePlaySubscribe()}
                  disabled={busy || serverConfigured === false}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#1a73e8] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1557b0] disabled:opacity-60 dark:bg-[#f4f4f5] dark:text-black dark:hover:bg-white"
                >
                  <GooglePlayBadge className="h-4 w-4 shrink-0" />
                  <span>
                    {busy
                      ? 'Opening Google Play...'
                      : serverConfigured === false
                        ? 'Google Play setup pending'
                        : `Subscribe with Google Play · ${chargeLabel}`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenPlayStore?.()}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#1a73e8] py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black dark:hover:bg-white"
                >
                  <Smartphone className="h-4 w-4 shrink-0" />
                  <span>Open Android App to Subscribe</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </button>
              )}
            </div>
          </div>

          {/* Web browser notice when opened outside Google Play TWA */}
          {playAvailable === false && plan !== 'pro' && (
            <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-[#f0f4f9] px-4 py-3 text-xs leading-relaxed text-[#444746] dark:bg-[#161618] dark:text-[#d4d4d8]">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]" />
              <div>
                <p className="font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                  Google Play payments work inside the Android app
                </p>
                <p className="mt-0.5 text-[11.5px] text-[#5f6368] dark:text-[#a1a1aa]">
                  Just like ChatGPT, Google Play&apos;s official payment sheet (UPI, Cards, Play
                  Balance) opens only inside the EVARADO app installed from Google Play Store.
                  Your Pro plan syncs automatically to web once subscribed.
                </p>
              </div>
            </div>
          )}

          {serverConfigured === false && playAvailable === true && plan !== 'pro' && (
            <div className="mt-4 rounded-xl bg-[#fef7e0] px-4 py-2.5 text-xs text-[#7a4f01] dark:bg-[#2a210c] dark:text-[#fdd663]">
              Server-side Google Play verification is not configured yet. Add{' '}
              <span className="font-medium">GOOGLE_PLAY_PACKAGE_NAME</span> and{' '}
              <span className="font-medium">GOOGLE_PLAY_SERVICE_ACCOUNT_JSON</span> in Settings →
              Secrets.
            </div>
          )}

          {plan !== 'pro' && (
            <form
              onSubmit={(e) => void handleRedeemGiftCode(e)}
              className="mt-4 rounded-2xl border border-black/[0.07] bg-[#f8fafd] p-3.5 dark:border-white/[0.08] dark:bg-[#161618]"
            >
              <label
                htmlFor="chanakya-gift-code"
                className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#1f1f1f] dark:text-[#f4f4f5]"
              >
                <Gift className="h-3.5 w-3.5 text-[#1a73e8] dark:text-[#f4f4f5]" />
                <span>Have a Gift or Promo Code?</span>
              </label>
              <div className="flex gap-2">
                <input
                  id="chanakya-gift-code"
                  type="text"
                  value={giftCode}
                  onChange={(e) =>
                    setGiftCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                  }
                  placeholder="Enter code (e.g. CHANAKYA-ABC123)"
                  maxLength={32}
                  disabled={redeeming || busy}
                  className="min-h-[38px] flex-1 rounded-xl border border-black/10 bg-white px-3 font-mono text-xs uppercase outline-none focus:ring-1 focus:ring-[#1a73e8] dark:border-white/10 dark:bg-black"
                />
                <button
                  type="submit"
                  disabled={redeeming || busy || !giftCode.trim()}
                  className="min-h-[38px] shrink-0 rounded-xl bg-[#1f1f1f] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#333] disabled:opacity-50 dark:bg-[#f4f4f5] dark:text-black dark:hover:bg-white"
                >
                  {redeeming ? 'Applying...' : 'Apply'}
                </button>
              </div>
            </form>
          )}

          {error && (
            <div className="mt-4 rounded-xl bg-[#fce8e6] px-4 py-2.5 text-xs text-[#8c1d18] dark:bg-[#2a1414] dark:text-[#f6aea9]">
              {error}
            </div>
          )}

          {/* Restore Purchase + Manage Subscription */}
          <div className="mt-5 flex flex-col items-center gap-2 text-center">
            <button
              type="button"
              onClick={() => void handleRestorePurchases()}
              disabled={restoring || busy}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#1a73e8] transition-colors hover:bg-[#eaf2ff] disabled:opacity-60 dark:text-[#f4f4f5] dark:hover:bg-[#1c1c1f]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${restoring ? 'animate-spin' : ''}`} />
              <span>
                {restoring ? 'Checking Google Play...' : 'Restore Google Play purchase'}
              </span>
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11.5px] leading-relaxed text-[#5f6368] dark:text-[#a1a1aa]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#188038] dark:text-[#81c995]" />
              <span>
                Manage or cancel anytime in Google Play → Payments &amp; subscriptions.
              </span>
            </div>
          </div>

          {onOpenPolicy && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
              <button type="button" onClick={() => onOpenPolicy('privacy')} className="hover:underline">
                Privacy Policy
              </button>
              <span>·</span>
              <button type="button" onClick={() => onOpenPolicy('terms')} className="hover:underline">
                Terms
              </button>
              <span>·</span>
              <button type="button" onClick={() => onOpenPolicy('refund')} className="hover:underline">
                Refund Policy
              </button>
              <span>·</span>
              <button type="button" onClick={() => onOpenPolicy('contact')} className="hover:underline">
                Customer Service
              </button>
              <span>·</span>
              <a
                href="mailto:chanakaya.ai@gmail.com"
                className="font-medium text-[#1a73e8] hover:underline dark:text-[#f4f4f5]"
              >
                chanakaya.ai@gmail.com
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
