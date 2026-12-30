import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export const FREE_MONTHLY_CREDIT_LIMIT = 1000;
export const CREDIT_COSTS = {
  chat: 1,
  image: 10,
  song: 20,
  video: 50,
  website: 100,
} as const;
export const REFERRAL_PER_SIGNUP_CREDITS = 50;
export const REFERRAL_TEN_BONUS_TOTAL = 600; // 10 referrals => 600 credits total (+150 milestone bonus on 10th)
export const REFERRAL_TEN_MILESTONE_EXTRA = 150;
export const REFERRAL_VALIDITY_MS = 30 * 24 * 60 * 60 * 1000; // 1 month (30 days)
export const MAX_VIDEO_DURATION_SEC = 30;

const MAX_KEYS_PER_USER = 10;
const MAX_SITES_PER_USER = 20;

export interface StoredApiKey {
  id: string;
  uid: string;
  label: string;
  keyPrefix: string; // e.g. ovy_live_ab12...w9z0
  keyHash: string; // SHA-256 hex digest (raw key is NEVER stored)
  plan: 'free' | 'pro';
  createdAt: number;
  lastUsedAt: number | null;
  requestCount: number;
  revoked: boolean;
}

export interface PublicApiKey {
  id: string;
  label: string;
  keyPrefix: string;
  plan: 'free' | 'pro';
  createdAt: number;
  lastUsedAt: number | null;
  requestCount: number;
  revoked: boolean;
}

interface MonthlyQuotaEntry {
  month: string; // YYYY-MM (UTC)
  count: number;
}

export interface ReferralGrant {
  id: string;
  credits: number;
  kind: 'referral' | 'milestone_10';
  referredUid: string;
  grantedAt: number;
  expiresAt: number;
}

export interface UserReferralAccount {
  uid: string;
  code: string;
  referredByUid: string | null;
  referredByCode: string | null;
  referredUids: string[];
  grants: ReferralGrant[];
  createdAt: number;
}

export interface HostedSiteRecord {
  slug: string;
  uid: string;
  title: string;
  html: string;
  createdAt: number;
  updatedAt: number;
}

export interface PublicHostedSite {
  slug: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export interface PlanGrantRecord {
  plan: 'free' | 'pro';
  source: 'gift_code' | 'google_play' | 'razorpay' | 'owner';
  code?: string;
  updatedAt: number;
}

export interface GiftCodeRecord {
  code: string;
  active: boolean;
  maxUses: number; // 0 = unlimited
  usedByUids: string[];
  createdAt: number;
  note?: string;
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

export interface AdSenseConfig {
  enabled: boolean;
  clientId: string; // e.g. ca-pub-1234567890123456
  bannerSlot: string; // numeric ad unit slot id
  sidebarSlot: string; // numeric ad unit slot id
  updatedAt: number;
}

export interface AppDownloadConfig {
  apkUrl: string;
  playStoreUrl: string;
  releaseNotes: string;
  updatedAt: number;
}

export type WebsitePageKey =
  | 'home'
  | 'models'
  | 'features'
  | 'api-keys'
  | 'download'
  | 'about'
  | 'admin';

export type VisitDeviceType = 'mobile' | 'desktop' | 'tablet';

export interface DailyVisitBucket {
  date: string; // YYYY-MM-DD (UTC)
  visits: number;
  uniqueVisitorHashes: string[];
  downloadClicks: number;
}

export interface RecentVisitRecord {
  id: string;
  page: WebsitePageKey;
  device: VisitDeviceType;
  referrer: string;
  visitorTag: string;
  timestamp: number;
}

export interface SiteAnalyticsStore {
  totalVisits: number;
  uniqueVisitorHashes: string[];
  downloadClicks: number;
  pageCounts: Record<WebsitePageKey, number>;
  deviceCounts: Record<VisitDeviceType, number>;
  referrerCounts: Record<string, number>;
  daily: Record<string, DailyVisitBucket>;
  recentVisits: RecentVisitRecord[];
  updatedAt: number;
}

export interface PublicSiteAnalyticsSummary {
  totalVisits: number;
  uniqueVisitors: number;
  todayVisits: number;
  todayUniqueVisitors: number;
  downloadClicks: number;
  todayDownloadClicks: number;
  pageCounts: Record<WebsitePageKey, number>;
  deviceCounts: Record<VisitDeviceType, number>;
  topReferrers: Array<{ source: string; count: number }>;
  daily: Array<{
    date: string;
    visits: number;
    uniqueVisitors: number;
    downloadClicks: number;
  }>;
  recentVisits: RecentVisitRecord[];
  updatedAt: number;
}

export const DEFAULT_APP_DOWNLOAD_URL = 'https://chanakaya.ai.studio/';

interface StoreShape {
  keys: StoredApiKey[];
  monthlyQuotas: Record<string, MonthlyQuotaEntry>;
  referrals: Record<string, UserReferralAccount>;
  referralCodeIndex: Record<string, string>; // CODE -> uid
  hostedSites: Record<string, HostedSiteRecord>; // slug -> site
  planGrants: Record<string, PlanGrantRecord>;
  giftCodes: GiftCodeRecord[];
  broadcasts: BroadcastRecord[];
  adsenseConfig?: AdSenseConfig;
  appDownloadConfig?: AppDownloadConfig;
  siteAnalytics?: SiteAnalyticsStore;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'ovysha_store.json');

let memoryStore: StoreShape | null = null;

export function utcCurrentMonthKey(): string {
  return new Date().toISOString().slice(0, 7); // YYYY-MM
}

function hashSecret(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function sanitizeNonRazorpayGrants(store: StoreShape): boolean {
  let changed = false;
  const isVerifiedSource = (src?: string) =>
    src === 'google_play' || src === 'razorpay' || src === 'gift_code' || src === 'owner';
  if (store.planGrants && typeof store.planGrants === 'object') {
    for (const [uid, grant] of Object.entries(store.planGrants)) {
      if (!grant || grant.plan !== 'pro' || !isVerifiedSource(grant.source)) {
        if (grant?.plan === 'pro') {
          delete store.planGrants[uid];
          changed = true;
        }
      }
    }
  }
  if (Array.isArray(store.keys)) {
    for (const k of store.keys) {
      const g = store.planGrants?.[k.uid];
      const expectedPlan = g && g.plan === 'pro' && isVerifiedSource(g.source) ? 'pro' : 'free';
      if (k.plan !== expectedPlan) {
        k.plan = expectedPlan;
        changed = true;
      }
    }
  }
  return changed;
}

function loadStore(): StoreShape {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf-8')) as Partial<StoreShape>;
      memoryStore = {
        keys: Array.isArray(parsed.keys) ? parsed.keys : [],
        monthlyQuotas:
          parsed.monthlyQuotas && typeof parsed.monthlyQuotas === 'object'
            ? parsed.monthlyQuotas
            : {},
        referrals:
          parsed.referrals && typeof parsed.referrals === 'object' ? parsed.referrals : {},
        referralCodeIndex:
          parsed.referralCodeIndex && typeof parsed.referralCodeIndex === 'object'
            ? parsed.referralCodeIndex
            : {},
        hostedSites:
          parsed.hostedSites && typeof parsed.hostedSites === 'object' ? parsed.hostedSites : {},
        planGrants:
          parsed.planGrants && typeof parsed.planGrants === 'object' ? parsed.planGrants : {},
        giftCodes: Array.isArray(parsed.giftCodes) ? parsed.giftCodes : [],
        broadcasts: Array.isArray(parsed.broadcasts) ? parsed.broadcasts : [],
        ...(parsed.adsenseConfig && typeof parsed.adsenseConfig === 'object'
          ? { adsenseConfig: sanitizeStoredAdsense(parsed.adsenseConfig) }
          : {}),
        ...(parsed.appDownloadConfig && typeof parsed.appDownloadConfig === 'object'
          ? { appDownloadConfig: parsed.appDownloadConfig }
          : {}),
        ...(parsed.siteAnalytics && typeof parsed.siteAnalytics === 'object'
          ? { siteAnalytics: normalizeSiteAnalytics(parsed.siteAnalytics) }
          : {}),
      };
      const changed = sanitizeNonRazorpayGrants(memoryStore);
      if (changed) {
        persistStore();
      }
      return memoryStore;
    }
  } catch {
    // Fall back to fresh empty store
  }
  memoryStore = {
    keys: [],
    monthlyQuotas: {},
    referrals: {},
    referralCodeIndex: {},
    hostedSites: {},
    planGrants: {},
    giftCodes: [],
    broadcasts: [],
  };
  persistStore();
  return memoryStore;
}

let flushPending = false;
function persistStore() {
  if (flushPending) return;
  flushPending = true;
  setImmediate(() => {
    flushPending = false;
    try {
      const store = loadStore();
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      }
      // Prune monthly quota entries older than the previous month
      const curMonth = utcCurrentMonthKey();
      for (const [k, v] of Object.entries(store.monthlyQuotas)) {
        if (!v || (v.month !== curMonth && v.month < curMonth.slice(0, 4))) {
          delete store.monthlyQuotas[k];
        }
      }
      const tmpPath = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(store), { mode: 0o600 });
      fs.renameSync(tmpPath, STORE_PATH);
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  });
}

function toPublic(k: StoredApiKey): PublicApiKey {
  return {
    id: k.id,
    label: k.label,
    keyPrefix: k.keyPrefix,
    plan: k.plan,
    createdAt: k.createdAt,
    lastUsedAt: k.lastUsedAt,
    requestCount: k.requestCount,
    revoked: k.revoked,
  };
}

function generateUniqueReferralCode(store: StoreShape, uid: string): string {
  const seed = hashSecret(`chk_ref:${uid}`).toUpperCase();
  const baseChars = seed.replace(/[^A-Z0-9]/g, '').slice(0, 6).padEnd(6, 'X');
  let candidate = `CHK${baseChars}`;
  let suffix = 0;
  while (store.referralCodeIndex[candidate] && store.referralCodeIndex[candidate] !== uid) {
    suffix += 1;
    candidate = `CHK${baseChars.slice(0, 5)}${suffix.toString(36).toUpperCase()}`;
  }
  return candidate;
}

export function ensureReferralAccount(uid: string): UserReferralAccount {
  const store = loadStore();
  let acct = store.referrals[uid];
  if (!acct) {
    const code = generateUniqueReferralCode(store, uid);
    acct = {
      uid,
      code,
      referredByUid: null,
      referredByCode: null,
      referredUids: [],
      grants: [],
      createdAt: Date.now(),
    };
    store.referrals[uid] = acct;
    store.referralCodeIndex[code] = uid;
    persistStore();
  } else if (!store.referralCodeIndex[acct.code]) {
    store.referralCodeIndex[acct.code] = uid;
    persistStore();
  }
  return acct;
}

export function getActiveReferralBonus(uid: string): {
  bonusCredits: number;
  earliestExpiry: number | null;
  activeGrants: ReferralGrant[];
} {
  const store = loadStore();
  const acct = store.referrals[uid];
  if (!acct) return { bonusCredits: 0, earliestExpiry: null, activeGrants: [] };
  const now = Date.now();
  const activeGrants = acct.grants.filter((g) => g.expiresAt > now && g.credits > 0);
  const bonusCredits = activeGrants.reduce((sum, g) => sum + g.credits, 0);
  const earliestExpiry =
    activeGrants.length > 0 ? Math.min(...activeGrants.map((g) => g.expiresAt)) : null;
  return { bonusCredits, earliestExpiry, activeGrants };
}

export function getReferralSummary(uid: string): {
  code: string;
  totalReferrals: number;
  activeBonusCredits: number;
  nextMilestoneCount: number;
  nextMilestoneRemaining: number;
  earliestExpiry: number | null;
  referredByCode: string | null;
  grants: Array<{
    id: string;
    credits: number;
    kind: 'referral' | 'milestone_10';
    grantedAt: number;
    expiresAt: number;
  }>;
} {
  const acct = ensureReferralAccount(uid);
  const { bonusCredits, earliestExpiry, activeGrants } = getActiveReferralBonus(uid);
  const totalReferrals = acct.referredUids.length;
  const nextMilestoneCount = Math.floor(totalReferrals / 10) * 10 + 10;
  const nextMilestoneRemaining = nextMilestoneCount - totalReferrals;

  return {
    code: acct.code,
    totalReferrals,
    activeBonusCredits: bonusCredits,
    nextMilestoneCount,
    nextMilestoneRemaining,
    earliestExpiry,
    referredByCode: acct.referredByCode,
    grants: activeGrants
      .slice()
      .sort((a, b) => b.grantedAt - a.grantedAt)
      .slice(0, 20)
      .map((g) => ({
        id: g.id,
        credits: g.credits,
        kind: g.kind,
        grantedAt: g.grantedAt,
        expiresAt: g.expiresAt,
      })),
  };
}

export function claimReferralCode(
  claimerUid: string,
  rawCode: string
):
  | { ok: true; referrerCode: string; creditsAwarded: number; milestoneHit: boolean }
  | { ok: false; error: string; status: number } {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!code || code.length < 4) {
    return { ok: false, error: 'Please enter a valid referral code.', status: 400 };
  }

  const store = loadStore();
  const claimerAcct = ensureReferralAccount(claimerUid);
  if (claimerAcct.referredByUid) {
    return { ok: false, error: 'You have already linked a referral code.', status: 409 };
  }

  const referrerUid = store.referralCodeIndex[code];
  if (!referrerUid) {
    return { ok: false, error: 'Referral code not found. Please check and try again.', status: 404 };
  }
  if (referrerUid === claimerUid) {
    return { ok: false, error: 'You cannot refer your own account.', status: 400 };
  }

  const referrerAcct = ensureReferralAccount(referrerUid);
  if (referrerAcct.referredUids.includes(claimerUid)) {
    return { ok: false, error: 'This referral has already been counted.', status: 409 };
  }

  const now = Date.now();
  const expiresAt = now + REFERRAL_VALIDITY_MS;
  claimerAcct.referredByUid = referrerUid;
  claimerAcct.referredByCode = referrerAcct.code;
  referrerAcct.referredUids.push(claimerUid);

  // Award +50 credits for 1 month (30 days)
  referrerAcct.grants.push({
    id: `ref_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    credits: REFERRAL_PER_SIGNUP_CREDITS,
    kind: 'referral',
    referredUid: claimerUid,
    grantedAt: now,
    expiresAt,
  });

  let creditsAwarded = REFERRAL_PER_SIGNUP_CREDITS;
  const totalCount = referrerAcct.referredUids.length;
  let milestoneHit = false;
  // Every 10 referrals hits 600 total credits (10 x 50 = 500 + 100? Wait: 10*50=500, +100=600!)
  // Correction check: user said "agr 1 refer kroge toh 50 credits milenge and agr 10 kroge toh 600 milenge"
  // 9 x 50 = 450; 10th refer gives +50 + 100 bonus = +150 => total for 10 refers = 600!
  if (totalCount > 0 && totalCount % 10 === 0) {
    const milestoneExtra = REFERRAL_TEN_BONUS_TOTAL - 10 * REFERRAL_PER_SIGNUP_CREDITS; // 100
    referrerAcct.grants.push({
      id: `refm_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      credits: milestoneExtra,
      kind: 'milestone_10',
      referredUid: claimerUid,
      grantedAt: now,
      expiresAt,
    });
    creditsAwarded += milestoneExtra;
    milestoneHit = true;
  }

  persistStore();
  return {
    ok: true,
    referrerCode: referrerAcct.code,
    creditsAwarded,
    milestoneHit,
  };
}

function uidFromBucketKey(bucketKey: string): string | null {
  return bucketKey.startsWith('uid_') ? bucketKey.slice(4) : null;
}

export function getMonthlyUsage(
  bucketKey: string,
  plan: 'free' | 'pro'
): {
  month: string;
  used: number;
  baseLimit: number | null;
  bonusCredits: number;
  bonusExpiresAt: number | null;
  limit: number | null;
  remaining: number | null;
} {
  const store = loadStore();
  const month = utcCurrentMonthKey();
  const entry = store.monthlyQuotas[bucketKey];
  const used = entry && entry.month === month ? entry.count : 0;

  if (plan === 'pro') {
    return {
      month,
      used,
      baseLimit: null,
      bonusCredits: 0,
      bonusExpiresAt: null,
      limit: null,
      remaining: null,
    };
  }

  const uid = uidFromBucketKey(bucketKey);
  const { bonusCredits, earliestExpiry } = uid
    ? getActiveReferralBonus(uid)
    : { bonusCredits: 0, earliestExpiry: null };
  const totalLimit = FREE_MONTHLY_CREDIT_LIMIT + bonusCredits;
  const remaining = Math.max(0, totalLimit - used);

  return {
    month,
    used,
    baseLimit: FREE_MONTHLY_CREDIT_LIMIT,
    bonusCredits,
    bonusExpiresAt: earliestExpiry,
    limit: totalLimit,
    remaining,
  };
}

export function consumeMonthlyCredits(
  bucketKey: string,
  plan: 'free' | 'pro',
  cost: number
): {
  allowed: boolean;
  used: number;
  baseLimit: number | null;
  bonusCredits: number;
  bonusExpiresAt: number | null;
  limit: number | null;
  remaining: number | null;
  month: string;
  cost: number;
} {
  const store = loadStore();
  const month = utcCurrentMonthKey();
  const existing = store.monthlyQuotas[bucketKey];
  const currentCount = existing && existing.month === month ? existing.count : 0;
  const safeCost = Math.max(1, Math.floor(cost));

  const uid = uidFromBucketKey(bucketKey);
  const { bonusCredits, earliestExpiry } =
    plan === 'free' && uid
      ? getActiveReferralBonus(uid)
      : { bonusCredits: 0, earliestExpiry: null };
  const totalLimit = plan === 'free' ? FREE_MONTHLY_CREDIT_LIMIT + bonusCredits : null;

  const nextCount = currentCount + safeCost;
  store.monthlyQuotas[bucketKey] = { month, count: nextCount };
  persistStore();

  return {
    allowed: true,
    used: nextCount,
    baseLimit: plan === 'free' ? FREE_MONTHLY_CREDIT_LIMIT : null,
    bonusCredits,
    bonusExpiresAt: earliestExpiry,
    limit: totalLimit,
    remaining: totalLimit !== null ? Math.max(0, totalLimit - nextCount) : null,
    month,
    cost: safeCost,
  };
}

export function refundMonthlyCredits(bucketKey: string, cost: number): void {
  const store = loadStore();
  const month = utcCurrentMonthKey();
  const existing = store.monthlyQuotas[bucketKey];
  if (!existing || existing.month !== month) return;
  const safeCost = Math.max(1, Math.floor(cost));
  store.monthlyQuotas[bucketKey] = {
    month,
    count: Math.max(0, existing.count - safeCost),
  };
  persistStore();
}

// Keep alias exports for any legacy calls
export const getDailyUsage = getMonthlyUsage;
export function checkAndIncrementDailyQuota(bucketKey: string, plan: 'free' | 'pro') {
  return consumeMonthlyCredits(bucketKey, plan, CREDIT_COSTS.chat);
}

export function hashGuestIp(rawIp: string): string {
  return `ip_${hashSecret(`ovysha_guest:${rawIp}`).slice(0, 20)}`;
}

// ---- Hosted Websites (Paid Pro & Owner Live Hosting) ----
function normalizeSiteSlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function listUserHostedSites(uid: string): PublicHostedSite[] {
  const store = loadStore();
  return Object.values(store.hostedSites)
    .filter((s) => s.uid === uid)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((s) => ({
      slug: s.slug,
      title: s.title,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    }));
}

export function publishHostedSite(params: {
  uid: string;
  title: string;
  html: string;
  preferredSlug?: string;
}): { ok: true; site: PublicHostedSite } | { ok: false; error: string; status: number } {
  const store = loadStore();
  const cleanTitle = params.title.trim().slice(0, 80) || 'Chanakya Hosted Site';
  const html = params.html.trim();
  if (!html || html.length > 600_000 || !/<(?:!doctype\s+html|html|body)/i.test(html)) {
    return {
      ok: false,
      error: 'Valid HTML code (under 600 KB) is required to host a website.',
      status: 400,
    };
  }

  let slug = normalizeSiteSlug(params.preferredSlug || cleanTitle);
  if (slug.length < 3) {
    slug = `app-${Date.now().toString(36)}`;
  }

  const existing = store.hostedSites[slug];
  if (existing && existing.uid !== params.uid) {
    slug = `${slug.slice(0, 38)}-${crypto.randomBytes(2).toString('hex')}`;
  }

  if (!existing) {
    const ownedCount = Object.values(store.hostedSites).filter((s) => s.uid === params.uid).length;
    if (ownedCount >= MAX_SITES_PER_USER) {
      return {
        ok: false,
        error: `Maximum ${MAX_SITES_PER_USER} hosted sites reached. Delete an older site first.`,
        status: 400,
      };
    }
  }

  const now = Date.now();
  const record: HostedSiteRecord = {
    slug,
    uid: params.uid,
    title: cleanTitle,
    html,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  store.hostedSites[slug] = record;
  persistStore();

  return {
    ok: true,
    site: {
      slug: record.slug,
      title: record.title,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    },
  };
}

export function getHostedSite(slug: string): HostedSiteRecord | null {
  const cleanSlug = normalizeSiteSlug(slug);
  if (!cleanSlug) return null;
  const store = loadStore();
  return store.hostedSites[cleanSlug] || null;
}

export function deleteHostedSite(uid: string, slug: string): boolean {
  const cleanSlug = normalizeSiteSlug(slug);
  const store = loadStore();
  const found = store.hostedSites[cleanSlug];
  if (!found || found.uid !== uid) return false;
  delete store.hostedSites[cleanSlug];
  persistStore();
  return true;
}

export function listUserApiKeys(uid: string): PublicApiKey[] {
  const store = loadStore();
  return store.keys
    .filter((k) => k.uid === uid)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(toPublic);
}

export function createUserApiKey(
  uid: string,
  rawLabel: string,
  plan: 'free' | 'pro'
): { key: PublicApiKey; fullKey: string } | { error: string; status: number } {
  const store = loadStore();
  const activeCount = store.keys.filter((k) => k.uid === uid && !k.revoked).length;
  if (activeCount >= MAX_KEYS_PER_USER) {
    return {
      error: `Maximum ${MAX_KEYS_PER_USER} active API keys allowed. Revoke an unused key first.`,
      status: 400,
    };
  }

  const label = rawLabel.trim().slice(0, 60) || 'Default key';
  const secretPart = crypto.randomBytes(24).toString('base64url');
  const fullKey = `ovy_live_${secretPart}`;
  const keyPrefix = `${fullKey.slice(0, 14)}...${fullKey.slice(-4)}`;
  const record: StoredApiKey = {
    id: `key_${crypto.randomBytes(8).toString('hex')}`,
    uid,
    label,
    keyPrefix,
    keyHash: hashSecret(fullKey),
    plan,
    createdAt: Date.now(),
    lastUsedAt: null,
    requestCount: 0,
    revoked: false,
  };

  store.keys.push(record);
  persistStore();

  return { key: toPublic(record), fullKey };
}

export function revokeUserApiKey(uid: string, keyId: string): boolean {
  const store = loadStore();
  const found = store.keys.find((k) => k.id === keyId && k.uid === uid);
  if (!found || found.revoked) return false;
  found.revoked = true;
  persistStore();
  return true;
}

export function syncApiKeysPlan(uid: string, plan: 'free' | 'pro'): void {
  const store = loadStore();
  let changed = false;
  for (const k of store.keys) {
    if (k.uid === uid && k.plan !== plan) {
      k.plan = plan;
      changed = true;
    }
  }
  if (changed) persistStore();
}

export function verifyDeveloperApiKey(rawKey: string): StoredApiKey | null {
  if (!rawKey || !rawKey.startsWith('ovy_live_') || rawKey.length < 24 || rawKey.length > 120) {
    return null;
  }
  const incomingHash = hashSecret(rawKey);
  const store = loadStore();
  for (const k of store.keys) {
    if (!k.revoked && timingSafeHexEqual(k.keyHash, incomingHash)) {
      return k;
    }
  }
  return null;
}

export function markApiKeyUsed(keyId: string): void {
  const store = loadStore();
  const found = store.keys.find((k) => k.id === keyId);
  if (!found) return;
  found.requestCount += 1;
  found.lastUsedAt = Date.now();
  persistStore();
}

export function getUserPlanOverride(uid: string): PlanGrantRecord | null {
  const store = loadStore();
  return store.planGrants[uid] || null;
}

export function setUserPlanOverride(
  uid: string,
  plan: 'free' | 'pro',
  source: PlanGrantRecord['source'],
  code?: string
): PlanGrantRecord {
  const store = loadStore();
  const record: PlanGrantRecord = {
    plan,
    source,
    ...(code ? { code } : {}),
    updatedAt: Date.now(),
  };
  store.planGrants[uid] = record;
  syncApiKeysPlan(uid, plan);
  persistStore();
  return record;
}

export function redeemGiftCode(
  uid: string,
  rawCode: string
): { ok: true; plan: 'pro'; code: string; alreadyActive?: boolean } | { ok: false; error: string; status: number } {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{4,32}$/.test(code)) {
    return {
      ok: false,
      error: 'Enter a valid gift code (4–32 characters: A–Z, 0–9, _ or -).',
      status: 400,
    };
  }
  const store = loadStore();
  const found = store.giftCodes.find((g) => g.code === code);
  if (!found) {
    return { ok: false, error: 'Invalid gift code. Please check spelling and try again.', status: 404 };
  }
  if (!found.active) {
    return { ok: false, error: 'This gift code is paused or expired.', status: 410 };
  }
  if (found.usedByUids.includes(uid)) {
    setUserPlanOverride(uid, 'pro', 'gift_code', found.code);
    return { ok: true, plan: 'pro', code: found.code, alreadyActive: true };
  }
  if (found.maxUses > 0 && found.usedByUids.length >= found.maxUses) {
    return { ok: false, error: 'This gift code has reached its maximum usage limit.', status: 409 };
  }
  found.usedByUids.push(uid);
  setUserPlanOverride(uid, 'pro', 'gift_code', found.code);
  return { ok: true, plan: 'pro', code: found.code };
}

export function listGiftCodesForAdmin(): Array<{
  code: string;
  active: boolean;
  maxUses: number;
  usedCount: number;
  createdAt: number;
  note?: string;
}> {
  const store = loadStore();
  return [...store.giftCodes]
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((g) => ({
      code: g.code,
      active: g.active,
      maxUses: g.maxUses,
      usedCount: g.usedByUids.length,
      createdAt: g.createdAt,
      note: g.note,
    }));
}

export function createGiftCode(
  rawCode: string,
  maxUses: number,
  note?: string
): { ok: true; record: GiftCodeRecord } | { ok: false; error: string; status: number } {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{4,32}$/.test(code)) {
    return {
      ok: false,
      error: 'Code must be 4–32 characters using A–Z, 0–9, _ or -.',
      status: 400,
    };
  }
  const safeMax = Number.isFinite(maxUses) && maxUses >= 0 ? Math.min(100000, Math.floor(maxUses)) : 100;
  const store = loadStore();
  if (store.giftCodes.some((g) => g.code === code)) {
    return { ok: false, error: 'This gift code already exists.', status: 409 };
  }
  const record: GiftCodeRecord = {
    code,
    active: true,
    maxUses: safeMax,
    usedByUids: [],
    createdAt: Date.now(),
    note: typeof note === 'string' && note.trim() ? note.trim().slice(0, 80) : undefined,
  };
  store.giftCodes.unshift(record);
  persistStore();
  return { ok: true, record };
}

export function toggleGiftCodeActive(rawCode: string, active: boolean): boolean {
  const code = rawCode.trim().toUpperCase();
  const store = loadStore();
  const found = store.giftCodes.find((g) => g.code === code);
  if (!found) return false;
  found.active = active;
  persistStore();
  return true;
}

export function deleteGiftCode(rawCode: string): boolean {
  const code = rawCode.trim().toUpperCase();
  const store = loadStore();
  const idx = store.giftCodes.findIndex((g) => g.code === code);
  if (idx === -1) return false;
  store.giftCodes.splice(idx, 1);
  persistStore();
  return true;
}

const MAX_BROADCASTS = 30;

function cleanNoticeText(raw: string, maxLen: number): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function listActiveBroadcasts(): BroadcastRecord[] {
  const store = loadStore();
  return store.broadcasts
    .filter((b) => b.active)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 10);
}

export function listAllBroadcastsForAdmin(): BroadcastRecord[] {
  const store = loadStore();
  return [...store.broadcasts].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_BROADCASTS);
}

export function createBroadcast(
  rawTitle: string,
  rawMessage: string,
  level: BroadcastLevel
): { ok: true; record: BroadcastRecord } | { ok: false; error: string; status: number } {
  const title = cleanNoticeText(rawTitle, 80);
  const message = cleanNoticeText(rawMessage, 500);
  if (title.length < 2) {
    return { ok: false, error: 'Please enter a short notification title.', status: 400 };
  }
  if (message.length < 2) {
    return { ok: false, error: 'Please write the update or notice message.', status: 400 };
  }
  const safeLevel: BroadcastLevel =
    level === 'update' || level === 'warning' ? level : 'info';

  const record: BroadcastRecord = {
    id: `bc_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    title,
    message,
    level: safeLevel,
    active: true,
    createdAt: Date.now(),
  };

  const store = loadStore();
  store.broadcasts.unshift(record);
  if (store.broadcasts.length > MAX_BROADCASTS) {
    store.broadcasts = store.broadcasts.slice(0, MAX_BROADCASTS);
  }
  persistStore();
  return { ok: true, record };
}

export function toggleBroadcastActive(id: string, active: boolean): boolean {
  const store = loadStore();
  const found = store.broadcasts.find((b) => b.id === id);
  if (!found) return false;
  found.active = active;
  persistStore();
  return true;
}

export function deleteBroadcast(id: string): boolean {
  const store = loadStore();
  const idx = store.broadcasts.findIndex((b) => b.id === id);
  if (idx === -1) return false;
  store.broadcasts.splice(idx, 1);
  persistStore();
  return true;
}

// ---- Google AdSense Configuration (strictly validated publisher/slot IDs) ----
const ADSENSE_CLIENT_RE = /^ca-pub-\d{10,20}$/;
const ADSENSE_SLOT_RE = /^\d{6,20}$/;

function normalizeAdsenseClientId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return ADSENSE_CLIENT_RE.test(trimmed) ? trimmed : '';
}

function normalizeAdsenseSlot(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return ADSENSE_SLOT_RE.test(trimmed) ? trimmed : '';
}

function sanitizeStoredAdsense(raw: Partial<AdSenseConfig>): AdSenseConfig {
  const clientId = normalizeAdsenseClientId(raw.clientId);
  const bannerSlot = normalizeAdsenseSlot(raw.bannerSlot);
  const sidebarSlot = normalizeAdsenseSlot(raw.sidebarSlot);
  return {
    enabled: Boolean(raw.enabled && clientId),
    clientId,
    bannerSlot,
    sidebarSlot,
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
  };
}

const DEFAULT_ADSENSE_CLIENT_ID = 'ca-pub-1293825802236111';
const DEFAULT_ADSENSE_BANNER_SLOT = '2484740561';

function getEnvAdsenseDefaults(): AdSenseConfig {
  const clientId = normalizeAdsenseClientId(
    process.env.ADSENSE_CLIENT_ID || process.env.VITE_ADSENSE_CLIENT_ID || DEFAULT_ADSENSE_CLIENT_ID
  );
  const bannerSlot = normalizeAdsenseSlot(
    process.env.ADSENSE_SLOT_BANNER || process.env.VITE_ADSENSE_SLOT_BANNER || DEFAULT_ADSENSE_BANNER_SLOT
  );
  const sidebarSlot = normalizeAdsenseSlot(
    process.env.ADSENSE_SLOT_SIDEBAR || process.env.VITE_ADSENSE_SLOT_SIDEBAR || ''
  );
  return {
    enabled: Boolean(clientId),
    clientId,
    bannerSlot,
    sidebarSlot,
    updatedAt: 0,
  };
}

export function getAdsenseConfig(): AdSenseConfig {
  const store = loadStore();
  if (store.adsenseConfig && store.adsenseConfig.updatedAt > 0) {
    return sanitizeStoredAdsense(store.adsenseConfig);
  }
  const envDefaults = getEnvAdsenseDefaults();
  if (envDefaults.clientId) return envDefaults;
  return {
    enabled: false,
    clientId: '',
    bannerSlot: '',
    sidebarSlot: '',
    updatedAt: 0,
  };
}

export function updateAdsenseConfig(input: {
  enabled?: unknown;
  clientId?: unknown;
  bannerSlot?: unknown;
  sidebarSlot?: unknown;
}): { ok: true; config: AdSenseConfig } | { ok: false; error: string; status: number } {
  const rawClient = typeof input.clientId === 'string' ? input.clientId.trim() : '';
  const rawBanner = typeof input.bannerSlot === 'string' ? input.bannerSlot.trim() : '';
  const rawSidebar = typeof input.sidebarSlot === 'string' ? input.sidebarSlot.trim() : '';

  if (rawClient && !ADSENSE_CLIENT_RE.test(rawClient)) {
    return {
      ok: false,
      error: 'Invalid Publisher ID format. Use ca-pub- followed by 10 to 20 digits.',
      status: 400,
    };
  }
  if (rawBanner && !ADSENSE_SLOT_RE.test(rawBanner)) {
    return {
      ok: false,
      error: 'Invalid Banner Slot ID. Use digits only (6 to 20 digits).',
      status: 400,
    };
  }
  if (rawSidebar && !ADSENSE_SLOT_RE.test(rawSidebar)) {
    return {
      ok: false,
      error: 'Invalid Sidebar Slot ID. Use digits only (6 to 20 digits).',
      status: 400,
    };
  }

  const wantsEnabled = Boolean(input.enabled);
  if (wantsEnabled && !rawClient) {
    return {
      ok: false,
      error: 'Enter your Google AdSense Publisher ID (ca-pub-...) before enabling ads.',
      status: 400,
    };
  }

  const next: AdSenseConfig = {
    enabled: wantsEnabled && Boolean(rawClient),
    clientId: rawClient,
    bannerSlot: rawBanner,
    sidebarSlot: rawSidebar,
    updatedAt: Date.now(),
  };

  const store = loadStore();
  store.adsenseConfig = next;
  persistStore();
  return { ok: true, config: next };
}

function validateHttpsDownloadUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getAppDownloadConfig(): AppDownloadConfig {
  const store = loadStore();
  const cfg = store.appDownloadConfig;
  if (cfg && typeof cfg === 'object') {
    const cleanApk = typeof cfg.apkUrl === 'string' && cfg.apkUrl.trim() ? cfg.apkUrl.trim() : DEFAULT_APP_DOWNLOAD_URL;
    return {
      apkUrl: cleanApk,
      playStoreUrl: typeof cfg.playStoreUrl === 'string' ? cfg.playStoreUrl : '',
      releaseNotes: typeof cfg.releaseNotes === 'string' ? cfg.releaseNotes : '',
      updatedAt: typeof cfg.updatedAt === 'number' ? cfg.updatedAt : 0,
    };
  }
  return {
    apkUrl: DEFAULT_APP_DOWNLOAD_URL,
    playStoreUrl: '',
    releaseNotes: 'Official Chanakya AI web & mobile app experience.',
    updatedAt: 0,
  };
}

export function updateAppDownloadConfig(input: {
  apkUrl?: unknown;
  playStoreUrl?: unknown;
  releaseNotes?: unknown;
}): { ok: true; config: AppDownloadConfig } | { ok: false; error: string; status: number } {
  const apkUrl = validateHttpsDownloadUrl(input.apkUrl);
  if (apkUrl === null) {
    return {
      ok: false,
      error: 'Direct download link must be a valid https:// URL.',
      status: 400,
    };
  }
  const playStoreUrl = validateHttpsDownloadUrl(input.playStoreUrl);
  if (playStoreUrl === null) {
    return {
      ok: false,
      error: 'Play Store link must be a valid https:// URL.',
      status: 400,
    };
  }
  const releaseNotes =
    typeof input.releaseNotes === 'string' ? input.releaseNotes.trim().slice(0, 240) : '';

  const next: AppDownloadConfig = {
    apkUrl: apkUrl || DEFAULT_APP_DOWNLOAD_URL,
    playStoreUrl,
    releaseNotes,
    updatedAt: Date.now(),
  };
  const store = loadStore();
  store.appDownloadConfig = next;
  persistStore();
  return { ok: true, config: next };
}

// ---- Website Visit Analytics (Privacy-Friendly Server Persistence) ----
const VALID_WEBSITE_PAGES = new Set<WebsitePageKey>([
  'home',
  'models',
  'features',
  'api-keys',
  'download',
  'about',
  'admin',
]);

function utcTodayDateKey(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function emptyPageCounts(): Record<WebsitePageKey, number> {
  return {
    home: 0,
    models: 0,
    features: 0,
    'api-keys': 0,
    download: 0,
    about: 0,
    admin: 0,
  };
}

function emptyDeviceCounts(): Record<VisitDeviceType, number> {
  return {
    mobile: 0,
    desktop: 0,
    tablet: 0,
  };
}

function createEmptySiteAnalytics(): SiteAnalyticsStore {
  return {
    totalVisits: 0,
    uniqueVisitorHashes: [],
    downloadClicks: 0,
    pageCounts: emptyPageCounts(),
    deviceCounts: emptyDeviceCounts(),
    referrerCounts: {},
    daily: {},
    recentVisits: [],
    updatedAt: Date.now(),
  };
}

function normalizeSiteAnalytics(raw: Partial<SiteAnalyticsStore>): SiteAnalyticsStore {
  const pageCounts = emptyPageCounts();
  if (raw.pageCounts && typeof raw.pageCounts === 'object') {
    for (const key of Object.keys(pageCounts) as WebsitePageKey[]) {
      const val = raw.pageCounts[key];
      pageCounts[key] = typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
    }
  }
  const deviceCounts = emptyDeviceCounts();
  if (raw.deviceCounts && typeof raw.deviceCounts === 'object') {
    for (const key of ['mobile', 'desktop', 'tablet'] as VisitDeviceType[]) {
      const val = raw.deviceCounts[key];
      deviceCounts[key] = typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
    }
  }
  const referrerCounts: Record<string, number> = {};
  if (raw.referrerCounts && typeof raw.referrerCounts === 'object') {
    for (const [k, v] of Object.entries(raw.referrerCounts)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        referrerCounts[k.slice(0, 60)] = Math.floor(v);
      }
    }
  }
  const daily: Record<string, DailyVisitBucket> = {};
  if (raw.daily && typeof raw.daily === 'object') {
    for (const [k, v] of Object.entries(raw.daily)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v && typeof v === 'object') {
        daily[k] = {
          date: k,
          visits: typeof v.visits === 'number' && v.visits >= 0 ? Math.floor(v.visits) : 0,
          uniqueVisitorHashes: Array.isArray(v.uniqueVisitorHashes)
            ? v.uniqueVisitorHashes.filter((x): x is string => typeof x === 'string').slice(0, 5000)
            : [],
          downloadClicks:
            typeof v.downloadClicks === 'number' && v.downloadClicks >= 0
              ? Math.floor(v.downloadClicks)
              : 0,
        };
      }
    }
  }
  return {
    totalVisits:
      typeof raw.totalVisits === 'number' && raw.totalVisits >= 0 ? Math.floor(raw.totalVisits) : 0,
    uniqueVisitorHashes: Array.isArray(raw.uniqueVisitorHashes)
      ? raw.uniqueVisitorHashes.filter((x): x is string => typeof x === 'string').slice(-10000)
      : [],
    downloadClicks:
      typeof raw.downloadClicks === 'number' && raw.downloadClicks >= 0
        ? Math.floor(raw.downloadClicks)
        : 0,
    pageCounts,
    deviceCounts,
    referrerCounts,
    daily,
    recentVisits: Array.isArray(raw.recentVisits) ? raw.recentVisits.slice(0, 50) : [],
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };
}

function detectDeviceType(userAgent: string): VisitDeviceType {
  const ua = userAgent.toLowerCase();
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/.test(ua)) return 'tablet';
  if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/.test(ua)) return 'mobile';
  return 'desktop';
}

function normalizeReferrerSource(rawReferrer: string): string {
  const clean = rawReferrer.trim();
  if (!clean) return 'Direct';
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (!host) return 'Direct';
    if (host.includes('google.')) return 'Google';
    if (host.includes('youtube.')) return 'YouTube';
    if (host.includes('instagram.')) return 'Instagram';
    if (host.includes('facebook.') || host === 'fb.com') return 'Facebook';
    if (host.includes('t.me') || host.includes('telegram.')) return 'Telegram';
    if (host.includes('whatsapp.')) return 'WhatsApp';
    if (host.includes('x.com') || host.includes('twitter.')) return 'X / Twitter';
    if (host.includes('bing.')) return 'Bing';
    return host.slice(0, 40);
  } catch {
    return 'Direct';
  }
}

export function recordSiteVisit(input: {
  page: string;
  visitorKey: string;
  userAgent: string;
  referrer: string;
}): PublicSiteAnalyticsSummary {
  const store = loadStore();
  if (!store.siteAnalytics) {
    store.siteAnalytics = createEmptySiteAnalytics();
  }
  const stats = store.siteAnalytics;
  const pageKey: WebsitePageKey = VALID_WEBSITE_PAGES.has(input.page as WebsitePageKey)
    ? (input.page as WebsitePageKey)
    : 'home';
  // Do not count admin dashboard visits into public marketing totals
  if (pageKey === 'admin') {
    return getSiteAnalyticsSummary();
  }

  const device = detectDeviceType(input.userAgent);
  const referrer = normalizeReferrerSource(input.referrer);
  const visitorHash = hashSecret(`site_v:${input.visitorKey}`).slice(0, 16);
  const visitorTag = visitorHash.slice(0, 6).toUpperCase();
  const today = utcTodayDateKey(0);
  const now = Date.now();

  stats.totalVisits += 1;
  stats.pageCounts[pageKey] = (stats.pageCounts[pageKey] || 0) + 1;
  stats.deviceCounts[device] = (stats.deviceCounts[device] || 0) + 1;
  stats.referrerCounts[referrer] = (stats.referrerCounts[referrer] || 0) + 1;

  if (!stats.uniqueVisitorHashes.includes(visitorHash)) {
    stats.uniqueVisitorHashes.push(visitorHash);
    if (stats.uniqueVisitorHashes.length > 10_000) {
      stats.uniqueVisitorHashes = stats.uniqueVisitorHashes.slice(-10_000);
    }
  }

  if (!stats.daily[today]) {
    stats.daily[today] = {
      date: today,
      visits: 0,
      uniqueVisitorHashes: [],
      downloadClicks: 0,
    };
  }
  const dayBucket = stats.daily[today];
  dayBucket.visits += 1;
  if (!dayBucket.uniqueVisitorHashes.includes(visitorHash) && dayBucket.uniqueVisitorHashes.length < 5000) {
    dayBucket.uniqueVisitorHashes.push(visitorHash);
  }

  // Keep only last 35 days
  const cutoffDate = utcTodayDateKey(-35);
  for (const key of Object.keys(stats.daily)) {
    if (key < cutoffDate) delete stats.daily[key];
  }

  stats.recentVisits.unshift({
    id: `v_${now.toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
    page: pageKey,
    device,
    referrer,
    visitorTag,
    timestamp: now,
  });
  if (stats.recentVisits.length > 50) {
    stats.recentVisits = stats.recentVisits.slice(0, 50);
  }

  stats.updatedAt = now;
  persistStore();
  return getSiteAnalyticsSummary();
}

export function recordSiteDownloadClick(): { downloadClicks: number } {
  const store = loadStore();
  if (!store.siteAnalytics) {
    store.siteAnalytics = createEmptySiteAnalytics();
  }
  const stats = store.siteAnalytics;
  const today = utcTodayDateKey(0);
  stats.downloadClicks += 1;
  if (!stats.daily[today]) {
    stats.daily[today] = {
      date: today,
      visits: 0,
      uniqueVisitorHashes: [],
      downloadClicks: 0,
    };
  }
  stats.daily[today].downloadClicks += 1;
  stats.updatedAt = Date.now();
  persistStore();
  return { downloadClicks: stats.downloadClicks };
}

export function getSiteAnalyticsSummary(): PublicSiteAnalyticsSummary {
  const store = loadStore();
  const stats = store.siteAnalytics || createEmptySiteAnalytics();
  const todayKey = utcTodayDateKey(0);
  const todayBucket = stats.daily[todayKey];

  const daily: PublicSiteAnalyticsSummary['daily'] = [];
  for (let i = 13; i >= 0; i -= 1) {
    const date = utcTodayDateKey(-i);
    const b = stats.daily[date];
    daily.push({
      date,
      visits: b?.visits || 0,
      uniqueVisitors: b?.uniqueVisitorHashes.length || 0,
      downloadClicks: b?.downloadClicks || 0,
    });
  }

  const topReferrers = Object.entries(stats.referrerCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([source, count]) => ({ source, count }));

  return {
    totalVisits: stats.totalVisits,
    uniqueVisitors: stats.uniqueVisitorHashes.length,
    todayVisits: todayBucket?.visits || 0,
    todayUniqueVisitors: todayBucket?.uniqueVisitorHashes.length || 0,
    downloadClicks: stats.downloadClicks,
    todayDownloadClicks: todayBucket?.downloadClicks || 0,
    pageCounts: { ...emptyPageCounts(), ...stats.pageCounts },
    deviceCounts: { ...emptyDeviceCounts(), ...stats.deviceCounts },
    topReferrers,
    daily,
    recentVisits: stats.recentVisits.slice(0, 30),
    updatedAt: stats.updatedAt,
  };
}

export function resetSiteAnalytics(): PublicSiteAnalyticsSummary {
  const store = loadStore();
  store.siteAnalytics = createEmptySiteAnalytics();
  persistStore();
  return getSiteAnalyticsSummary();
}
