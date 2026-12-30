import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileCode2,
  ShieldCheck,
  Smartphone,
  Store,
  X,
} from 'lucide-react';

interface PlayStoreModalProps {
  open: boolean;
  onClose: () => void;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onInstall: () => void;
  onOpenPolicies?: () => void;
}

interface BillingStatusInfo {
  configured?: boolean;
  assetLinksConfigured?: boolean;
  packageName?: string;
  skus?: { monthly?: string; annual?: string };
}

export const PlayStoreModal: React.FC<PlayStoreModalProps> = ({
  open,
  onClose,
  isInstallable,
  isInstalled,
  isIOS,
  onInstall,
  onOpenPolicies,
}) => {
  const [packageId, setPackageId] = useState('com.chanakya.ai');
  const [billingInfo, setBillingInfo] = useState<BillingStatusInfo | null>(null);
  const [manifestOk, setManifestOk] = useState<boolean | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    fetch('/api/billing/status', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data: BillingStatusInfo) => {
        if (cancelled) return;
        setBillingInfo(data);
        if (data.packageName) setPackageId(data.packageName);
      })
      .catch(() => {
        if (!cancelled) setBillingInfo(null);
      });

    fetch('/manifest.webmanifest', { cache: 'no-store' })
      .then(async (r) => {
        const text = await r.text();
        if (cancelled) return;
        const parsed = JSON.parse(text) as { name?: string; icons?: unknown[] };
        setManifestOk(Boolean(parsed?.name && Array.isArray(parsed.icons) && parsed.icons.length >= 2));
      })
      .catch(() => {
        if (!cancelled) setManifestOk(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const host = typeof window !== 'undefined' ? window.location.host : '';
  const safePkg = packageId.trim() || 'com.chanakya.ai';
  const pwabuilderUrl = origin
    ? `https://www.pwabuilder.com/?url=${encodeURIComponent(origin)}`
    : 'https://www.pwabuilder.com/';
  const bubblewrapCmd = origin
    ? `npm i -g @bubblewrap/cli && bubblewrap init --manifest ${origin}/manifest.webmanifest && bubblewrap build`
    : '';

  const copyValue = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const downloadTwaManifest = () => {
    if (!origin || !host) return;
    const twaManifest = {
      packageId: safePkg,
      host,
      name: 'EVARADO',
      launcherName: 'EVARADO',
      display: 'standalone',
      themeColor: '#000000',
      navigationColor: '#000000',
      navigationColorDark: '#000000',
      navigationDividerColor: '#000000',
      navigationDividerColorDark: '#000000',
      backgroundColor: '#000000',
      enableNotifications: true,
      startUrl: '/',
      iconUrl: `${origin}/pwa-512x512.png`,
      maskableIconUrl: `${origin}/pwa-maskable-512x512.png`,
      monochromeIconUrl: `${origin}/pwa-192x192.png`,
      shortcuts: [],
      generatorApp: 'bubblewrap-cli',
      webManifestUrl: `${origin}/manifest.webmanifest`,
      fallbackType: 'customtabs',
      features: {
        playBilling: {
          enabled: true,
        },
        locationDelegation: {
          enabled: true,
        },
      },
      alphaDependencies: {
        enabled: true,
      },
      enableSiteSettingsShortcut: 'true',
      isChromeOSOnly: false,
      isMetaQuest: false,
      appVersionName: '1.0.0',
      appVersionCode: 1,
      minSdkVersion: 23,
    };

    const blob = new Blob([JSON.stringify(twaManifest, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'twa-manifest.json';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Play Store launch and install kit"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-[#0f0f11] dark:ring-1 dark:ring-white/[0.1]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-black/[0.08] px-6 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Store className="h-5 w-5 text-[#1a73e8] dark:text-[#f4f4f5]" />
            <h2 className="font-display text-lg font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
              Convert to App · APK &amp; Play Store Kit
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Play Store kit"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto p-6 text-sm text-[#1f1f1f] dark:text-[#f4f4f5]">
          {/* Option 1: Instant 1-Tap Phone / Desktop App */}
          <div className="flex flex-col gap-3 rounded-2xl bg-[#f0f4f9] p-4 sm:flex-row sm:items-center sm:justify-between dark:bg-[#161618]">
            <div className="flex items-center gap-3.5">
              <img
                src="/pwa-192x192.png?v=4"
                alt="EVARADO app icon"
                className="h-12 w-12 shrink-0 object-contain drop-shadow-[0_4px_12px_rgba(118,185,0,0.34)]"
              />
              <div>
                <div className="font-display font-semibold">1. Instant Mobile &amp; PC App</div>
                <div className="text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                  Full-screen standalone app · Installs directly from Chrome/Safari
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/evarado-logo.png?v=4"
                download="evarado-logo.png"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-medium text-[#1f1f1f] ring-1 ring-black/10 hover:bg-[#e8f0fe] dark:bg-[#09090b] dark:text-[#f4f4f5] dark:ring-white/15"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Logo PNG</span>
              </a>
              {isInstalled ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#188038] dark:text-[#81c995]">
                  <CheckCircle2 className="h-4 w-4" />
                  Installed
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onInstall}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#1a73e8] px-4 py-2 text-xs font-medium text-white hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
                >
                  <Download className="h-4 w-4" />
                  {isInstallable ? 'Install App Now' : 'Install Guide'}
                </button>
              )}
            </div>
          </div>

          {isIOS && !isInstalled && (
            <div className="rounded-2xl bg-[#eaf2ff] p-4 text-xs leading-relaxed text-[#041e49] dark:bg-[#161618] dark:text-[#f4f4f5]">
              On iPhone or iPad Safari: tap the <strong>Share</strong> icon in the toolbar, then
              select <strong>Add to Home Screen</strong>.
            </div>
          )}

          {/* Option 2: Real Android .apk / Play Store .aab Generator */}
          <div className="space-y-3 rounded-2xl bg-[#f8fafd] p-4 ring-1 ring-black/[0.06] dark:bg-[#161618] dark:ring-white/10">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-semibold">
                  2. Generate Android .APK &amp; Play Store .AAB (Free, No Coding)
                </h3>
                <p className="mt-0.5 text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                  Web App Manifest, Icons, &amp; Digital Asset Links are pre-configured. Package your
                  published Shared URL in 2 minutes:
                </p>
              </div>
            </div>

            {/* Readiness Pills */}
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium ${
                  manifestOk
                    ? 'bg-[#e6f4ea] text-[#137333] dark:bg-[#162d20] dark:text-[#81c995]'
                    : 'bg-[#f0f4f9] text-[#5f6368] dark:bg-[#09090b] dark:text-[#a1a1aa]'
                }`}
              >
                <CheckCircle2 className="h-3 w-3" />
                Manifest &amp; 192/512 Icons {manifestOk ? 'Ready' : 'Checking'}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium ${
                  billingInfo?.assetLinksConfigured
                    ? 'bg-[#e6f4ea] text-[#137333] dark:bg-[#162d20] dark:text-[#81c995]'
                    : 'bg-[#fef7e0] text-[#7a4f01] dark:bg-[#2a210c] dark:text-[#fdd663]'
                }`}
              >
                {billingInfo?.assetLinksConfigured
                  ? 'AssetLinks SHA-256 Active'
                  : 'AssetLinks SHA-256 Pending'}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium ${
                  billingInfo?.configured
                    ? 'bg-[#e6f4ea] text-[#137333] dark:bg-[#162d20] dark:text-[#81c995]'
                    : 'bg-[#fef7e0] text-[#7a4f01] dark:bg-[#2a210c] dark:text-[#fdd663]'
                }`}
              >
                {billingInfo?.configured ? 'Play Billing Verified' : 'Play Billing Secret Pending'}
              </span>
            </div>

            {/* Live App URL + Package ID */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5f6368] dark:text-[#a1a1aa]">
                  Live App URL (paste your Shared URL in PWABuilder)
                </label>
                <div className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs ring-1 ring-black/10 dark:bg-[#09090b] dark:ring-white/15">
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px]">{origin}</span>
                  <button
                    type="button"
                    onClick={() => void copyValue('url', origin)}
                    className="shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]"
                    title="Copy URL"
                  >
                    {copiedKey === 'url' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5f6368] dark:text-[#a1a1aa]">
                  Android Package ID
                </label>
                <input
                  type="text"
                  value={packageId}
                  onChange={(e) => setPackageId(e.target.value)}
                  className="w-full rounded-xl bg-white px-3 py-2 font-mono text-[11px] text-[#1f1f1f] ring-1 ring-black/10 focus:outline-none dark:bg-[#09090b] dark:text-[#f4f4f5] dark:ring-white/15"
                />
              </div>
            </div>

            {/* 1-Click Action Buttons */}
            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href={pwabuilderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#1a73e8] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black dark:hover:bg-white"
              >
                <Smartphone className="h-4 w-4 shrink-0" />
                <span>Build .APK / .AAB on PWABuilder</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>

              <button
                type="button"
                onClick={downloadTwaManifest}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-medium text-[#1f1f1f] ring-1 ring-black/10 hover:bg-[#e8f0fe] dark:bg-[#09090b] dark:text-[#f4f4f5] dark:ring-white/15"
              >
                <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]" />
                <span>Download twa-manifest.json</span>
              </button>
            </div>

            {/* Bubblewrap CLI Command */}
            {bubblewrapCmd && (
              <div className="rounded-xl bg-white p-3 ring-1 ring-black/[0.08] dark:bg-[#09090b] dark:ring-white/10">
                <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-[#5f6368] dark:text-[#a1a1aa]">
                  <span>Or run on Laptop/PC (Android APK + Play Store AAB):</span>
                  <button
                    type="button"
                    onClick={() => void copyValue('cmd', bubblewrapCmd)}
                    className="inline-flex items-center gap-1 text-[#1a73e8] hover:underline dark:text-[#f4f4f5]"
                  >
                    {copiedKey === 'cmd' ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedKey === 'cmd' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[10.5px] text-[#1f1f1f] dark:text-[#d4d4d8]">
                  {bubblewrapCmd}
                </pre>
              </div>
            )}
          </div>

          {/* Publish checklist */}
          <div className="space-y-2.5">
            <h3 className="font-display text-sm font-semibold">
              Play Store + Google Play Billing Checklist
            </h3>

            <div className="flex gap-3 rounded-2xl bg-[#f8fafd] p-3.5 dark:bg-[#161618]">
              <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-[#b06000] dark:text-[#fdd663]" />
              <div className="text-xs leading-relaxed text-[#444746] dark:text-[#d4d4d8]">
                <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">
                  Google Play Billing &amp; Subscriptions
                </strong>
                <br />
                Enable Google Play Billing in PWABuilder / TWA, create{' '}
                <span className="font-mono">chanakya_pro_monthly</span> and{' '}
                <span className="font-mono">chanakya_pro_annual</span> subscriptions in Play
                Console, and save <span className="font-mono">GOOGLE_PLAY_PACKAGE_NAME</span>,{' '}
                <span className="font-mono">GOOGLE_PLAY_SERVICE_ACCOUNT_JSON</span>, and{' '}
                <span className="font-mono">GOOGLE_PLAY_SHA256_FINGERPRINTS</span> in Settings →
                Secrets.
              </div>
            </div>

            <div className="flex gap-3 rounded-2xl bg-[#f8fafd] p-3.5 dark:bg-[#161618]">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#188038] dark:text-[#81c995]" />
              <div className="text-xs leading-relaxed text-[#444746] dark:text-[#d4d4d8]">
                <strong className="text-[#1f1f1f] dark:text-[#f4f4f5]">
                  Full-Screen Verification (No Browser Bar)
                </strong>
                <br />
                Your server automatically hosts{' '}
                <span className="font-mono">/.well-known/assetlinks.json</span>. Once you add your
                app&apos;s SHA-256 fingerprint in Secrets, Android removes the Chrome bar
                completely. Policy link for Play Console:{' '}
                {onOpenPolicies ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenPolicies();
                    }}
                    className="font-medium text-[#1a73e8] underline dark:text-[#f4f4f5]"
                  >
                    Privacy Policy &amp; Terms
                  </button>
                ) : (
                  'Privacy Policy'
                )}{' '}
                (<span className="font-mono">/?policy=privacy</span>).
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
