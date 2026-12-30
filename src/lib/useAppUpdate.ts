import { useCallback, useEffect, useRef, useState } from 'react';

interface VersionPayload {
  buildId?: string;
  updatedAt?: string;
}

export function useAppUpdate() {
  const initialBuildRef = useRef<string | null>(null);
  const [currentBuildId, setCurrentBuildId] = useState<string | null>(null);
  const [latestBuildId, setLatestBuildId] = useState<string | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [checking, setChecking] = useState(false);
  const [updating, setUpdating] = useState(false);

  const checkForUpdate = useCallback(async (manual = false): Promise<'update' | 'latest' | 'error'> => {
    if (manual) setChecking(true);
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return 'error';
      const data = (await res.json()) as VersionPayload;
      const fetchedId = typeof data.buildId === 'string' && data.buildId.trim() ? data.buildId.trim() : null;
      if (!fetchedId) return 'error';

      if (!initialBuildRef.current) {
        initialBuildRef.current = fetchedId;
        setCurrentBuildId(fetchedId);
        setLatestBuildId(fetchedId);
        return 'latest';
      }

      setLatestBuildId(fetchedId);
      if (fetchedId !== initialBuildRef.current) {
        setUpdateAvailable(true);
        return 'update';
      }

      // Also nudge Service Worker in case a new bundle is queued
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update().catch(() => {});
          if (reg.waiting) {
            setUpdateAvailable(true);
            return 'update';
          }
        }
      }
      return 'latest';
    } catch {
      return 'error';
    } finally {
      if (manual) setChecking(false);
    }
  }, []);

  const applyUpdate = useCallback(async () => {
    setUpdating(true);
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(
          regs.map(async (reg) => {
            if (reg.waiting) {
              reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            }
            await reg.update().catch(() => {});
          })
        );
      }
      if (typeof window !== 'undefined' && 'caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
    } catch {
      // ignore cleanup failures and proceed to reload
    }
    // Preserve auth & chats (only caches cleared) and force fresh HTML/JS fetch
    window.location.reload();
  }, []);

  useEffect(() => {
    void checkForUpdate(false);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate(false);
      }
    };
    const interval = window.setInterval(() => {
      void checkForUpdate(false);
    }, 120_000);

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [checkForUpdate]);

  return {
    currentBuildId,
    latestBuildId,
    updateAvailable,
    checking,
    updating,
    checkForUpdate,
    applyUpdate,
  };
}
