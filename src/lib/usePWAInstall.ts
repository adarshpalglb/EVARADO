import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __chanakyaDeferredInstall?: BeforeInstallPromptEvent | null;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' ? window.__chanakyaDeferredInstall || null : null
  );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isMac, setIsMac] = useState(false);
  const [isSafari, setIsSafari] = useState(false);
  const [isWindows, setIsWindows] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [swReady, setSwReady] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(display-mode: standalone)');
    const checkStandalone = () => {
      const standalone =
        mq.matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsInstalled(standalone);
    };
    checkStandalone();

    const ua = window.navigator.userAgent.toLowerCase();
    const maxTouch = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
    const iosDevice =
      /iphone|ipad|ipod/.test(ua) || (/macintosh/.test(ua) && maxTouch > 1);
    const macDevice = /macintosh|mac os x/.test(ua) && !iosDevice;
    const safariBrowser =
      /safari/.test(ua) && !/chrome|crios|chromium|edg|edgios|fxios|opr|android/.test(ua);
    const winDevice = /windows|win32|win64/.test(ua);
    const androidDevice = /android/.test(ua);

    // Detect social/messaging/Google in-app WebViews where Add to Home Screen is restricted
    const inAppWebView =
      /; wv\)/.test(ua) ||
      /\bfban\b|\bfbav\b|\binstagram\b|\bline\/|\bmicromessenger\b|\bsnapchat\b|\bgsa\/|\bwhatsapp\b|\btelegram\b/.test(
        ua
      ) ||
      (iosDevice && !safariBrowser && !/crios|fxios|edgios/.test(ua));

    setIsIOS(iosDevice);
    setIsMac(macDevice);
    setIsSafari(safariBrowser);
    setIsWindows(winDevice);
    setIsAndroid(androidDevice);
    setIsInAppBrowser(inAppWebView);

    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    if (window.__chanakyaDeferredInstall) {
      setDeferredPrompt(window.__chanakyaDeferredInstall);
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then(() => setSwReady(true))
        .catch(() => setSwReady(false));
    }

    const syncDeferred = () => {
      if (window.__chanakyaDeferredInstall) {
        setDeferredPrompt(window.__chanakyaDeferredInstall);
      }
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__chanakyaDeferredInstall = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      window.__chanakyaDeferredInstall = null;
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('chanakya:installable', syncDeferred);
    window.addEventListener('appinstalled', handleAppInstalled);
    mq.addEventListener?.('change', checkStandalone);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('chanakya:installable', syncDeferred);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mq.removeEventListener?.('change', checkStandalone);
    };
  }, []);

  const install = async () => {
    const promptToUse = deferredPrompt || window.__chanakyaDeferredInstall || null;
    if (!promptToUse) return false;
    try {
      await promptToUse.prompt();
      const { outcome } = await promptToUse.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        window.__chanakyaDeferredInstall = null;
        setDeferredPrompt(null);
        return true;
      }
    } catch {
      // ignore dismissed / duplicate prompt errors
    }
    return false;
  };

  return {
    isInstallable: Boolean(
      deferredPrompt || (typeof window !== 'undefined' && window.__chanakyaDeferredInstall)
    ),
    isInstalled,
    isIOS,
    isMac,
    isSafari,
    isWindows,
    isAndroid,
    isInIframe,
    isInAppBrowser,
    swReady,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}
