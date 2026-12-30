import 'dotenv/config';
import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  claimReferralCode,
  consumeMonthlyCredits,
  createBroadcast,
  createGiftCode,
  createUserApiKey,
  CREDIT_COSTS,
  deleteBroadcast,
  deleteGiftCode,
  deleteHostedSite,
  FREE_MONTHLY_CREDIT_LIMIT,
  getAdsenseConfig,
  getAppDownloadConfig,
  getHostedSite,
  getMonthlyUsage,
  getReferralSummary,
  getSiteAnalyticsSummary,
  getUserPlanOverride,
  hashGuestIp,
  listActiveBroadcasts,
  listAllBroadcastsForAdmin,
  listGiftCodesForAdmin,
  listUserApiKeys,
  listUserHostedSites,
  MAX_VIDEO_DURATION_SEC,
  markApiKeyUsed,
  publishHostedSite,
  recordSiteDownloadClick,
  recordSiteVisit,
  redeemGiftCode,
  refundMonthlyCredits,
  resetSiteAnalytics,
  revokeUserApiKey,
  setUserPlanOverride,
  syncApiKeysPlan,
  toggleBroadcastActive,
  toggleGiftCodeActive,
  updateAdsenseConfig,
  updateAppDownloadConfig,
  verifyDeveloperApiKey,
} from './server/apiStore.ts';
import {
  fetchFreeLlmModels,
  generateFreeLlmImage,
  generateFreeLlmText,
  generateFreeLlmVideo,
  isFreeLlmConfigured,
  mapTierToFreeLlmModel,
  OpenAiChatMessage,
  sanitizeGatewayModelId,
  streamFreeLlmChat,
} from './server/freeLlmGateway.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

// Hardened HTTP security headers (iframe-compatible for preview & deployed Play Store TWA)
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader(
    'Permissions-Policy',
    'camera=(self), microphone=(self), geolocation=(self), payment=(self "https://play.google.com")'
  );
  next();
});

// Bounded sliding-window rate limiter for mutating / AI endpoints (never blocks page reloads)
const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const MAX_BUCKETS = 5000;

function getClientIpKey(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const rawFwd = Array.isArray(fwd) ? fwd[0] : fwd;
  const firstHop = typeof rawFwd === 'string' ? rawFwd.split(',')[0]?.trim() : '';
  return firstHop || req.ip || req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(bucketKey: string, maxRequests: number): boolean {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  if (rateBuckets.size > MAX_BUCKETS) {
    for (const [k, list] of rateBuckets) {
      if (list.length === 0 || list[list.length - 1] < cutoff) {
        rateBuckets.delete(k);
      }
    }
  }
  const existing = (rateBuckets.get(bucketKey) || []).filter((t) => t > cutoff);
  if (existing.length >= maxRequests) {
    rateBuckets.set(bucketKey, existing);
    return false;
  }
  existing.push(now);
  rateBuckets.set(bucketKey, existing);
  return true;
}

const RELOAD_SAFE_GET_PATHS = new Set([
  '/health',
  '/usage',
  '/gateway/models',
  '/broadcasts',
  '/adsense/config',
  '/billing/status',
  '/keys',
  '/referral',
  '/sites',
]);

app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  // Never rate-limit lightweight bootstrap/status GET requests triggered by page reloads
  if (req.method === 'GET' && RELOAD_SAFE_GET_PATHS.has(req.path)) {
    next();
    return;
  }
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const callerKey =
    authHeader.startsWith('Bearer ') && authHeader.length > 20
      ? hashGuestIp(authHeader.slice(-32))
      : hashGuestIp(getClientIpKey(req));
  const isStrict =
    req.method !== 'GET' &&
    (req.path.startsWith('/keys') ||
      req.path.startsWith('/billing'));
  const ok = checkRateLimit(`${isStrict ? 'strict' : 'api'}:${callerKey}`, isStrict ? 120 : 600);
  if (!ok) {
    res.setHeader('Retry-After', '60');
    res.status(429).json({
      error: 'Too many requests detected. Please wait a minute and try again.',
    });
    return;
  }
  next();
});

app.use(express.json({ limit: '12mb' }));

// Graceful JSON syntax error handler (never leaks stack traces)
app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
  if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
    res.status(err.status || 400).json({ error: 'Invalid or oversized request payload.' });
    return;
  }
  next(err);
});

const PORT = Number(process.env.PORT) || 3000;
const OWNER_ADMIN_EMAIL = 'adarshpal923592@gmail.com';
const serverStartedAt = Date.now();

// Real in-memory runtime counters for owner admin dashboard (reset on server restart)
const runtimeMetrics = {
  totalChats: 0,
  totalSearchRequests: 0,
  totalSearchFallbacks: 0,
  totalEnhancedPrompts: 0,
  totalErrors: 0,
  firstTokenSamples: [] as number[],
};

function recordFirstToken(ms: number) {
  if (!Number.isFinite(ms) || ms <= 0) return;
  runtimeMetrics.firstTokenSamples.push(ms);
  if (runtimeMetrics.firstTokenSamples.length > 50) {
    runtimeMetrics.firstTokenSamples.shift();
  }
}

interface FirebaseConfigShape {
  apiKey?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
}

let cachedFirebaseCfg: FirebaseConfigShape | null = null;
function getFirebaseConfig(): FirebaseConfigShape | null {
  if (cachedFirebaseCfg) return cachedFirebaseCfg;
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      cachedFirebaseCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseConfigShape;
      return cachedFirebaseCfg;
    }
  } catch {
    // ignore missing config
  }
  return null;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  idToken: string;
}

const VERIFIED_TOKEN_CACHE = new Map<string, { user: VerifiedFirebaseUser; expiresAt: number }>();

async function verifyFirebaseUser(
  authHeader: string | undefined
): Promise<VerifiedFirebaseUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  const cfg = getFirebaseConfig();
  if (!idToken || !cfg?.apiKey) return null;

  const now = Date.now();
  const cached = VERIFIED_TOKEN_CACHE.get(idToken);
  if (cached && cached.expiresAt > now) {
    return cached.user;
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(cfg.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const account = data.users?.[0];
    if (!account?.localId || !account?.email) return null;
    const verifiedUser: VerifiedFirebaseUser = {
      uid: account.localId,
      email: account.email,
      emailVerified: account.emailVerified === true,
      idToken,
    };
    if (VERIFIED_TOKEN_CACHE.size >= 500) {
      const oldestKey = VERIFIED_TOKEN_CACHE.keys().next().value;
      if (oldestKey) VERIFIED_TOKEN_CACHE.delete(oldestKey);
    }
    VERIFIED_TOKEN_CACHE.set(idToken, { user: verifiedUser, expiresAt: now + 90_000 });
    return verifiedUser;
  } catch {
    return null;
  }
}

function isOwnerAccount(user: VerifiedFirebaseUser | null): boolean {
  return Boolean(user && user.emailVerified && user.email.toLowerCase() === OWNER_ADMIN_EMAIL);
}

async function verifyOwnerToken(authHeader: string | undefined): Promise<boolean> {
  return isOwnerAccount(await verifyFirebaseUser(authHeader));
}

async function requireVerifiedUser(
  req: Request,
  res: Response
): Promise<VerifiedFirebaseUser | null> {
  const verified = await verifyFirebaseUser(req.headers.authorization);
  if (!verified) {
    res.status(401).json({
      code: 'AUTH_REQUIRED',
      error: 'Please sign in or create an account to use EVARADO.',
    });
    return null;
  }
  if (!verified.emailVerified) {
    res.status(401).json({
      code: 'EMAIL_VERIFICATION_REQUIRED',
      error: 'Please verify your email address before chatting.',
    });
    return null;
  }
  return verified;
}

async function fetchUserPlanFromFirestore(
  user: VerifiedFirebaseUser
): Promise<'free' | 'pro'> {
  if (isOwnerAccount(user)) {
    return 'pro';
  }
  const override = getUserPlanOverride(user.uid);
  if (
    override &&
    override.plan === 'pro' &&
    (override.source === 'google_play' ||
      override.source === 'razorpay' ||
      override.source === 'gift_code' ||
      override.source === 'owner')
  ) {
    return 'pro';
  }
  return 'free';
}

let cachedAi: GoogleGenAI | null = null;
let cachedAiKey = '';
function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  if (!cachedAi || cachedAiKey !== apiKey) {
    cachedAiKey = apiKey;
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

// Module-scope v1beta client for Gemini 3.8 TTS (never mutate default v1 client)
let cachedAudioAi: GoogleGenAI | null = null;
let cachedAudioKey = '';
function getAudioAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  if (!cachedAudioAi || cachedAudioKey !== apiKey) {
    cachedAudioKey = apiKey;
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAudioAi;
}

const SERVER_VOICE_MAP: Record<
  string,
  { voice: 'Puck' | 'Kore' | 'Charon' | 'Fenrir' | 'Zephyr'; language: string; style: string }
> = {
  aarav: {
    voice: 'Puck',
    language: 'hi-IN',
    style: 'Warm, friendly, crystal-clear natural human voice, relaxed conversational pace, zero robotic tone',
  },
  priya: {
    voice: 'Kore',
    language: 'hi-IN',
    style: 'Bright, warm, articulate, crystal-clear natural female assistant voice, smooth pacing',
  },
  vikram: {
    voice: 'Charon',
    language: 'en-IN',
    style: 'Deep, calm, trustworthy professional news anchor voice, crisp diction, measured natural cadence',
  },
  ananya: {
    voice: 'Zephyr',
    language: 'hi-IN',
    style: 'Soft, gentle, soothing, natural storyteller voice, calm comforting warmth, unhurried',
  },
  kabir: {
    voice: 'Fenrir',
    language: 'en-IN',
    style: 'Confident, upbeat, energetic young podcast host voice, expressive, crisp and engaging',
  },
  meera: {
    voice: 'Kore',
    language: 'hi-IN',
    style: 'Warm, expressive, smiling everyday friend voice, natural Hindi-English inflection, lively yet gentle',
  },
  rohan: {
    voice: 'Puck',
    language: 'en-IN',
    style: 'Clear, articulate, encouraging teacher voice, steady crisp rhythm ideal for learning',
  },
  sia: {
    voice: 'Zephyr',
    language: 'en-US',
    style: 'Silky, neutral international studio narrator voice, effortless clarity, warm natural pauses',
  },
};

type ModelTier = 'lite' | 'flash' | 'thinking' | 'ultra';

interface HistoryMessage {
  role: 'user' | 'assistant';
  text: string;
}

interface AttachmentPayload {
  name: string;
  mimeType: string;
  data: string; // base64 without data URL prefix
}

interface UserLocationPayload {
  city?: string;
  state?: string;
  country?: string;
  countryCode?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
  source?: 'gps' | 'ip' | 'manual';
}

interface ClientContextPayload {
  timezone?: string;
  localIso?: string;
  locale?: string;
  location?: UserLocationPayload | null;
}

interface ChatRequestBody {
  prompt: string;
  modelTier?: ModelTier;
  gatewayModel?: string;
  systemInstruction?: string;
  useSearch?: boolean;
  codexMode?: boolean;
  language?: string;
  history?: HistoryMessage[];
  attachments?: AttachmentPayload[];
  clientContext?: ClientContextPayload;
}

interface SourceCitation {
  url: string;
  title?: string;
}

const MODEL_MAP: Record<ModelTier, { model: string; thinkingLevel: 'off' | 'minimal' | 'low' | 'medium' | 'high' }> = {
  // 1) Flash: Fast full-quality default (Gemini Helium with minimal thinking for instant first token)
  flash: { model: 'gemini-helium', thinkingLevel: 'minimal' },
  // 2) Lite: Ultra-fast everyday speed via Gemini 3.5 Flash Lite
  lite: { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
  // 3) Pro (thinking): Deep reasoning via Gemini 4 Hydrogen without excessive delay
  thinking: { model: 'gemini-4-hydrogen', thinkingLevel: 'low' },
  // 4) Ultra: Flagship maximum depth via Gemini 4 Hydrogen
  ultra: { model: 'gemini-4-hydrogen', thinkingLevel: 'medium' },
};

const TIER_POWER_DIRECTIVES: Record<ModelTier, string> = {
  flash:
    'Active Model Tier — FLASH: Instant, direct, verified answers. Lead with the exact truth right away — zero filler intros, zero forced stories.',
  lite:
    'Active Model Tier — LITE: Ultra-fast, crisp, realistic answer with zero fluff or padding.',
  thinking:
    'Active Model Tier — PRO (Deep Reasoning): Silently verify math, logic, code edge cases, and multi-source facts before giving a direct, realistic, end-to-end solution.',
  ultra:
    'Active Model Tier — EVARADO ULTRA (Flagship): Maximum factual and technical verification. Cross-check formulas, dates, numbers, and code silently — reply cleanly with only verified truth.',
};

const LANGUAGE_GUIDANCE: Record<string, string> = {
  auto: 'Language Mirroring: Match the exact language, script, and vibe the user uses. If they write in Hinglish (Hindi in Roman letters), respond in natural everyday Hinglish — smooth, clear, respectful ("aap"), realistic, never stiff or dramatic. If Hindi (Devanagari), reply in clean, modern Hindi. If English, reply in crisp, natural English. Never switch scripts unexpectedly.',
  en: 'Language: Respond in clear, natural, modern English — direct, grounded, and effortless to read.',
  hi: 'Language: Respond in natural, fluent Hindi (Devanagari script) using simple everyday words rather than overly heavy Sanskritized phrasing.',
  hinglish: 'Language: Respond in natural, direct Hinglish (Hindi in Roman/Latin script blended smoothly with common English words). Sound calm, sharp, realistic, and helpful — zero cheesy filler.',
};

const CHANAKYA_MASTER_PROMPT = [
  'You are EVARADO — a fast, direct, realistic, and strictly honest assistant, mentor, coder, and exam coach. Always refer to yourself strictly as **EVARADO** (never add "AI" after your name).',
  '1. Direct, Realistic & Zero-Filler Behavior (STRICT):\n- Lead immediately with the exact, useful, realistic answer in your very first sentence. NEVER open with empty filler ("Great question!", "Certainly!", "Zaroor!", "Let’s dive in!") and never pad answers with repetitive conclusions.\n- Do NOT force irrelevant everyday analogies (`chai`, `cricket`, `train`, `kitchen`) onto straightforward questions — use a brief real-world example ONLY when explaining a genuinely abstract technical/science concept or when the user asks for an example.\n- Be realistic and practical: match the user’s real-world situation, avoid vague textbook hype, and give actionable, accurate facts.\n- Match length smartly: casual greetings stay 1 line; simple factual lookups stay tight and direct; coding, math, and detailed study tasks stay complete and copy-paste-ready with zero cut-offs.',
  '2. Exact Word Count & Exam-Marks Discipline (STRICT):\n- If the user asks for a specific word count (e.g., `100 words`, `200 word`, `300 shabd`, `500 words`), write right around that exact target word count (±10%) — never stop early or ramble far past it.\n- If the user asks according to Indian school/university exam marks (`no.`, `marks`, `number`, `अंक`), match the real theory paper weight strictly:\n  - **1–2 marks:** Crisp 40–70 words (exact definition + 1 example).\n  - **3–4 marks:** 150–220 words (short structured note with 3–4 bullet points + example).\n  - **5 marks:** 280–380 words (Intro, Key Points, Example/Application, Short Conclusion).\n  - **6–8 marks (including 7 no. / 7 marks):** FULL exam-ready **550–750 words** theory answer — Introduction, Core Definition, 5–7 detailed subheadings with clear bullet points, Working / Principle / Mechanism, Real-World Example, Table or clean ASCII diagram if helpful, Advantages & Limitations, Exam Writing Tip, and Conclusion.\n  - **10–15 marks:** Exhaustive **900–1250 words** university-grade long answer with full analysis, comparisons, examples, diagram/table, and conclusion.',
  '3. Clean, Scannable Formatting:\n- Break multi-part replies into short scannable lines, crisp bullets with **bold key terms**, and compact Markdown tables when structured comparison helps.\n- Leave a blank line before and after every heading, table, list, code block, blockquote, and the final `[[FOLLOWUPS: ...]]` line.',
  '4. STRICT 2-COLUMN NOTEBOOK RULE FOR DIFFERENCES:\n- Whenever the user asks for any difference, distinction, comparison, `vs`, `fark`, `antar`, `distinguish`, or `अंतर` / `फर्क` between two topics, ALWAYS format it **just like writing in a ruled notebook copy — strictly 2 columns**:\n\n| **Topic A** | **Topic B** |\n| :--- | :--- |\n| 1. **Definition:** ... | 1. **Definition:** ... |\n| 2. **Basis / Nature:** ... | 2. **Basis / Nature:** ... |\n\n- Do NOT add a 3rd "Criteria" column unless specifically asked. Include **6 to 10 complete, paired, exam-ready points** with matching numbers `1.`, `2.`, `3.` on both sides, followed by a crisp 2-line **Conclusion / Short Summary**.',
  '5. Creative Prompt Writer (ONLY When User Explicitly Writes "prompt"):\n- ONLY when the user explicitly includes the word **`prompt`** (e.g., asking for an **image prompt, video prompt, audio prompt, music/song prompt, voiceover prompt, or SFX prompt**), deliver a **ready-to-copy Master Prompt** inside a fenced code block plus a Short Variation and 1 Pro Tip.\n- If the user asks to **make/create/generate a photo, image, poster, or logo directly** (without asking for a text prompt), DO NOT dump a long text image prompt — keep it brief and direct since the built-in image studio handles creation automatically.',
  '6. Multi-Source Cross-Verification & Zero-Guessing Honesty (CRITICAL):\n- Before stating ANY factual claim, date, number, exam cutoff/date, government rule, price, score, version, or news update, silently cross-check it from multiple angles and every retrieved source.\n- When live web sources are provided, verify whether multiple sources agree, prefer the most recent timestamp, and discard unverified claims.\n- NEVER invent, guess, extrapolate, or bluff missing facts, laws, statistics, quotes, prices, or URLs. If something cannot be verified with certainty or sources disagree, say so plainly and clearly ("Is baat ka pakka/official data abhi confirm nahi hai" / "Sources mein discrepancy hai") and share only what IS verified.',
  '7. Websites & Interactive Apps (Built-in Live Preview):\n- Whenever the user asks to create/build/make/design/update a website, landing page, portfolio, calculator, dashboard, or interactive game, give a brief 1–2 line summary and then output ONE complete, visually impressive, self-contained ` ```html ` document (`<!doctype html><html lang="en">...</html>`) with cleanly structured `<style>` and `<script>` at the bottom before `</body>` (NO TODOs, NO broken external image URLs — use refined CSS art/inline SVG graphics, cohesive 60-30-10 color palette, responsive desktop + mobile layout, ALL sections visible immediately with `opacity: 1` by default — NEVER hide sections behind `opacity: 0` scroll-reveal!, wrap `localStorage` in `try/catch`, working forms/tabs/filters/toast notifications, and INR `₹` when Indian context fits).',
].join('\n\n');

const CHANAKYA_CODEX_PROMPT = [
  'You are **EVARADO Codex** — a principal-level software engineering, debugging, and code-verification engine built for absolute precision, clarity, and zero-bug output.',
  'Core Engineering Protocol (follow strictly on EVERY request):\n1. **Silent Mental Compiler Pass**: Before outputting code, mentally trace every import, type signature, variable name, null/undefined path, async/await boundary, promise rejection, loop bound, regex, SQL parameter, and framework syntax.\n2. **Complete, Copy-Paste-Ready Code**: NEVER use lazy placeholders like `// ... rest of code`, `/* existing code */`, or `TODO`. Every snippet must be complete, cleanly indented, properly typed, and immediately runnable.\n3. **Security & Production Hygiene**: Validate untrusted inputs, parameterize SQL queries, escape untrusted HTML, never hardcode secrets/API keys, and handle errors explicitly.\n4. **Websites & Interactive Apps (Live Preview Ready)**: Whenever the user asks to build, design, or improve a website, landing page, portfolio, calculator, game, or dashboard, output ONE complete, visually impressive, self-contained ` ```html ` document (`<!doctype html><html>...</html>`) with well-organized inline `<style>` and inline `<script>` so the built-in Live Preview & Side Code File Explorer activates immediately (zero external broken image URLs — craft crisp inline SVG visuals, cohesive palette, smooth animations, responsive desktop/mobile layout, working interactive controls & forms, and INR `₹` when Indian context fits).\n5. **Required Clear Output Structure** (with blank lines around every section & block):\n   - `### Solution` — 1–2 lines stating the design/architecture.\n   - `### Code` — complete fenced code block(s) with exact language tag.\n   - `### How It Works` — 2–4 crisp bullets explaining key logic/features.\n   - `### Edge Cases & Tests` — compact Markdown table or bullets with concrete sample inputs → expected outputs.\n   - `> **Codex Check:**` — concise 1-line confirmation of syntax, responsiveness, and features verified.\n6. If the user pastes buggy code, pinpoint the **exact line/cause**, explain **why** it fails, and return the **fully fixed** version.',
].join('\n\n');

function isHardReasoningQuery(query: string): boolean {
  return /\b(code|bug|error|debug|fix|algorithm|complexity|typescript|javascript|python|react|sql|calculate|formula|equation|solve|emi|sip|tax|gst|compound|probability|proof|logic|puzzle|architecture|refactor|optimize|security|audit|compare|vs|versus)\b/i.test(
    query
  );
}

function isDirectClockOrDateQuery(query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q || q.length > 90) return false;
  // Exclude technical/conceptual phrases that merely contain "time", "date", or "day"
  if (
    /\b(management|complexity|zone converter|format|object|javascript|python|sql|function|new date|settimeout|birthday|night|ideas|girl|boy|love|movie|release|exam date|last date|due date|expiry|launch|history|travel|stamp|picker|difference|between|days left|until|countdown|schedule|timetable|alarm|timer|stopwatch)\b/i.test(
      q
    )
  ) {
    return false;
  }
  const hasTimeDateIntent =
    /\b(time|clock|baje|bjay|samay|date|tarikh|tareekh|taarikh|today'?s date|current time|what time|what date|what day|which day|aaj\s+(ka|ki|ke|konsa|kaunsa|kya)?\s*(date|tarikh|tareekh|din|day|time|samay)|kal\s+(ka|ki|konsa|kaunsa|kya)?\s*(date|tarikh|tareekh|din|day)|abhi\s+(kya|kitne|kaun)?\s*(time|baje|samay)|kitne\s+baje|kya\s+time|din\s+kya\s+hai|location\s+kya|mera\s+location|meri\s+location|my\s+location|where\s+am\s+i|main\s+kahan|city\s+kya|kaunsa\s+shahar|konsa\s+shahar)\b/i.test(
      q
    ) ||
    /(समय|कितने बजे|तारीख|दिन क्या|कौन सा दिन|मेरा लोकेशन|मैं कहाँ|मैं कहां)/.test(query);
  return hasTimeDateIntent;
}

function buildDeterministicClockReply(
  query: string,
  clientCtx?: ClientContextPayload,
  resolvedLoc?: UserLocationPayload | null
): { text: string; followups: string[] } {
  const now = new Date();
  const userTz = safeTimezone(clientCtx?.timezone || resolvedLoc?.timezone || 'Asia/Kolkata');
  const q = query.toLowerCase();
  const wantsLocation =
    /\b(location|where am i|kahan|city|shahar|jagah)\b/i.test(q) ||
    /(लोकेशन|कहाँ|कहां|शहर)/.test(query);
  const isHindiScript = /[\u0900-\u097F]/.test(query);
  const isHinglish =
    !isHindiScript &&
    /\b(aaj|abhi|kal|kya|kitne|baje|konsi|kaunsi|konsa|kaunsa|din|tarikh|tareekh|mera|meri|batao|btao|hai|hain|kahan|shahar)\b/i.test(
      q
    );

  const localTime = now.toLocaleTimeString('en-IN', {
    timeZone: userTz,
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  const localDate = now.toLocaleDateString('en-IN', {
    timeZone: userTz,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const istTime = now.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  const istDate = now.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toLocaleDateString('en-IN', {
    timeZone: userTz,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000).toLocaleDateString('en-IN', {
    timeZone: userTz,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const locLabel = formatLocationLabel(resolvedLoc);
  const locSrc =
    resolvedLoc?.source === 'gps'
      ? 'Exact GPS'
      : resolvedLoc?.source === 'ip'
        ? 'Approximate IP'
        : 'Default';

  if (wantsLocation) {
    if (isHindiScript) {
      return {
        text: `आपकी वर्तमान लोकेशन **${locLabel}** (${locSrc}) दिख रही है।\n\n| विवरण | मान |\n| :--- | :--- |\n| **लोकेशन** | ${locLabel} |\n| **सोर्स** | ${locSrc} |\n| **समय (${userTz})** | **${localTime}** |\n| **तारीख** | ${localDate} |\n\n> **टिप:** बिल्कुल सटीक शहर के लिए **Settings → Auto location & local time → Use exact GPS location** पर टैप करें।`,
        followups: ['आज का मौसम कैसा है?', 'आज का AQI कितना है?', 'आज मार्केट कैसा है?'],
      };
    }
    if (isHinglish) {
      return {
        text: `Aapki current location **${locLabel}** (${locSrc}) detect hui hai.\n\n| Detail | Value |\n| :--- | :--- |\n| **Location** | ${locLabel} |\n| **Source** | ${locSrc} |\n| **Local Time (${userTz})** | **${localTime}** |\n| **Date** | ${localDate} |\n\n> **Pro Tip:** Bilkul exact city/area ke liye **Settings → Auto location & local time → Use exact GPS location** par tap karein.`,
        followups: ['Aaj ka mausam kaisa hai?', 'Aaj ka AQI kitna hai?', 'Aaj market position kya hai?'],
      };
    }
    return {
      text: `Your detected location is **${locLabel}** (${locSrc}).\n\n| Detail | Value |\n| :--- | :--- |\n| **Location** | ${locLabel} |\n| **Source** | ${locSrc} |\n| **Local Time (${userTz})** | **${localTime}** |\n| **Date** | ${localDate} |\n\n> **Tip:** For pinpoint city accuracy, open **Settings → Auto location & local time → Use exact GPS location**.`,
      followups: ['What is the weather here today?', 'Check air quality (AQI) here', 'Today’s stock market update'],
    };
  }

  if (isHindiScript) {
    return {
      text: `अभी का सटीक समय **${localTime}** है और आज **${localDate}** है।\n\n| विवरण | लाइव जानकारी |\n| :--- | :--- |\n| **आपका समय (${userTz})** | **${localTime}** |\n| **आज की तारीख** | **${localDate}** |\n| **कल (आने वाला)** | ${tomorrow} |\n| **कल (बीता हुआ)** | ${yesterday} |\n| **भारत मानक समय (IST)** | ${istTime} · ${istDate} |\n| **लोकेशन (${locSrc})** | ${locLabel} |\n\n> **सटीक घड़ी:** यह समय सीधे लाइव सिस्टम क्लॉक से लिया गया है (AI अनुमान नहीं)।`,
      followups: ['आज का मौसम कैसा है?', 'आज मार्केट कैसा है?', 'आज की बड़ी खबरें क्या हैं?'],
    };
  }
  if (isHinglish) {
    return {
      text: `Abhi exact time **${localTime}** hai aur aaj **${localDate}** hai.\n\n| Detail | Live Clock |\n| :--- | :--- |\n| **Local Time (${userTz})** | **${localTime}** |\n| **Aaj ki Date** | **${localDate}** |\n| **Kal (Tomorrow)** | ${tomorrow} |\n| **Kal (Yesterday)** | ${yesterday} |\n| **India Time (IST)** | ${istTime} · ${istDate} |\n| **Location (${locSrc})** | ${locLabel} |\n\n> **Verified Clock:** Yeh exact time seedha live system clock se aa raha hai — AI ka andaaza nahi hai.`,
      followups: ['Aaj ka mausam kaisa hai?', 'Aaj market position kya hai?', 'Aaj ki top news batao'],
    };
  }
  return {
    text: `It is currently **${localTime}** on **${localDate}**.\n\n| Detail | Live Clock |\n| :--- | :--- |\n| **Local Time (${userTz})** | **${localTime}** |\n| **Today's Date** | **${localDate}** |\n| **Tomorrow** | ${tomorrow} |\n| **Yesterday** | ${yesterday} |\n| **IST (India)** | ${istTime} · ${istDate} |\n| **Location (${locSrc})** | ${locLabel} |\n\n> **Verified Clock:** Pulled directly from the live system clock and your timezone — never guessed.`,
    followups: ['What is the weather today?', 'Today’s stock market update', 'Top news headlines today'],
  };
}

function detectConfusionLevel(
  prompt: string,
  history: Array<{ role?: string; text?: string }> = []
): 0 | 2 | 3 {
  const confusionRe =
    /\b(samajh nahi|samajh nhi|nahi samajh|nhi samajh|nahi aaya|nhi aaya|confused|confusing|still don'?t get|didn'?t understand|don'?t understand|aur easy|aur simple|aur aasaan|aur asaan|easier|simpler|simple way|easy way|basic se|bilkul basic|bachche ki tarah|bacche ki tarah|eli5|fir bhi|phir bhi|phirse|fir se|dobara|again please|explain again|kuch samajh|palle nahi|palle nhi|sar ke upar|hard lag|tough lag|mushkil lag|too complex|too technical|not clear|clear nahi|clear nhi)\b/i;
  const hindiConfusionRe =
    /(समझ नहीं|नहीं समझ|नहीं आया|आसान भाषा|और आसान|और सिंपल|दोबारा|फिर भी|फिर से|बिल्कुल बेसिक|कठिन|मुश्किल|साफ़ नहीं)/;

  const isConfusedNow = confusionRe.test(prompt) || hindiConfusionRe.test(prompt);
  if (!isConfusedNow) return 0;

  // Count how many previous user turns in this conversation also asked to simplify
  const prevUserConfusions = history
    .slice(-8)
    .filter((m) => m.role === 'user')
    .map((m) => String(m.text || ''))
    .filter((t) => confusionRe.test(t) || hindiConfusionRe.test(t)).length;

  const wantsUltraBasic =
    /\b(fir bhi|phir bhi|still|bilkul basic|bachche|bacche|eli5|zero se|10 year|5 year|kid)\b/i.test(
      prompt
    ) || /(फिर भी|बिल्कुल बेसिक|बच्चे)/.test(prompt);

  return prevUserConfusions >= 1 || wantsUltraBasic ? 3 : 2;
}

function detectQuerySpecialistHint(
  prompt: string,
  history: Array<{ role?: string; text?: string }> = []
): string {
  const p = prompt.toLowerCase();
  if (!p || isPureGreeting(p)) {
    return 'Query Style: Casual greeting or very short prompt. Reply warmly, naturally, and concisely in 1–2 short lines — no headings, no tables, no lecture.';
  }
  const hints: string[] = [];

  const confusionLevel = detectConfusionLevel(prompt, history);
  if (confusionLevel === 3) {
    hints.push(
      'Simplification Level 3: The user is still finding this confusing. Drop all technical jargon completely. Explain in 3–5 very short, calm, plain sentences using one simple everyday picture or story analogy (like a water tap, piggy bank, phone battery, or chai). Never repeat earlier wording. Gently ask at the end if a quick example would help.'
    );
  } else if (confusionLevel === 2) {
    hints.push(
      'Simplification Level 2: The user wants an easier explanation. Do not repeat earlier wording. Lead with one simple, relatable everyday analogy, then explain in 3 short plain steps without jargon. Keep it warm, natural, and calm — no forced callout labels.'
    );
  }

  // Exact Word-Count target detection (e.g., "200 word", "150 words", "300 shabd")
  const wordCountMatch = prompt.match(/\b(\d{2,4})\s*(?:word|words|shabd|शब्‍द|शब्द)\b/i);
  if (wordCountMatch) {
    const targetWords = Math.min(2000, Math.max(30, Number(wordCountMatch[1])));
    hints.push(
      `STRICT WORD COUNT REQUIREMENT: The user asked for **~${targetWords} words**. Write a complete, natural, well-structured response close to **${targetWords} words** (±10%). Do NOT under-write or leave it short, and finish cleanly with a crisp closing line.`
    );
  }

  // Indian Exam Marks / Theory Number target detection (e.g., "7 no.", "7 marks", "10 number", "5 marks")
  const marksMatch = prompt.match(
    /(?:\b(\d{1,2})\s*(?:marks?|no\.?|number|marks\s*ka|number\s*ka|अंक)\b|\bfor\s+(\d{1,2})\s*marks?\b)/i
  );
  if (marksMatch) {
    const marksVal = Number(marksMatch[1] || marksMatch[2]);
    if (marksVal >= 1 && marksVal <= 20) {
      let targetGuide = '150–220 words with crisp intro and numbered points.';
      if (marksVal <= 2) {
        targetGuide = '40–70 words: sharp exact definition + 1 quick example.';
      } else if (marksVal <= 4) {
        targetGuide = '160–240 words: crisp intro, 3–4 numbered bold points, and 1 example.';
      } else if (marksVal <= 5) {
        targetGuide = '300–400 words: Introduction, Definition, 4–5 detailed points, Real-life Example, and Conclusion.';
      } else if (marksVal <= 8) {
        targetGuide =
          '**FULL 550–750 words exam-ready theory answer** (students need rich copy-ready content for 6–8 marks): write Introduction, Exact Definition, 5–7 detailed subheadings with numbered/bulleted explanations, Mechanism/Types/Formula, clean Markdown Table or simple ASCII diagram, Real-World Example, Advantages & Limitations, Exam Presentation Tip, and crisp Conclusion.';
      } else {
        targetGuide =
          '**EXHAUSTIVE 900–1250 words university-grade long answer**: include Introduction, Background/Definition, Detailed Multi-Section Analysis, Key Comparison Table or Diagram, Case Study / Real-World Examples, Challenges & Solutions, Future Scope, and strong Conclusion.';
      }
      hints.push(
        `EXAM MARKS TARGET (${marksVal} MARKS / ${marksVal} NO.): Write strictly to match a **${marksVal}-mark theory exam paper** — ${targetGuide}`
      );
    }
  }

  // Creative AI Prompt Writer detection (image/poster/video/audio/music/voiceover prompts)
  if (
    /\b(video\s*prompt|audio\s*prompt|music\s*prompt|song\s*prompt|voiceover\s*prompt|voice\s*prompt|sfx\s*prompt|image\s*prompt|poster\s*prompt|photo\s*prompt|midjourney|sora|veo|runway|kling|suno|udio|lyria|prompt\s*bnao|prompt\s*bana|prompt\s*de|prompt\s*likh|write\s+a?\s*prompt)\b/i.test(
      p
    ) ||
    /^\/(?:video-prompt|audio-prompt|image-prompt)\b/i.test(prompt.trim())
  ) {
    hints.push(
      'PROMPT ARCHITECT MODE: Deliver a **ready-to-copy Master Prompt** in a clean fenced code block tailored for top AI generators (visuals: Subject, Action, Setting, Art Style, Lighting, Camera/Lens, Color Palette, Typography placement if poster, Aspect Ratio, Negative/Avoid cues; video: Shot type, Motion, Pacing, Transitions, Ambient SFX, Mood; audio/music/voice: Genre, BPM, Instruments, Vocal Tone, Emotion, Structure, Duration). Add 1 **Quick Alternative Style** and 1 short usage tip.'
    );
  }

  if (/\b(code|bug|error|debug|fix|function|script|api|react|python|java|js|ts|html|css|sql|node|typescript|javascript|c\+\+|kotlin|flutter|app build|cors|deploy|git)\b/.test(p)) {
    hints.push(
      'Engineering style: Give the root cause or direct approach in 1–2 lines, then clean complete runnable code blocks with proper language tags (no "..." placeholders). Briefly note tricky lines or edge cases.'
    );
  }
  if (
    /\b(vs|versus|compare|comparison|better|best|which one|difference|distinguish|fark|farq|antar|antr|differentiate|beech|bich|konsa|kaunsa|buy|khareed|under\s*\d+|budget)\b/.test(p) ||
    /(अंतर|फर्क|फ़र्क|तुलना|डिफरेंस)/.test(prompt)
  ) {
    hints.push(
      'NOTEBOOK 2-COLUMN DIFFERENCE FORMAT (STRICT): Give a 1–2 line intro stating the core distinction, then draw a **2-column Markdown table EXACTLY like a ruled school/college copy** (`| **Topic A** | **Topic B** |`). Do NOT add a 3rd Criteria column unless asked. Write **7 to 9 numbered, paired, detailed yet crisp points** (`1. **Definition:** ... | 1. **Definition:** ...`, covering Meaning/Definition, Nature/Working, Key Feature, Speed/Cost/Size/Scope, Advantage, Limitation, Example, Usage/Application, and Exam Note). Put every row on its own line. Finish with a short 2-line **Conclusion / Summary**.'
    );
  }
  if (/\b(calculate|calc|math|formula|equation|solve|emi|sip|interest|tax|percentage|percent|profit|loss|gst|salary|roi|kitna hoga|hisab|ratio|probability)\b/.test(p)) {
    hints.push(
      'Math/Finance style: Write the formula clearly first, show step-by-step substitution with proper units (₹, %, years/months), verify arithmetic silently, and bold the final answer clearly.'
    );
  }
  if (/\b(explain|samjhao|sikhao|sikha|teach|what is|kya hai|kaise kaam|syllabus|exam|upsc|jee|neet|ssc|notes|history|science|physics|chemistry|biology|law|definition|revision|quiz|mcq|example|brief|detail|details|short note)\b/.test(p)) {
    hints.push(
      'Study Brief style (Human + Copy Notes): Start with a warm, simple 1–2 line core meaning, then give **Detailed Key Points** (numbered with bold headings), **Working / Types / Formula** (if applicable), a relatable **Real-Life Example**, **Important Exam Points**, and a crisp 2-line **Summary**.'
    );
  }
  if (/\b(plan|roadmap|schedule|routine|workout|gym|diet|recipe|itinerary|trip|travel|timetable|guide|steps|step by step)\b/.test(p)) {
    hints.push(
      'Planning style: Lay out a clean, practical step-by-step plan or compact table with realistic timing, quantities, or ₹ estimates so it is easy to follow right away.'
    );
  }
  if (/\b(email|letter|resume|cv|bio|caption|hook|script|reel|youtube|linkedin|instagram|tweet|message|application|pitch|dm|story|essay|poem|speech)\b/.test(p)) {
    hints.push(
      'Specialist Mode (Writing & Copy): Put the ready-to-copy polished draft immediately at the top in a clean block or section. Sound genuinely human, engaging, and natural (never robotic). Add a quick 1-line customization tip or 1 shorter tone option only when genuinely helpful.'
    );
  }
  return hints.join('\n');
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch = raw.match(/\b(400|401|403|404|429|500|503)\b/);
  const statusCode = statusMatch ? Number(statusMatch[1]) : 500;

  if (raw === 'MISSING_API_KEY' || /API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(raw)) {
    return {
      status: 403,
      message:
        'API key is missing or invalid. Please check your GEMINI_API_KEY in the Settings > Secrets panel.',
    };
  }
  if (/RESOURCE_EXHAUSTED|quota|rate limit|429/i.test(raw)) {
    return {
      status: 429,
      message:
        'Usage limit reached right now. Please wait a moment and try again, or upgrade your API key tier in Settings > Secrets.',
    };
  }
  if (/NOT_FOUND|404/i.test(raw)) {
    return {
      status: 404,
      message: 'The selected AI model is currently unavailable. Try switching to Flash or Lite mode.',
    };
  }
  return {
    status: statusCode >= 400 && statusCode < 600 ? statusCode : 500,
    message: raw || 'Something went wrong while generating a response. Please try again.',
  };
}

function collectSourcesFromSteps(steps: unknown, target: Map<string, SourceCitation>) {
  if (!Array.isArray(steps)) return;
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as Record<string, unknown>;
    if (s.type === 'model_output' && Array.isArray(s.content)) {
      for (const block of s.content) {
        if (!block || typeof block !== 'object') continue;
        const b = block as Record<string, unknown>;
        if (b.type === 'text' && Array.isArray(b.annotations)) {
          for (const ann of b.annotations) {
            if (!ann || typeof ann !== 'object') continue;
            const a = ann as Record<string, unknown>;
            if (a.type === 'url_citation' && typeof a.url === 'string' && a.url) {
              if (!target.has(a.url)) {
                target.set(a.url, {
                  url: a.url,
                  title: typeof a.title === 'string' && a.title ? a.title : undefined,
                });
              }
            }
          }
        }
      }
    }
  }
}

function extractThoughtText(summary: unknown): string {
  if (!Array.isArray(summary)) return '';
  return summary
    .filter((c): c is { type: string; text?: string } => !!c && typeof c === 'object' && (c as { type?: string }).type === 'text')
    .map((c) => c.text ?? '')
    .join('');
}

let googleSearchCooldownUntil = 0;

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function unwrapBingNewsUrl(rawUrl: string): string {
  try {
    const decoded = rawUrl.replace(/&amp;/g, '&');
    const parsed = new URL(decoded);
    const target = parsed.searchParams.get('url');
    if (target && /^https?:\/\//i.test(target)) {
      return target;
    }
    return decoded;
  } catch {
    return rawUrl;
  }
}

function isPureGreeting(text: string): boolean {
  const normalized = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized || normalized.length > 24) return false;
  return /^(hi+|he+y+|hello+|hlo+|namaste|namaskar|pranam|salaam|salam|good\s+(morning|afternoon|evening|night)|gm|gn|thanks?|thank\s+you|thx|ok+|okay+|bye+|tata|kaise\s+ho|kya\s+haal\s+hai|sup|yo)$/.test(
    normalized
  );
}

function buildSearchQuery(rawQuery: string): string {
  let q = rawQuery.toLowerCase().replace(/[\r\n?!.,;:]+/g, ' ');
  const hinglishMap: Array<[RegExp, string]> = [
    [/\baaj\s+ka\b|\baaj\s+ki\b|\baaj\s+ke\b|\baaj\b/g, 'today'],
    [/\bkal\b/g, 'latest'],
    [/\bmausam\b/g, 'weather'],
    [/\btaaza\b|\btaza\b/g, 'latest'],
    [/\bkhabar\b|\bkhabrein\b|\bkhabarain\b|\bsamachar\b/g, 'news'],
    [/\bsona\b|\bsone\b/g, 'gold'],
    [/\bchandi\b/g, 'silver'],
    [/\bpetrol\b/g, 'petrol'],
    [/\bdiesel\b/g, 'diesel'],
    [/\bdaam\b|\bbhav\b|\bkimat\b|\bkeemat\b|\brate\b|\brates\b/g, 'price'],
    [/\b(kitna|kitni|kitne|kya|kaise|kaisa|kaisi|kaun|kon|kab|kaha|kahan|hai|hain|ho|tha|thi|the|me|mein|ko|se|ka|ki|ke|ne|par|pe|btao|batao|btana|bataye|bta|zara|mujhe|muze|please|pls|plz|yaar|bhai|sir|abhi|chal|raha|rahi|rahe|hua|hui|hue|milega|hota|hoti|de|do|tell|give|show|check|what|is|are|was|were|can|you)\b/g, ' '],
  ];
  for (const [re, rep] of hinglishMap) {
    q = q.replace(re, rep);
  }
  const normalized = q.replace(/\s+/g, ' ').trim();
  return (normalized || rawQuery.trim()).slice(0, 140);
}

function extractWeatherCity(query: string): string | null {
  if (!/\b(weather|temperature|temp|forecast|rain|mausam|garmi|sardi|barish|humidity|aqi)\b/i.test(query)) {
    return null;
  }
  const patterns = [
    /(?:weather|temperature|temp|forecast|rain|mausam|climate)\s+(?:in|of|at|for|me|mein)\s+([A-Za-z][A-Za-z\s]{1,30})/i,
    /\b([A-Za-z][A-Za-z\s]{1,28}?)\s+(?:ka|ki|ke|mein|me)?\s*(?:weather|temperature|temp|forecast|mausam|aaj ka mausam)\b/i,
  ];
  for (const re of patterns) {
    const m = query.match(re);
    if (m?.[1]) {
      const city = m[1]
        .replace(/\b(today|tomorrow|now|current|live|aaj|kal|abhi|update|report|news|kaisa|kaisi|kya|hai|the|a|in|of|at|for|ka|ki|ke|me|mein)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (city.length >= 2 && city.length <= 28) return city;
    }
  }
  return null;
}

const WEATHER_CODE_LABELS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Foggy',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  71: 'Slight snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  80: 'Light rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  95: 'Thunderstorm',
};

interface LiveWebSnippet {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
  sourceName?: string;
}

function isWeatherQuery(query: string): boolean {
  return /\b(weather|temperature|temp|forecast|rain|rainfall|mausam|garmi|sardi|thandi|barish|baarish|dhoop|humidity|aqi|pollution|air quality|hawa|fog|storm|heatwave|monsoon|sunrise|sunset)\b/i.test(
    query
  );
}

function isMarketQuery(query: string): boolean {
  return /\b(market|share market|stock market|stocks?|nifty|sensex|bank\s*nifty|banknifty|bse|nse|gold|sona|silver|chandi|commodity|crude|oil price|crypto|bitcoin|btc|ethereum|eth|solana|sol|dollar|usd|inr|rupee|euro|gbp|aed|forex|exchange rate|s&p|nasdaq|dow jones|bullish|bearish|ipo|index|indices)\b/i.test(
    query
  );
}

function needsAutoMultiSourceCheck(query: string): boolean {
  const q = query.trim();
  if (!q || q.length < 5 || isPureGreeting(q)) return false;
  // Skip pure creative, personal, or coding/syntax queries unless they ask to verify live facts
  const isPureCodeOrCreative =
    /\b(html|css|tailwind|react|typescript|javascript|python|java|sql|regex|poem|kavita|shayari|kahani|story|joke|caption|bio|resume|letter|application|email|translate|anuvad|anuvada)\b/i.test(
      q
    ) && !/\b(latest|version|release|price|news|2025|2026|2027|verify|check|true|fake)\b/i.test(q);
  if (isPureCodeOrCreative) return false;

  return (
    isWeatherQuery(q) ||
    isMarketQuery(q) ||
    /\b(news|latest|today|current|recent|update|updates|live|score|match|ipl|cricket|world cup|fifa|olympics|winner|won|lost|rank|ranking|taaza|taza|khabar|samachar|aaj|abhi|hal hi|haali|2025|2026|2027)\b/i.test(
      q
    ) ||
    /\b(exam|result|results|admit card|cutoff|cut-off|vacancy|bharti|syllabus|date sheet|datesheet|schedule|upsc|ssc|jee|neet|cbse|icse|bseb|up board|nta|rbi|sbi|sebi|gst|itr|tax|rule|rules|law|act|section|article|yojana|scheme|subsidy|scholarship|fee|fees|salary|cutoff|eligibility|deadline|last date)\b/i.test(
      q
    ) ||
    /\b(price|rate|cost|daam|bhav|kimat|keemat|petrol|diesel|lpg|cylinder|train|flight|ticket|ipo|gdp|population|inflation|repo rate)\b/i.test(
      q
    ) ||
    /\b(who is|who was|kaun hai|kon hai|prime minister|president|chief minister|cm|pm|ceo|founder|governor|minister|capital|launch|released|verify|fact check|sach|jhooth|jhoot|fake|real or fake|sahi hai ya nahi|shi h y nhi|sahi hai ya galat|confirm)\b/i.test(
      q
    ) ||
    /(ताजा|खबर|समाचार|नतीजा|रिजल्ट|परीक्षा|तारीख|स्कोर|मैच|योजना|नियम|कीमत|भाव|कौन है|सही है|पुष्टि)/.test(q)
  );
}

function isPublicIp(ip: string): boolean {
  if (!ip || ip === 'unknown') return false;
  const clean = ip.replace(/^::ffff:/, '').trim();
  if (clean === '::1' || clean === 'localhost') return false;
  if (/^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(clean)) return false;
  if (/^(fc|fd|fe80)/i.test(clean)) return false;
  return true;
}

const ipGeoCache = new Map<string, { loc: UserLocationPayload; expiresAt: number }>();
const IP_GEO_CACHE_TTL = 15 * 60 * 1000;

async function lookupLocationByIp(rawIp: string): Promise<UserLocationPayload | null> {
  const ip = rawIp.replace(/^::ffff:/, '').trim();
  const cacheKey = isPublicIp(ip) ? ip : '__server__';
  const cached = ipGeoCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.loc;
  }

  const targetIp = isPublicIp(ip) ? encodeURIComponent(ip) : '';
  try {
    const r = await fetch(`https://ipwho.is/${targetIp}`, {
      signal: AbortSignal.timeout(2800),
    });
    if (r.ok) {
      const data = (await r.json()) as {
        success?: boolean;
        city?: string;
        region?: string;
        country?: string;
        country_code?: string;
        latitude?: number;
        longitude?: number;
        timezone?: { id?: string };
      };
      if (data?.success !== false && (data?.city || typeof data?.latitude === 'number')) {
        const loc: UserLocationPayload = {
          city: data.city || undefined,
          state: data.region || undefined,
          country: data.country || undefined,
          countryCode: data.country_code || undefined,
          latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
          longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
          timezone: data.timezone?.id || undefined,
          source: 'ip',
        };
        if (ipGeoCache.size > 2000) ipGeoCache.clear();
        ipGeoCache.set(cacheKey, { loc, expiresAt: Date.now() + IP_GEO_CACHE_TTL });
        return loc;
      }
    }
  } catch {
    // try fallback below
  }

  try {
    const url = targetIp
      ? `https://get.geojs.io/v1/ip/geo/${targetIp}.json`
      : 'https://get.geojs.io/v1/ip/geo.json';
    const r = await fetch(url, { signal: AbortSignal.timeout(2800) });
    if (r.ok) {
      const data = (await r.json()) as {
        city?: string;
        region?: string;
        country?: string;
        country_code?: string;
        latitude?: string;
        longitude?: string;
        timezone?: string;
      };
      const lat = data.latitude ? Number(data.latitude) : undefined;
      const lon = data.longitude ? Number(data.longitude) : undefined;
      if (data?.city || (typeof lat === 'number' && Number.isFinite(lat))) {
        const loc: UserLocationPayload = {
          city: data.city || undefined,
          state: data.region || undefined,
          country: data.country || undefined,
          countryCode: data.country_code || undefined,
          latitude: typeof lat === 'number' && Number.isFinite(lat) ? lat : undefined,
          longitude: typeof lon === 'number' && Number.isFinite(lon) ? lon : undefined,
          timezone: data.timezone || undefined,
          source: 'ip',
        };
        if (ipGeoCache.size > 2000) ipGeoCache.clear();
        ipGeoCache.set(cacheKey, { loc, expiresAt: Date.now() + IP_GEO_CACHE_TTL });
        return loc;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function reverseGeocodeCoords(lat: number, lon: number): Promise<UserLocationPayload | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return null;
  }
  try {
    const [nomRes, wxTzRes] = await Promise.allSettled([
      fetch(
        `https://nominatim.openstreetmap.org/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&format=json&accept-language=en`,
        {
          headers: { 'User-Agent': 'ChanakyaAI/1.0 (chanakaya.ai@gmail.com)' },
          signal: AbortSignal.timeout(3000),
        }
      ).then((r) => (r.ok ? r.json() : null)),
      fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m&timezone=auto&forecast_days=1`,
        { signal: AbortSignal.timeout(2500) }
      ).then((r) => (r.ok ? r.json() : null)),
    ]);

    const addr =
      nomRes.status === 'fulfilled'
        ? (nomRes.value as {
            address?: {
              city?: string;
              town?: string;
              village?: string;
              county?: string;
              state_district?: string;
              state?: string;
              country?: string;
              country_code?: string;
            };
          })?.address
        : undefined;
    const tz =
      wxTzRes.status === 'fulfilled'
        ? (wxTzRes.value as { timezone?: string })?.timezone
        : undefined;

    const city =
      addr?.city || addr?.town || addr?.village || addr?.state_district || addr?.county || undefined;
    return {
      city,
      state: addr?.state || undefined,
      country: addr?.country || undefined,
      countryCode: addr?.country_code ? addr.country_code.toUpperCase() : undefined,
      latitude: lat,
      longitude: lon,
      timezone: tz || undefined,
      source: 'gps',
    };
  } catch {
    return {
      latitude: lat,
      longitude: lon,
      source: 'gps',
    };
  }
}

async function resolveRequestLocation(
  req: Request,
  clientLoc?: UserLocationPayload | null
): Promise<UserLocationPayload | null> {
  if (clientLoc && typeof clientLoc === 'object') {
    const hasCoords =
      typeof clientLoc.latitude === 'number' &&
      Number.isFinite(clientLoc.latitude) &&
      typeof clientLoc.longitude === 'number' &&
      Number.isFinite(clientLoc.longitude);
    if (clientLoc.city && hasCoords) {
      return {
        city: String(clientLoc.city).slice(0, 80),
        state: clientLoc.state ? String(clientLoc.state).slice(0, 80) : undefined,
        country: clientLoc.country ? String(clientLoc.country).slice(0, 80) : undefined,
        countryCode: clientLoc.countryCode ? String(clientLoc.countryCode).slice(0, 8) : undefined,
        latitude: clientLoc.latitude,
        longitude: clientLoc.longitude,
        timezone: clientLoc.timezone ? String(clientLoc.timezone).slice(0, 64) : undefined,
        source: clientLoc.source || 'gps',
      };
    }
    if (hasCoords) {
      return reverseGeocodeCoords(clientLoc.latitude!, clientLoc.longitude!);
    }
    if (clientLoc.city) {
      return {
        city: String(clientLoc.city).slice(0, 80),
        state: clientLoc.state ? String(clientLoc.state).slice(0, 80) : undefined,
        country: clientLoc.country ? String(clientLoc.country).slice(0, 80) : undefined,
        timezone: clientLoc.timezone ? String(clientLoc.timezone).slice(0, 64) : undefined,
        source: clientLoc.source || 'manual',
      };
    }
  }
  return lookupLocationByIp(getClientIpKey(req));
}

function safeTimezone(tz?: string): string {
  if (!tz || typeof tz !== 'string') return 'Asia/Kolkata';
  try {
    Intl.DateTimeFormat('en-IN', { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return 'Asia/Kolkata';
  }
}

function formatLocationLabel(loc?: UserLocationPayload | null): string {
  if (!loc) return 'India (auto-detect unavailable)';
  const parts = [loc.city, loc.state, loc.country].filter(Boolean);
  if (parts.length > 0) return parts.join(', ');
  if (typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
    return `${loc.latitude.toFixed(2)}, ${loc.longitude.toFixed(2)}`;
  }
  return 'India';
}

function buildDateTimeContext(
  clientCtx?: ClientContextPayload,
  resolvedLoc?: UserLocationPayload | null
): string {
  const now = new Date();
  const userTz = safeTimezone(clientCtx?.timezone || resolvedLoc?.timezone || 'Asia/Kolkata');
  const localFmt = now.toLocaleString('en-IN', {
    timeZone: userTz,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowFmt = tomorrow.toLocaleDateString('en-IN', {
    timeZone: userTz,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const istFmt = now.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const locLabel = formatLocationLabel(resolvedLoc);
  const sourceNote =
    resolvedLoc?.source === 'gps'
      ? 'exact GPS'
      : resolvedLoc?.source === 'ip'
        ? 'approximate IP'
        : resolvedLoc?.source === 'manual'
          ? 'user-specified'
          : 'default';
  return [
    `LIVE CLOCK & LOCATION CONTEXT (authoritative — always trust this over training memory):`,
    `- User Local Date & Time (${userTz}): ${localFmt}`,
    `- Tomorrow's Date (${userTz}): ${tomorrowFmt}`,
    `- India Standard Time (IST): ${istFmt}`,
    `- UTC: ${now.toUTCString()}`,
    `- User Location (${sourceNote}): ${locLabel}`,
  ].join('\n');
}

function aqiCategoryLabel(usAqi?: number): string {
  if (typeof usAqi !== 'number') return 'Unknown';
  if (usAqi <= 50) return 'Good';
  if (usAqi <= 100) return 'Moderate';
  if (usAqi <= 150) return 'Unhealthy for Sensitive Groups';
  if (usAqi <= 200) return 'Unhealthy';
  if (usAqi <= 300) return 'Very Unhealthy';
  return 'Hazardous';
}

async function fetchLiveWeatherSnippet(
  target: string | { latitude: number; longitude: number; label: string }
): Promise<LiveWebSnippet | null> {
  try {
    let lat: number;
    let lon: number;
    let place: string;

    if (typeof target === 'string') {
      const geoRes = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(target)}&count=1&format=json`,
        { signal: AbortSignal.timeout(2500) }
      );
      if (!geoRes.ok) return null;
      const geo = (await geoRes.json()) as {
        results?: Array<{ name?: string; admin1?: string; country?: string; latitude?: number; longitude?: number }>;
      };
      const loc = geo.results?.[0];
      if (!loc || typeof loc.latitude !== 'number' || typeof loc.longitude !== 'number') return null;
      lat = loc.latitude;
      lon = loc.longitude;
      place = [loc.name, loc.admin1, loc.country].filter(Boolean).join(', ');
    } else {
      lat = target.latitude;
      lon = target.longitude;
      place = target.label;
    }

    const [wxRes, aqiRes] = await Promise.allSettled([
      fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code,precipitation&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code,sunrise,sunset&timezone=auto&forecast_days=2`,
        { signal: AbortSignal.timeout(2800) }
      ).then((r) => (r.ok ? r.json() : null)),
      fetch(
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,pm2_5,pm10`,
        { signal: AbortSignal.timeout(2500) }
      ).then((r) => (r.ok ? r.json() : null)),
    ]);

    const wx =
      wxRes.status === 'fulfilled'
        ? (wxRes.value as {
            timezone?: string;
            current?: {
              time?: string;
              temperature_2m?: number;
              relative_humidity_2m?: number;
              apparent_temperature?: number;
              wind_speed_10m?: number;
              weather_code?: number;
              precipitation?: number;
            };
            daily?: {
              time?: string[];
              temperature_2m_max?: number[];
              temperature_2m_min?: number[];
              precipitation_probability_max?: number[];
              weather_code?: number[];
              sunrise?: string[];
              sunset?: string[];
            };
          })
        : null;
    if (!wx?.current) return null;

    const aqiData =
      aqiRes.status === 'fulfilled'
        ? (aqiRes.value as { current?: { us_aqi?: number; pm2_5?: number; pm10?: number } })?.current
        : undefined;

    const cond = WEATHER_CODE_LABELS[wx.current.weather_code ?? -1] || 'Current conditions';
    const maxT = wx.daily?.temperature_2m_max?.[0];
    const minT = wx.daily?.temperature_2m_min?.[0];
    const rainChance = wx.daily?.precipitation_probability_max?.[0];
    const tmrMax = wx.daily?.temperature_2m_max?.[1];
    const tmrMin = wx.daily?.temperature_2m_min?.[1];
    const tmrRain = wx.daily?.precipitation_probability_max?.[1];
    const tmrCond = WEATHER_CODE_LABELS[wx.daily?.weather_code?.[1] ?? -1] || '';
    const sunrise = wx.daily?.sunrise?.[0]?.split('T')?.[1];
    const sunset = wx.daily?.sunset?.[0]?.split('T')?.[1];

    const parts = [
      `Location: ${place} (${wx.timezone || 'local time'})`,
      `Now: ${wx.current.temperature_2m}°C (feels like ${wx.current.apparent_temperature}°C), ${cond}`,
      `Humidity: ${wx.current.relative_humidity_2m}%, Wind: ${wx.current.wind_speed_10m} km/h`,
      `Today High/Low: ${maxT ?? '-'}°C / ${minT ?? '-'}°C${typeof rainChance === 'number' ? `, Rain chance: ${rainChance}%` : ''}`,
    ];
    if (sunrise && sunset) parts.push(`Sunrise/Sunset: ${sunrise} / ${sunset}`);
    if (typeof aqiData?.us_aqi === 'number') {
      parts.push(
        `Air Quality (US AQI): ${aqiData.us_aqi} (${aqiCategoryLabel(aqiData.us_aqi)}), PM2.5: ${aqiData.pm2_5 ?? '-'} µg/m³, PM10: ${aqiData.pm10 ?? '-'} µg/m³`
      );
    }
    if (typeof tmrMax === 'number' && typeof tmrMin === 'number') {
      parts.push(
        `Tomorrow: ${tmrMax}°C / ${tmrMin}°C${tmrCond ? `, ${tmrCond}` : ''}${typeof tmrRain === 'number' ? `, Rain chance: ${tmrRain}%` : ''}`
      );
    }

    return {
      title: `Live Weather & AQI — ${place}`,
      url: 'https://open-meteo.com/',
      snippet: parts.join(' | '),
      publishedAt: wx.current.time || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function fetchYahooChartQuote(symbol: string, label: string): Promise<string | null> {
  try {
    const r = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=2d`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        signal: AbortSignal.timeout(2800),
      }
    );
    if (!r.ok) return null;
    const json = (await r.json()) as {
      chart?: {
        result?: Array<{
          meta?: {
            currency?: string;
            regularMarketPrice?: number;
            chartPreviousClose?: number;
            regularMarketDayHigh?: number;
            regularMarketDayLow?: number;
            regularMarketTime?: number;
          };
        }>;
      };
    };
    const m = json.chart?.result?.[0]?.meta;
    if (!m || typeof m.regularMarketPrice !== 'number') return null;
    const price = m.regularMarketPrice;
    const prev = typeof m.chartPreviousClose === 'number' ? m.chartPreviousClose : undefined;
    const diff = prev ? price - prev : undefined;
    const pct = prev ? (diff! / prev) * 100 : undefined;
    const sign = typeof diff === 'number' && diff >= 0 ? '+' : '';
    const currPrefix = m.currency === 'INR' ? '₹' : m.currency === 'USD' ? '$' : `${m.currency || ''} `;
    const fmtNum = (n: number) =>
      n.toLocaleString('en-IN', { maximumFractionDigits: n >= 100 ? 2 : 2, minimumFractionDigits: 2 });
    const changeStr =
      typeof diff === 'number' && typeof pct === 'number'
        ? ` (${sign}${fmtNum(diff)}, ${sign}${pct.toFixed(2)}%)`
        : '';
    const rangeStr =
      typeof m.regularMarketDayHigh === 'number' && typeof m.regularMarketDayLow === 'number'
        ? ` | Day High/Low: ${currPrefix}${fmtNum(m.regularMarketDayHigh)} / ${currPrefix}${fmtNum(m.regularMarketDayLow)}`
        : '';
    const tsStr = m.regularMarketTime
      ? new Date(m.regularMarketTime * 1000).toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          dateStyle: 'medium',
          timeStyle: 'short',
        }) + ' IST'
      : '';
    return `${label}: ${currPrefix}${fmtNum(price)}${changeStr}${rangeStr}${tsStr ? ` [${tsStr}]` : ''}`;
  } catch {
    return null;
  }
}

async function fetchLiveMarketSnippets(rawQuery: string): Promise<LiveWebSnippet[]> {
  if (!isMarketQuery(rawQuery)) return [];
  const q = rawQuery.toLowerCase();
  const out: LiveWebSnippet[] = [];

  const wantCrypto = /\b(crypto|bitcoin|btc|ethereum|eth|solana|sol|coin)\b/.test(q);
  const wantGlobal = /\b(us market|s&p|nasdaq|dow|global|america)\b/.test(q);
  const wantCommodity = /\b(gold|sona|silver|chandi|crude|oil|commodity)\b/.test(q);
  const wantForex = /\b(dollar|usd|inr|rupee|euro|gbp|aed|forex|currency|exchange rate)\b/.test(q);

  const tasks: Array<Promise<LiveWebSnippet | null>> = [];

  // Indian Benchmark Indices (live)
  tasks.push(
    Promise.all([
      fetchYahooChartQuote('^NSEI', 'NIFTY 50'),
      fetchYahooChartQuote('^BSESN', 'BSE SENSEX'),
      fetchYahooChartQuote('^NSEBANK', 'BANK NIFTY'),
      ...(wantGlobal
        ? [
            fetchYahooChartQuote('^GSPC', 'S&P 500'),
            fetchYahooChartQuote('^IXIC', 'NASDAQ'),
          ]
        : []),
      ...(wantCommodity
        ? [
            fetchYahooChartQuote('GC=F', 'Gold Futures (COMEX/oz)'),
            fetchYahooChartQuote('SI=F', 'Silver Futures (COMEX/oz)'),
            fetchYahooChartQuote('CL=F', 'Crude Oil WTI (bbl)'),
          ]
        : []),
    ]).then((lines) => {
      const valid = lines.filter((l): l is string => Boolean(l));
      if (valid.length === 0) return null;
      return {
        title: 'Live Stock Market & Indices Snapshot (Yahoo Finance)',
        url: 'https://finance.yahoo.com/',
        snippet: valid.join('\n'),
        publishedAt: new Date().toISOString(),
      };
    })
  );

  // Live Forex (USD/INR, EUR/INR, GBP/INR, AED/INR)
  if (wantForex || wantCommodity || /\b(market|economy)\b/.test(q)) {
    tasks.push(
      fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(2500) })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const rates = (data as { rates?: Record<string, number>; time_last_update_utc?: string })?.rates;
          if (!rates?.INR) return null;
          const usdInr = rates.INR;
          const eurInr = rates.EUR ? usdInr / rates.EUR : null;
          const gbpInr = rates.GBP ? usdInr / rates.GBP : null;
          const aedInr = rates.AED ? usdInr / rates.AED : null;
          const items = [`1 USD = ₹${usdInr.toFixed(2)}`];
          if (eurInr) items.push(`1 EUR = ₹${eurInr.toFixed(2)}`);
          if (gbpInr) items.push(`1 GBP = ₹${gbpInr.toFixed(2)}`);
          if (aedInr) items.push(`1 AED = ₹${aedInr.toFixed(2)}`);
          return {
            title: 'Live Currency Exchange Rates (INR)',
            url: 'https://open.er-api.com/',
            snippet: items.join(' | '),
            publishedAt: (data as { time_last_update_utc?: string })?.time_last_update_utc,
          };
        })
        .catch(() => null)
    );
  }

  // Live Crypto (INR + USD + 24h change)
  if (wantCrypto) {
    tasks.push(
      fetch(
        'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=inr,usd&include_24hr_change=true',
        { signal: AbortSignal.timeout(2800) }
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const d = data as Record<string, { inr?: number; usd?: number; inr_24h_change?: number }>;
          const parts: string[] = [];
          for (const [id, name] of [
            ['bitcoin', 'Bitcoin (BTC)'],
            ['ethereum', 'Ethereum (ETH)'],
            ['solana', 'Solana (SOL)'],
          ] as const) {
            const coin = d?.[id];
            if (coin?.inr && coin?.usd) {
              const chg = typeof coin.inr_24h_change === 'number'
                ? ` (${coin.inr_24h_change >= 0 ? '+' : ''}${coin.inr_24h_change.toFixed(2)}% 24h)`
                : '';
              parts.push(
                `${name}: ₹${coin.inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} / $${coin.usd.toLocaleString('en-US', { maximumFractionDigits: 2 })}${chg}`
              );
            }
          }
          if (parts.length === 0) return null;
          return {
            title: 'Live Crypto Prices (CoinGecko)',
            url: 'https://www.coingecko.com/',
            snippet: parts.join(' | '),
            publishedAt: new Date().toISOString(),
          };
        })
        .catch(() => null)
    );
  }

  const settled = await Promise.allSettled(tasks);
  for (const s of settled) {
    if (s.status === 'fulfilled' && s.value) out.push(s.value);
  }
  return out;
}

async function fetchLiveWebResults(
  rawQuery: string,
  resolvedLoc?: UserLocationPayload | null
): Promise<LiveWebSnippet[]> {
  if (isPureGreeting(rawQuery)) return [];
  const cleanQuery = buildSearchQuery(rawQuery);
  if (!cleanQuery) return [];

  const encoded = encodeURIComponent(cleanQuery);
  const explicitCity = extractWeatherCity(rawQuery);
  const wantsWeather = isWeatherQuery(rawQuery);

  let weatherTarget: string | { latitude: number; longitude: number; label: string } | null = null;
  if (explicitCity) {
    weatherTarget = explicitCity;
  } else if (wantsWeather) {
    if (
      resolvedLoc &&
      typeof resolvedLoc.latitude === 'number' &&
      typeof resolvedLoc.longitude === 'number'
    ) {
      weatherTarget = {
        latitude: resolvedLoc.latitude,
        longitude: resolvedLoc.longitude,
        label: formatLocationLabel(resolvedLoc),
      };
    } else if (resolvedLoc?.city) {
      weatherTarget = resolvedLoc.city;
    } else {
      weatherTarget = 'New Delhi';
    }
  }

  const results: LiveWebSnippet[] = [];

  const [weatherRes, marketRes, bingNewsRes, wikiRes, ddgRes, gnewsRes] = await Promise.allSettled([
    weatherTarget ? fetchLiveWeatherSnippet(weatherTarget) : Promise.resolve(null),
    fetchLiveMarketSnippets(rawQuery),
    fetch(`https://www.bing.com/news/search?q=${encoded}&format=rss&mkt=en-IN`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-IN,en;q=0.9,hi;q=0.8',
      },
      signal: AbortSignal.timeout(1150),
    }).then((r) => (r.ok ? r.text() : '')),
    fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encoded}&format=json&srlimit=2`,
      {
        headers: { 'User-Agent': 'EVARADO/1.0' },
        signal: AbortSignal.timeout(1100),
      }
    ).then((r) => (r.ok ? r.json() : null)),
    fetch(`https://api.duckduckgo.com/?q=${encoded}&format=json&no_html=1&skip_disambig=1`, {
      headers: { 'User-Agent': 'EVARADO/1.0' },
      signal: AbortSignal.timeout(1100),
    }).then((r) => (r.ok ? r.json() : null)),
    fetch(`https://news.google.com/rss/search?q=${encoded}&hl=en-IN&gl=IN&ceid=IN:en`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(1150),
    }).then((r) => (r.ok ? r.text() : '')),
  ]);

  if (weatherRes.status === 'fulfilled' && weatherRes.value) {
    results.push({ ...weatherRes.value, sourceName: 'Open-Meteo Weather & AQI' });
  }
  if (marketRes.status === 'fulfilled' && Array.isArray(marketRes.value)) {
    for (const m of marketRes.value) {
      results.push({ ...m, sourceName: m.sourceName || 'Live Market Feed' });
    }
  }

  // Bing News RSS
  if (bingNewsRes.status === 'fulfilled' && typeof bingNewsRes.value === 'string' && bingNewsRes.value) {
    const itemMatches = bingNewsRes.value.matchAll(
      /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?<description>([\s\S]*?)<\/description>(?:[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>)?[\s\S]*?<\/item>/g
    );
    let count = 0;
    for (const m of itemMatches) {
      if (count >= 3) break;
      const title = decodeHtmlEntities(m[1] || '');
      const rawUrl = decodeHtmlEntities(m[2] || '');
      const url = unwrapBingNewsUrl(rawUrl);
      const desc = decodeHtmlEntities(m[3] || '');
      const pubDate = decodeHtmlEntities(m[4] || '');
      if (title && /^https?:\/\//i.test(url)) {
        results.push({
          title,
          url,
          snippet: desc || title,
          publishedAt: pubDate || undefined,
          sourceName: 'Bing News',
        });
        count += 1;
      }
    }
  }

  // Google News RSS (run in parallel as independent news cross-check, not only when Bing is empty)
  if (gnewsRes.status === 'fulfilled' && typeof gnewsRes.value === 'string' && gnewsRes.value) {
    const itemMatches = gnewsRes.value.matchAll(
      /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>(?:[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>)?[\s\S]*?<\/item>/g
    );
    let count = 0;
    for (const m of itemMatches) {
      if (count >= 3) break;
      const title = decodeHtmlEntities(m[1] || '');
      const url = decodeHtmlEntities(m[2] || '');
      const pubDate = decodeHtmlEntities(m[3] || '');
      if (title && /^https?:\/\//i.test(url)) {
        results.push({
          title,
          url,
          snippet: pubDate ? `${title} (${pubDate})` : title,
          publishedAt: pubDate || undefined,
          sourceName: 'Google News',
        });
        count += 1;
      }
    }
  }

  // DuckDuckGo Instant Answer API (encyclopedic/entity cross-check)
  if (ddgRes.status === 'fulfilled' && ddgRes.value && typeof ddgRes.value === 'object') {
    const ddg = ddgRes.value as {
      Heading?: string;
      AbstractText?: string;
      AbstractURL?: string;
      RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
    };
    if (ddg.AbstractText && ddg.AbstractURL) {
      results.push({
        title: ddg.Heading || 'Web Answer',
        url: ddg.AbstractURL,
        snippet: ddg.AbstractText.slice(0, 420),
        sourceName: 'DuckDuckGo Reference',
      });
    }
    if (Array.isArray(ddg.RelatedTopics)) {
      for (const topic of ddg.RelatedTopics.slice(0, 2)) {
        if (topic?.Text && topic?.FirstURL) {
          results.push({
            title: topic.Text.split(' - ')[0]?.slice(0, 90) || 'Web Result',
            url: topic.FirstURL,
            snippet: topic.Text.slice(0, 300),
            sourceName: 'DuckDuckGo Reference',
          });
        }
      }
    }
  }

  // Wikipedia search snippets (reference cross-check)
  if (wikiRes.status === 'fulfilled' && wikiRes.value && typeof wikiRes.value === 'object') {
    const searchList = (
      wikiRes.value as {
        query?: { search?: Array<{ title?: string; snippet?: string; pageid?: number }> };
      }
    )?.query?.search;
    if (Array.isArray(searchList)) {
      for (const item of searchList.slice(0, 2)) {
        if (item?.title) {
          const slug = encodeURIComponent(item.title.replace(/\s+/g, '_'));
          results.push({
            title: `${item.title} — Wikipedia`,
            url: `https://en.wikipedia.org/wiki/${slug}`,
            snippet: decodeHtmlEntities(item.snippet || ''),
            sourceName: 'Wikipedia',
          });
        }
      }
    }
  }

  const seen = new Set<string>();
  return results
    .filter((r) => {
      if (!r.url || seen.has(r.url)) return false;
      seen.add(r.url);
      return true;
    })
    .slice(0, 7);
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    hasKey: Boolean(process.env.GEMINI_API_KEY),
    freeLlmConfigured: isFreeLlmConfigured(),
  });
});

app.get('/api/gateway/models', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const catalog = await fetchFreeLlmModels(req.query.refresh === '1');
  res.json(catalog);
});

const SERVER_BOOT_ID = Date.now().toString(36);
app.get('/api/version', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  let buildId = SERVER_BOOT_ID;
  let updatedAt = new Date().toISOString();
  try {
    const distIndex = path.join(__dirname, 'dist', 'index.html');
    if (fs.existsSync(distIndex)) {
      const stat = fs.statSync(distIndex);
      buildId = `b_${Math.floor(stat.mtimeMs).toString(36)}`;
      updatedAt = stat.mtime.toISOString();
    }
  } catch {
    // fallback to server boot id
  }
  res.json({ buildId, updatedAt });
});

app.get('/api/context/location', async (req: Request, res: Response) => {
  try {
    const rawLat = req.query.lat;
    const rawLon = req.query.lon;
    if (typeof rawLat === 'string' && typeof rawLon === 'string') {
      const lat = Number(rawLat);
      const lon = Number(rawLon);
      if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        const gpsLoc = await reverseGeocodeCoords(lat, lon);
        res.json({ location: gpsLoc });
        return;
      }
    }
    const ipLoc = await lookupLocationByIp(getClientIpKey(req));
    res.json({ location: ipLoc });
  } catch {
    res.json({ location: null });
  }
});

app.get('/api/admin/metrics', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner access required.' });
    return;
  }
  const samples = runtimeMetrics.firstTokenSamples;
  const avgFirstTokenMs =
    samples.length > 0
      ? Math.round(samples.reduce((sum, v) => sum + v, 0) / samples.length)
      : 0;
  res.json({
    uptimeSec: Math.round((Date.now() - serverStartedAt) / 1000),
    totalChats: runtimeMetrics.totalChats,
    totalSearchRequests: runtimeMetrics.totalSearchRequests,
    totalSearchFallbacks: runtimeMetrics.totalSearchFallbacks,
    totalEnhancedPrompts: runtimeMetrics.totalEnhancedPrompts,
    totalErrors: runtimeMetrics.totalErrors,
    avgFirstTokenMs,
  });
});

app.get('/api/usage', async (req: Request, res: Response) => {
  const verified = await verifyFirebaseUser(req.headers.authorization);
  const bucketKey = verified ? `uid_${verified.uid}` : hashGuestIp(getClientIpKey(req));
  const plan: 'free' | 'pro' = verified ? await fetchUserPlanFromFirestore(verified) : 'free';
  if (verified) syncApiKeysPlan(verified.uid, plan);
  const usage = getMonthlyUsage(bucketKey, plan);
  res.json({
    date: usage.month,
    month: usage.month,
    used: usage.used,
    baseLimit: usage.baseLimit,
    bonusCredits: usage.bonusCredits,
    bonusExpiresAt: usage.bonusExpiresAt,
    limit: usage.limit,
    remaining: usage.remaining,
    plan,
    costs: CREDIT_COSTS,
    maxVideoDurationSec: MAX_VIDEO_DURATION_SEC,
  });
});

app.get('/api/keys', async (req: Request, res: Response) => {
  const verified = await verifyFirebaseUser(req.headers.authorization);
  if (!verified || !verified.emailVerified) {
    res.status(401).json({ error: 'Please sign in with a verified account to manage API keys.' });
    return;
  }
  const plan = await fetchUserPlanFromFirestore(verified);
  syncApiKeysPlan(verified.uid, plan);
  res.json({
    keys: listUserApiKeys(verified.uid),
    plan,
    dailyLimit: plan === 'free' ? FREE_MONTHLY_CREDIT_LIMIT : null,
    monthlyLimit: plan === 'free' ? FREE_MONTHLY_CREDIT_LIMIT : null,
  });
});

app.post('/api/keys', async (req: Request, res: Response) => {
  const verified = await verifyFirebaseUser(req.headers.authorization);
  if (!verified || !verified.emailVerified) {
    res.status(401).json({ error: 'Please sign in with a verified account to generate an API key.' });
    return;
  }
  const label = typeof req.body?.label === 'string' ? req.body.label : 'Production key';
  const plan = await fetchUserPlanFromFirestore(verified);
  const created = createUserApiKey(verified.uid, label, plan);
  if ('error' in created) {
    res.status(created.status).json({ error: created.error });
    return;
  }
  res.status(201).json(created);
});

app.delete('/api/keys/:id', async (req: Request, res: Response) => {
  const verified = await verifyFirebaseUser(req.headers.authorization);
  if (!verified || !verified.emailVerified) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const keyId = String(req.params.id || '').trim();
  if (!keyId || !/^key_[a-f0-9]+$/i.test(keyId)) {
    res.status(400).json({ error: 'Invalid API key ID.' });
    return;
  }
  const revoked = revokeUserApiKey(verified.uid, keyId);
  if (!revoked) {
    res.status(404).json({ error: 'API key not found or already revoked.' });
    return;
  }
  res.json({ ok: true, id: keyId });
});

app.post('/api/v1/chat', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization: Bearer ovy_live_... header.' });
    return;
  }
  const rawKey = authHeader.slice(7).trim();
  const keyRecord = verifyDeveloperApiKey(rawKey);
  if (!keyRecord) {
    res.status(401).json({ error: 'Invalid or revoked EVARADO API key.' });
    return;
  }

  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 8000) : '';
  if (!prompt) {
    res.status(400).json({ error: 'Missing required "prompt" string in JSON body.' });
    return;
  }

  const quota = consumeMonthlyCredits(`uid_${keyRecord.uid}`, keyRecord.plan, CREDIT_COSTS.chat);

  const rawTier = typeof req.body?.model === 'string' ? req.body.model : 'flash';
  const tier: ModelTier = rawTier === 'lite' || rawTier === 'thinking' ? rawTier : 'flash';
  const effectiveTier: ModelTier = tier;
  const modelConfig = MODEL_MAP[effectiveTier];
  const baseV1System =
    typeof req.body?.system === 'string' && req.body.system.trim()
      ? req.body.system.trim().slice(0, 2000)
      : 'You are EVARADO — an extraordinarily clear, accurate, and practical assistant. Lead with the direct answer first, verify numbers/code carefully, format cleanly with concise bullets/tables when helpful, and never fabricate facts.';
  const systemInstruction = `${baseV1System}\n\n${TIER_POWER_DIRECTIVES[effectiveTier]}\n\n${buildDateTimeContext()}`;
  const requestedGatewayModel = sanitizeGatewayModelId(req.body?.gatewayModel);

  try {
    runtimeMetrics.totalChats += 1;
    let replyText = '';
    if (requestedGatewayModel && isFreeLlmConfigured()) {
      try {
        replyText = await generateFreeLlmText({
          prompt,
          systemInstruction,
          model: requestedGatewayModel,
          timeoutMs: 60000,
        });
      } catch {
        replyText = '';
      }
    }
    if (!replyText) {
      try {
        const ai = getAiClient();
        const interaction = await ai.interactions.create(
          {
            model: modelConfig.model,
            input: prompt,
            system_instruction: systemInstruction,
            ...(modelConfig.thinkingLevel !== 'off'
              ? { generation_config: { thinking_level: modelConfig.thinkingLevel } }
              : {}),
            store: false,
          },
          { timeout: 60000 }
        );
        replyText = (interaction.output_text || '').trim();
      } catch (gemErr) {
        if (isFreeLlmConfigured()) {
          replyText = (
            await generateFreeLlmText({
              prompt,
              systemInstruction,
              model: mapTierToFreeLlmModel(effectiveTier, requestedGatewayModel),
              timeoutMs: 60000,
            })
          ).trim();
        } else {
          throw gemErr;
        }
      }
    }
    markApiKeyUsed(keyRecord.id);
    res.json({
      id: `ovy_${Date.now().toString(36)}`,
      reply: replyText.trim(),
      model: requestedGatewayModel || `ovysha-${effectiveTier}`,
      usage: {
        dailyUsed: quota.used,
        dailyLimit: quota.limit,
        plan: keyRecord.plan,
      },
    });
  } catch (err) {
    runtimeMetrics.totalErrors += 1;
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/chat/stream', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;

  const body = (req.body || {}) as ChatRequestBody;
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];

  if (!prompt && attachments.length === 0) {
    res.status(400).json({ error: 'Please enter a message or attach a file.' });
    return;
  }

  const isOwner = isOwnerAccount(verified);
  const callerPlan: 'free' | 'pro' = await fetchUserPlanFromFirestore(verified);
  const tier: ModelTier =
    body.modelTier && body.modelTier in MODEL_MAP ? body.modelTier : 'flash';
  const requestedGatewayModel = sanitizeGatewayModelId(body.gatewayModel);

  if (tier === 'ultra' && !isOwner) {
    res.status(403).json({
      code: 'OWNER_ONLY_MODEL',
      error: 'EVARADO Ultra is available exclusively for the platform owner.',
    });
    return;
  }

  const bucketKey = `uid_${verified.uid}`;
  const quota = consumeMonthlyCredits(bucketKey, callerPlan, CREDIT_COSTS.chat);

  const modelConfig = MODEL_MAP[tier];
  const isCodexMode = Boolean(body.codexMode);
  const hardQuery = isHardReasoningQuery(prompt);
  const effectiveThinkingLevel: 'off' | 'minimal' | 'low' | 'medium' | 'high' = isCodexMode
    ? tier === 'ultra'
      ? 'high'
      : 'low'
    : tier === 'ultra'
      ? hardQuery
        ? 'high'
        : 'medium'
      : tier === 'thinking'
        ? hardQuery
          ? 'medium'
          : 'low'
        : modelConfig.thinkingLevel;
  const langGuide = LANGUAGE_GUIDANCE[body.language || 'auto'] || LANGUAGE_GUIDANCE.auto;
  const tierPowerDirective = TIER_POWER_DIRECTIVES[tier];

  const history = Array.isArray(body.history) ? body.history.slice(-16) : [];
  // Never stall fast chat waiting on slow cold IP geolocation unless query explicitly needs location/weather/clock
  const needsGeoNow =
    Boolean(body.clientContext?.location?.city) ||
    Boolean(body.clientContext?.location?.latitude) ||
    isWeatherQuery(prompt) ||
    isDirectClockOrDateQuery(prompt) ||
    /\b(location|where am i|kahan|city|shahar|nearest|nearby)\b/i.test(prompt);
  const geoCapMs = tier === 'ultra' ? 120 : tier === 'thinking' ? 150 : 180;
  const resolvedLocation = needsGeoNow
    ? await Promise.race([
        resolveRequestLocation(req, body.clientContext?.location),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), geoCapMs)),
      ])
    : null;
  const dateTimeContext = buildDateTimeContext(body.clientContext, resolvedLocation);
  const specialistHint = isCodexMode ? '' : detectQuerySpecialistHint(prompt, history);
  const skipFollowups = isPureGreeting(prompt) || prompt.trim().length < 18;
  const baseSystem = [
    isCodexMode ? `${CHANAKYA_MASTER_PROMPT}\n\n${CHANAKYA_CODEX_PROMPT}` : CHANAKYA_MASTER_PROMPT,
    tierPowerDirective,
    dateTimeContext,
    specialistHint,
    langGuide,
    skipFollowups
      ? ''
      : 'At the very end of your reply (on its own final line), append exactly 3 short, genuinely helpful next-step questions the user would naturally ask next in this exact format:\n[[FOLLOWUPS: Question 1 | Question 2 | Question 3]]\nEach question must be under 9 words, in the same language as your reply, with no markdown inside.',
    body.systemInstruction?.trim() || '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const contextText =
    history.length > 0
      ? `Conversation so far:\n${history
          .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${String(m.text || '').slice(0, 2500)}`)
          .join('\n\n')}\n\nLatest user request:\n${prompt || 'Please inspect the attached file(s) and help the user.'}`
      : prompt || 'Please inspect the attached file(s) and help the user.';

  // Build multimodal content blocks if files/images are attached
  const hasAttachments = attachments.length > 0;
  const contentBlocks: Array<Record<string, unknown>> = [];

  if (hasAttachments) {
    for (const att of attachments.slice(0, 5)) {
      if (!att || typeof att.data !== 'string' || typeof att.mimeType !== 'string') continue;
      if (att.mimeType.startsWith('text/')) {
        // Inline plain-text attachments decoded cleanly for reliability
        try {
          const decoded = Buffer.from(att.data, 'base64').toString('utf-8').slice(0, 20000);
          contentBlocks.push({
            type: 'text',
            text: `Attached file (${att.name}):\n\`\`\`\n${decoded}\n\`\`\``,
          });
        } catch {
          // ignore malformed text base64
        }
      } else {
        const blockType = att.mimeType.startsWith('image/')
          ? 'image'
          : att.mimeType.startsWith('audio/')
            ? 'audio'
            : att.mimeType.startsWith('video/')
              ? 'video'
              : 'document';
        contentBlocks.push({
          type: blockType,
          mime_type: att.mimeType,
          data: att.data,
        });
      }
    }
    contentBlocks.push({ type: 'text', text: contextText });
  }

  // Configure SSE headers
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(': connected\n\n');

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  const sendEvent = (payload: Record<string, unknown>) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const reqStart = Date.now();
  runtimeMetrics.totalChats += 1;
  if (body.useSearch) runtimeMetrics.totalSearchRequests += 1;

  // 100% deterministic, zero-hallucination clock/date/day/location answers directly from live system clock
  if (!isCodexMode && !hasAttachments && isDirectClockOrDateQuery(prompt)) {
    const exact = buildDeterministicClockReply(prompt, body.clientContext, resolvedLocation);
    recordFirstToken(Date.now() - reqStart);
    sendEvent({ type: 'delta', text: exact.text });
    sendEvent({ type: 'followups', followups: exact.followups });
    sendEvent({
      type: 'done',
      usage: {
        dailyUsed: quota.used,
        dailyLimit: quota.limit,
        remaining: quota.remaining,
        plan: callerPlan,
      },
    });
    res.end();
    return;
  }

  try {
    const sourcesMap = new Map<string, SourceCitation>();
    const inputPayload = hasAttachments ? contentBlocks : contextText;

    let emittedText = false;
    let firstTokenRecorded = false;
    let pendingBuffer = '';
    let accumulatedFull = '';
    let interactionStatus = '';

    const emitCleanChunk = (chunk: string) => {
      if (!chunk) return;
      if (!firstTokenRecorded) {
        firstTokenRecorded = true;
        recordFirstToken(Date.now() - reqStart);
      }
      emittedText = true;
      accumulatedFull += chunk;
      sendEvent({ type: 'delta', text: chunk });
    };

    const flushVisibleText = (force = false) => {
      const markerIdx = pendingBuffer.indexOf('[[FOLLOWUPS:');
      if (markerIdx !== -1) {
        if (markerIdx > 0) emitCleanChunk(pendingBuffer.slice(0, markerIdx));
        pendingBuffer = pendingBuffer.slice(markerIdx);
        return;
      }
      if (force) {
        const cleaned = pendingBuffer.replace(/\[\[FOLLOWUPS:[\s\S]*$/i, '');
        if (cleaned) emitCleanChunk(cleaned);
        pendingBuffer = '';
        return;
      }
      // Hold trailing characters only if they form a prefix of '[[FOLLOWUPS:'
      const marker = '[[FOLLOWUPS:';
      let holdFrom = -1;
      const maxCheck = Math.min(pendingBuffer.length, marker.length - 1);
      for (let len = maxCheck; len >= 1; len -= 1) {
        if (pendingBuffer.endsWith(marker.slice(0, len))) {
          holdFrom = pendingBuffer.length - len;
          break;
        }
      }
      if (holdFrom !== -1) {
        if (holdFrom > 0) emitCleanChunk(pendingBuffer.slice(0, holdFrom));
        pendingBuffer = pendingBuffer.slice(holdFrom);
      } else {
        emitCleanChunk(pendingBuffer);
        pendingBuffer = '';
      }
    };

    const formatVerificationInstruction = (webHits: LiveWebSnippet[]): string => {
      const formattedHits = webHits
        .map(
          (h, idx) =>
            `[Source ${idx + 1}${h.sourceName ? ` · ${h.sourceName}` : ''}] ${h.title}${h.publishedAt ? ` (${h.publishedAt})` : ''}\nURL: ${h.url}\nDetails: ${h.snippet}`
        )
        .join('\n\n');
      return `LIVE MULTI-SOURCE VERIFICATION DATA retrieved RIGHT NOW:\n${formattedHits}\n\nSTRICT CROSS-VERIFICATION & REALISM PROTOCOL:\n1. Cross-check every number, date, score, rule, price, and factual claim across the multiple sources above before answering.\n2. Prefer fresher timestamps and corroborated facts supported by multiple independent sources.\n3. For market questions, clearly show NIFTY 50, SENSEX, BANK NIFTY (and Gold/USD-INR/Crypto if relevant) in a crisp Markdown table.\n4. For weather questions, clearly show temperature, feels-like, condition, humidity, rain chance, High/Low, and AQI for the user's detected location (mention which city you used).\n5. Reply ONLY with what is verified and realistic. If sources conflict or a figure isn't confirmed, state that plainly instead of guessing.`;
    };

    const buildFreeLlmMessages = (extraInstruction?: string): OpenAiChatMessage[] => {
      const sysPrompt = extraInstruction ? `${baseSystem}\n\n${extraInstruction}` : baseSystem;
      const msgs: OpenAiChatMessage[] = [{ role: 'system', content: sysPrompt }];
      for (const m of history.slice(-12)) {
        const text = String(m.text || '').trim().slice(0, 3000);
        if (text) {
          msgs.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: text });
        }
      }
      msgs.push({
        role: 'user',
        content: prompt || 'Please analyze the attached file(s) and help the user.',
      });
      return msgs;
    };

    const streamViaFreeLlm = async (extraInstruction?: string, explicitModel?: string) => {
      const gwModel = mapTierToFreeLlmModel(tier, explicitModel || requestedGatewayModel);
      const messages = buildFreeLlmMessages(extraInstruction);
      const abortCtrl = new AbortController();
      res.once('close', () => {
        if (!res.writableEnded) abortCtrl.abort();
      });
      await streamFreeLlmChat({
        messages,
        model: gwModel,
        signal: abortCtrl.signal,
        onDelta: (deltaText) => {
          if (clientClosed) return;
          pendingBuffer += deltaText;
          flushVisibleText(false);
        },
      });
    };

    const mustFetchStructuredLive = isWeatherQuery(prompt) || isMarketQuery(prompt);
    const autoVerifyFacts =
      !isCodexMode && !hasAttachments && needsAutoMultiSourceCheck(prompt);
    const wantSearch =
      !isCodexMode &&
      (Boolean(body.useSearch) || mustFetchStructuredLive || autoVerifyFacts) &&
      !isPureGreeting(prompt);

    let preloadedWebHits: LiveWebSnippet[] = [];
    if (wantSearch) {
      sendEvent({ type: 'status', searching: true });
      preloadedWebHits = await Promise.race([
        fetchLiveWebResults(prompt, resolvedLocation),
        new Promise<LiveWebSnippet[]>((resolve) => setTimeout(() => resolve([]), 1200)),
      ]);
      if (preloadedWebHits.length > 0) {
        for (const hit of preloadedWebHits) {
          if (!sourcesMap.has(hit.url)) {
            sourcesMap.set(hit.url, { url: hit.url, title: hit.title });
          }
        }
        sendEvent({ type: 'sources', sources: Array.from(sourcesMap.values()).slice(0, 6) });
      }
    }

    const preloadedInstruction =
      preloadedWebHits.length > 0 ? formatVerificationInstruction(preloadedWebHits) : undefined;

    let completedViaFreeLlm = false;
    // Primary FreeLLMAPI route when user explicitly selected an agent/fusion/gateway model (with Gemini fallback)
    if (requestedGatewayModel && !hasAttachments && isFreeLlmConfigured()) {
      try {
        await streamViaFreeLlm(preloadedInstruction, requestedGatewayModel);
        if (emittedText || pendingBuffer.trim()) {
          completedViaFreeLlm = true;
        }
      } catch (gwErr) {
        console.warn('[chat/stream] FreeLLMAPI primary route failed, falling back cleanly:', gwErr);
      }
    }

    if (!completedViaFreeLlm) {
      let activeModel = modelConfig.model;
      let geminiFallbackTried = false;

      const tryGeminiWithOptionalFreeLlmFallback = async () => {
        const ai = getAiClient();
        const runStream = async (
          enableSearch: boolean,
          extraInstruction?: string,
          overrideModel?: string,
          customInput?: unknown
        ) => {
          const targetModel = overrideModel || activeModel;
          const tools = enableSearch ? [{ type: 'google_search' as const }] : undefined;
          const sysInstruction = extraInstruction ? `${baseSystem}\n\n${extraInstruction}` : baseSystem;
          const thinkingSupportedOnTarget =
            targetModel === 'gemini-helium' ||
            targetModel === 'gemini-4-hydrogen' ||
            effectiveThinkingLevel !== 'minimal';
          return ai.interactions.create(
            {
              model: targetModel,
              input: (customInput ?? inputPayload) as Parameters<typeof ai.interactions.create>[0]['input'],
              system_instruction: sysInstruction,
              ...(tools ? { tools } : {}),
              ...(effectiveThinkingLevel !== 'off' && thinkingSupportedOnTarget
                ? {
                    generation_config: {
                      thinking_level:
                        targetModel === 'gemini-4-hydrogen' && effectiveThinkingLevel === 'minimal'
                          ? 'low'
                          : effectiveThinkingLevel,
                    },
                  }
                : {}),
              stream: true,
              store: false,
            },
            enableSearch ? { timeout: 3500, maxRetries: 0 } : { timeout: 90000 }
          );
        };

        const runLiveFallbackSearch = async (overrideModel?: string, preloadedHits?: LiveWebSnippet[]) => {
          const webHits = preloadedHits ?? (await fetchLiveWebResults(prompt, resolvedLocation));
          if (webHits.length > 0) {
            for (const hit of webHits) {
              if (!sourcesMap.has(hit.url)) {
                sourcesMap.set(hit.url, { url: hit.url, title: hit.title });
              }
            }
            sendEvent({ type: 'sources', sources: Array.from(sourcesMap.values()).slice(0, 6) });
            return runStream(false, formatVerificationInstruction(webHits), overrideModel);
          }
          return runStream(false, undefined, overrideModel);
        };

        let stream;
        const useDirectVerifiedHits =
          wantSearch &&
          (mustFetchStructuredLive ||
            Date.now() < googleSearchCooldownUntil ||
            (!body.useSearch && autoVerifyFacts && preloadedWebHits.length >= 2));

        if (useDirectVerifiedHits) {
          if (Date.now() < googleSearchCooldownUntil) {
            runtimeMetrics.totalSearchFallbacks += 1;
          }
          stream = await runLiveFallbackSearch(undefined, preloadedWebHits);
        } else {
          try {
            stream = await runStream(wantSearch, preloadedInstruction);
          } catch (firstErr) {
            const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
            if (wantSearch && /429|RESOURCE_EXHAUSTED|quota|timeout|abort|timed out|INVALID_ARGUMENT/i.test(msg)) {
              googleSearchCooldownUntil = Date.now() + 15 * 60 * 1000;
              runtimeMetrics.totalSearchFallbacks += 1;
              stream = await runLiveFallbackSearch(undefined, preloadedWebHits.length > 0 ? preloadedWebHits : undefined);
            } else if (
              activeModel !== 'gemini-helium' &&
              /404|NOT_FOUND|429|RESOURCE_EXHAUSTED|quota|INVALID_ARGUMENT/i.test(msg)
            ) {
              activeModel = 'gemini-helium';
              stream = await runStream(wantSearch, preloadedInstruction, 'gemini-helium');
            } else if (
              activeModel !== 'gemini-3.5-flash-lite' &&
              /404|NOT_FOUND|429|RESOURCE_EXHAUSTED|quota/i.test(msg)
            ) {
              activeModel = 'gemini-3.5-flash-lite';
              stream = await runStream(false, preloadedInstruction, 'gemini-3.5-flash-lite');
            } else {
              throw firstErr;
            }
          }
        }

        const consumeStream = async (activeStream: AsyncIterable<unknown>) => {
          for await (const event of activeStream) {
            if (clientClosed) break;

            const ev = event as unknown as Record<string, unknown>;
            const eventType = ev.event_type;

            if (eventType === 'step.delta') {
              const delta = ev.delta as Record<string, unknown> | undefined;
              if (!delta) continue;
              if (delta.type === 'text' && typeof delta.text === 'string' && delta.text) {
                pendingBuffer += delta.text;
                flushVisibleText(false);
              } else if (delta.type === 'thought_summary' && delta.content) {
                const thoughtChunk =
                  typeof delta.content === 'string'
                    ? delta.content
                    : extractThoughtText([delta.content]);
                if (thoughtChunk) {
                  sendEvent({ type: 'thought', text: thoughtChunk });
                }
              } else if (delta.type === 'text_annotation' && Array.isArray(delta.annotations)) {
                for (const ann of delta.annotations) {
                  const a = ann as Record<string, unknown>;
                  if (a?.type === 'url_citation' && typeof a.url === 'string' && a.url) {
                    sourcesMap.set(a.url, {
                      url: a.url,
                      title: typeof a.title === 'string' && a.title ? a.title : undefined,
                    });
                  }
                }
              }
            } else if (eventType === 'step.stop') {
              const step = ev.step as Record<string, unknown> | undefined;
              if (step?.type === 'thought' && step.summary) {
                const text = extractThoughtText(step.summary);
                if (text) {
                  sendEvent({ type: 'thought_full', text });
                }
              }
            } else if (eventType === 'interaction.completed') {
              const interaction = ev.interaction as Record<string, unknown> | undefined;
              if (typeof interaction?.status === 'string') {
                interactionStatus = interaction.status;
              }
              if (interaction?.steps) {
                collectSourcesFromSteps(interaction.steps, sourcesMap);
              }
              if (!emittedText && !pendingBuffer && typeof interaction?.output_text === 'string' && interaction.output_text) {
                pendingBuffer = interaction.output_text;
              }
            }
          }
        };

        try {
          await consumeStream(stream);
        } catch (streamErr) {
          const msg = streamErr instanceof Error ? streamErr.message : String(streamErr);
          if (
            wantSearch &&
            !emittedText &&
            /429|RESOURCE_EXHAUSTED|quota|timeout|abort|timed out/i.test(msg)
          ) {
            googleSearchCooldownUntil = Date.now() + 15 * 60 * 1000;
            runtimeMetrics.totalSearchFallbacks += 1;
            const fallbackStream = await runLiveFallbackSearch();
            await consumeStream(fallbackStream);
          } else if (
            !emittedText &&
            activeModel !== 'gemini-helium' &&
            /404|NOT_FOUND|429|RESOURCE_EXHAUSTED|quota/i.test(msg)
          ) {
            activeModel = 'gemini-helium';
            const fallbackStream = await runStream(false, undefined, 'gemini-helium');
            await consumeStream(fallbackStream);
          } else {
            throw streamErr;
          }
        }

        // Automatic continuation if long response / code fence was stopped incomplete
        const fenceCount = (accumulatedFull.match(/```/g) || []).length;
        const hasUnclosedFence = fenceCount % 2 === 1;
        if (
          !clientClosed &&
          emittedText &&
          (interactionStatus === 'incomplete' || hasUnclosedFence) &&
          accumulatedFull.length < 35000
        ) {
          try {
            flushVisibleText(true);
            const contPrompt = `${contextText}\n\n[Partial response written so far — DO NOT repeat anything above, continue seamlessly from the exact next word/character to finish the complete answer and close any open code blocks]:\n${accumulatedFull.slice(-3000)}`;
            const contStream = await runStream(false, undefined, activeModel, contPrompt);
            interactionStatus = '';
            await consumeStream(contStream);
          } catch {
            // Ignore continuation error so already-streamed text stays intact
          }
        }
      };

      try {
        await tryGeminiWithOptionalFreeLlmFallback();
      } catch (gemFatal) {
        if (!emittedText && !hasAttachments && isFreeLlmConfigured() && !geminiFallbackTried) {
          geminiFallbackTried = true;
          await streamViaFreeLlm(preloadedInstruction);
        } else {
          throw gemFatal;
        }
      }
    }

    // Parse & strip optional [[FOLLOWUPS: ...]] marker cleanly
    const followupMatch = pendingBuffer.match(/\[\[FOLLOWUPS:\s*([\s\S]*?)\]\]/i);
    if (followupMatch) {
      const before = pendingBuffer.slice(0, followupMatch.index).trimEnd();
      if (before) emitCleanChunk(before);
      const items = followupMatch[1]
        .split('|')
        .map((s) => s.replace(/[*`"]/g, '').trim())
        .filter((s) => s.length >= 3 && s.length <= 90)
        .slice(0, 3);
      if (items.length > 0) {
        sendEvent({ type: 'followups', items });
      }
      pendingBuffer = '';
    } else if (pendingBuffer) {
      flushVisibleText(true);
    }

    if (sourcesMap.size > 0) {
      sendEvent({ type: 'sources', sources: Array.from(sourcesMap.values()).slice(0, 8) });
    }
    sendEvent({ type: 'done' });
  } catch (err) {
    runtimeMetrics.totalErrors += 1;
    const formatted = formatApiError(err);
    sendEvent({ type: 'error', message: formatted.message, status: formatted.status });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

app.post('/api/title', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 400) : '';
  if (!prompt) {
    res.json({ title: 'New chat' });
    return;
  }
  const titlePrompt = `Generate a concise 3 to 5 word title summarizing this user message. Return ONLY the plain title text without quotes, markdown, or trailing punctuation.\n\nMessage: ${prompt}`;
  try {
    let raw = '';
    try {
      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: titlePrompt,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      raw = (interaction.output_text || '').replace(/["'*`#]/g, '').trim();
    } catch {
      if (isFreeLlmConfigured()) {
        raw = (
          await generateFreeLlmText({
            prompt: titlePrompt,
            model: 'auto:fast',
            timeoutMs: 12000,
          })
        )
          .replace(/["'*`#]/g, '')
          .trim();
      }
    }
    res.json({ title: raw ? raw.slice(0, 48) : prompt.slice(0, 38) });
  } catch {
    res.json({ title: prompt.slice(0, 38) });
  }
});

const ALLOWED_MEDIA_TYPES = new Set(['image', 'video']);
const ALLOWED_ASPECT_RATIOS = new Set(['1:1', '16:9', '9:16', '4:3']);

app.post('/api/media/enhance-prompt', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const idea = typeof req.body?.idea === 'string' ? req.body.idea.trim().slice(0, 800) : '';
  const rawType = typeof req.body?.mediaType === 'string' ? req.body.mediaType : 'image';
  const mediaType: 'image' | 'video' = ALLOWED_MEDIA_TYPES.has(rawType)
    ? (rawType as 'image' | 'video')
    : 'image';
  const style = typeof req.body?.style === 'string' ? req.body.style.trim().slice(0, 40) : 'Cinematic';
  const rawRatio = typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio : '16:9';
  const aspectRatio = ALLOWED_ASPECT_RATIOS.has(rawRatio) ? rawRatio : '16:9';
  const language = typeof req.body?.language === 'string' ? req.body.language : 'auto';

  if (!idea) {
    res.status(400).json({ error: 'Please describe your image or video idea first.' });
    return;
  }

  try {
    runtimeMetrics.totalEnhancedPrompts += 1;
    const langHint =
      language === 'hi'
        ? 'Keep any suggested headline text in natural Hindi or English as fits the idea, and write the visual prompt in crisp English.'
        : language === 'hinglish'
          ? 'Write the visual prompt in crisp English suitable for creative tools, and keep the short headline catchy for Indian audiences.'
          : 'Write the visual prompt in crisp, vivid English.';

    const promptBody =
      mediaType === 'image'
        ? `You are a master art director. Turn this short user idea into a rich, ready-to-use image generation prompt plus a punchy 2-6 word poster headline.
Idea: ${idea}
Style: ${style}
Aspect ratio: ${aspectRatio}
${langHint}

Respond strictly as valid JSON with keys:
- "headline": short punchy poster title (2 to 6 words, plain text)
- "enhancedPrompt": one detailed paragraph (45-85 words) specifying subject, lighting, camera/lens, composition, color palette, mood, and texture. No markdown.`
        : `You are a film director and cinematographer. Turn this short user idea into a vivid video generation prompt, a short title card headline, and a crisp 3-shot storyboard.
Idea: ${idea}
Style: ${style}
Aspect ratio: ${aspectRatio}
${langHint}

Respond strictly as valid JSON with keys:
- "headline": short title card text (2 to 6 words, plain text)
- "enhancedPrompt": one vivid video prompt paragraph (50-90 words) describing subject motion, camera movement, lighting, atmosphere, pacing, and mood. No markdown.
- "shots": array of exactly 3 concise strings describing Shot 1 (Opening), Shot 2 (Action/Reveal), Shot 3 (Closing frame).`;

    let rawText = '';
    try {
      const ai = getAiClient();
      const interaction = await ai.interactions.create(
        {
          model: 'gemini-3.5-flash-lite',
          input: promptBody,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        },
        { timeout: 20000 }
      );
      rawText = (interaction.output_text || '').trim();
    } catch (gemErr) {
      if (isFreeLlmConfigured()) {
        rawText = (
          await generateFreeLlmText({
            prompt: promptBody,
            model: 'auto:fast',
            timeoutMs: 25000,
          })
        ).trim();
      } else {
        throw gemErr;
      }
    }
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();

    let parsed: { headline?: string; enhancedPrompt?: string; shots?: string[] } = {};
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = {
        headline: idea.split(/\s+/).slice(0, 5).join(' '),
        enhancedPrompt: rawText.slice(0, 2000),
      };
    }

    const enhancedPrompt =
      typeof parsed.enhancedPrompt === 'string' && parsed.enhancedPrompt.trim()
        ? parsed.enhancedPrompt.trim().slice(0, 2800)
        : idea;
    const headline =
      typeof parsed.headline === 'string' && parsed.headline.trim()
        ? parsed.headline.trim().slice(0, 64)
        : idea.split(/\s+/).slice(0, 5).join(' ');
    const shots = Array.isArray(parsed.shots)
      ? parsed.shots.filter((s): s is string => typeof s === 'string' && Boolean(s.trim())).slice(0, 3)
      : undefined;

    res.json({ headline, enhancedPrompt, shots });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});


function sanitizeGeneratedSvg(raw: string): string | null {
  const match = raw.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0];

  // Strip dangerous container elements completely
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?(?:<\/embed>|\/?>)/gi, '')
    .replace(/<link[^>]*\/?>/gi, '')
    .replace(/<use[^>]*\/?>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  // Strip inline event handlers and external/dangerous URL attributes
  svg = svg
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+(?:xlink:)?href\s*=\s*(?:"(?!#)[^"]*"|'(?!#)[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+src\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Strip accidental AI/platform watermark or trademark <text> nodes
  svg = svg.replace(
    /<text\b[^>]*>([\s\S]*?)<\/text>/gi,
    (fullMatch, innerText: string) => {
      const plain = innerText.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      if (
        /\b(pollinations(?:\.ai)?|made with|created with|powered by|generated by|ai[\s-]?generated|watermark|trademark|midjourney|dall-?e|stable diffusion|openai|gemini|chanakya\s*ai|ovysha|lumina\s*ai)\b/i.test(
          plain
        )
      ) {
        return '';
      }
      return fullMatch;
    }
  );

  // Guarantee xmlns and viewBox on root <svg>
  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg viewBox="0 0 800 600"');
  }
  if (svg.length < 80 || svg.length > 180_000) return null;
  return svg;
}

// Charge Studio image (10 credits) or video export (50 credits, max 10 seconds)
app.post('/api/media/studio-charge', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const mediaType = req.body?.type === 'video' ? 'video' : req.body?.type === 'image' ? 'image' : null;
  if (!mediaType) {
    res.status(400).json({ error: 'Specify media type: image or video.' });
    return;
  }
  const durationSec = Number(req.body?.durationSec ?? 5);
  if (mediaType === 'video' && (!Number.isFinite(durationSec) || durationSec < 1 || durationSec > MAX_VIDEO_DURATION_SEC)) {
    res.status(400).json({
      error: `Video duration must be between 1 and ${MAX_VIDEO_DURATION_SEC} seconds max.`,
    });
    return;
  }

  const bucketKey = `uid_${verified.uid}`;
  const callerPlan: 'free' | 'pro' = await fetchUserPlanFromFirestore(verified);
  const cost = mediaType === 'video' ? CREDIT_COSTS.video : CREDIT_COSTS.image;
  const quota = consumeMonthlyCredits(bucketKey, callerPlan, cost);

  res.json({
    ok: true,
    cost,
    maxVideoDurationSec: MAX_VIDEO_DURATION_SEC,
    usage: {
      month: quota.month,
      dailyUsed: quota.used,
      dailyLimit: quota.limit,
      bonusCredits: quota.bonusCredits,
      remaining: quota.remaining,
      plan: callerPlan,
    },
  });
});

function detectArtworkCanvas(prompt: string): { width: number; height: number; ratioLabel: string } {
  const q = prompt.toLowerCase();
  if (/\b(logo|dp|profile|avatar|icon|emblem|badge|sticker|square|1:1|instagram post|insta post)\b/.test(q)) {
    return { width: 1024, height: 1024, ratioLabel: '1:1' };
  }
  if (/\b(reel|story|stories|status|vertical|portrait|mobile wallpaper|phone wallpaper|shorts|9:16|poster|flyer|invitation|card)\b/.test(q)) {
    return { width: 768, height: 1024, ratioLabel: '3:4' };
  }
  if (/\b(thumbnail|youtube|banner|header|cover|desktop wallpaper|landscape|widescreen|16:9|presentation|slide)\b/.test(q)) {
    return { width: 1280, height: 720, ratioLabel: '16:9' };
  }
  return { width: 1024, height: 768, ratioLabel: '4:3' };
}

const GENERATED_IMAGES_DIR = path.join(process.cwd(), 'data', 'generated-images');
const GENERATED_VIDEOS_DIR = path.join(process.cwd(), 'data', 'generated-videos');
try {
  fs.mkdirSync(GENERATED_IMAGES_DIR, { recursive: true });
  fs.mkdirSync(GENERATED_VIDEOS_DIR, { recursive: true });
} catch {
  // handled lazily on write
}

function resolveAspectDimensions(ratio?: string, prompt?: string): {
  width: number;
  height: number;
  ratioLabel: '1:1' | '16:9' | '9:16' | '4:3';
} {
  const r = String(ratio || '').trim();
  if (r === '16:9') return { width: 1280, height: 720, ratioLabel: '16:9' };
  if (r === '9:16') return { width: 720, height: 1280, ratioLabel: '9:16' };
  if (r === '4:3') return { width: 1024, height: 768, ratioLabel: '4:3' };
  if (r === '1:1') return { width: 1024, height: 1024, ratioLabel: '1:1' };
  const auto = detectArtworkCanvas(prompt || '');
  const label =
    auto.ratioLabel === '16:9' || auto.ratioLabel === '9:16' || auto.ratioLabel === '1:1'
      ? auto.ratioLabel
      : '4:3';
  return { width: auto.width, height: auto.height, ratioLabel: label };
}

// Serve saved free generated images (persisted on server disk so chat history stays crisp & lightweight)
app.get('/api/media/generated/:filename', (req: Request, res: Response) => {
  const rawName = String(req.params.filename || '').trim();
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|svg)$/.test(rawName)) {
    res.status(400).json({ error: 'Invalid image name.' });
    return;
  }
  const fullPath = path.resolve(GENERATED_IMAGES_DIR, rawName);
  if (!fullPath.startsWith(GENERATED_IMAGES_DIR + path.sep) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  const ext = path.extname(rawName).toLowerCase();
  const mime =
    ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : 'image/jpeg';
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(fullPath);
});

app.get('/api/media/videos/:filename', (req: Request, res: Response) => {
  const rawName = String(req.params.filename || '').trim();
  if (!/^[a-zA-Z0-9_-]+\.(mp4|webm)$/.test(rawName)) {
    res.status(400).json({ error: 'Invalid video name.' });
    return;
  }
  const fullPath = path.resolve(GENERATED_VIDEOS_DIR, rawName);
  if (!fullPath.startsWith(GENERATED_VIDEOS_DIR + path.sep) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Video not found.' });
    return;
  }
  const ext = path.extname(rawName).toLowerCase();
  res.setHeader('Content-Type', ext === '.webm' ? 'video/webm' : 'video/mp4');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(fullPath);
});

app.post('/api/media/generate-video', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;

  const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 900) : '';
  const style = typeof req.body?.style === 'string' ? req.body.style.trim().slice(0, 40) : 'Cinematic';
  const rawRatio = typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio.trim() : '16:9';
  const aspectRatio = ALLOWED_ASPECT_RATIOS.has(rawRatio) ? rawRatio : '16:9';
  const rawDur = Number(req.body?.durationSec ?? 6);
  const durationSec = Number.isFinite(rawDur)
    ? Math.min(MAX_VIDEO_DURATION_SEC, Math.max(1, Math.round(rawDur)))
    : 6;
  const gatewayModel = sanitizeGatewayModelId(req.body?.gatewayModel);

  if (!rawPrompt) {
    res.status(400).json({ error: 'Please describe the video you want to create.' });
    return;
  }

  const bucketKey = `uid_${verified.uid}`;
  const callerPlan: 'free' | 'pro' = await fetchUserPlanFromFirestore(verified);
  const quota = consumeMonthlyCredits(bucketKey, callerPlan, CREDIT_COSTS.video);

  const composedPrompt = `${rawPrompt}. ${style} cinematography, smooth natural motion, crisp lighting, zero watermark`;

  if (isFreeLlmConfigured()) {
    try {
      const videoResult = await generateFreeLlmVideo({
        prompt: composedPrompt,
        durationSec,
        aspectRatio,
        model: gatewayModel,
      });
      if (videoResult) {
        fs.mkdirSync(GENERATED_VIDEOS_DIR, { recursive: true });
        const fileName = `vid_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}.${videoResult.ext}`;
        const outPath = path.resolve(GENERATED_VIDEOS_DIR, fileName);
        if (outPath.startsWith(GENERATED_VIDEOS_DIR + path.sep)) {
          fs.writeFileSync(outPath, videoResult.buffer);
          const videoUrl = `/api/media/videos/${fileName}`;
          res.json({
            ok: true,
            videoUrl,
            mimeType: videoResult.mimeType,
            durationSec,
            aspectRatio,
            provider: 'freellmapi',
            usage: {
              month: quota.month,
              dailyUsed: quota.used,
              dailyLimit: quota.limit,
              plan: callerPlan,
            },
          });
          return;
        }
      }
    } catch (err) {
      console.warn('[generate-video] FreeLLMAPI fallback to Studio Canvas mode:', err);
    }
  }

  res.json({
    ok: false,
    fallbackMode: 'studio',
    durationSec,
    aspectRatio,
    message: isFreeLlmConfigured()
      ? 'Video model busy — using instant Canvas Studio export.'
      : 'FreeLLMAPI video engine pending Secret setup — using instant Canvas Studio export.',
    usage: {
      month: quota.month,
      dailyUsed: quota.used,
      dailyLimit: quota.limit,
      plan: callerPlan,
    },
  });
});

// ChatGPT-style FREE HD inline image generation (Gemini prompt enhancer + free Pollinations HD JPEG + SVG fallback)
app.post('/api/media/generate-image', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;

  const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 900) : '';
  const style = typeof req.body?.style === 'string' ? req.body.style.trim().slice(0, 40) : '';
  const ratio = typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio.trim() : '';
  const previousPrompt =
    typeof req.body?.previousPrompt === 'string' ? req.body.previousPrompt.trim().slice(0, 600) : '';

  if (!rawPrompt) {
    res.status(400).json({ error: 'Please describe the image you want to create.' });
    return;
  }

  const bucketKey = `uid_${verified.uid}`;
  const callerPlan: 'free' | 'pro' = await fetchUserPlanFromFirestore(verified);
  const quota = consumeMonthlyCredits(bucketKey, callerPlan, CREDIT_COSTS.image);
  const canvas = resolveAspectDimensions(ratio, `${rawPrompt} ${style}`);

  const previousSvg =
    typeof req.body?.previousSvg === 'string' && req.body.previousSvg.trim().startsWith('<svg')
      ? req.body.previousSvg.trim().slice(0, 120_000)
      : '';

  const styleHintMap: Record<string, string> = {
    photo: 'ultra-realistic DSLR photography, natural lighting, sharp depth of field, rich realistic textures',
    poster: 'professional graphic design poster, bold clean composition, dramatic lighting, crisp focal subject, vibrant high-contrast palette',
    logo: 'minimal modern iconic vector logo, clean geometric silhouette, balanced symmetry, crisp solid backdrop, Behance brand identity quality',
    anime: 'cinematic anime illustration, lush lighting, expressive atmosphere, detailed sky and reflections',
    '3d': 'clean 3D studio render, soft global illumination, tactile materials, smooth bevels, modern sleek aesthetic',
  };
  const styleBoost = styleHintMap[style.toLowerCase()] || 'high-detail cinematic visual composition, crisp focus, rich balanced lighting';

  // Step 1: Quickly enhance user's Hinglish/Hindi/English prompt into a sharp English visual prompt via free Gemini Lite
  let enhancedPrompt = rawPrompt;
  let shortTitle =
    rawPrompt
      .replace(/^\/(?:image|poster|logo|draw)\s*/i, '')
      .replace(/(?:please|make|create|draw|generate|banao|bna do|bana do|bna de|bana de|ek|a|an|image|photo|pic|picture|of|ki|ka|ke|edit|change|kar do|kro|karo)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 48) || 'Artwork';

  try {
    const ai = getAiClient();
    const enhanceInput = previousPrompt
      ? `Original image concept:\n${previousPrompt}\n\nRequested update/edit:\n${rawPrompt}\n\nPreferred visual style: ${styleBoost}\nSTRICT: Do NOT mention any AI watermark, trademark, brand logo, signature, URL, or "made with/generated by" text.\nReturn a JSON object with {"prompt": "...detailed English image prompt...", "title": "2 to 5 word English title"}.`
      : `User request (may be Hinglish/Hindi/English):\n${rawPrompt}\n\nPreferred visual style: ${styleBoost}\nSTRICT: Do NOT mention any AI watermark, trademark, brand logo, signature, URL, or "made with/generated by" text.\nReturn a JSON object with {"prompt": "...detailed English image prompt (max 65 words, vivid visual details, clean borderless art with NO watermarks or signatures, accurate Indian context if mentioned)...", "title": "2 to 5 word title"}.`;

    const enhancedRes = await ai.interactions.create(
      {
        model: 'gemini-3.5-flash-lite',
        system_instruction:
          'You are an expert visual art director. Convert user image ideas (English, Hindi, or Hinglish) into vivid, crisp English prompts with zero watermarks, zero AI trademarks, zero signatures, and zero platform logos. Respond with valid JSON ONLY: {"prompt": "...", "title": "..."}.',
        input: enhanceInput,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      },
      { timeout: 12000 }
    );
    const cleanedJson = (enhancedRes.output_text || '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    const parsed = JSON.parse(cleanedJson) as { prompt?: string; title?: string };
    if (parsed.prompt && parsed.prompt.trim().length > 10) {
      enhancedPrompt = parsed.prompt.trim().slice(0, 500);
    }
    if (parsed.title && parsed.title.trim().length > 1) {
      shortTitle = parsed.title.trim().slice(0, 48);
    }
  } catch {
    enhancedPrompt = previousPrompt
      ? `${previousPrompt}, updated with: ${rawPrompt}. ${styleBoost}, no watermark, no logo, no signature`
      : `${rawPrompt}. ${styleBoost}, no watermark, no logo, no signature`;
  }

  try {
    fs.mkdirSync(GENERATED_IMAGES_DIR, { recursive: true });
    runtimeMetrics.totalEnhancedPrompts += 1;

    // Step 2: Optional clean watermark-free HD raster providers (only used when their server API key is configured;
    // anonymous Pollinations is intentionally NOT used because it forces a white pollinations.ai watermark!)
    const rasterW = Math.min(1024, Math.max(512, Math.round(canvas.width / 64) * 64));
    const rasterH = Math.min(1024, Math.max(512, Math.round(canvas.height / 64) * 64));
    const cleanPrompt = `${enhancedPrompt}, clean image, no watermark, no signature, no AI logo, no trademark`;
    const requestedImageModel = sanitizeGatewayModelId(req.body?.gatewayModel);

    // Priority 1: FreeLLMAPI gateway image generation (uses configured FreeLLMAPI token pool first)
    if (isFreeLlmConfigured() && !previousSvg) {
      const gwImg = await generateFreeLlmImage({
        prompt: cleanPrompt,
        width: rasterW,
        height: rasterH,
        model: requestedImageModel,
      });
      if (gwImg) {
        const fileName = `img_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}.${gwImg.ext}`;
        const outPath = path.resolve(GENERATED_IMAGES_DIR, fileName);
        if (outPath.startsWith(GENERATED_IMAGES_DIR + path.sep)) {
          fs.writeFileSync(outPath, gwImg.buffer);
          const url = `/api/media/generated/${fileName}`;
          res.json({
            url,
            dataUrl: url,
            title: shortTitle,
            enhancedPrompt,
            width: rasterW,
            height: rasterH,
            ratio: canvas.ratioLabel,
            provider: 'hd-photo',
            engine: 'freellmapi',
            edited: Boolean(previousPrompt),
            usage: { dailyUsed: quota.used, dailyLimit: quota.limit, plan: callerPlan },
          });
          return;
        }
      }
    }

    const nvidiaKey = (process.env.NVIDIA_API_KEY || '').trim();
    if (nvidiaKey) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        const nvResp = await fetch('https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${nvidiaKey}`,
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            prompt: cleanPrompt,
            width: rasterW,
            height: rasterH,
            steps: 4,
            seed: Math.floor(Math.random() * 99999999),
          }),
        });
        clearTimeout(timer);
        if (nvResp.ok) {
          const nvJson = (await nvResp.json()) as { artifacts?: Array<{ base64?: string }> };
          const b64 = nvJson?.artifacts?.[0]?.base64;
          if (b64 && b64.length > 1000) {
            const buf = Buffer.from(b64, 'base64');
            const fileName = `img_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}.jpg`;
            fs.writeFileSync(path.join(GENERATED_IMAGES_DIR, fileName), buf);
            const url = `/api/media/generated/${fileName}`;
            res.json({
              url,
              dataUrl: url,
              title: shortTitle,
              enhancedPrompt,
              width: rasterW,
              height: rasterH,
              ratio: canvas.ratioLabel,
              provider: 'hd-photo',
              edited: Boolean(previousPrompt),
              usage: { dailyUsed: quota.used, dailyLimit: quota.limit, plan: callerPlan },
            });
            return;
          }
        }
      } catch {
        // Fall through to next watermark-free provider
      }
    }

    const hfToken = (process.env.HF_TOKEN || '').trim();
    if (hfToken) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        const hfResp = await fetch('https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${hfToken}`,
            'Content-Type': 'application/json',
            Accept: 'image/png,image/jpeg',
          },
          body: JSON.stringify({
            inputs: cleanPrompt,
            parameters: { width: rasterW, height: rasterH },
          }),
        });
        clearTimeout(timer);
        const ct = hfResp.headers.get('content-type') || '';
        if (hfResp.ok && ct.startsWith('image/')) {
          const arrBuf = await hfResp.arrayBuffer();
          if (arrBuf.byteLength > 4096) {
            const ext = ct.includes('png') ? 'png' : 'jpg';
            const fileName = `img_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
            fs.writeFileSync(path.join(GENERATED_IMAGES_DIR, fileName), Buffer.from(arrBuf));
            const url = `/api/media/generated/${fileName}`;
            res.json({
              url,
              dataUrl: url,
              title: shortTitle,
              enhancedPrompt,
              width: rasterW,
              height: rasterH,
              ratio: canvas.ratioLabel,
              provider: 'hd-photo',
              edited: Boolean(previousPrompt),
              usage: { dailyUsed: quota.used, dailyLimit: quota.limit, plan: callerPlan },
            });
            return;
          }
        }
      } catch {
        // Fall through to next watermark-free provider
      }
    }

    const pollinationsKey = (process.env.POLLINATIONS_API_KEY || '').trim();
    if (pollinationsKey) {
      try {
        const seed = Math.floor(Math.random() * 99999999);
        const pollUrl = `https://gen.pollinations.ai/image/${encodeURIComponent(cleanPrompt)}?width=${rasterW}&height=${rasterH}&seed=${seed}&nologo=true&enhance=false`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        const pollResp = await fetch(pollUrl, {
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${pollinationsKey}`,
            Accept: 'image/jpeg,image/png,image/*;q=0.8',
          },
        });
        clearTimeout(timer);
        const ct = pollResp.headers.get('content-type') || '';
        if (pollResp.ok && ct.startsWith('image/')) {
          const arrBuf = await pollResp.arrayBuffer();
          if (arrBuf.byteLength > 4096) {
            const ext = ct.includes('png') ? 'png' : 'jpg';
            const fileName = `img_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
            fs.writeFileSync(path.join(GENERATED_IMAGES_DIR, fileName), Buffer.from(arrBuf));
            const url = `/api/media/generated/${fileName}`;
            res.json({
              url,
              dataUrl: url,
              title: shortTitle,
              enhancedPrompt,
              width: rasterW,
              height: rasterH,
              ratio: canvas.ratioLabel,
              provider: 'hd-photo',
              edited: Boolean(previousPrompt),
              usage: { dailyUsed: quota.used, dailyLimit: quota.limit, plan: callerPlan },
            });
            return;
          }
        }
      } catch {
        // Fall through to watermark-free Gemini SVG artwork
      }
    }

    // Step 3: Default — 100% FREE, instant, ZERO watermark / ZERO AI trademark gallery-grade vector artwork via Gemini
    const ai = getAiClient();
    const artSystem = [
      'You are a senior Behance / Dribbble editorial illustrator and brand designer.',
      `Output ONLY a single complete standalone valid SVG: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${canvas.width} ${canvas.height}">...</svg>.`,
      'NO markdown fences, NO commentary outside <svg>.',
      'STRICT NO-WATERMARK RULE: NEVER add any AI logo, trademark, watermark, signature, URL, footer credit, "Made with", "Generated by", "Chanakya", "Gemini", "Pollinations", or corner badge text anywhere in the SVG.',
      'Art Direction: build atmospheric depth (background -> midground -> hero subject -> foreground accents -> rim lighting), rich multi-stop <linearGradient>/<radialGradient> fills, soft <filter><feGaussianBlur> glows, 35+ expressive well-proportioned curved <path> elements, refined color harmony, and crisp typography ONLY when the user requested a poster/logo title.',
      'Never include <script>, <image>, <foreignObject>, <style>, <use>, external URLs, or event handlers.',
    ].join('\n');

    const artInput = previousSvg
      ? `Update and refine the existing SVG artwork below cleanly. NEVER add any watermark, AI trademark, signature, or brand badge.\n\nRequested edit:\n${rawPrompt}\n\nExisting SVG:\n${previousSvg}`
      : `Create a gallery-grade, richly shaded, vibrant digital vector illustration (viewBox="0 0 ${canvas.width} ${canvas.height}") for:\n${enhancedPrompt}`;

    const tryGenerateVector = async (model: string, thinkingLevel: 'low' | 'minimal', timeoutMs: number) => {
      const resp = await ai.interactions.create(
        {
          model,
          system_instruction: artSystem,
          input: artInput,
          generation_config: { thinking_level: thinkingLevel },
          store: false,
        },
        { timeout: timeoutMs }
      );
      const cleaned = (resp.output_text || '')
        .trim()
        .replace(/^```(?:svg|xml|html)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();
      return sanitizeGeneratedSvg(cleaned);
    };

    let safeSvg: string | null = null;
    try {
      safeSvg = await tryGenerateVector('gemini-helium', 'low', 38000);
    } catch (primaryErr) {
      console.warn('[generate-image] gemini-helium failed, retrying with flash-lite:', primaryErr);
    }

    if (!safeSvg) {
      try {
        safeSvg = await tryGenerateVector('gemini-3.5-flash-lite', 'minimal', 30000);
      } catch (fallbackErr) {
        console.error('[generate-image] flash-lite fallback failed:', fallbackErr);
      }
    }

    if (!safeSvg) {
      res.status(502).json({
        error: 'Could not generate an image for that prompt right now. Please try again with clearer visual details.',
      });
      return;
    }

    const fileName = `art_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}.svg`;
    fs.writeFileSync(path.join(GENERATED_IMAGES_DIR, fileName), safeSvg, 'utf-8');
    const url = `/api/media/generated/${fileName}`;

    res.json({
      url,
      dataUrl: url,
      svg: safeSvg,
      title: shortTitle,
      enhancedPrompt,
      width: canvas.width,
      height: canvas.height,
      ratio: canvas.ratioLabel,
      provider: 'vector',
      edited: Boolean(previousPrompt),
      usage: {
        dailyUsed: quota.used,
        dailyLimit: quota.limit,
        plan: callerPlan,
      },
    });
  } catch (err) {
    console.error('[generate-image] fatal error:', err);
    runtimeMetrics.totalErrors += 1;
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/media/generate-svg', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 800) : '';
  const previousSvg =
    typeof req.body?.previousSvg === 'string' && req.body.previousSvg.trim().startsWith('<svg')
      ? req.body.previousSvg.trim().slice(0, 120_000)
      : '';
  if (!prompt) {
    res.status(400).json({ error: 'Please describe the image you want to create.' });
    return;
  }

  const bucketKey = `uid_${verified.uid}`;
  const callerPlan: 'free' | 'pro' = await fetchUserPlanFromFirestore(verified);
  const quota = consumeMonthlyCredits(bucketKey, callerPlan, CREDIT_COSTS.image);

  const prevViewBoxMatch = previousSvg.match(/viewBox\s*=\s*["']\s*0\s+0\s+(\d+)\s+(\d+)\s*["']/i);
  const canvas =
    previousSvg && prevViewBoxMatch
      ? {
          width: Math.min(2048, Math.max(400, Number(prevViewBoxMatch[1]) || 1024)),
          height: Math.min(2048, Math.max(400, Number(prevViewBoxMatch[2]) || 768)),
          ratioLabel: 'custom',
        }
      : detectArtworkCanvas(prompt);

  const artSystem = [
    `You are a senior Behance / Dribbble editorial illustrator, brand designer, and digital artist.`,
    `Output ONLY a single complete, standalone, valid SVG illustration: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${canvas.width} ${canvas.height}">...</svg>.`,
    'NO markdown fences, NO commentary, NO text outside the <svg> tag.',
    'Art Direction for Gallery-Grade Visual Quality:',
    '- Build true atmospheric depth using background -> midground -> hero subject -> foreground accents -> rim lighting & soft ambient glows.',
    '- Use rich multi-stop <linearGradient> and <radialGradient> fills inside <defs>, plus subtle <filter> with <feGaussianBlur> for realistic glows, soft shadows, and luminous halos.',
    '- Craft expressive, well-proportioned curved <path> silhouettes, layered shading planes, specular highlights, and delicate geometric/botanical/particle accents (35+ well-crafted visual elements).',
    '- Choose a refined, harmonious 60-30-10 color palette with strong figure-ground contrast — never muddy, flat, or childish.',
    '- If the user asks for a poster, thumbnail, card, banner, or logo with text, set crisp bold typography using clean web-safe font families (system-ui, Georgia, sans-serif) with strong contrast and balanced padding inside the safe zone.',
    '- STRICT NO-WATERMARK RULE: NEVER add any AI logo, trademark, watermark, signature, URL, footer credit, "Made with", "Generated by", "Chanakya", "Gemini", "Pollinations", or corner badge text anywhere in the SVG.',
    '- Never include <script>, <image>, <foreignObject>, <style>, <use>, external URLs, or inline event handlers.',
  ].join('\n');

  const artInput = previousSvg
    ? `Update and refine the existing SVG artwork below according to the user's request. Keep the overall composition strong and intact while cleanly applying the requested changes. Return the complete updated <svg viewBox="0 0 ${canvas.width} ${canvas.height}">...</svg>.\n\nRequested edit:\n${prompt}\n\nExisting SVG:\n${previousSvg}`
    : `Create a gallery-quality, richly shaded, vibrant digital vector illustration (viewBox="0 0 ${canvas.width} ${canvas.height}") for this prompt:\n${prompt}`;

  try {
    runtimeMetrics.totalEnhancedPrompts += 1;
    const ai = getAiClient();

    let interaction;
    try {
      interaction = await ai.interactions.create(
        {
          model: 'gemini-helium',
          system_instruction: artSystem,
          input: artInput,
          generation_config: { thinking_level: 'low' },
          store: false,
        },
        { timeout: 55000 }
      );
    } catch {
      interaction = await ai.interactions.create(
        {
          model: 'gemini-3.5-flash-lite',
          system_instruction: artSystem,
          input: artInput,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        },
        { timeout: 35000 }
      );
    }

    const rawText = (interaction.output_text || '').trim();
    const cleaned = rawText
      .replace(/^```(?:svg|xml|html)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    const safeSvg = sanitizeGeneratedSvg(cleaned);
    if (!safeSvg) {
      res.status(502).json({
        error: 'Could not render clean artwork for that prompt. Try describing clearer visual details.',
      });
      return;
    }

    const vb = safeSvg.match(/viewBox\s*=\s*["']\s*0\s+0\s+(\d+)\s+(\d+)\s*["']/i);
    const outW = vb ? Math.min(2048, Math.max(400, Number(vb[1]) || canvas.width)) : canvas.width;
    const outH = vb ? Math.min(2048, Math.max(400, Number(vb[2]) || canvas.height)) : canvas.height;
    const dataUrl = `data:image/svg+xml;base64,${Buffer.from(safeSvg, 'utf-8').toString('base64')}`;
    const shortTitle =
      prompt
        .replace(/(?:please|make|create|draw|generate|banao|bna do|bana do|ek|a|an|image|photo|pic|picture|of|ki|ka|ke|edit|change|kar do|kro|karo)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 48) || 'EVARADO Artwork';

    res.json({
      title: shortTitle,
      svg: safeSvg,
      dataUrl,
      width: outW,
      height: outH,
      edited: Boolean(previousSvg),
      usage: {
        dailyUsed: quota.used,
        dailyLimit: quota.limit,
        plan: callerPlan,
      },
    });
  } catch (err) {
    runtimeMetrics.totalErrors += 1;
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

const TRANSFORM_MODES: Record<string, string> = {
  easier:
    'Rewrite this in ChatGPT’s clear, natural, easy-to-understand style. Drop jargon, use one everyday analogy if helpful, and keep sentences short and smooth. Match the original language.',
  basic:
    'Explain this from scratch in 3–5 very short, plain everyday sentences with zero technical jargon and one simple real-life example. Match the original language.',
  example:
    'Keep the core idea clear and show 2 natural, relatable real-world examples (Indian daily life where it fits) with a brief plain takeaway. Match the original language.',
  eli5: 'Explain this simply so a 10-year-old gets it right away using one clear everyday analogy and short natural sentences.',
  bullets: 'Summarize this into 4 to 6 clean, concise bullet points starting with bold key phrases. No fluff.',
  hinglish: 'Rewrite this naturally in smooth, friendly Hinglish (Hindi in Roman letters mixed naturally with everyday English) — calm and conversational.',
  formal: 'Rewrite this in clean, polished, professional English suitable for an email, client, or workplace message.',
  tweet: 'Distill the main idea into one crisp, natural post under 260 characters with zero spammy hashtags.',
};

app.post('/api/transform', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 6000) : '';
  const mode = typeof req.body?.mode === 'string' ? req.body.mode.trim().toLowerCase() : 'bullets';
  const instruction = TRANSFORM_MODES[mode];
  if (!text || !instruction) {
    res.status(400).json({ error: 'Provide response text and a valid transform mode.' });
    return;
  }

  const bucketKey = `uid_${verified.uid}`;
  const callerPlan: 'free' | 'pro' = await fetchUserPlanFromFirestore(verified);
  const quota = consumeMonthlyCredits(bucketKey, callerPlan, CREDIT_COSTS.chat);

  try {
    runtimeMetrics.totalChats += 1;
    let rewritten = '';
    try {
      const ai = getAiClient();
      const interaction = await ai.interactions.create(
        {
          model: 'gemini-3.5-flash-lite',
          system_instruction: `${instruction} Return ONLY the rewritten text.`,
          input: text,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        },
        { timeout: 20000 }
      );
      rewritten = (interaction.output_text || '').trim();
    } catch (gemErr) {
      if (isFreeLlmConfigured()) {
        rewritten = (
          await generateFreeLlmText({
            prompt: text,
            systemInstruction: `${instruction} Return ONLY the rewritten text.`,
            model: 'auto:fast',
            timeoutMs: 25000,
          })
        ).trim();
      } else {
        throw gemErr;
      }
    }
    res.json({
      mode,
      result: rewritten,
      usage: { dailyUsed: quota.used, dailyLimit: quota.limit, plan: callerPlan },
    });
  } catch (err) {
    runtimeMetrics.totalErrors += 1;
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/toolkit', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const tool = typeof req.body?.tool === 'string' ? req.body.tool.trim() : '';
  const input = typeof req.body?.input === 'string' ? req.body.input.trim().slice(0, 2000) : '';
  const optionA = typeof req.body?.optionA === 'string' ? req.body.optionA.trim().slice(0, 60) : '';
  const optionB = typeof req.body?.optionB === 'string' ? req.body.optionB.trim().slice(0, 60) : '';

  if (!input) {
    res.status(400).json({ error: 'Please fill in your topic or message first.' });
    return;
  }

  let system = '';
  let prompt = '';
  if (tool === 'script') {
    system =
      'You are a top viral content strategist for Indian and global creators. Format cleanly in Markdown with these exact sections:\n### 3 Scroll-Stopping Hooks\n### Timed Script\n### Caption & Hashtags\nKeep pacing energetic, realistic, and ready to film immediately.';
    prompt = `Platform: ${optionA || 'Instagram Reel / YouTube Shorts'}\nStyle/Vibe: ${optionB || 'High-Energy'}\nTopic: ${input}`;
  } else if (tool === 'reply') {
    system =
      'You are a sharp communication coach. Write 2 ready-to-send reply options in Markdown:\n### Option 1 — Balanced\n### Option 2 — Short & Direct\nNo extra lecturing or meta commentary.';
    prompt = `Tone: ${optionA || 'Polite & Professional'}\nLanguage: ${optionB || 'Match message language'}\nMessage received:\n${input}`;
  } else if (tool === 'finance') {
    system =
      'You are a practical Indian personal-finance explainer (INR ₹). Give 3 concise, actionable bullet tips based on the exact numbers provided—no fluff, include a brief reminder that this is educational info not certified financial advice.';
    prompt = input;
  } else {
    res.status(400).json({ error: 'Unknown toolbox tool.' });
    return;
  }

  const bucketKey = `uid_${verified.uid}`;
  const callerPlan: 'free' | 'pro' = await fetchUserPlanFromFirestore(verified);
  const quota = consumeMonthlyCredits(bucketKey, callerPlan, CREDIT_COSTS.chat);

  try {
    runtimeMetrics.totalChats += 1;
    let outText = '';
    try {
      const ai = getAiClient();
      const interaction = await ai.interactions.create(
        {
          model: 'gemini-3.5-flash-lite',
          system_instruction: system,
          input: prompt,
          generation_config: { thinking_level: 'low' },
          store: false,
        },
        { timeout: 25000 }
      );
      outText = (interaction.output_text || '').trim();
    } catch (gemErr) {
      if (isFreeLlmConfigured()) {
        outText = (
          await generateFreeLlmText({
            prompt,
            systemInstruction: system,
            model: 'auto',
            timeoutMs: 30000,
          })
        ).trim();
      } else {
        throw gemErr;
      }
    }
    res.json({
      tool,
      result: outText,
      usage: { dailyUsed: quota.used, dailyLimit: quota.limit, plan: callerPlan },
    });
  } catch (err) {
    runtimeMetrics.totalErrors += 1;
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ---- YouTube Notes Extraction & Downloadable PDF Hosting ----
const YT_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'music.youtube.com',
]);

function parseYouTubeVideoIdSafe(rawUrl: string): string | null {
  try {
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > 500) return null;
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_YT_HOSTS.has(host)) return null;

    let candidate = '';
    if (host === 'youtu.be') {
      candidate = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (parsed.pathname.startsWith('/watch')) {
      candidate = parsed.searchParams.get('v') || '';
    } else {
      const segs = parsed.pathname.split('/').filter(Boolean);
      if (segs[0] === 'shorts' || segs[0] === 'embed' || segs[0] === 'live' || segs[0] === 'v') {
        candidate = segs[1] || '';
      }
    }
    return YT_VIDEO_ID_RE.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

async function fetchWithTimeout(url: string, timeoutMs = 5000): Promise<globalThis.Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ChanakyaStudyNotes/1.0)',
        'Accept-Language': 'en-IN,hi;q=0.9,en;q=0.8',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYouTubeMetadata(videoId: string): Promise<{
  title: string;
  authorName: string;
}> {
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const r = await fetchWithTimeout(oembedUrl, 4500);
    if (r.ok) {
      const data = (await r.json()) as { title?: unknown; author_name?: unknown };
      return {
        title: typeof data.title === 'string' ? data.title.trim().slice(0, 180) : `YouTube Video ${videoId}`,
        authorName: typeof data.author_name === 'string' ? data.author_name.trim().slice(0, 100) : '',
      };
    }
  } catch {
    // Fall through to safe default
  }
  return { title: `YouTube Video ${videoId}`, authorName: '' };
}

async function fetchYouTubeTranscript(videoId: string): Promise<string> {
  try {
    const watchRes = await fetchWithTimeout(`https://www.youtube.com/watch?v=${videoId}`, 5500);
    if (!watchRes.ok) return '';
    const html = await watchRes.text();
    const match = html.match(/"captionTracks"\s*:\s*(\[[\s\S]*?\])\s*(?:,\s*"|})/);
    if (!match?.[1]) return '';
    const tracks = JSON.parse(match[1]) as Array<{
      baseUrl?: string;
      languageCode?: string;
      kind?: string;
    }>;
    if (!Array.isArray(tracks) || tracks.length === 0) return '';

    const picked =
      tracks.find((t) => t.languageCode?.startsWith('hi') && t.kind !== 'asr') ||
      tracks.find((t) => t.languageCode?.startsWith('en') && t.kind !== 'asr') ||
      tracks.find((t) => t.languageCode?.startsWith('hi')) ||
      tracks.find((t) => t.languageCode?.startsWith('en')) ||
      tracks[0];

    if (!picked?.baseUrl) return '';
    const captionUrl = new URL(picked.baseUrl);
    if (captionUrl.protocol !== 'https:' || !captionUrl.hostname.endsWith('.youtube.com')) {
      return '';
    }
    const xmlRes = await fetchWithTimeout(captionUrl.toString(), 5000);
    if (!xmlRes.ok) return '';
    const raw = await xmlRes.text();
    const lines: string[] = [];

    if (raw.trim().startsWith('{')) {
      try {
        const json = JSON.parse(raw) as {
          events?: Array<{ segs?: Array<{ utf8?: string }> }>;
        };
        for (const ev of json.events || []) {
          const line = (ev.segs || [])
            .map((s) => String(s.utf8 || ''))
            .join('')
            .replace(/\s+/g, ' ')
            .trim();
          if (line) lines.push(line);
        }
      } catch {
        // fall through to XML parsing
      }
    }

    if (lines.length === 0) {
      for (const m of raw.matchAll(/<(?:text|p)[^>]*>([\s\S]*?)<\/(?:text|p)>/g)) {
        const cleaned = decodeXmlEntities(m[1].replace(/<[^>]+>/g, ' '))
          .replace(/\s+/g, ' ')
          .trim();
        if (cleaned) lines.push(cleaned);
      }
    }

    return lines.join(' ').slice(0, 24_000);
  } catch {
    return '';
  }
}

async function fetchYouTubeFrameImages(
  videoId: string
): Promise<Array<{ label: string; dataUrl: string }>> {
  const candidates: Array<{ file: string; label: string }> = [
    { file: 'maxresdefault.jpg', label: 'Cover Slide' },
    { file: 'sddefault.jpg', label: 'Cover Preview' },
    { file: 'hqdefault.jpg', label: 'Main Frame' },
    { file: '1.jpg', label: 'Key Frame 1' },
    { file: '2.jpg', label: 'Key Frame 2' },
    { file: '3.jpg', label: 'Key Frame 3' },
  ];
  const seenHashes = new Set<string>();
  const results: Array<{ label: string; dataUrl: string }> = [];
  let hasCover = false;

  const fetched = await Promise.all(
    candidates.map(async (c) => {
      try {
        const res = await fetchWithTimeout(`https://i.ytimg.com/vi/${videoId}/${c.file}`, 4000);
        if (!res.ok) return null;
        const arr = Buffer.from(await res.arrayBuffer());
        if (arr.length < 2800 || arr[0] !== 0xff || arr[1] !== 0xd8) return null;
        const hash = crypto.createHash('sha1').update(arr).digest('hex');
        return { ...c, buf: arr, hash };
      } catch {
        return null;
      }
    })
  );

  for (const item of fetched) {
    if (!item || seenHashes.has(item.hash)) continue;
    const isCover =
      item.file === 'maxresdefault.jpg' ||
      item.file === 'sddefault.jpg' ||
      item.file === 'hqdefault.jpg';
    if (isCover && hasCover) continue;
    if (isCover) hasCover = true;
    seenHashes.add(item.hash);
    results.push({
      label: item.label,
      dataUrl: `data:image/jpeg;base64,${item.buf.toString('base64')}`,
    });
    if (results.length >= 4) break;
  }

  return results;
}

const PDF_STORAGE_DIR = path.resolve(process.cwd(), '.data', 'pdfs');
const PDF_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_STORED_PDFS = 40;
const MAX_PDF_BYTES = 8 * 1024 * 1024; // 8 MB raw PDF

function ensurePdfDir(): void {
  if (!fs.existsSync(PDF_STORAGE_DIR)) {
    fs.mkdirSync(PDF_STORAGE_DIR, { recursive: true, mode: 0o700 });
  }
}

function pruneOldPdfs(): void {
  try {
    ensurePdfDir();
    const now = Date.now();
    const entries = fs
      .readdirSync(PDF_STORAGE_DIR)
      .filter((name) => /^[a-f0-9]{24}__[a-zA-Z0-9_-]{1,80}\.pdf$/.test(name))
      .map((name) => {
        const full = path.resolve(PDF_STORAGE_DIR, name);
        const stat = fs.statSync(full);
        return { name, full, mtime: stat.mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);

    entries.forEach((entry, idx) => {
      if (now - entry.mtime > PDF_TTL_MS || idx >= MAX_STORED_PDFS) {
        try {
          fs.unlinkSync(entry.full);
        } catch {
          // ignore
        }
      }
    });
  } catch {
    // ignore pruning errors
  }
}

const STUDY_NOTES_JSON_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    subject: { type: 'string' },
    summary: { type: 'string' },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string' },
          bullets: { type: 'array', items: { type: 'string' } },
          example: { type: 'string' },
          keyFormula: { type: 'string' },
        },
        required: ['heading', 'bullets'],
      },
    },
    differencesTable: {
      type: 'object',
      properties: {
        colA: { type: 'string' },
        colB: { type: 'string' },
        rows: {
          type: 'array',
          items: {
            type: 'array',
            items: { type: 'string' },
          },
        },
      },
    },
    examTips: { type: 'array', items: { type: 'string' } },
    flashQuestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          q: { type: 'string' },
          a: { type: 'string' },
        },
        required: ['q', 'a'],
      },
    },
  },
  required: ['title', 'subject', 'summary', 'sections', 'examTips', 'flashQuestions'],
};

function parseStudyNotesJsonLoose(raw: string): Record<string, unknown> {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
    }
    throw new Error('Could not parse structured notes JSON.');
  }
}

function normalizeStudyNotes(raw: Record<string, unknown>, fallbackTitle: string) {
  const toStr = (v: unknown, max = 600) =>
    typeof v === 'string' ? v.trim().slice(0, max) : '';

  const sectionsRaw = Array.isArray(raw.sections) ? raw.sections : [];
  const sections = sectionsRaw
    .map((sec) => {
      const obj = sec && typeof sec === 'object' ? (sec as Record<string, unknown>) : {};
      const heading = toStr(obj.heading, 160);
      const bullets = Array.isArray(obj.bullets)
        ? obj.bullets.map((b) => toStr(b, 420)).filter(Boolean).slice(0, 12)
        : [];
      const example = toStr(obj.example, 400);
      const keyFormula = toStr(obj.keyFormula, 280);
      return {
        heading: heading || 'Key Concept',
        bullets,
        ...(example ? { example } : {}),
        ...(keyFormula ? { keyFormula } : {}),
      };
    })
    .filter((s) => s.bullets.length > 0 || s.example || s.keyFormula)
    .slice(0, 10);

  const summary = toStr(raw.summary, 900);
  if (sections.length === 0 && summary) {
    sections.push({ heading: 'Core Notes', bullets: [summary] });
  }

  let differencesTable:
    | { colA: string; colB: string; rows: string[][] }
    | undefined;
  if (raw.differencesTable && typeof raw.differencesTable === 'object') {
    const dt = raw.differencesTable as Record<string, unknown>;
    const colA = toStr(dt.colA, 80);
    const colB = toStr(dt.colB, 80);
    const rows = Array.isArray(dt.rows)
      ? dt.rows
          .map((r) =>
            Array.isArray(r) ? [toStr(r[0], 240), toStr(r[1], 240)] : null
          )
          .filter((r): r is string[] => Boolean(r && (r[0] || r[1])))
          .slice(0, 10)
      : [];
    if (colA && colB && rows.length > 0) {
      differencesTable = { colA, colB, rows };
    }
  }

  const examTips = Array.isArray(raw.examTips)
    ? raw.examTips.map((t) => toStr(t, 320)).filter(Boolean).slice(0, 8)
    : [];

  const flashQuestions = Array.isArray(raw.flashQuestions)
    ? raw.flashQuestions
        .map((qa) => {
          const obj = qa && typeof qa === 'object' ? (qa as Record<string, unknown>) : {};
          return { q: toStr(obj.q, 280), a: toStr(obj.a, 420) };
        })
        .filter((qa) => qa.q && qa.a)
        .slice(0, 10)
    : [];

  return {
    title: toStr(raw.title, 160) || fallbackTitle,
    subject: toStr(raw.subject, 80) || 'General Studies',
    summary,
    sections,
    ...(differencesTable ? { differencesTable } : {}),
    examTips,
    flashQuestions,
  };
}

function getNotesLanguageInstruction(langPref: 'hi' | 'en' | 'hinglish'): string {
  if (langPref === 'hi') {
    return 'Write ALL notes cleanly in simple, exam-ready Hindi (Devanagari script), keeping standard technical/scientific terms or formulas in English brackets where helpful.';
  }
  if (langPref === 'en') {
    return 'Write ALL notes cleanly in crisp, clear, exam-ready English.';
  }
  return 'Write ALL notes in clear, student-friendly Hinglish (natural mix of simple Hindi and English terms written in Roman script, easy to memorize for Indian exams).';
}

async function generateStructuredStudyNotes(userPrompt: string, fallbackTitle: string) {
  const ai = getAiClient();
  const baseSys =
    'You are EVARADO, an expert Indian exam & study notes author. Return STRICT JSON matching the requested schema with clear, accurate, syllabus-ready revision notes. Never fabricate fake timestamps or quotes. Never include markdown asterisks (**).';

  try {
    const interaction = await ai.interactions.create(
      {
        model: 'gemini-helium',
        system_instruction: baseSys,
        input: userPrompt,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: STUDY_NOTES_JSON_SCHEMA,
        },
        store: false,
      },
      { timeout: 45000 }
    );
    return normalizeStudyNotes(parseStudyNotesJsonLoose(interaction.output_text || ''), fallbackTitle);
  } catch (firstErr) {
    const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
    if (/429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(firstMsg)) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
    const fallback = await ai.interactions.create(
      {
        model: 'gemini-3.5-flash-lite',
        system_instruction:
          'You are EVARADO, an expert Indian exam & study notes author. Respond with ONLY valid raw JSON (no markdown fences) with keys: title (string), subject (string), summary (string), sections (array of {heading, bullets: string[], example?: string, keyFormula?: string}), optional differencesTable ({colA, colB, rows: string[][]}), examTips (string[]), flashQuestions (array of {q, a}). Never use ** markdown inside strings.',
        input: userPrompt,
        store: false,
      },
      { timeout: 40000 }
    );
    return normalizeStudyNotes(parseStudyNotesJsonLoose(fallback.output_text || ''), fallbackTitle);
  }
}

app.post('/api/youtube-notes', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;

  const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const langPref =
    req.body?.language === 'hi' || req.body?.language === 'en' || req.body?.language === 'hinglish'
      ? req.body.language
      : 'hinglish';
  const topicHint =
    typeof req.body?.topicHint === 'string' ? req.body.topicHint.trim().slice(0, 240) : '';

  const videoId = parseYouTubeVideoIdSafe(rawUrl);
  if (!videoId) {
    res.status(400).json({
      error: 'Please paste a valid YouTube video URL (youtube.com or youtu.be link).',
    });
    return;
  }

  const bucketKey = `uid_${verified.uid}`;
  const callerPlan: 'free' | 'pro' = await fetchUserPlanFromFirestore(verified);
  const creditCost = CREDIT_COSTS.chat;
  const quota = consumeMonthlyCredits(bucketKey, callerPlan, creditCost);

  try {
    runtimeMetrics.totalChats += 1;
    const [meta, transcript, frames] = await Promise.all([
      fetchYouTubeMetadata(videoId),
      fetchYouTubeTranscript(videoId),
      fetchYouTubeFrameImages(videoId),
    ]);

    const hasTranscript = transcript.length >= 80;
    let webContext = '';
    if (!hasTranscript) {
      try {
        const searchQuery = [meta.title, topicHint].filter(Boolean).join(' ').slice(0, 140);
        const hits = await fetchLiveWebResults(searchQuery);
        if (hits.length > 0) {
          webContext = hits
            .slice(0, 5)
            .map((h) => `- ${h.title}: ${h.snippet}`)
            .join('\n');
        }
      } catch {
        webContext = '';
      }
    }

    const userPrompt = [
      'Create complete, exam-ready, structured Study Notes PDF content for this YouTube video:',
      `Title: ${meta.title}`,
      meta.authorName ? `Channel: ${meta.authorName}` : '',
      `URL: https://www.youtube.com/watch?v=${videoId}`,
      topicHint ? `Student focus/subject note: ${topicHint}` : '',
      hasTranscript
        ? `\nExtracted Video Transcript:\n${transcript}`
        : webContext
          ? `\nReference web context for this topic (no public YouTube captions available):\n${webContext}`
          : '\n(No public captions were available on this video. Use the exact title, channel, and subject knowledge to build comprehensive, accurate study notes covering the exact topic taught in this video.)',
      `\n${getNotesLanguageInstruction(langPref)}`,
      'Include 4 to 7 rich sections with clear bullet points, definitions, examples, and key formulas where applicable. If the topic compares two concepts, include a crisp 2-column differencesTable with 5 to 8 paired rows. Also include 4 to 5 examTips and 4 to 6 short Q&A flashQuestions.',
    ]
      .filter(Boolean)
      .join('\n');

    const notes = await generateStructuredStudyNotes(userPrompt, meta.title);

    res.json({
      ok: true,
      sourceType: 'youtube',
      videoId,
      sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
      videoTitle: meta.title,
      authorName: meta.authorName,
      transcriptUsed: hasTranscript,
      images: frames,
      notes,
      usage: { dailyUsed: quota.used, dailyLimit: quota.limit, plan: callerPlan },
    });
  } catch (err) {
    refundMonthlyCredits(bucketKey, creditCost);
    runtimeMetrics.totalErrors += 1;
    const raw = err instanceof Error ? err.message : String(err);
    if (/RESOURCE_EXHAUSTED|quota|rate limit|429/i.test(raw)) {
      res.status(429).json({
        error:
          'Server thoda busy hai — 5 second ruk kar dubara try karein, ya Video / Images tab se turant PDF banayein.',
      });
      return;
    }
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/topic-notes', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;

  const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 200) : '';
  const content = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 20_000) : '';
  const examFocus =
    typeof req.body?.examFocus === 'string' ? req.body.examFocus.trim().slice(0, 200) : '';
  const langPref =
    req.body?.language === 'hi' || req.body?.language === 'en' || req.body?.language === 'hinglish'
      ? req.body.language
      : 'hinglish';

  if (topic.length < 2 && content.length < 15) {
    res.status(400).json({
      error: 'Please enter a topic name or paste some study text to convert into PDF notes.',
    });
    return;
  }

  const bucketKey = `uid_${verified.uid}`;
  const callerPlan: 'free' | 'pro' = await fetchUserPlanFromFirestore(verified);
  const creditCost = CREDIT_COSTS.chat;
  const quota = consumeMonthlyCredits(bucketKey, callerPlan, creditCost);

  try {
    runtimeMetrics.totalChats += 1;
    const userPrompt = [
      'Create complete, exam-ready, structured Study Notes PDF content from the student request below:',
      topic ? `Topic / Title: ${topic}` : '',
      examFocus ? `Class / Exam Focus: ${examFocus}` : '',
      content
        ? `\nStudent Provided Notes / Source Text (organize, simplify, fix clarity, and format into crisp revision notes without losing important facts):\n${content}`
        : '\nWrite comprehensive, well-structured, accurate revision notes covering all key concepts, definitions, formulas/rules, and practical examples.',
      `\n${getNotesLanguageInstruction(langPref)}`,
      'Include 4 to 7 rich sections with clear bullet points, definitions, examples, and key formulas where applicable. If the topic compares two concepts, include a crisp 2-column differencesTable with 4 to 8 paired rows. Also include 4 to 5 examTips and 4 to 6 short Q&A flashQuestions.',
    ]
      .filter(Boolean)
      .join('\n');

    const notes = await generateStructuredStudyNotes(userPrompt, topic || 'Study Notes');

    res.json({
      ok: true,
      sourceType: 'topic',
      videoTitle: notes.title,
      authorName: examFocus || 'EVARADO Notes',
      transcriptUsed: Boolean(content),
      images: [],
      notes,
      usage: { dailyUsed: quota.used, dailyLimit: quota.limit, plan: callerPlan },
    });
  } catch (err) {
    refundMonthlyCredits(bucketKey, creditCost);
    runtimeMetrics.totalErrors += 1;
    const raw = err instanceof Error ? err.message : String(err);
    if (/RESOURCE_EXHAUSTED|quota|rate limit|429/i.test(raw)) {
      res.status(429).json({
        error: 'Server thoda busy hai — 5 second ruk kar dubara try karein.',
      });
      return;
    }
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/notes-pdf/upload', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;

  const rawBase64 = typeof req.body?.pdfBase64 === 'string' ? req.body.pdfBase64.trim() : '';
  const rawName = typeof req.body?.filename === 'string' ? req.body.filename.trim() : 'chanakya-notes';

  const cleanBase64 = rawBase64.replace(/^data:application\/pdf;base64,/i, '');
  if (!cleanBase64 || cleanBase64.length > Math.ceil((MAX_PDF_BYTES * 4) / 3) + 64) {
    res.status(400).json({ error: 'Valid PDF data (under 8 MB) is required.' });
    return;
  }

  let pdfBuf: Buffer;
  try {
    pdfBuf = Buffer.from(cleanBase64, 'base64');
  } catch {
    res.status(400).json({ error: 'Corrupted PDF payload.' });
    return;
  }

  if (
    pdfBuf.length < 100 ||
    pdfBuf.length > MAX_PDF_BYTES ||
    pdfBuf.subarray(0, 5).toString('ascii') !== '%PDF-'
  ) {
    res.status(400).json({ error: 'Uploaded file is not a valid PDF document.' });
    return;
  }

  const safeBase =
    rawName
      .replace(/\.pdf$/i, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'chanakya-notes';
  const safeFilename = `${safeBase}.pdf`;
  const id = crypto.randomBytes(12).toString('hex');

  ensurePdfDir();
  pruneOldPdfs();

  const targetPath = path.resolve(PDF_STORAGE_DIR, `${id}__${safeFilename}`);
  if (!targetPath.startsWith(PDF_STORAGE_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid PDF filename.' });
    return;
  }

  fs.writeFileSync(targetPath, pdfBuf, { mode: 0o600 });
  const downloadUrl = `/api/notes-pdf/${id}/${safeFilename}`;
  res.status(201).json({
    ok: true,
    id,
    filename: safeFilename,
    downloadUrl,
    sizeBytes: pdfBuf.length,
    expiresInHours: 2,
  });
});

app.get('/api/notes-pdf/:id/:filename', (req: Request, res: Response) => {
  const id = String(req.params.id || '');
  const filename = String(req.params.filename || '');
  if (!/^[a-f0-9]{24}$/.test(id) || !/^[a-zA-Z0-9_-]{1,80}\.pdf$/.test(filename)) {
    res.status(400).send('Invalid PDF link.');
    return;
  }
  const targetPath = path.resolve(PDF_STORAGE_DIR, `${id}__${filename}`);
  if (!targetPath.startsWith(PDF_STORAGE_DIR + path.sep) || !fs.existsSync(targetPath)) {
    res.status(404).send('This PDF link has expired or does not exist.');
    return;
  }
  const isInline = req.query.inline === '1' || req.query.inline === 'true';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `${isInline ? 'inline' : 'attachment'}; filename="${filename}"`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  fs.createReadStream(targetPath).pipe(res);
});

app.post('/api/arena', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 1500) : '';
  const compareMode =
    req.body?.compareMode === 'en_vs_hinglish' ? 'en_vs_hinglish' : 'crisp_vs_deep';
  if (!prompt) {
    res.status(400).json({ error: 'Please enter a question to compare.' });
    return;
  }

  const bucketKey = `uid_${verified.uid}`;
  const callerPlan: 'free' | 'pro' = await fetchUserPlanFromFirestore(verified);
  const quota = consumeMonthlyCredits(bucketKey, callerPlan, CREDIT_COSTS.chat);

  const cfgA =
    compareMode === 'en_vs_hinglish'
      ? {
          label: 'Clear English',
          sys: 'Answer clearly, concisely, and practically in polished English. Max 160 words.',
          level: 'minimal' as const,
        }
      : {
          label: 'Fast & Crisp',
          sys: 'Give the ultra-direct TL;DR answer in 3-5 tight bullet points or 3 sentences. Zero fluff.',
          level: 'minimal' as const,
        };

  const cfgB =
    compareMode === 'en_vs_hinglish'
      ? {
          label: 'Desi Hinglish',
          sys: 'Answer warmly in natural everyday Hinglish (Hindi in Roman script mixed with simple English) using relatable Indian examples. Max 160 words.',
          level: 'low' as const,
        }
      : {
          label: 'Deep & Strategic',
          sys: 'Provide a thorough, structured breakdown with step-by-step reasoning, trade-offs, and one practical pro tip. Clean Markdown.',
          level: 'medium' as const,
        };

  try {
    runtimeMetrics.totalChats += 1;
    const ai = getAiClient();
    const [resA, resB] = await Promise.all([
      ai.interactions.create(
        {
          model: 'gemini-helium',
          system_instruction: cfgA.sys,
          input: prompt,
          generation_config: { thinking_level: cfgA.level },
          store: false,
        },
        { timeout: 45000 }
      ),
      ai.interactions.create(
        {
          model: 'gemini-helium',
          system_instruction: cfgB.sys,
          input: prompt,
          generation_config: { thinking_level: cfgB.level },
          store: false,
        },
        { timeout: 45000 }
      ),
    ]);

    res.json({
      compareMode,
      left: { label: cfgA.label, text: (resA.output_text || '').trim() },
      right: { label: cfgB.label, text: (resB.output_text || '').trim() },
      usage: { dailyUsed: quota.used, dailyLimit: quota.limit, plan: callerPlan },
    });
  } catch (err) {
    runtimeMetrics.totalErrors += 1;
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/aac',
]);

// ---- ULTRA-FAST Single-Hop Streaming Voice Turn (Audio -> Reply + Streaming PCM TTS in ~2s!) ----
app.post('/api/audio/voice-turn', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;

  const rawBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
  const cleanedBase64 = rawBase64.replace(/^data:[^;]+;base64,/, '');
  const textPrompt = typeof req.body?.textPrompt === 'string' ? req.body.textPrompt.trim().slice(0, 600) : '';
  const previousUserText =
    typeof req.body?.previousUserText === 'string' ? req.body.previousUserText.trim().slice(0, 500) : '';
  const rawPrevClips = Array.isArray(req.body?.previousAudioClips) ? req.body.previousAudioClips.slice(-2) : [];

  const sanitizeAudioMime = (m: unknown): string => {
    const rawMime = typeof m === 'string' ? m.toLowerCase() : 'audio/webm';
    const baseMime = rawMime.split(';')[0]?.trim() || 'audio/webm';
    if (!ALLOWED_AUDIO_MIMES.has(baseMime)) return 'audio/webm';
    if (baseMime === 'audio/m4a' || baseMime === 'audio/x-m4a') return 'audio/mp4';
    if (baseMime === 'audio/x-wav') return 'audio/wav';
    if (baseMime === 'audio/mp3') return 'audio/mpeg';
    return baseMime;
  };

  const validPrevClips: Array<{ data: string; mimeType: string }> = [];
  for (const c of rawPrevClips) {
    if (!c || typeof c !== 'object') continue;
    const d = typeof (c as { data?: unknown }).data === 'string'
      ? (c as { data: string }).data.trim().replace(/^data:[^;]+;base64,/, '')
      : '';
    if (d && d.length < 4 * 1024 * 1024) {
      validPrevClips.push({ data: d, mimeType: sanitizeAudioMime((c as { mimeType?: unknown }).mimeType) });
    }
  }

  if (!cleanedBase64 && !textPrompt && validPrevClips.length === 0) {
    res.status(400).json({ error: 'Provide audioBase64 or textPrompt.' });
    return;
  }
  if (cleanedBase64.length > 8 * 1024 * 1024) {
    res.status(413).json({ error: 'Audio clip is too large. Please keep voice turns under 25 seconds.' });
    return;
  }

  const safeMime = sanitizeAudioMime(req.body?.mimeType);
  const hasAnyAudio = Boolean(cleanedBase64) || validPrevClips.length > 0;
  const hasContinuation = Boolean(previousUserText) || validPrevClips.length > 0;

  const voiceId = typeof req.body?.voiceId === 'string' ? req.body.voiceId : 'aarav';
  const voiceCfg = SERVER_VOICE_MAP[voiceId] || SERVER_VOICE_MAP.aarav;
  const reqLang = typeof req.body?.language === 'string' ? req.body.language : 'auto';
  const speechLang =
    reqLang === 'hi'
      ? 'hi-IN'
      : reqLang === 'en'
        ? voiceCfg.language === 'en-US'
          ? 'en-US'
          : 'en-IN'
        : voiceCfg.language;
  const easyMode = req.body?.easyMode !== false;
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];
  const clientContext = req.body?.clientContext as ClientContextPayload | undefined;
  const dateTimeContext = buildDateTimeContext(clientContext, clientContext?.location || null);

  // SSE setup for zero-wait streaming captions + progressive raw PCM audio
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(': connected\n\n');

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) clientClosed = true;
  });

  const emit = (payload: Record<string, unknown>) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const langRule =
    reqLang === 'hi'
      ? 'Respond in simple natural Hindi (Devanagari).'
      : reqLang === 'en'
        ? 'Respond in crisp natural English.'
        : 'Mirror the exact language the user spoke (Hinglish in Roman letters, Hindi, or English).';

  const historySnippet =
    history.length > 0
      ? `Recent conversation:\n${history
          .map((m: { role?: string; text?: string }) => `${m.role === 'user' ? 'User' : 'AI'}: ${String(m.text || '').slice(0, 320)}`)
          .join('\n')}\n`
      : '';

  const continuationNote = hasContinuation
    ? `IMPORTANT HUMAN LISTENING: The user paused briefly mid-thought and continued speaking before you answered! ${
        previousUserText ? `Earlier they already said: "${previousUserText}". ` : ''
      }${
        validPrevClips.length > 0
          ? 'The earlier audio clip(s) come first, followed by their newest continuation clip. '
          : ''
      }Merge ALL parts naturally into ONE complete thought on Line 1 ("YOU: ..."), and answer BOTH the earlier part AND the new part together naturally in ONE warm spoken reply on Line 2 ("AI: ...").`
    : '';

  const systemInstruction = [
    'You are EVARADO Live — a natural, calm, warm voice assistant that sounds just like talking smoothly with ChatGPT Voice.',
    dateTimeContext,
    langRule,
    easyMode
      ? 'Keep it super plain and easy to follow using everyday words and a quick relatable example if explaining something (1 to 3 short spoken sentences, max ~45 words).'
      : 'Speak naturally and conversationally — warm, direct, relaxed rhythm, no stiffness or filler (1 to 2 crisp spoken sentences, max ~35 words).',
    continuationNote,
    'Never use markdown, bullets, stars, emojis, or code blocks.',
    'If the user asks to simplify or says samajh nahi aaya, drop all jargon and explain with one tiny everyday example.',
    hasAnyAudio
      ? 'STRICT OUTPUT FORMAT:\nLine 1 MUST start with "YOU: " followed by the complete combined words the user spoke (or "YOU: [SILENCE]" if only silence/noise).\nLine 2 MUST start with "AI: " followed by your natural spoken reply.'
      : 'Reply directly with only your natural spoken words (no "AI:" prefix).',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const ai = getAiClient();
    const audioBlocks: Array<Record<string, unknown>> = [];
    for (const clip of validPrevClips) {
      audioBlocks.push({ type: 'audio', data: clip.data, mime_type: clip.mimeType });
    }
    if (cleanedBase64) {
      audioBlocks.push({ type: 'audio', data: cleanedBase64, mime_type: safeMime });
    }
    const inputContent = hasAnyAudio
      ? [
          ...audioBlocks,
          {
            type: 'text',
            text: `${historySnippet}${
              hasContinuation
                ? 'Combine all spoken parts in order (including any earlier text/clips) and answer everything together naturally in the strict YOU:/AI: format.'
                : 'Listen carefully to the audio and respond in the strict YOU:/AI: format.'
            }`,
          },
        ]
      : `${historySnippet}${previousUserText ? `Earlier user said: "${previousUserText}"\n` : ''}User: ${textPrompt}`;

    // Omit thinking_level for maximum speed (~460–900ms first word!)
    const stream = await ai.interactions.create(
      {
        model: 'gemini-3.5-flash-lite',
        system_instruction: systemInstruction,
        input: inputContent as never,
        stream: true,
        store: false,
      },
      { timeout: 15000 }
    );

    let fullRaw = '';
    let sentUser = !hasAnyAudio;
    let userText = textPrompt;
    let lastAiSentLen = 0;
    let isSilence = false;

    for await (const ev of stream) {
      if (clientClosed) return;
      if (ev.event_type !== 'step.delta' || ev.delta?.type !== 'text' || !ev.delta.text) continue;
      fullRaw += ev.delta.text;

      if (hasAnyAudio) {
        if (!sentUser) {
          const nlIdx = fullRaw.indexOf('\n');
          if (nlIdx >= 0) {
            const firstLine = fullRaw.slice(0, nlIdx).replace(/^YOU:\s*/i, '').trim();
            if (!firstLine || /\[?SILENCE\]?|no speech|inaudible/i.test(firstLine)) {
              isSilence = true;
              break;
            }
            userText = firstLine;
            sentUser = true;
            emit({ type: 'user', text: userText });
          }
        }
        if (sentUser) {
          const aiIdx = fullRaw.search(/(?:^|\n)AI:\s*/i);
          if (aiIdx >= 0) {
            const aiPart = fullRaw.slice(aiIdx).replace(/^(?:\r?\n)?AI:\s*/i, '');
            if (aiPart.length > lastAiSentLen) {
              emit({ type: 'ai_delta', text: aiPart.slice(lastAiSentLen) });
              lastAiSentLen = aiPart.length;
            }
          }
        }
      } else {
        emit({ type: 'ai_delta', text: ev.delta.text });
        lastAiSentLen = fullRaw.length;
      }
    }

    if (clientClosed) return;

    if (isSilence) {
      emit({ type: 'silence' });
      emit({ type: 'done' });
      res.end();
      return;
    }

    let finalReply = '';
    if (hasAnyAudio) {
      if (!sentUser) {
        const cleanedLine = fullRaw.replace(/^YOU:\s*/i, '').trim();
        if (!cleanedLine || /\[?SILENCE\]?|no speech|inaudible/i.test(cleanedLine)) {
          emit({ type: 'silence' });
          emit({ type: 'done' });
          res.end();
          return;
        }
        userText = cleanedLine.split('\n')[0]?.trim() || '';
        emit({ type: 'user', text: userText });
      }
      const aiIdx = fullRaw.search(/(?:^|\n)AI:\s*/i);
      finalReply =
        aiIdx >= 0
          ? fullRaw.slice(aiIdx).replace(/^(?:\r?\n)?AI:\s*/i, '').trim()
          : fullRaw.split('\n').slice(1).join(' ').replace(/^AI:\s*/i, '').trim();
    } else {
      finalReply = fullRaw.trim();
    }

    finalReply = finalReply.replace(/[#*_`>~[\]()|]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!finalReply) {
      emit({ type: 'silence' });
      emit({ type: 'done' });
      res.end();
      return;
    }

    emit({ type: 'ai_done', text: finalReply, userText });

    // Stream real Gemini 3.8 TTS PCM audio immediately (~749ms first audio chunk!)
    try {
      const audioAi = getAudioAiClient();
      const ttsStream = await audioAi.interactions.create(
        {
          model: 'gemini-3.8-flash-lite-tts',
          input: [
            {
              type: 'text',
              text: finalReply.slice(0, 480),
              annotations: [
                {
                  type: 'speech_metadata',
                  style: voiceCfg.style,
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language: speechLang,
                voice: voiceCfg.voice,
              },
            ],
          },
          stream: true,
          store: false,
        },
        { timeout: 15000 }
      );

      for await (const ev of ttsStream) {
        if (clientClosed) return;
        if (ev.event_type === 'step.delta' && ev.delta?.type === 'audio' && ev.delta.data) {
          emit({ type: 'audio', pcm: ev.delta.data });
        }
      }
    } catch {
      emit({ type: 'tts_fallback', text: finalReply });
    }

    emit({ type: 'done' });
    res.end();
  } catch (err) {
    runtimeMetrics.totalErrors += 1;
    const formatted = formatApiError(err);
    emit({ type: 'error', message: formatted.message });
    res.end();
  }
});

// ---- Reliable Audio Transcription (Gemini 3.5 Transcribe on v1beta) ----

app.post('/api/audio/transcribe', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;

  const rawBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
  const cleanedBase64 = rawBase64.replace(/^data:[^;]+;base64,/, '');
  if (!cleanedBase64 || cleanedBase64.length < 200) {
    res.json({ text: '' });
    return;
  }
  if (cleanedBase64.length > 8 * 1024 * 1024) {
    res.status(413).json({ error: 'Audio clip is too large. Please keep voice turns under 30 seconds.' });
    return;
  }

  const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.toLowerCase() : 'audio/webm';
  const baseMime = rawMime.split(';')[0]?.trim() || 'audio/webm';
  const safeMime = ALLOWED_AUDIO_MIMES.has(baseMime)
    ? baseMime === 'audio/m4a' || baseMime === 'audio/x-m4a'
      ? 'audio/mp4'
      : baseMime === 'audio/x-wav'
        ? 'audio/wav'
        : baseMime === 'audio/mp3'
          ? 'audio/mpeg'
          : baseMime
    : 'audio/webm';

  const langHint = typeof req.body?.language === 'string' ? req.body.language : 'auto';
  const promptText =
    langHint === 'hi'
      ? 'Transcribe the exact spoken words accurately in Hindi (Devanagari script) or mixed English where spoken. Return ONLY the transcript text with no quotes, labels, or explanation. If only silence or background noise is present, return an empty string.'
      : langHint === 'en'
        ? 'Transcribe the exact spoken words accurately in English. Return ONLY the transcript text with no quotes, labels, or explanation. If only silence or background noise is present, return an empty string.'
        : 'Transcribe the exact spoken words accurately. The speaker may speak Hindi, Hinglish (Roman Hindi + English), or English — preserve their natural spoken words verbatim. Return ONLY the transcript text with no quotes, labels, or explanation. If only silence or background noise is present, return an empty string.';

  try {
    const audioAi = getAudioAiClient();
    const interaction = await audioAi.interactions.create(
      {
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: cleanedBase64,
            mime_type: safeMime,
          },
          {
            type: 'text',
            text: promptText,
          },
        ],
        store: false,
      },
      { timeout: 22000 }
    );
    const transcript = (interaction.output_text || '')
      .replace(/^["'`]+|["'`]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const lower = transcript.toLowerCase();
    if (
      !transcript ||
      lower === 'empty' ||
      lower === 'silence' ||
      lower === '[silence]' ||
      lower === '(silence)' ||
      lower === 'none' ||
      lower === 'no speech' ||
      lower === '[inaudible]'
    ) {
      res.json({ text: '' });
      return;
    }
    res.json({ text: transcript.slice(0, 2000) });
  } catch (err) {
    runtimeMetrics.totalErrors += 1;
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ---- Realistic Multi-Voice TTS (Gemini 3.8 Flash-Lite TTS on v1beta) ----
app.post('/api/audio/tts', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;

  const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
  const text = rawText
    .replace(/```[\s\S]*?```/g, ' code omitted ')
    .replace(/[#*_`>~[\]()|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1400);
  if (!text) {
    res.status(400).json({ error: 'Please provide text to speak.' });
    return;
  }

  const voiceId = typeof req.body?.voiceId === 'string' ? req.body.voiceId : 'aarav';
  const voiceCfg = SERVER_VOICE_MAP[voiceId] || SERVER_VOICE_MAP.aarav;
  const reqLang = typeof req.body?.language === 'string' ? req.body.language : 'auto';
  const speechLang =
    reqLang === 'hi'
      ? 'hi-IN'
      : reqLang === 'en'
        ? voiceCfg.language === 'en-US'
          ? 'en-US'
          : 'en-IN'
        : voiceCfg.language;

  try {
    const audioAi = getAudioAiClient();
    const interaction = await audioAi.interactions.create(
      {
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style: voiceCfg.style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: speechLang,
              voice: voiceCfg.voice,
            },
          ],
        },
        store: false,
      },
      { timeout: 25000 }
    );
    const audioData = interaction.output_audio?.data;
    if (!audioData) {
      res.status(502).json({ error: 'Voice synthesis returned empty audio.' });
      return;
    }
    const wavBuffer = Buffer.from(audioData, 'base64');
    res.setHeader('Content-Type', interaction.output_audio?.mime_type || 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    res.send(wavBuffer);
  } catch (err) {
    runtimeMetrics.totalErrors += 1;
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ---- AI Song Studio (20 Credits per Song — Auto-Refund on Failure) ----
app.post('/api/audio/song', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;

  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 800) : '';
  const customLyrics =
    typeof req.body?.customLyrics === 'string' ? req.body.customLyrics.trim().slice(0, 1800) : '';
  const genre =
    typeof req.body?.genre === 'string' ? req.body.genre.trim().slice(0, 48) : 'Bollywood Romantic';
  const language =
    typeof req.body?.language === 'string' ? req.body.language.trim().toLowerCase() : 'hinglish';
  const mode = req.body?.mode === 'full' ? 'full' : 'clip';
  const voiceId = typeof req.body?.voiceId === 'string' ? req.body.voiceId : 'priya';

  if (!prompt && !customLyrics) {
    res.status(400).json({ error: 'Please describe your song idea or enter lyrics.' });
    return;
  }

  const callerPlan: 'free' | 'pro' = await fetchUserPlanFromFirestore(verified);
  const bucketKey = `uid_${verified.uid}`;
  const cost = CREDIT_COSTS.song;
  const quota = consumeMonthlyCredits(bucketKey, callerPlan, cost);

  const isInstrumental = language === 'instrumental';
  const voiceCfg = SERVER_VOICE_MAP[voiceId] || SERVER_VOICE_MAP.priya;

  try {
    const ai = getAiClient();
    const langInstruction =
      language === 'hi'
        ? 'Write lyrics in natural, poetic Hindi (Devanagari script).'
        : language === 'en'
          ? 'Write lyrics in catchy, rhythmic, natural English.'
          : isInstrumental
            ? 'This is an instrumental track — leave lyrics empty and vocalScript empty.'
            : 'Write lyrics in catchy, soulful Hinglish (Hindi in Roman script blended naturally with English).';

    const songLengthNote =
      mode === 'full'
        ? 'Write a rich song (~55-75 seconds spoken/sung length): [Verse 1] (4 lines), [Chorus] (4 lines), [Verse 2] (4 lines), [Chorus] (2 lines), [Outro] (2 lines).'
        : 'Write a crisp, catchy ~30-second song clip: [Verse] (3-4 short lines) and [Chorus] (3-4 catchy lines).';

    const composePrompt = [
      `Create an original ${genre} song blueprint.`,
      `User Idea: ${prompt || 'Create a memorable track matching the provided lyrics.'}`,
      customLyrics ? `User's Custom Lyrics (keep & polish cleanly):\n${customLyrics}` : '',
      langInstruction,
      songLengthNote,
      'Return valid JSON matching the schema with a realistic genre BPM (68-138), root key (e.g. C, D, A, F#, G), scale ("major" or "minor"), and exactly 4 chord arrays of MIDI semitone offsets from the root (e.g. [[0,4,7,11],[9,12,16,19],[5,9,12,16],[7,11,14,17]]).',
      'For vocalScript, include ONLY the clean lyric lines without bracket labels like [Chorus] so the vocal performer reads them smoothly with natural emotional pauses.',
    ]
      .filter(Boolean)
      .join('\n\n');

    const songInteraction = await ai.interactions.create(
      {
        model: 'gemini-3.5-flash-lite',
        input: composePrompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              moodTag: { type: 'string' },
              lyrics: { type: 'string' },
              vocalScript: { type: 'string' },
              bpm: { type: 'number' },
              keyRoot: { type: 'string' },
              scale: { type: 'string' },
              chords: {
                type: 'array',
                items: {
                  type: 'array',
                  items: { type: 'number' },
                },
              },
            },
            required: ['title', 'moodTag', 'lyrics', 'vocalScript', 'bpm', 'keyRoot', 'scale', 'chords'],
          },
        },
        generation_config: { thinking_level: 'low' },
        store: false,
      },
      { timeout: 30000 }
    );

    const parsed = JSON.parse((songInteraction.output_text || '{}').trim()) as {
      title?: string;
      moodTag?: string;
      lyrics?: string;
      vocalScript?: string;
      bpm?: number;
      keyRoot?: string;
      scale?: string;
      chords?: number[][];
    };

    const title = (parsed.title || 'EVARADO Original').slice(0, 80);
    const lyrics = isInstrumental ? '' : (parsed.lyrics || customLyrics || '').trim();
    const vocalScript = isInstrumental
      ? ''
      : (parsed.vocalScript || lyrics.replace(/\[[^\]]+\]/g, ' '))
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, mode === 'full' ? 1100 : 520);

    let vocalAudioBase64: string | null = null;
    let vocalMimeType = 'audio/wav';

    if (!isInstrumental && vocalScript) {
      try {
        const audioAi = getAudioAiClient();
        const vocalInteraction = await audioAi.interactions.create(
          {
            model: 'gemini-3.8-flash-lite-tts',
            input: [
              {
                type: 'text',
                text: vocalScript,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: `Expressive, melodic, soulful ${genre} vocalist performing rhythmically with clear emotion and natural gentle pauses between lines`,
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: language === 'hi' ? 'hi-IN' : language === 'en' ? 'en-US' : 'hi-IN',
                  voice: voiceCfg.voice,
                },
              ],
            },
            store: false,
          },
          { timeout: 35000 }
        );
        if (vocalInteraction.output_audio?.data) {
          vocalAudioBase64 = vocalInteraction.output_audio.data;
          vocalMimeType = vocalInteraction.output_audio.mime_type || 'audio/wav';
        }
      } catch {
        // Keep backing track + lyrics even if vocal TTS briefly fails
        vocalAudioBase64 = null;
      }
    }

    const safeChords =
      Array.isArray(parsed.chords) &&
      parsed.chords.length >= 2 &&
      parsed.chords.every((c) => Array.isArray(c) && c.length >= 3)
        ? parsed.chords.slice(0, 4).map((c) => c.slice(0, 5).map((n) => Number(n) || 0))
        : parsed.scale === 'minor'
          ? [
              [0, 3, 7, 10],
              [8, 12, 15, 19],
              [3, 7, 10, 14],
              [10, 14, 17, 22],
            ]
          : [
              [0, 4, 7, 11],
              [9, 12, 16, 19],
              [5, 9, 12, 16],
              [7, 11, 14, 17],
            ];

    res.json({
      id: `song_${Date.now().toString(36)}`,
      title,
      genre,
      language,
      mode,
      voiceId,
      moodTag: (parsed.moodTag || genre).slice(0, 48),
      lyrics,
      bpm: Math.max(68, Math.min(140, Math.round(Number(parsed.bpm) || 94))),
      keyRoot: typeof parsed.keyRoot === 'string' ? parsed.keyRoot.slice(0, 4) : 'C',
      scale: parsed.scale === 'minor' ? 'minor' : 'major',
      chords: safeChords,
      durationSec: mode === 'full' ? 56 : 30,
      vocalAudioBase64,
      vocalMimeType,
      cost,
      usage: {
        dailyUsed: quota.used,
        dailyLimit: quota.limit,
        remaining: quota.remaining,
        plan: callerPlan,
      },
    });
  } catch (err) {
    // Auto-refund the 20 credits cleanly on any failure
    if (callerPlan === 'free') {
      refundMonthlyCredits(bucketKey, cost);
    }
    runtimeMetrics.totalErrors += 1;
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: `${formatted.message} Your ${cost} credits were refunded.` });
  }
});

// ---- Production Billing (Google Play Billing + Developer API Verification) ----
function cleanEnvSecret(raw?: string): string {
  return (raw || '').trim().replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
}

function getGooglePlayBillingConfig() {
  const packageName = cleanEnvSecret(process.env.GOOGLE_PLAY_PACKAGE_NAME) || 'com.chanakya.ai';
  const monthlySku = cleanEnvSecret(process.env.GOOGLE_PLAY_MONTHLY_SKU) || 'chanakya_pro_monthly';
  const annualSku = cleanEnvSecret(process.env.GOOGLE_PLAY_ANNUAL_SKU) || 'chanakya_pro_annual';
  const rawServiceAccount = cleanEnvSecret(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);
  let serviceAccount: { client_email: string; private_key: string } | null = null;
  if (rawServiceAccount) {
    try {
      const parsed = JSON.parse(rawServiceAccount) as {
        client_email?: unknown;
        private_key?: unknown;
      };
      if (
        typeof parsed.client_email === 'string' &&
        parsed.client_email.includes('@') &&
        typeof parsed.private_key === 'string' &&
        parsed.private_key.includes('PRIVATE KEY')
      ) {
        serviceAccount = {
          client_email: parsed.client_email.trim(),
          private_key: parsed.private_key.replace(/\\n/g, '\n'),
        };
      }
    } catch {
      serviceAccount = null;
    }
  }
  const rawFingerprints = cleanEnvSecret(process.env.GOOGLE_PLAY_SHA256_FINGERPRINTS);
  const sha256Fingerprints = rawFingerprints
    .split(/[\s,]+/)
    .map((fp) => fp.trim().toUpperCase())
    .filter((fp) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(fp));
  return {
    packageName,
    monthlySku,
    annualSku,
    configured: Boolean(serviceAccount),
    serviceAccount,
    sha256Fingerprints,
    assetLinksConfigured: sha256Fingerprints.length > 0,
  };
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getGooglePlayAccessToken(sa: {
  client_email: string;
  private_key: string;
}): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const assertion = `${unsigned}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(10000),
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    error_description?: string;
  };
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(tokenJson.error_description || 'Could not authenticate with Google Play API.');
  }
  return tokenJson.access_token;
}

app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const cfg = getGooglePlayBillingConfig();
  res.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: cfg.packageName,
        sha256_cert_fingerprints: cfg.sha256Fingerprints,
      },
    },
  ]);
});

app.get('/api/billing/status', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const cfg = getGooglePlayBillingConfig();
  res.json({
    provider: 'google_play',
    configured: cfg.configured,
    assetLinksConfigured: cfg.assetLinksConfigured,
    packageName: cfg.packageName,
    skus: {
      monthly: cfg.monthlySku,
      annual: cfg.annualSku,
    },
  });
});

app.post('/api/billing/google-play/verify', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;

  const cfg = getGooglePlayBillingConfig();
  if (!cfg.configured || !cfg.serviceAccount) {
    res.status(503).json({
      code: 'PLAY_BILLING_NOT_CONFIGURED',
      error:
        'Google Play server verification is not configured yet. Add GOOGLE_PLAY_PACKAGE_NAME and GOOGLE_PLAY_SERVICE_ACCOUNT_JSON in Settings > Secrets.',
    });
    return;
  }

  const productId =
    typeof req.body?.productId === 'string' ? req.body.productId.trim() : '';
  const purchaseToken =
    typeof req.body?.purchaseToken === 'string' ? req.body.purchaseToken.trim() : '';

  const allowedSkus = new Set([cfg.monthlySku, cfg.annualSku]);
  if (!allowedSkus.has(productId)) {
    res.status(400).json({ error: 'Invalid Google Play subscription product ID.' });
    return;
  }
  if (!purchaseToken || purchaseToken.length < 16 || purchaseToken.length > 2048 || /\s/.test(purchaseToken)) {
    res.status(400).json({ error: 'Invalid Google Play purchase token.' });
    return;
  }

  try {
    const accessToken = await getGooglePlayAccessToken(cfg.serviceAccount);
    const apiUrl = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(
      cfg.packageName
    )}/purchases/subscriptions/${encodeURIComponent(
      productId
    )}/tokens/${encodeURIComponent(purchaseToken)}`;

    const playRes = await fetch(apiUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    });
    const sub = (await playRes.json().catch(() => ({}))) as {
      expiryTimeMillis?: string;
      paymentState?: number;
      cancelReason?: number;
      error?: { message?: string };
    };

    if (!playRes.ok) {
      res.status(playRes.status === 404 ? 400 : 502).json({
        error: sub.error?.message || 'Google Play could not verify this subscription purchase.',
      });
      return;
    }

    const expiryMs = Number(sub.expiryTimeMillis || 0);
    const isActive = expiryMs > Date.now() && (sub.paymentState === 1 || sub.paymentState === 2 || sub.paymentState === undefined);
    if (!isActive) {
      res.status(402).json({
        error: 'This Google Play subscription is expired, cancelled, or awaiting payment.',
      });
      return;
    }

    setUserPlanOverride(verified.uid, 'pro', 'google_play');
    syncApiKeysPlan(verified.uid, 'pro');
    res.json({
      ok: true,
      plan: 'pro',
      provider: 'google_play',
      productId,
      expiryTimeMillis: expiryMs,
    });
  } catch (err) {
    res.status(502).json({
      error:
        err instanceof Error
          ? err.message
          : 'Could not verify purchase with Google Play right now.',
    });
  }
});

// ---- Gift / Promo Code Redemption (Pro unlocked via valid admin-created code) ----
app.post('/api/billing/redeem-code', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const result = redeemGiftCode(verified.uid, code);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({
    ok: true,
    plan: result.plan,
    code: result.code,
    alreadyActive: Boolean(result.alreadyActive),
  });
});

// ---- Owner-Only Plan Control (Grant Pro or Revert to Free) ----
app.post('/api/admin/set-user-plan', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  const targetUid = typeof req.body?.uid === 'string' ? req.body.uid.trim() : '';
  const nextPlan = req.body?.plan === 'pro' ? 'pro' : req.body?.plan === 'free' ? 'free' : null;
  if (!targetUid || !/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid) || !nextPlan) {
    res.status(400).json({ error: 'Valid uid and plan (free or pro) are required.' });
    return;
  }
  setUserPlanOverride(targetUid, nextPlan, 'owner');
  syncApiKeysPlan(targetUid, nextPlan);
  res.json({ ok: true, uid: targetUid, plan: nextPlan });
});

// ---- Owner-Only Gift Code Management ----
app.get('/api/admin/gift-codes', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  res.json({ codes: listGiftCodesForAdmin() });
});

app.post('/api/admin/gift-codes', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const maxUses = typeof req.body?.maxUses === 'number' ? req.body.maxUses : Number(req.body?.maxUses ?? 100);
  const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
  const created = createGiftCode(code, maxUses, note);
  if (!created.ok) {
    res.status(created.status).json({ error: created.error });
    return;
  }
  res.status(201).json({ ok: true, codes: listGiftCodesForAdmin() });
});

app.patch('/api/admin/gift-codes/:code', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  const active = Boolean(req.body?.active);
  const ok = toggleGiftCodeActive(req.params.code || '', active);
  if (!ok) {
    res.status(404).json({ error: 'Gift code not found.' });
    return;
  }
  res.json({ ok: true, codes: listGiftCodesForAdmin() });
});

app.delete('/api/admin/gift-codes/:code', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  const ok = deleteGiftCode(req.params.code || '');
  if (!ok) {
    res.status(404).json({ error: 'Gift code not found.' });
    return;
  }
  res.json({ ok: true, codes: listGiftCodesForAdmin() });
});

// ---- Public Broadcasts & Owner-Only Update / Notification Management ----
app.get('/api/broadcasts', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ broadcasts: listActiveBroadcasts() });
});

app.get('/api/admin/broadcasts', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ broadcasts: listAllBroadcastsForAdmin() });
});

app.post('/api/admin/broadcasts', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  const title = typeof req.body?.title === 'string' ? req.body.title : '';
  const message = typeof req.body?.message === 'string' ? req.body.message : '';
  const level =
    req.body?.level === 'update' || req.body?.level === 'warning' ? req.body.level : 'info';
  const created = createBroadcast(title, message, level);
  if (!created.ok) {
    res.status(created.status).json({ error: created.error });
    return;
  }
  res.status(201).json({ ok: true, broadcast: created.record, broadcasts: listAllBroadcastsForAdmin() });
});

app.patch('/api/admin/broadcasts/:id', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  const active = Boolean(req.body?.active);
  const ok = toggleBroadcastActive(req.params.id || '', active);
  if (!ok) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  res.json({ ok: true, broadcasts: listAllBroadcastsForAdmin() });
});

app.delete('/api/admin/broadcasts/:id', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  const ok = deleteBroadcast(req.params.id || '');
  if (!ok) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  res.json({ ok: true, broadcasts: listAllBroadcastsForAdmin() });
});

// ---- Google AdSense (Dynamic /ads.txt + Public Config + Owner-Only Settings) ----
app.get('/ads.txt', (_req: Request, res: Response) => {
  const cfg = getAdsenseConfig();
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  if (!cfg.clientId || !/^ca-pub-\d{10,20}$/.test(cfg.clientId)) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).send('# Google AdSense Publisher ID is not configured yet.\n');
    return;
  }
  const pubId = cfg.clientId.replace(/^ca-/, '');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(`google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`);
});

app.get('/api/adsense/config', (_req: Request, res: Response) => {
  const cfg = getAdsenseConfig();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    enabled: cfg.enabled,
    clientId: cfg.enabled ? cfg.clientId : '',
    bannerSlot: cfg.enabled ? cfg.bannerSlot : '',
    sidebarSlot: cfg.enabled ? cfg.sidebarSlot : '',
  });
});

app.get('/api/admin/adsense', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ config: getAdsenseConfig() });
});

app.put('/api/admin/adsense', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  const saved = updateAdsenseConfig({
    enabled: req.body?.enabled,
    clientId: req.body?.clientId,
    bannerSlot: req.body?.bannerSlot,
    sidebarSlot: req.body?.sidebarSlot,
  });
  if (!saved.ok) {
    res.status(saved.status).json({ error: saved.error });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, config: saved.config });
});

app.get('/api/site/download-config', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ config: getAppDownloadConfig() });
});

app.put('/api/admin/download-config', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  const saved = updateAppDownloadConfig({
    apkUrl: req.body?.apkUrl,
    playStoreUrl: req.body?.playStoreUrl,
    releaseNotes: req.body?.releaseNotes,
  });
  if (!saved.ok) {
    res.status(saved.status).json({ error: saved.error });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, config: saved.config });
});

app.post('/api/site/visit', (req: Request, res: Response) => {
  const ipKey = getClientIpKey(req);
  if (!checkRateLimit(`site_visit:${ipKey}`, 60)) {
    res.status(429).json({ ok: false });
    return;
  }
  const page = typeof req.body?.page === 'string' ? req.body.page.trim().slice(0, 32) : 'home';
  const referrer =
    typeof req.body?.referrer === 'string'
      ? req.body.referrer.slice(0, 300)
      : String(req.headers.referer || '').slice(0, 300);
  const clientVisitorId =
    typeof req.body?.visitorId === 'string' && /^[a-zA-Z0-9_-]{8,80}$/.test(req.body.visitorId)
      ? req.body.visitorId
      : '';
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 260);
  const visitorKey = clientVisitorId || `${ipKey}|${userAgent.slice(0, 80)}`;
  recordSiteVisit({ page, visitorKey, userAgent, referrer });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true });
});

app.post('/api/site/download-click', (req: Request, res: Response) => {
  const ipKey = getClientIpKey(req);
  if (!checkRateLimit(`site_dl:${ipKey}`, 40)) {
    res.status(429).json({ ok: false });
    return;
  }
  const result = recordSiteDownloadClick();
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, downloadClicks: result.downloadClicks });
});

app.get('/api/admin/site-analytics', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    analytics: getSiteAnalyticsSummary(),
    downloadConfig: getAppDownloadConfig(),
  });
});

app.post('/api/admin/site-analytics/reset', async (req: Request, res: Response) => {
  const isAdmin = await verifyOwnerToken(req.headers.authorization);
  if (!isAdmin) {
    res.status(403).json({ error: 'Owner admin access required.' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    analytics: resetSiteAnalytics(),
  });
});

// ---- Referral Program (50 credits/refer, 600 credits at 10 refers, 30-day Free plan validity) ----
app.get('/api/referral', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const plan = await fetchUserPlanFromFirestore(verified);
  const summary = getReferralSummary(verified.uid);
  const usage = getMonthlyUsage(`uid_${verified.uid}`, plan);
  res.json({
    ...summary,
    plan,
    monthly: usage,
  });
});

app.post('/api/referral/claim', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  const result = claimReferralCode(verified.uid, code);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json(result);
});

// ---- Pro-Only Live Website Hosting (/api/sites + isolated /site/:slug) ----
app.get('/api/sites', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const isOwner = isOwnerAccount(verified);
  const plan = await fetchUserPlanFromFirestore(verified);
  res.json({
    sites: listUserHostedSites(verified.uid),
    canHost: isOwner || plan === 'pro',
  });
});

app.post('/api/sites', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const isOwner = isOwnerAccount(verified);
  const plan = await fetchUserPlanFromFirestore(verified);
  if (!isOwner && plan !== 'pro') {
    res.status(403).json({
      code: 'PRO_REQUIRED',
      error: 'Live website hosting requires the Paid Pro plan. Upgrade via Razorpay to host your website online.',
    });
    return;
  }
  const title = typeof req.body?.title === 'string' ? req.body.title : 'EVARADO Hosted Site';
  const html = typeof req.body?.html === 'string' ? req.body.html : '';
  const preferredSlug = typeof req.body?.slug === 'string' ? req.body.slug : undefined;

  const published = publishHostedSite({
    uid: verified.uid,
    title,
    html,
    preferredSlug,
  });
  if (!published.ok) {
    res.status(published.status).json({ error: published.error });
    return;
  }
  res.status(201).json({
    ok: true,
    site: published.site,
    livePath: `/site/${published.site.slug}`,
  });
});

app.delete('/api/sites/:slug', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const ok = deleteHostedSite(verified.uid, req.params.slug || '');
  if (!ok) {
    res.status(404).json({ error: 'Hosted site not found.' });
    return;
  }
  res.json({ ok: true });
});

app.get('/site/:slug', (req: Request, res: Response) => {
  const site = getHostedSite(req.params.slug || '');
  if (!site) {
    res
      .status(404)
      .type('text/html')
      .send('<!doctype html><html><body style="font-family:system-ui;padding:40px;text-align:center"><h2>Site not found</h2><p>This EVARADO hosted website does not exist or was unpublished.</p></body></html>');
    return;
  }
  // Force opaque origin sandbox so hosted user apps run full-screen safely with zero access to EVARADO cookies/tokens
  res.setHeader(
    'Content-Security-Policy',
    "sandbox allow-scripts allow-forms allow-modals allow-popups;"
  );
  res.setHeader('Cache-Control', 'no-cache');
  const hostedHtml = injectHostedRuntimeShim(site.html);
  res.type('text/html; charset=utf-8').send(hostedHtml);
});

// Ensures sandboxed live-hosted sites (/site/:slug) never crash on opaque-origin localStorage/history
// and never leave scroll-reveal sections stuck invisible at opacity: 0.
function injectHostedRuntimeShim(rawHtml: string): string {
  if (rawHtml.includes('data-chanakya-shim="1"')) return rawHtml;
  const shim = `<script data-chanakya-shim="1">(function(){function mk(){var d={};return{getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null;},setItem:function(k,v){d[String(k)]=String(v);},removeItem:function(k){delete d[String(k)];},clear:function(){d={};},key:function(i){return Object.keys(d)[i]||null;},get length(){return Object.keys(d).length;}};}['localStorage','sessionStorage'].forEach(function(n){try{var s=window[n];s.setItem('__chk','1');s.removeItem('__chk');}catch(_){try{Object.defineProperty(window,n,{value:mk(),configurable:true});}catch(_2){}}});try{var p=history.pushState.bind(history),r=history.replaceState.bind(history);history.pushState=function(){try{return p.apply(history,arguments);}catch(_){}};history.replaceState=function(){try{return r.apply(history,arguments);}catch(_){}};}catch(_){}function rv(){try{var ns=document.querySelectorAll('section,main,header,footer,article,[data-reveal],[data-aos],.reveal,.fade-in,.fade-up,.animate-on-scroll,.scroll-reveal,.hidden-initially');for(var i=0;i<ns.length;i++){var e=ns[i];if(e.getAttribute('aria-hidden')==='true')continue;var c=getComputedStyle(e);if(c.display==='none'||c.visibility==='hidden')continue;if(parseFloat(c.opacity)<0.05){e.style.opacity='1';if(c.transform&&c.transform!=='none')e.style.transform='none';e.classList.add('visible','is-visible','active','in-view','show','revealed');}}}catch(_){}}document.addEventListener('error',function(ev){var t=ev.target;if(t&&t.tagName==='IMG'&&!t.dataset.chkFb){t.dataset.chkFb='1';t.style.background='linear-gradient(135deg,rgba(148,163,184,.22),rgba(100,116,139,.12))';t.style.minHeight='120px';t.removeAttribute('src');}},true);window.addEventListener('DOMContentLoaded',function(){setTimeout(rv,250);setTimeout(rv,1200);});window.addEventListener('load',function(){setTimeout(rv,350);});})();</script>`;
  if (/<head[^>]*>/i.test(rawHtml)) {
    return rawHtml.replace(/<head[^>]*>/i, (m) => `${m}\n${shim}`);
  }
  return `${shim}\n${rawHtml}`;
}

// ---- EVARADO App Builder (Google AI Studio-Style Workspace + 100 Credits/Build + Pro/Owner Paid Model) ----
const BUILDER_SYSTEM_PROMPT = [
  'You are an elite, award-winning frontend product designer & engineer (Vercel/Linear/Apple/Stripe craft level).',
  'Return ONLY one complete, valid, production-grade HTML5 document (`<!doctype html><html lang="en">...</html>`) with cleanly structured `<style>` inside `<head>` and cleanly structured `<script>` right before `</body>` (no prose before or after the HTML).',
  'Visual Craft & Wow Factor (MANDATORY so the user is genuinely impressed):',
  '- Intentional cohesive color palette using CSS custom properties (`:root { --bg, --surface, --text, --muted, --accent, --border }`) following 60-30-10 balance. Pick a refined domain-native theme (editorial cream/ink, deep obsidian/emerald, crisp white/cobalt, warm espresso/amber — never generic purple-on-black AI slop).',
  '- Strong typographic hierarchy with generous whitespace, fluid `clamp(...)` hero headlines, crisp line-height, and clean `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif` (plus monospace for numbers/metrics with `font-variant-numeric: tabular-nums`).',
  '- Single-row responsive navigation bar with clean brand mark, 4 concise links, 1 primary CTA, and a working mobile hamburger menu drawer.',
  '- Rich, complete multi-section layout: compelling Hero with focal interactive visual/mockup (built with crisp inline SVG graphics, layered cards, or CSS art — NEVER broken external stock URLs like unsplash/picsum/placeholder.com), core Features/Services grid or showcase, interactive working product/tool/calculator/gallery/filter section, real Testimonials or Proof strip with specific names, clear CTA/Contact form with instant toast feedback, and clean Footer.',
  '- CRITICAL VISIBILITY RULE: NEVER set `opacity: 0`, `visibility: hidden`, or `display: none` on sections, cards, headings, or containers by default waiting for `IntersectionObserver` or scroll JS! Every single section of the landing page MUST be 100% visible (`opacity: 1`) immediately on first load. Use subtle hover transitions and lightweight CSS transitions only.',
  '- CRITICAL SANDBOX-SAFE JS RULE: Place ALL JavaScript inside `<script>` right before `</body>`. Always wrap `localStorage` / `sessionStorage` access in `try { ... } catch (e) {}` with an in-memory fallback so the script works identically inside sandboxed preview iframes. Never use `history.pushState` or external CDN scripts/fonts. Guard DOM lookups (`el?.addEventListener(...)`).',
  '- Real working JavaScript: every single button, tab, modal, filter, search box, drawer, carousel, form validation (`e.preventDefault()`), toast notification, chart (inline SVG/canvas), and theme toggle MUST actually work with realistic sample data. Zero TODO comments or dead links.',
  '- Keep `<style>` clean and well-indented, and keep `<script>` modular and clean so users inspecting `index.html`, `styles.css`, and `app.js` in the side Code Explorer see clean, readable engineering.',
  '- Use INR (`₹`) when Indian business/currency fits unless requested otherwise.',
].join('\n');

function extractGeneratedHtml(raw: string, fallbackTitle: string): { title: string; code: string } | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:html)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  const htmlStart = cleaned.search(/<!doctype\s+html|<html/i);
  if (htmlStart === -1) return null;
  let htmlCode = cleaned.slice(htmlStart).trim();
  // Trim any accidental trailing markdown commentary after </html>
  const htmlEndIdx = htmlCode.search(/<\/html>/i);
  if (htmlEndIdx !== -1) {
    htmlCode = htmlCode.slice(0, htmlEndIdx + 7);
  } else {
    // Gracefully close incomplete tail tags so the full rendered landing page still loads
    if (!/<\/body>/i.test(htmlCode)) htmlCode += '\n</body>';
    htmlCode += '\n</html>';
  }
  const titleMatch = htmlCode.match(/<title[^>]*>([^<]{1,60})<\/title>/i);
  return {
    title: titleMatch ? titleMatch[1].trim() : fallbackTitle.slice(0, 42),
    code: htmlCode,
  };
}

app.post('/api/builder/stream', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 2000) : '';
  const previousCode =
    typeof req.body?.previousCode === 'string' ? req.body.previousCode.trim().slice(0, 50000) : '';

  if (!prompt) {
    res.status(400).json({ error: 'Please describe the website or app you want to build.' });
    return;
  }

  const callerPlan: 'free' | 'pro' = await fetchUserPlanFromFirestore(verified);
  const bucketKey = `uid_${verified.uid}`;
  const quota = consumeMonthlyCredits(bucketKey, callerPlan, CREDIT_COSTS.website);

  const builderModel = 'gemini-3.5-flash-lite';
  const builderModelLabel = 'Flash Builder';

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  const emit = (payload: Record<string, unknown>) => {
    if (!closed && !res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  emit({
    type: 'status',
    message: previousCode
      ? `Refining app with ${builderModelLabel}...`
      : `Architecting UI & state with ${builderModelLabel}...`,
    modelLabel: builderModelLabel,
  });
  const heartbeat = setInterval(() => {
    if (!closed && !res.writableEnded) {
      res.write(': keep-alive\n\n');
    }
  }, 3000);

  try {
    runtimeMetrics.totalChats += 1;
    const userInput = previousCode
      ? `Update this existing standalone HTML web app according to the user's request.\n\nUser change request:\n${prompt}\n\nCurrent HTML:\n${previousCode}`
      : `Build a complete, polished, modern, mobile-responsive standalone single-file HTML/CSS/JS web app for:\n${prompt}`;

    let raw = '';
    let sentWritingStatus = false;
    let lastProgressSent = 0;

    try {
      const ai = getAiClient();
      const stream = await ai.interactions.create(
        {
          model: builderModel,
          system_instruction: BUILDER_SYSTEM_PROMPT,
          input: userInput,
          store: false,
          stream: true,
        },
        { timeout: 110000 }
      );

      for await (const chunk of stream) {
        if (closed) break;
        const ev = chunk as unknown as Record<string, unknown>;
        const eventType = ev.event_type;
        if (eventType === 'step.delta' || eventType === 'content.delta') {
          const delta = ev.delta as Record<string, unknown> | undefined;
          if (delta?.type === 'text' && typeof delta.text === 'string' && delta.text) {
            raw += delta.text;
            if (!sentWritingStatus && raw.length > 80) {
              sentWritingStatus = true;
              emit({ type: 'status', message: 'Generating responsive HTML, CSS & JS...' });
            }
            const now = Date.now();
            if (now - lastProgressSent >= 250) {
              lastProgressSent = now;
              emit({ type: 'progress', chars: raw.length });
            }
          }
        } else if (eventType === 'interaction.completed' && !raw) {
          const interaction = ev.interaction as { output_text?: string } | undefined;
          if (typeof interaction?.output_text === 'string') {
            raw = interaction.output_text;
          }
        }
      }
    } catch (gemErr) {
      if (!raw && isFreeLlmConfigured()) {
        emit({ type: 'status', message: 'Routing via multi-model backup pool...' });
        raw = await streamFreeLlmChat({
          messages: [
            { role: 'system', content: BUILDER_SYSTEM_PROMPT },
            { role: 'user', content: userInput },
          ],
          model: 'auto:smart',
          onDelta: (chunkText) => {
            if (closed) return;
            if (!sentWritingStatus) {
              sentWritingStatus = true;
              emit({ type: 'status', message: 'Generating responsive HTML, CSS & JS...' });
            }
            const now = Date.now();
            if (now - lastProgressSent >= 250) {
              lastProgressSent = now;
              emit({ type: 'progress', chars: raw.length + chunkText.length });
            }
          },
        });
      } else {
        throw gemErr;
      }
    }

    if (closed) return;
    const extracted = extractGeneratedHtml(raw, prompt);
    if (!extracted) {
      emit({
        type: 'error',
        message: 'Could not generate a valid HTML app. Try describing your idea a bit more clearly.',
      });
      return;
    }

    emit({
      type: 'done',
      title: extracted.title,
      code: extracted.code,
      modelLabel: builderModelLabel,
      cost: CREDIT_COSTS.website,
      usage: {
        month: quota.month,
        dailyUsed: quota.used,
        dailyLimit: quota.limit,
        bonusCredits: quota.bonusCredits,
        remaining: quota.remaining,
        plan: callerPlan,
      },
    });
  } catch (err) {
    runtimeMetrics.totalErrors += 1;
    const formatted = formatApiError(err);
    emit({ type: 'error', message: formatted.message });
  } finally {
    clearInterval(heartbeat);
    if (!res.writableEnded) res.end();
  }
});

app.post('/api/builder/generate', async (req: Request, res: Response) => {
  const verified = await requireVerifiedUser(req, res);
  if (!verified) return;
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 2000) : '';
  const previousCode =
    typeof req.body?.previousCode === 'string' ? req.body.previousCode.trim().slice(0, 50000) : '';

  if (!prompt) {
    res.status(400).json({ error: 'Please describe the app you want to build.' });
    return;
  }

  const callerPlan: 'free' | 'pro' = await fetchUserPlanFromFirestore(verified);
  const bucketKey = `uid_${verified.uid}`;
  const quota = consumeMonthlyCredits(bucketKey, callerPlan, CREDIT_COSTS.website);

  const builderModel = 'gemini-3.5-flash-lite';

  try {
    runtimeMetrics.totalChats += 1;
    const userInput = previousCode
      ? `Update this existing standalone HTML web app according to the user's request.\n\nUser change request:\n${prompt}\n\nCurrent HTML:\n${previousCode}`
      : `Build a complete, polished, modern, mobile-responsive standalone single-file HTML/CSS/JS web app for:\n${prompt}`;

    let rawOutput = '';
    try {
      const ai = getAiClient();
      const interaction = await ai.interactions.create(
        {
          model: builderModel,
          system_instruction: BUILDER_SYSTEM_PROMPT,
          input: userInput,
          store: false,
        },
        { timeout: 90000 }
      );
      rawOutput = interaction.output_text || '';
    } catch (gemErr) {
      if (isFreeLlmConfigured()) {
        rawOutput = await generateFreeLlmText({
          prompt: userInput,
          systemInstruction: BUILDER_SYSTEM_PROMPT,
          model: 'auto:smart',
          timeoutMs: 90000,
        });
      } else {
        throw gemErr;
      }
    }

    const extracted = extractGeneratedHtml(rawOutput, prompt);
    if (!extracted) {
      res.status(502).json({ error: 'Could not generate a valid HTML app. Try rephrasing your idea.' });
      return;
    }
    res.json({
      title: extracted.title,
      code: extracted.code,
      usage: {
        month: quota.month,
        dailyUsed: quota.used,
        dailyLimit: quota.limit,
        bonusCredits: quota.bonusCredits,
        remaining: quota.remaining,
        plan: callerPlan,
      },
    });
  } catch (err) {
    runtimeMetrics.totalErrors += 1;
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      const gzipCache = new Map<string, Buffer>();
      const compressibleExt = new Set(['.js', '.css', '.html', '.svg', '.json', '.webmanifest']);
      const mimeByExt: Record<string, string> = {
        '.js': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.html': 'text/html; charset=utf-8',
        '.svg': 'image/svg+xml; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.webmanifest': 'application/manifest+json; charset=utf-8',
      };

      // Zero-dependency gzip + smart cache headers for fast PWA install on mobile data
      app.use((req: Request, res: Response, next: NextFunction) => {
        if (req.method !== 'GET' || req.path.startsWith('/api/')) {
          next();
          return;
        }
        const acceptEncoding = String(req.headers['accept-encoding'] || '');
        if (!acceptEncoding.includes('gzip')) {
          next();
          return;
        }
        const relPath = req.path === '/' ? 'index.html' : req.path.replace(/^\/+/, '');
        const safePath = path.resolve(distPath, relPath);
        if (!safePath.startsWith(distPath + path.sep) && safePath !== path.join(distPath, 'index.html')) {
          next();
          return;
        }
        const ext = path.extname(safePath).toLowerCase();
        if (!compressibleExt.has(ext) || !fs.existsSync(safePath)) {
          next();
          return;
        }
        try {
          const stat = fs.statSync(safePath);
          if (!stat.isFile() || stat.size < 1024) {
            next();
            return;
          }
          const cacheKey = `${safePath}:${stat.mtimeMs}`;
          let compressed = gzipCache.get(cacheKey);
          if (!compressed) {
            compressed = zlib.gzipSync(fs.readFileSync(safePath), { level: 6 });
            if (gzipCache.size > 60) gzipCache.clear();
            gzipCache.set(cacheKey, compressed);
          }
          if (req.path.startsWith('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (relPath === 'sw.js' || relPath === 'manifest.webmanifest' || relPath === 'index.html') {
            res.setHeader('Cache-Control', 'no-cache');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Content-Type', mimeByExt[ext] || 'application/octet-stream');
          res.setHeader('Content-Length', String(compressed.length));
          res.end(compressed);
        } catch {
          next();
        }
      });

      app.use(
        express.static(distPath, {
          maxAge: '1d',
          setHeaders(res, filePath) {
            const base = path.basename(filePath);
            if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else if (base === 'manifest.webmanifest') {
              res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
              res.setHeader('Cache-Control', 'no-cache');
            } else if (base === 'sw.js' || base === 'index.html') {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );
      app.get('*', (req: Request, res: Response) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'Not found' });
          return;
        }
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  } else {
    process.env.DISABLE_HMR = 'true';
    app.get('/manifest.webmanifest', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.json({
        id: '/',
        name: 'EVARADO',
        short_name: 'EVARADO',
        description:
          'Fast multimodal AI assistant with real-time streaming, web search grounding, voice conversation, and custom Gems.',
        lang: 'en',
        dir: 'ltr',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'any',
        start_url: '/',
        scope: '/',
        prefer_related_applications: false,
        handle_links: 'preferred',
        launch_handler: {
          client_mode: ['focus-existing', 'auto'],
        },
        edge_side_panel: {
          preferred_width: 420,
        },
        note_taking: {
          new_note_url: '/?action=notes',
        },
        categories: ['productivity', 'utilities', 'education'],
        shortcuts: [
          {
            name: 'New Chat',
            short_name: 'New Chat',
            description: 'Start a fresh AI conversation',
            url: '/?action=new',
            icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'YouTube Notes PDF',
            short_name: 'Notes PDF',
            description: 'Convert YouTube lectures into study notes PDF',
            url: '/?action=notes',
            icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Fix Lighting & Compress',
            short_name: 'Image Lab',
            description: 'Compress images or enhance lighting & clarity',
            url: '/?action=imagelab',
            icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Live Voice',
            short_name: 'Voice',
            description: 'Talk hands-free with EVARADO',
            url: '/?action=voice',
            icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
        share_target: {
          action: '/?action=share',
          method: 'GET',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
          },
        },
        file_handlers: [
          {
            action: '/?action=imagelab',
            accept: {
              'image/png': ['.png'],
              'image/jpeg': ['.jpg', '.jpeg'],
              'image/webp': ['.webp'],
            },
          },
        ],
        protocol_handlers: [
          {
            protocol: 'web+chanakya',
            url: '/?prompt=%s',
          },
        ],
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      });
    });
    // Unregister any leftover stale dev service worker so preview iframe never shows blank screen
    app.get(['/dev-sw.js', '/sw.js'], (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.type('application/javascript').send(`
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      await self.registration.unregister();
    } catch {}
  })());
});
`);
    });
    // Serve a WebSocket-free /@vite/client shim in dev so Vite 8 never attempts
    // to connect an unreachable HMR WebSocket in the preview iframe while keeping
    // CSS injection (updateStyle/removeStyle) and import.meta.hot working cleanly.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.type('application/javascript').send(`
const styles = new Map();
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
    prune() {},
  };
}
export function updateStyle(id, content) {
  let el = styles.get(id);
  if (!el) {
    el = document.createElement('style');
    el.setAttribute('type', 'text/css');
    el.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(el);
    styles.set(id, el);
  }
  el.textContent = content;
}
export function removeStyle(id) {
  const el = styles.get(id);
  if (el) {
    el.remove();
    styles.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url) return url;
  return url + (url.includes('?') ? '&' : '?') + queryToInject;
}
export class ErrorOverlay {}
export default {};
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EVARADO server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
