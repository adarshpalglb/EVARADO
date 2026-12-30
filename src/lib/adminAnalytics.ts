import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { LanguageMode, ModelTier, PlanTier } from './types';

export const OWNER_ADMIN_EMAIL = 'adarshpal923592@gmail.com';

export type AdminEventType =
  | 'signup'
  | 'login'
  | 'chat'
  | 'search_chat'
  | 'voice_chat'
  | 'studio_prompt'
  | 'studio_image'
  | 'studio_video'
  | 'plan_upgrade'
  | 'gem_created';

export type DeviceKind = 'mobile' | 'desktop' | 'tablet';

export interface AdminUserRow {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  plan: PlanTier;
  loginCount: number;
  messageCount: number;
  studioCount: number;
  device: DeviceKind;
  language: LanguageMode;
  firstSeenAt: number;
  lastLoginAt: number;
  updatedAt: number;
}

export interface AdminEventRow {
  id: string;
  userId: string;
  eventType: AdminEventType;
  modelTier: ModelTier;
  gemId: string;
  device: DeviceKind;
  language: LanguageMode;
  createdAt: number;
}

export interface AdminFeedbackRow {
  id: string;
  userId: string;
  rating: 'up' | 'down';
  modelTier: ModelTier;
  gemId: string;
  createdAt: number;
}

export interface ServerMetricsSnapshot {
  uptimeSec: number;
  totalChats: number;
  totalSearchRequests: number;
  totalSearchFallbacks: number;
  totalEnhancedPrompts: number;
  totalErrors: number;
  avgFirstTokenMs: number;
  activeSessionsEstimate: number;
}

export function isOwnerAdminUser(user: User | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.toLowerCase() === OWNER_ADMIN_EMAIL;
}

export function detectDevice(): DeviceKind {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  if (w < 640) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

function makeEventId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

export async function recordAdminLogin(
  user: User,
  plan: PlanTier,
  language: LanguageMode
): Promise<boolean> {
  if (!user.emailVerified || !user.email) return false;
  const uid = user.uid;
  const ref = doc(db, 'adminUsers', uid);
  const device = detectDevice();
  const displayName = (user.displayName || 'EVARADO User').slice(0, 100);
  const email = user.email.slice(0, 254);
  const photoURL = (user.photoURL || '').slice(0, 600);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        email,
        displayName,
        ...(photoURL ? { photoURL } : {}),
        plan,
        loginCount: 1,
        messageCount: 0,
        studioCount: 0,
        device,
        language,
        firstSeenAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await recordAnalyticsEvent(uid, 'signup', 'flash', 'general', language);
      return true;
    }

    await updateDoc(ref, {
      displayName,
      ...(photoURL ? { photoURL } : {}),
      device,
      language,
      loginCount: increment(1),
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAnalyticsEvent(uid, 'login', 'flash', 'general', language);
    return false;
  } catch (err) {
    console.error('Admin login analytics skipped:', err);
    return false;
  }
}

export async function incrementAdminUserCounter(
  uid: string,
  field: 'messageCount' | 'studioCount'
): Promise<void> {
  try {
    const ref = doc(db, 'adminUsers', uid);
    await updateDoc(ref, {
      [field]: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.error('Admin counter update skipped:', err);
  }
}

export async function syncAdminUserPlan(uid: string, plan: PlanTier): Promise<void> {
  try {
    const ref = doc(db, 'adminUsers', uid);
    await updateDoc(ref, {
      plan,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.error('Admin plan sync skipped:', err);
  }
}

export async function recordAnalyticsEvent(
  uid: string,
  eventType: AdminEventType,
  modelTier: ModelTier,
  gemId: string,
  language: LanguageMode
): Promise<void> {
  const safeGem = (gemId || 'general').slice(0, 64);
  const eventId = makeEventId('evt');
  try {
    await setDoc(doc(db, 'adminEvents', eventId), {
      userId: uid,
      eventType,
      modelTier,
      gemId: safeGem,
      device: detectDevice(),
      language,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.error('Analytics event skipped:', err);
  }
}

export async function recordUserFeedbackCloud(
  uid: string,
  rating: 'up' | 'down',
  modelTier: ModelTier,
  gemId: string
): Promise<void> {
  const fbId = makeEventId('fb');
  try {
    await setDoc(doc(db, 'adminFeedback', fbId), {
      userId: uid,
      rating,
      modelTier,
      gemId: (gemId || 'general').slice(0, 64),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.error('Feedback analytics skipped:', err);
  }
}

export async function fetchAdminDashboardData(): Promise<{
  users: AdminUserRow[];
  events: AdminEventRow[];
  feedback: AdminFeedbackRow[];
}> {
  try {
    const [usersSnap, eventsSnap, feedbackSnap] = await Promise.all([
      getDocs(query(collection(db, 'adminUsers'), limit(200))),
      getDocs(query(collection(db, 'adminEvents'), limit(300))),
      getDocs(query(collection(db, 'adminFeedback'), limit(200))),
    ]);

    const users: AdminUserRow[] = usersSnap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
          const device: DeviceKind =
            data.device === 'mobile' || data.device === 'tablet' ? data.device : 'desktop';
          const language: LanguageMode =
            data.language === 'en' || data.language === 'hi' || data.language === 'hinglish'
              ? data.language
              : 'auto';
          return {
            uid: d.id,
            email: typeof data.email === 'string' ? data.email : '',
            displayName: typeof data.displayName === 'string' ? data.displayName : 'User',
            photoURL: typeof data.photoURL === 'string' ? data.photoURL : undefined,
            plan: (data.plan === 'pro' ? 'pro' : 'free') as PlanTier,
            loginCount: typeof data.loginCount === 'number' ? data.loginCount : 0,
            messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
            studioCount: typeof data.studioCount === 'number' ? data.studioCount : 0,
            device,
            language,
            firstSeenAt: toMs(data.firstSeenAt),
            lastLoginAt: toMs(data.lastLoginAt),
            updatedAt: toMs(data.updatedAt),
          };
        })
      .sort((a, b) => b.lastLoginAt - a.lastLoginAt);

    const events: AdminEventRow[] = eventsSnap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        const tier = data.modelTier;
        const modelTier: ModelTier =
          tier === 'lite' || tier === 'flash' || tier === 'thinking' || tier === 'ultra'
            ? tier
            : 'flash';
        const device: DeviceKind =
          data.device === 'mobile' || data.device === 'tablet' ? data.device : 'desktop';
        const language: LanguageMode =
          data.language === 'en' || data.language === 'hi' || data.language === 'hinglish'
            ? data.language
            : 'auto';
        return {
          id: d.id,
          userId: typeof data.userId === 'string' ? data.userId : '',
          eventType: (typeof data.eventType === 'string'
            ? data.eventType
            : 'chat') as AdminEventType,
          modelTier,
          gemId: typeof data.gemId === 'string' ? data.gemId : 'general',
          device,
          language,
          createdAt: toMs(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt);

    const feedback: AdminFeedbackRow[] = feedbackSnap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        const tier = data.modelTier;
        const modelTier: ModelTier =
          tier === 'lite' || tier === 'flash' || tier === 'thinking' || tier === 'ultra'
            ? tier
            : 'flash';
        return {
          id: d.id,
          userId: typeof data.userId === 'string' ? data.userId : '',
          rating: (data.rating === 'down' ? 'down' : 'up') as 'up' | 'down',
          modelTier,
          gemId: typeof data.gemId === 'string' ? data.gemId : 'general',
          createdAt: toMs(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt);

    return { users, events, feedback };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'adminUsers');
  }
}

export interface GiftCodeAdminRow {
  code: string;
  active: boolean;
  maxUses: number;
  usedCount: number;
  createdAt: number;
  note?: string;
}

async function adminAuthedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const current = auth.currentUser;
  if (!current) {
    throw new Error('Owner sign-in required.');
  }
  let token = await current.getIdToken();
  const buildHeaders = (t: string): HeadersInit => ({
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    ...(init.headers || {}),
    Authorization: `Bearer ${t}`,
  });
  let res = await fetch(path, { ...init, headers: buildHeaders(token) });
  if (res.status === 401) {
    token = await current.getIdToken(true);
    res = await fetch(path, { ...init, headers: buildHeaders(token) });
  }
  return res;
}

export async function adminToggleUserPlan(targetUid: string, nextPlan: PlanTier): Promise<void> {
  const res = await adminAuthedFetch('/api/admin/set-user-plan', {
    method: 'POST',
    body: JSON.stringify({ uid: targetUid, plan: nextPlan }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || 'Could not update user plan on server.');
  }

  try {
    await Promise.all([
      updateDoc(doc(db, 'adminUsers', targetUid), {
        plan: nextPlan,
        updatedAt: serverTimestamp(),
      }),
      updateDoc(doc(db, 'users', targetUid, 'private', 'profile'), {
        plan: nextPlan,
        updatedAt: serverTimestamp(),
      }),
    ]);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `adminUsers/${targetUid}`);
  }
}

export async function fetchAdminGiftCodes(): Promise<GiftCodeAdminRow[]> {
  const res = await adminAuthedFetch('/api/admin/gift-codes', { cache: 'no-store' });
  const body = (await res.json().catch(() => ({}))) as { codes?: GiftCodeAdminRow[]; error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'Could not load gift codes.');
  }
  return Array.isArray(body.codes) ? body.codes : [];
}

export async function createAdminGiftCode(
  code: string,
  maxUses: number,
  note?: string
): Promise<GiftCodeAdminRow[]> {
  const res = await adminAuthedFetch('/api/admin/gift-codes', {
    method: 'POST',
    body: JSON.stringify({ code, maxUses, ...(note?.trim() ? { note: note.trim() } : {}) }),
  });
  const body = (await res.json().catch(() => ({}))) as { codes?: GiftCodeAdminRow[]; error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'Could not create gift code.');
  }
  return Array.isArray(body.codes) ? body.codes : [];
}

export async function toggleAdminGiftCode(
  code: string,
  active: boolean
): Promise<GiftCodeAdminRow[]> {
  const res = await adminAuthedFetch(`/api/admin/gift-codes/${encodeURIComponent(code)}`, {
    method: 'PATCH',
    body: JSON.stringify({ active }),
  });
  const body = (await res.json().catch(() => ({}))) as { codes?: GiftCodeAdminRow[]; error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'Could not update gift code.');
  }
  return Array.isArray(body.codes) ? body.codes : [];
}

export async function deleteAdminGiftCode(code: string): Promise<GiftCodeAdminRow[]> {
  const res = await adminAuthedFetch(`/api/admin/gift-codes/${encodeURIComponent(code)}`, {
    method: 'DELETE',
  });
  const body = (await res.json().catch(() => ({}))) as { codes?: GiftCodeAdminRow[]; error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'Could not delete gift code.');
  }
  return Array.isArray(body.codes) ? body.codes : [];
}

export type BroadcastLevel = 'info' | 'update' | 'warning';

export interface BroadcastRecord {
  id: string;
  title: string;
  message: string;
  level: BroadcastLevel;
  active: boolean;
  createdAt: number;
}

export async function fetchPublicBroadcasts(): Promise<BroadcastRecord[]> {
  const res = await fetch('/api/broadcasts', { cache: 'no-store' });
  if (!res.ok) return [];
  const body = (await res.json().catch(() => ({}))) as { broadcasts?: BroadcastRecord[] };
  return Array.isArray(body.broadcasts) ? body.broadcasts : [];
}

export async function fetchAdminBroadcasts(): Promise<BroadcastRecord[]> {
  const res = await adminAuthedFetch('/api/admin/broadcasts', { cache: 'no-store' });
  const body = (await res.json().catch(() => ({}))) as { broadcasts?: BroadcastRecord[]; error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'Could not load notifications.');
  }
  return Array.isArray(body.broadcasts) ? body.broadcasts : [];
}

export async function createAdminBroadcast(
  title: string,
  message: string,
  level: BroadcastLevel
): Promise<BroadcastRecord[]> {
  const res = await adminAuthedFetch('/api/admin/broadcasts', {
    method: 'POST',
    body: JSON.stringify({ title, message, level }),
  });
  const body = (await res.json().catch(() => ({}))) as { broadcasts?: BroadcastRecord[]; error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'Could not send broadcast notification.');
  }
  return Array.isArray(body.broadcasts) ? body.broadcasts : [];
}

export async function toggleAdminBroadcast(
  id: string,
  active: boolean
): Promise<BroadcastRecord[]> {
  const res = await adminAuthedFetch(`/api/admin/broadcasts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ active }),
  });
  const body = (await res.json().catch(() => ({}))) as { broadcasts?: BroadcastRecord[]; error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'Could not update notification.');
  }
  return Array.isArray(body.broadcasts) ? body.broadcasts : [];
}

export async function deleteAdminBroadcast(id: string): Promise<BroadcastRecord[]> {
  const res = await adminAuthedFetch(`/api/admin/broadcasts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  const body = (await res.json().catch(() => ({}))) as { broadcasts?: BroadcastRecord[]; error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'Could not delete notification.');
  }
  return Array.isArray(body.broadcasts) ? body.broadcasts : [];
}

export interface AdSenseConfig {
  enabled: boolean;
  clientId: string;
  bannerSlot: string;
  sidebarSlot: string;
  updatedAt?: number;
}

export async function fetchPublicAdsenseConfig(): Promise<AdSenseConfig> {
  try {
    const res = await fetch('/api/adsense/config', { cache: 'no-store' });
    if (!res.ok) {
      return { enabled: false, clientId: '', bannerSlot: '', sidebarSlot: '' };
    }
    const body = (await res.json().catch(() => ({}))) as Partial<AdSenseConfig>;
    return {
      enabled: Boolean(body.enabled),
      clientId: typeof body.clientId === 'string' ? body.clientId : '',
      bannerSlot: typeof body.bannerSlot === 'string' ? body.bannerSlot : '',
      sidebarSlot: typeof body.sidebarSlot === 'string' ? body.sidebarSlot : '',
    };
  } catch {
    return { enabled: false, clientId: '', bannerSlot: '', sidebarSlot: '' };
  }
}

export async function fetchAdminAdsenseConfig(): Promise<AdSenseConfig> {
  const res = await adminAuthedFetch('/api/admin/adsense', { cache: 'no-store' });
  const body = (await res.json().catch(() => ({}))) as {
    config?: AdSenseConfig;
    error?: string;
  };
  if (!res.ok || !body.config) {
    throw new Error(body.error || 'Could not load AdSense settings.');
  }
  return body.config;
}

export async function saveAdminAdsenseConfig(input: {
  enabled: boolean;
  clientId: string;
  bannerSlot: string;
  sidebarSlot: string;
}): Promise<AdSenseConfig> {
  const res = await adminAuthedFetch('/api/admin/adsense', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  const body = (await res.json().catch(() => ({}))) as {
    config?: AdSenseConfig;
    error?: string;
  };
  if (!res.ok || !body.config) {
    throw new Error(body.error || 'Could not save AdSense settings.');
  }
  return body.config;
}

