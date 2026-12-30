import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  Laptop,
  MoreVertical,
  Share,
  Smartphone,
  Store,
  X,
} from 'lucide-react';

interface InstallAppModalProps {
  open: boolean;
  onClose: () => void;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isMac?: boolean;
  isSafari?: boolean;
  isWindows?: boolean;
  isAndroid: boolean;
  isInIframe: boolean;
  isInAppBrowser?: boolean;
  swReady?: boolean;
  onInstall: () => Promise<boolean>;
  onOpenPlayStoreKit: () => void;
  onShowToast: (msg: string) => void;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  open,
  onClose,
  isInstallable,
  isInstalled,
  isIOS,
  isMac = false,
  isSafari = false,
  isWindows = false,
  isAndroid,
  isInIframe,
  isInAppBrowser = false,
  swReady = false,
  onInstall,
  onOpenPlayStoreKit,
  onShowToast,
}) => {
  const [installing, setInstalling] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!open) return null;

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const currentFullUrl = typeof window !== 'undefined' ? window.location.href : appUrl;
  const chromeIntentUrl =
    typeof window !== 'undefined'
      ? `intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=https;package=com.android.chrome;end`
      : '';
  const isMobile = isAndroid || isIOS;

  const handleNativeInstall = async () => {
    setInstalling(true);
    try {
      const accepted = await onInstall();
      if (accepted) {
        onShowToast('EVARADO app installed! Open it directly from your Home Screen or Desktop.');
        onClose();
      } else {
        onShowToast('Install prompt dismissed. You can also use Chrome menu -> Add to Home screen.');
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleDownloadDesktopShortcut = (targetOs: 'windows' | 'mac') => {
    if (!appUrl) return;
    if (targetOs === 'windows') {
      const content = `[InternetShortcut]\r\nURL=${appUrl}/\r\nIconIndex=0\r\n`;
      const blob = new Blob([content], { type: 'application/internet-shortcut' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'EVARADO.url';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      onShowToast('Windows Desktop shortcut downloaded (EVARADO.url)');
    } else {
      const safeXmlUrl = appUrl
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
      const content = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n\t<key>URL</key>\n\t<string>${safeXmlUrl}/</string>\n</dict>\n</plist>\n`;
      const blob = new Blob([content], { type: 'application/x-apple-webloc' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'EVARADO.webloc';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      onShowToast('Mac Desktop launcher downloaded (EVARADO.webloc)');
    }
  };

  const handleCopyUrl = async () => {
    if (!currentFullUrl) return;
    try {
      await navigator.clipboard.writeText(currentFullUrl);
      setCopiedUrl(true);
      onShowToast('App link copied — paste it in Chrome or Safari to install!');
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      onShowToast('Unable to copy URL');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Download EVARADO App"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10 dark:bg-[#0f0f11] dark:ring-white/15"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-black/[0.08] px-5 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Download className="h-5 w-5 text-[#1a73e8] dark:text-[#f4f4f5]" />
            <h2 className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
              Install EVARADO App
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close download modal"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#222225]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-5 text-sm text-[#1f1f1f] dark:text-[#f4f4f5]">
          {/* App Identity Card */}
          <div className="flex items-center gap-3.5 rounded-2xl bg-[#f0f4f9] p-4 dark:bg-[#1c1c1f]">
            <img
              src="/pwa-192x192.png?v=4"
              alt="EVARADO icon"
              className="h-14 w-14 shrink-0 object-contain drop-shadow-[0_4px_14px_rgba(118,185,0,0.34)]"
            />
            <div className="min-w-0 flex-1">
              <div className="font-display text-base font-semibold">EVARADO</div>
              <p className="mt-0.5 text-xs leading-relaxed text-[#5f6368] dark:text-[#a1a1aa]">
                Installs directly on Android, iPhone, iPad, Mac &amp; Windows — opens full-screen from your Home Screen.
              </p>
            </div>
          </div>

          {isInstalled ? (
            <div className="flex items-center gap-2.5 rounded-2xl bg-[#e6f4ea] p-4 text-xs font-medium text-[#137333] dark:bg-[#162d20] dark:text-[#81c995]">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <span>
                EVARADO is already installed on your device! Launch it anytime from your Home Screen, Dock, or Start Menu.
              </span>
            </div>
          ) : isInstallable ? (
            <div className="space-y-3">
              <button
                type="button"
                disabled={installing}
                onClick={() => void handleNativeInstall()}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#1a73e8] px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#1557b0] disabled:opacity-60 dark:bg-[#f4f4f5] dark:text-black"
              >
                <Download className="h-4 w-4" />
                <span>{installing ? 'Installing...' : 'Install App Now (1-Tap)'}</span>
              </button>
              <p className="text-center text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                Adds EVARADO directly to your {isMac ? 'Mac Dock / Applications' : isWindows ? 'Windows Desktop / Start Menu' : 'Phone Home Screen & App Drawer'} in 2 seconds.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {(isInIframe || isInAppBrowser) && (
                <div className="rounded-2xl bg-[#eaf2ff] p-4 text-xs text-[#041e49] dark:bg-[#1c1c1f] dark:text-[#e4e4e7]">
                  <p className="font-semibold">
                    {isInAppBrowser
                      ? 'In-app browser blocks Add to Home Screen'
                      : 'Open in full browser tab for 1-Tap Install'}
                  </p>
                  <p className="mt-1 leading-relaxed opacity-90">
                    {isAndroid
                      ? 'You are inside an in-app preview or WhatsApp/Google browser. Open this page in Google Chrome to install and add to your Home Screen.'
                      : isIOS
                        ? 'You are inside an in-app browser. Copy this link and open it in Safari to tap Share -> Add to Home Screen.'
                        : 'Preview frames block native install prompts. Open EVARADO directly in Chrome, Safari, or Edge to install.'}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {isAndroid && chromeIntentUrl ? (
                      <a
                        href={chromeIntentUrl}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#1a73e8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1557b0]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open in Chrome</span>
                      </a>
                    ) : (
                      <a
                        href={currentFullUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#1a73e8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1557b0]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open in Browser</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl()}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-medium text-[#1f1f1f] ring-1 ring-black/10 dark:bg-[#0f0f11] dark:text-[#f4f4f5]"
                    >
                      {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
                    </button>
                  </div>
                </div>
              )}

              {isIOS ? (
                <div className="space-y-2 rounded-2xl bg-[#f8fafd] p-4 text-xs leading-relaxed text-[#444746] ring-1 ring-black/[0.06] dark:bg-[#1c1c1f]/70 dark:text-[#d4d4d8] dark:ring-white/10">
                  <div className="flex items-center gap-2 font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    <Smartphone className="h-4 w-4 text-[#1a73e8] dark:text-[#f4f4f5]" />
                    <span>Add to Home Screen on iPhone / iPad</span>
                  </div>
                  <p>
                    1. Open this page in <strong>Safari</strong> (or Chrome iOS) and tap the{' '}
                    <Share className="mx-0.5 inline h-3.5 w-3.5" /> <strong>Share</strong> icon.
                  </p>
                  <p>
                    2. Scroll down and tap <strong>Add to Home Screen</strong> → <strong>Add</strong>. Opens full-screen like a native iOS app.
                  </p>
                </div>
              ) : isAndroid ? (
                <div className="space-y-2.5 rounded-2xl bg-[#f8fafd] p-4 text-xs leading-relaxed text-[#444746] ring-1 ring-black/[0.06] dark:bg-[#1c1c1f]/70 dark:text-[#d4d4d8] dark:ring-white/10">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                      <Smartphone className="h-4 w-4 text-[#1a73e8] dark:text-[#f4f4f5]" />
                      <span>Add to Home Screen on Android</span>
                    </div>
                    {swReady && (
                      <span className="rounded-full bg-[#e6f4ea] px-2 py-0.5 text-[10px] font-semibold text-[#137333] dark:bg-[#162d20] dark:text-[#81c995]">
                        Ready
                      </span>
                    )}
                  </div>
                  <p>
                    1. Tap the <MoreVertical className="mx-0.5 inline h-3.5 w-3.5" /> <strong>3-dot menu</strong> in the top-right corner of Chrome (or Edge / Samsung Internet).
                  </p>
                  <p>
                    2. Tap <strong>Add to Home screen</strong> → <strong>Install</strong> (or <strong>Install app</strong>). EVARADO will download and appear on your Home Screen!
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {chromeIntentUrl && (
                      <a
                        href={chromeIntentUrl}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#1a73e8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1557b0]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open in Chrome</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl()}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-medium text-[#1f1f1f] ring-1 ring-black/10 dark:bg-[#0f0f11] dark:text-[#f4f4f5]"
                    >
                      {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedUrl ? 'Copied' : 'Copy App Link'}</span>
                    </button>
                  </div>
                </div>
              ) : isMac ? (
                <div className="space-y-2 rounded-2xl bg-[#f8fafd] p-4 text-xs leading-relaxed text-[#444746] ring-1 ring-black/[0.06] dark:bg-[#1c1c1f]/70 dark:text-[#d4d4d8] dark:ring-white/10">
                  <div className="flex items-center gap-2 font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    <Laptop className="h-4 w-4 text-[#1a73e8] dark:text-[#f4f4f5]" />
                    <span>Install on Apple Mac ({isSafari ? 'Safari' : 'Chrome / Edge / Safari'})</span>
                  </div>
                  <p>
                    <strong>Safari (macOS):</strong> Click <strong>File → Add to Dock</strong> (or <Share className="mx-0.5 inline h-3.5 w-3.5" /> <strong>Share → Add to Dock</strong>) to pin EVARADO directly in your Mac Dock.
                  </p>
                  <p>
                    <strong>Chrome / Edge on Mac:</strong> Click the Install icon in the address bar, or download the 1-click Mac launcher below.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 rounded-2xl bg-[#f8fafd] p-4 text-xs leading-relaxed text-[#444746] ring-1 ring-black/[0.06] dark:bg-[#1c1c1f]/70 dark:text-[#d4d4d8] dark:ring-white/10">
                  <div className="flex items-center gap-2 font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    <Laptop className="h-4 w-4 text-[#1a73e8] dark:text-[#f4f4f5]" />
                    <span>Install on Windows / Desktop (All Generations)</span>
                  </div>
                  <p>
                    1. On Chrome or Edge (Windows 7 / 8 / 10 / 11), click the <strong>Install App</strong> icon in the address bar or Menu ⋮ → <strong>Install EVARADO</strong>.
                  </p>
                  <p>
                    2. Or download the universal Windows Desktop shortcut below — works on every Windows PC with any browser!
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Direct Universal Desktop Shortcut Downloads (shown on Desktop / Mac / Windows only) */}
          {!isInstalled && !isMobile && (
            <div className="rounded-2xl bg-[#f8fafd] p-3.5 ring-1 ring-black/[0.06] dark:bg-[#1c1c1f]/60 dark:ring-white/10">
              <p className="mb-2 text-[11px] font-semibold text-[#444746] dark:text-[#d4d4d8]">
                Direct 1-Click Desktop App Shortcuts (No restrictions)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadDesktopShortcut('windows')}
                  className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-medium text-[#1f1f1f] ring-1 ring-black/10 transition-colors hover:bg-[#e8f0fe] dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:ring-white/15"
                >
                  <FileDown className="h-3.5 w-3.5 text-[#1a73e8] dark:text-[#f4f4f5]" />
                  <span>Windows (.url)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadDesktopShortcut('mac')}
                  className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-medium text-[#1f1f1f] ring-1 ring-black/10 transition-colors hover:bg-[#e8f0fe] dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:ring-white/15"
                >
                  <FileDown className="h-3.5 w-3.5 text-[#1a73e8] dark:text-[#f4f4f5]" />
                  <span>Mac (.webloc)</span>
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-black/[0.06] pt-3 text-xs dark:border-white/[0.08]">
            <span className="text-[#5f6368] dark:text-[#a1a1aa]">
              Want to publish on Google Play?
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPlayStoreKit();
              }}
              className="inline-flex items-center gap-1 font-medium text-[#1a73e8] hover:underline dark:text-[#f4f4f5]"
            >
              <Store className="h-3.5 w-3.5" />
              <span>Play Store Kit</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
