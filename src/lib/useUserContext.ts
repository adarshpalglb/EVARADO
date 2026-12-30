import { useCallback, useEffect, useState } from 'react';
import { ClientContextPayload, UserLocationInfo } from './types';

const LOCATION_CACHE_KEY = 'chanakya_user_location_v1';
const AUTO_LOC_KEY = 'chanakya_auto_location_enabled';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

function readCachedLocation(): UserLocationInfo | null {
  try {
    const raw = localStorage.getItem(LOCATION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserLocationInfo;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.updatedAt === 'number' && Date.now() - parsed.updatedAt > CACHE_TTL_MS) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedLocation(loc: UserLocationInfo | null): void {
  try {
    if (!loc) {
      localStorage.removeItem(LOCATION_CACHE_KEY);
      return;
    }
    localStorage.setItem(
      LOCATION_CACHE_KEY,
      JSON.stringify({ ...loc, updatedAt: Date.now() })
    );
  } catch {
    // ignore storage errors
  }
}

function readAutoLocEnabled(): boolean {
  try {
    return localStorage.getItem(AUTO_LOC_KEY) !== '0';
  } catch {
    return true;
  }
}

function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    return 'Asia/Kolkata';
  }
}

function getBrowserLocale(): string {
  try {
    return navigator.language || 'en-IN';
  } catch {
    return 'en-IN';
  }
}

async function fetchLocationFromServer(lat?: number, lon?: number): Promise<UserLocationInfo | null> {
  try {
    const query =
      typeof lat === 'number' && typeof lon === 'number'
        ? `?lat=${encodeURIComponent(lat.toFixed(4))}&lon=${encodeURIComponent(lon.toFixed(4))}`
        : '';
    const res = await fetch(`/api/context/location${query}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { location?: UserLocationInfo | null };
    if (!data?.location) return null;
    return {
      ...data.location,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export function useUserContext() {
  const [autoLocationEnabled, setAutoLocationEnabledState] = useState<boolean>(() =>
    readAutoLocEnabled()
  );
  const [location, setLocation] = useState<UserLocationInfo | null>(() =>
    readAutoLocEnabled() ? readCachedLocation() : null
  );
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [timezone] = useState<string>(() => getBrowserTimezone());

  const setAutoLocationEnabled = useCallback((enabled: boolean) => {
    setAutoLocationEnabledState(enabled);
    setLocationError(null);
    try {
      localStorage.setItem(AUTO_LOC_KEY, enabled ? '1' : '0');
    } catch {
      // ignore
    }
    if (!enabled) {
      setLocation(null);
      writeCachedLocation(null);
    }
  }, []);

  const detectIpLocation = useCallback(async () => {
    const ipLoc = await fetchLocationFromServer();
    if (ipLoc) {
      setLocation(ipLoc);
      writeCachedLocation(ipLoc);
    }
    return ipLoc;
  }, []);

  const detectGpsLocation = useCallback(
    async (interactive = false): Promise<UserLocationInfo | null> => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        if (interactive) {
          setLocationError('GPS location is not supported on this device. Using approximate location.');
        }
        return detectIpLocation();
      }
      setLocating(true);
      setLocationError(null);
      try {
        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 7000,
            maximumAge: 10 * 60 * 1000,
          });
        });
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        const resolved = await fetchLocationFromServer(lat, lon);
        if (resolved) {
          setLocation(resolved);
          writeCachedLocation(resolved);
          return resolved;
        }
        const fallbackLoc: UserLocationInfo = {
          latitude: lat,
          longitude: lon,
          timezone: getBrowserTimezone(),
          source: 'gps',
          updatedAt: Date.now(),
        };
        setLocation(fallbackLoc);
        writeCachedLocation(fallbackLoc);
        return fallbackLoc;
      } catch (err) {
        if (interactive) {
          const code = (err as { code?: number })?.code;
          if (code === 1) {
            setLocationError(
              'Location permission denied in browser. Allow location access or using approximate IP city.'
            );
          } else {
            setLocationError('Could not fetch GPS right now. Using approximate location.');
          }
        }
        return detectIpLocation();
      } finally {
        setLocating(false);
      }
    },
    [detectIpLocation]
  );

  // Silent auto-fetch on mount (uses GPS automatically if already permitted, otherwise IP city)
  useEffect(() => {
    if (!autoLocationEnabled) return;
    const cached = readCachedLocation();
    if (cached) {
      setLocation(cached);
      return;
    }

    let cancelled = false;
    const runSilent = async () => {
      try {
        if (navigator.permissions && navigator.permissions.query) {
          const perm = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
          if (!cancelled && perm.state === 'granted') {
            await detectGpsLocation(false);
            return;
          }
        }
      } catch {
        // Safari/older browsers may not support permissions query for geolocation
      }
      if (!cancelled) {
        await detectIpLocation();
      }
    };
    void runSilent();
    return () => {
      cancelled = true;
    };
  }, [autoLocationEnabled, detectGpsLocation, detectIpLocation]);

  const buildClientContext = useCallback((): ClientContextPayload => {
    return {
      timezone: getBrowserTimezone(),
      localIso: new Date().toISOString(),
      locale: getBrowserLocale(),
      location: autoLocationEnabled ? location : null,
    };
  }, [autoLocationEnabled, location]);

  const locationLabel = (() => {
    if (!location) return null;
    const parts = [location.city, location.state, location.country].filter(Boolean);
    if (parts.length > 0) return parts.join(', ');
    if (typeof location.latitude === 'number' && typeof location.longitude === 'number') {
      return `${location.latitude.toFixed(2)}, ${location.longitude.toFixed(2)}`;
    }
    return null;
  })();

  return {
    autoLocationEnabled,
    setAutoLocationEnabled,
    location,
    locationLabel,
    timezone,
    locating,
    locationError,
    detectGpsLocation,
    detectIpLocation,
    buildClientContext,
  };
}
