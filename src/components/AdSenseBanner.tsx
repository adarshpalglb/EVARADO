import React, { useEffect, useRef, useState } from 'react';
import { type AdSenseConfig, fetchPublicAdsenseConfig } from '../lib/adminAnalytics';

const ADSENSE_CLIENT_RE = /^ca-pub-\d{10,20}$/;
const ADSENSE_SLOT_RE = /^\d{6,20}$/;

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

let loadedClientId: string | null = null;
let cachedConfig: AdSenseConfig | null = null;
let inflightConfigPromise: Promise<AdSenseConfig> | null = null;

function ensureAdsenseScript(clientId: string): boolean {
  if (typeof document === 'undefined' || !ADSENSE_CLIENT_RE.test(clientId)) {
    return false;
  }

  // Keep Google site verification meta in sync with the validated Publisher ID
  let meta = document.querySelector('meta[name="google-adsense-account"]') as HTMLMetaElement | null;
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'google-adsense-account';
    document.head.appendChild(meta);
  }
  meta.content = clientId;

  if (loadedClientId === clientId) return true;

  const existing = document.querySelector(
    'script[data-chanakya-adsense="1"], script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]'
  ) as HTMLScriptElement | null;
  if (existing && (existing.dataset.clientId === clientId || existing.src.includes(clientId))) {
    loadedClientId = clientId;
    return true;
  }

  const script = document.createElement('script');
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(
    clientId
  )}`;
  script.dataset.chanakyaAdsense = '1';
  script.dataset.clientId = clientId;
  script.onerror = () => {
    // Gracefully swallow adblocker / offline load errors
  };
  document.head.appendChild(script);
  loadedClientId = clientId;
  return true;
}

export function invalidateAdsenseConfigCache(): void {
  cachedConfig = null;
  inflightConfigPromise = null;
}

export function useAdsenseConfig(skip: boolean): AdSenseConfig | null {
  const [config, setConfig] = useState<AdSenseConfig | null>(cachedConfig);

  useEffect(() => {
    if (skip) return;
    let active = true;

    const load = () => {
      if (cachedConfig) {
        if (active) setConfig(cachedConfig);
        return;
      }
      if (!inflightConfigPromise) {
        inflightConfigPromise = fetchPublicAdsenseConfig().then((cfg) => {
          cachedConfig = cfg;
          inflightConfigPromise = null;
          return cfg;
        });
      }
      void inflightConfigPromise.then((cfg) => {
        if (active) setConfig(cfg);
      });
    };

    load();

    const handleUpdated = () => {
      invalidateAdsenseConfigCache();
      load();
    };
    window.addEventListener('chanakya:adsense-updated', handleUpdated);
    return () => {
      active = false;
      window.removeEventListener('chanakya:adsense-updated', handleUpdated);
    };
  }, [skip]);

  if (skip) return null;
  return config;
}

interface AdSenseBannerProps {
  placement: 'banner' | 'sidebar';
  adFree: boolean;
  config: AdSenseConfig | null;
  className?: string;
}

export const AdSenseBanner: React.FC<AdSenseBannerProps> = ({
  placement,
  adFree,
  config,
  className = '',
}) => {
  const insRef = useRef<HTMLModElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'filled' | 'unfilled'>('loading');

  const clientId = config?.enabled ? config.clientId : '';
  const slotId =
    config?.enabled
      ? placement === 'banner'
        ? config.bannerSlot
        : config.sidebarSlot
      : '';

  const canRender =
    !adFree &&
    status !== 'unfilled' &&
    ADSENSE_CLIENT_RE.test(clientId) &&
    ADSENSE_SLOT_RE.test(slotId);

  useEffect(() => {
    setStatus('loading');
  }, [clientId, slotId]);

  useEffect(() => {
    if (!canRender) return;
    const ok = ensureAdsenseScript(clientId);
    if (!ok) {
      setStatus('unfilled');
      return;
    }

    const el = insRef.current;
    if (!el) return;

    const evaluateFill = () => {
      const adStatus = el.getAttribute('data-ad-status');
      if (adStatus === 'unfilled') {
        setStatus('unfilled');
        return true;
      }
      if (adStatus === 'filled') {
        const frame = el.querySelector('iframe');
        if (!frame || frame.getBoundingClientRect().height > 10) {
          setStatus('filled');
          return true;
        }
      }
      const frame = el.querySelector('iframe');
      if (frame && frame.getBoundingClientRect().height > 20) {
        setStatus('filled');
        return true;
      }
      return false;
    };

    const observer = new MutationObserver(() => {
      evaluateFill();
    });
    observer.observe(el, {
      attributes: true,
      attributeFilter: ['data-ad-status', 'style'],
      childList: true,
      subtree: true,
    });

    if (el.dataset.adPushed !== '1') {
      try {
        el.dataset.adPushed = '1';
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        setStatus('unfilled');
      }
    } else {
      evaluateFill();
    }

    const fallbackTimer = window.setTimeout(() => {
      if (!evaluateFill()) {
        setStatus('unfilled');
      }
    }, 6000);

    return () => {
      observer.disconnect();
      window.clearTimeout(fallbackTimer);
    };
  }, [canRender, clientId, slotId]);

  if (!canRender) return null;

  const isFilled = status === 'filled';

  return (
    <div
      className={isFilled ? `overflow-hidden ${className}` : 'w-full overflow-hidden'}
      aria-label={isFilled ? 'Sponsored advertisement' : undefined}
      aria-hidden={!isFilled}
    >
      {isFilled && (
        <div className="mb-1 flex items-center justify-between px-0.5 text-[10px] font-medium tracking-wide text-[#5f6368] uppercase dark:text-[#a1a1aa]">
          <span>Sponsored</span>
        </div>
      )}
      <div
        className={
          isFilled
            ? 'overflow-hidden rounded-xl border border-black/[0.06] bg-white/75 dark:border-white/[0.08] dark:bg-[#0f0f11]/80'
            : 'pointer-events-none h-px w-full overflow-hidden opacity-0'
        }
      >
        <ins
          ref={insRef}
          className="adsbygoogle block w-full"
          data-ad-client={clientId}
          data-ad-slot={slotId}
          data-ad-format={placement === 'sidebar' ? 'rectangle' : 'auto'}
          data-full-width-responsive="true"
        />
      </div>
    </div>
  );
};
