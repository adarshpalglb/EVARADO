/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  ArrowDown,
  AudioLines,
  Bell,
  Check,
  ChevronDown,
  Code2,
  Columns2,
  Crown,
  Download,
  Lock,
  LogIn,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AppSettings,
  AttachmentItem,
  ChatMessage,
  Conversation,
  CREATION_GEM_IDS,
  CREDIT_COSTS,
  FREE_MONTHLY_LIMIT,
  GATEWAY_AGENT_MODES,
  GemPersona,
  MODEL_OPTIONS,
  ModelTier,
  PlanTier,
  type SavedCreationPayload,
  SourceCitation,
  UsageState,
} from './lib/types';
import { DEFAULT_GEMS, getGreetingCopy } from './lib/gems';
import {
  clearAllStoredData,
  incrementUsage,
  loadConversations,
  loadCustomGems,
  loadSettings,
  loadUsage,
  saveConversations,
  saveCustomGems,
  saveSettings,
} from './lib/storage';
import { useOnlineStatus, usePWAInstall } from './lib/usePWAInstall';
import { useUserContext } from './lib/useUserContext';
import { useRealisticVoice } from './lib/useRealisticVoice';
import { useAppUpdate } from './lib/useAppUpdate';
import {
  auth,
  checkGoogleRedirectResult,
  clearPendingReferralCode,
  clearWorkspaceAccessToken,
  peekPendingReferralCode,
  savePendingReferralCode,
} from './lib/firebase';
import {
  createConversationCloud,
  deleteChatMessagesCloud,
  deleteConversationCloud,
  deleteCustomGemCloud,
  deleteMediaDraftCloud,
  fetchConversationMessages,
  fetchCustomGemsCloud,
  fetchMediaDraftsCloud,
  fetchUserConversations,
  type MediaDraftRecord,
  saveChatMessageCloud,
  saveCustomGemCloud,
  saveMediaDraftCloud,
  touchConversationCloud,
  updateConversationPinCloud,
  updateConversationTitleCloud,
  upsertUserProfile,
} from './lib/cloudSync';
import { LuminaStar } from './components/LuminaStar';
import { Sidebar } from './components/Sidebar';
import { MessageItem } from './components/MessageItem';
import { Composer } from './components/Composer';
import { LiveVoiceOverlay } from './components/LiveVoiceOverlay';
import { GemIcon, GemsModal } from './components/GemsModal';
import { UpgradeModal } from './components/UpgradeModal';
import { PlayStoreModal } from './components/PlayStoreModal';
import { SettingsModal } from './components/SettingsModal';
import { CreateStudioModal } from './components/CreateStudioModal';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import { ApiKeysModal } from './components/ApiKeysModal';
import { ToolboxModal, type ToolboxTab } from './components/ToolboxModal';
import { YouTubeNotesModal } from './components/YouTubeNotesModal';
import { ImageLabModal } from './components/ImageLabModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { AppBuilderModal } from './components/AppBuilderModal';
import { ConnectedAppsModal } from './components/ConnectedAppsModal';
import { LegalPoliciesModal, type PolicyTab } from './components/LegalPoliciesModal';
import { BroadcastBanner, BroadcastInboxModal } from './components/BroadcastCenter';
import { AuthModal, type AuthModalMode } from './components/AuthModal';
import { ReferralModal } from './components/ReferralModal';
import { InstallAppModal } from './components/InstallAppModal';
import { ChanakyaWebsite } from './components/ChanakyaWebsite';
import {
  parseWebsitePageFromPath,
  WEBSITE_PATHS,
  type WebsitePage,
} from './components/website/data';
import { AdSenseBanner, useAdsenseConfig } from './components/AdSenseBanner';
import {
  type BroadcastRecord,
  fetchPublicBroadcasts,
  incrementAdminUserCounter,
  isOwnerAdminUser,
  recordAdminLogin,
  recordAnalyticsEvent,
  recordUserFeedbackCloud,
} from './lib/adminAnalytics';
import chanakyaBgDark from './assets/images/chanakya_chat_bg_dark_1798517539264.jpg';
import chanakyaBgLight from './assets/images/chanakya_chat_bg_light_1798517540488.jpg';

const DRAFTS_STORAGE_KEY = 'ovysha_media_drafts';

function loadLocalDrafts(): MediaDraftRecord[] {
  try {
    const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalDrafts(drafts: MediaDraftRecord[]) {
  try {
    localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(drafts.slice(0, 30)));
  } catch {
    // ignore storage errors
  }
}

function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function resolveRatioFromPrompt(text: string, fallback: string): string {
  const lower = text.toLowerCase();
  if (/\b(?:16\s*[:x×*]\s*9|16\s+by\s+9|landscape|widescreen|wide\s+ratio|youtube\s*thumbnail|yt\s*thumbnail|desktop\s*wallpaper|banner)\b/.test(lower)) {
    return '16:9';
  }
  if (/\b(?:9\s*[:x×*]\s*16|9\s+by\s+16|vertical|portrait|reel|reels|insta\s*story|story\s*ratio|whatsapp\s*status|status\s*ratio|shorts|mobile\s*wallpaper|phone\s*wallpaper)\b/.test(lower)) {
    return '9:16';
  }
  if (/\b(?:4\s*[:x×*]\s*3|4\s+by\s+3|classic\s*ratio|presentation\s*slide)\b/.test(lower)) {
    return '4:3';
  }
  if (/\b(?:1\s*[:x×*]\s*1|1\s+by\s+1|square|profile\s*pic|dp|avatar|logo|icon)\b/.test(lower)) {
    return '1:1';
  }
  return fallback;
}

function isImageGenerationIntent(text: string): boolean {
  const clean = text.trim().toLowerCase();
  if (clean.length < 3 || clean.length > 520) return false;
  // Creative prompt writer commands MUST go to chat LLM, not image generator
  if (/^\/(?:image-prompt|video-prompt|audio-prompt|7marks|10marks|200words|explain)\b/.test(clean)) {
    return false;
  }
  if (
    /\b(?:video\s+prompt|audio\s+prompt|music\s+prompt|song\s+prompt|voiceover\s+prompt|voice\s+prompt|sfx\s+prompt|image\s+prompt|photo\s+prompt|poster\s+prompt|midjourney\s+prompt|sora\s+prompt|veo\s+prompt|runway\s+prompt|kling\s+prompt|prompt\s+bnao|prompt\s+bana|prompt\s+likh|prompt\s+de|prompt\s+generate|write\s+a?\s*prompt|give\s+(?:me\s+)?a?\s*prompt)\b/.test(
      clean
    )
  ) {
    return false;
  }
  // Explicit slash commands for inline image generation
  if (/^\/(?:image|poster|logo|draw)\b/.test(clean)) {
    return true;
  }
  // Ignore obvious meta-questions about image formats/code/compression unless asking to create one
  const hasStrongCreateVerb =
    /\b(generate|create|make|draw|design|paint|illustrate|render|bnao|bna\s*do|bna\s*de|bana\s*do|bana\s*de|banado|banade|banaye|banake|bana|bna|dikhao|chahiye)\b/.test(
      clean
    );
  if (
    /\b(format|compress|resize|convert|difference|kya hota|kaise kare|css|html|code|tag|svg\s+code)\b/.test(
      clean
    ) &&
    !hasStrongCreateVerb
  ) {
    return false;
  }
  const hasNoun =
    /\b(image|img|picture|pic|poster|logo|illustration|artwork|drawing|sketch|wallpaper|icon|banner|diagram|cartoon|tasveer|chitra|photo|thumbnail|avatar|dp|cover|card|sticker|flyer|emblem|graphic|art|scene|painting|portrait|landscape)\b/.test(
      clean
    ) || /(फोटो|इमेज|तस्वीर|चित्र|पोस्टर|लोगो|वॉलपेपर|बैनर)/.test(text);
  const hasVerb =
    hasStrongCreateVerb ||
    /\b(de\s*do|do|edit|redesign|update|recreate|turn\s+into)\b/.test(clean) ||
    /(बना|बनाओ|बनादो|बना दे|दिखाओ|डिजाइन|तैयार)/.test(text);
  const hasRatioOrSize =
    /\b(?:16\s*[:x×*]\s*9|9\s*[:x×*]\s*16|4\s*[:x×*]\s*3|1\s*[:x×*]\s*1|16\s+by\s+9|9\s+by\s+16|ratio|aspect|portrait|landscape|vertical|horizontal|square|reel|story|shorts|wallpaper|thumbnail)\b/.test(
      clean
    );
  // Direct image request with noun + verb, OR noun + explicit ratio/size spec (e.g. "sunset photo 16:9")
  return (hasNoun && hasVerb) || (hasNoun && hasRatioOrSize);
}

function isImageFollowupEdit(text: string): boolean {
  const clean = text.trim().toLowerCase();
  if (clean.length < 4 || clean.length > 260) return false;
  return /\b(color|colour|bright|dark|background|bg|minimal|text|font|glow|style|size|change|edit|modify|update|recolor|redo|aura|gradient|theme|poster version|aur achha|aur sundar|aur bold|vibrant|pastel|neon|gold|blue|red|green|black|white)\b/.test(
    clean
  );
}

async function fileToAttachment(file: File): Promise<AttachmentItem | null> {
  if (file.size > 10 * 1024 * 1024) return null; // 10 MB per file limit
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : '';
      if (!base64) {
        resolve(null);
        return;
      }
      resolve({
        id: makeId(),
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        data: base64,
        previewUrl: file.type.startsWith('image/') ? result : undefined,
      });
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [customGems, setCustomGems] = useState<GemPersona[]>(() => loadCustomGems());
  const [activeGemId, setActiveGemId] = useState<string>('general');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [modelTier, setModelTier] = useState<ModelTier>(() => loadSettings().defaultModel);
  const [usage, setUsage] = useState<UsageState>(() => loadUsage());
  const [showWebsite, setShowWebsite] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return parseWebsitePageFromPath(window.location.pathname, window.location.search) !== null;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPop = () => {
      setShowWebsite(
        parseWebsitePageFromPath(window.location.pathname, window.location.search) !== null
      );
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigateToWebsite = useCallback((targetPage: WebsitePage = 'home', sectionId?: string) => {
    try {
      const nextUrl = sectionId
        ? `${WEBSITE_PATHS[targetPage]}#${sectionId}`
        : WEBSITE_PATHS[targetPage];
      window.history.pushState({}, '', nextUrl);
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch {
      // ignore iframe history restriction
    }
    setShowWebsite(true);
  }, []);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [useSearch, setUseSearch] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('chanakya_live_search');
      if (saved === '0') return false;
    } catch {
      // ignore storage errors
    }
    return true;
  });
  const [streamSearching, setStreamSearching] = useState<boolean>(false);
  const [codexMode, setCodexMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('chanakya_codex_mode') === '1';
    } catch {
      return false;
    }
  });
  const {
    autoLocationEnabled,
    setAutoLocationEnabled,
    locationLabel,
    timezone: userTimezone,
    locating,
    locationError,
    detectGpsLocation,
    buildClientContext,
  } = useUserContext();
  const [isStreaming, setIsStreaming] = useState(false);
  const {
    speakingId,
    loadingId: loadingSpeechId,
    speak: speakRealistic,
    stop: stopSpeech,
  } = useRealisticVoice(settings.language, settings.selectedVoiceId);
  const {
    updateAvailable,
    checking: checkingUpdate,
    updating: updatingApp,
    checkForUpdate,
    applyUpdate,
  } = useAppUpdate();
  const [toast, setToast] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [chatBgFailed, setChatBgFailed] = useState(false);

  // Auth & Studio state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authRefreshTick, setAuthRefreshTick] = useState(0);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioInitialTab, setStudioInitialTab] = useState<'image' | 'video' | 'song'>('image');
  const [gatewayModel, setGatewayModel] = useState<string | null>(() => {
    try {
      return localStorage.getItem('chanakya_gateway_model') || null;
    } catch {
      return null;
    }
  });
  const [gatewayCatalog, setGatewayCatalog] = useState<{
    configured: boolean;
    online: boolean;
    agents: typeof GATEWAY_AGENT_MODES;
    models: Array<{ id: string; ownedBy?: string }>;
  }>({
    configured: false,
    online: false,
    agents: GATEWAY_AGENT_MODES,
    models: [],
  });
  const [imageMode, setImageMode] = useState(false);
  const [imageStyle, setImageStyle] = useState('Photo');
  const [imageRatio, setImageRatio] = useState('1:1');
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [mediaDrafts, setMediaDrafts] = useState<MediaDraftRecord[]>(() => loadLocalDrafts());

  // Dropdowns & modals
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [gemsOpen, setGemsOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [playStoreOpen, setPlayStoreOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [liveVoiceOpen, setLiveVoiceOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [apiKeysOpen, setApiKeysOpen] = useState(false);
  const [toolboxOpen, setToolboxOpen] = useState(false);
  const [toolboxTab, setToolboxTab] = useState<ToolboxTab>('arena');
  const [notesPdfOpen, setNotesPdfOpen] = useState(false);
  const [notesPdfInitialUrl, setNotesPdfInitialUrl] = useState('');
  const [imageLabOpen, setImageLabOpen] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderInitialSite, setBuilderInitialSite] = useState<{ title: string; html: string } | null>(null);
  const [connectedOpen, setConnectedOpen] = useState(false);
  const [policiesOpen, setPoliciesOpen] = useState(false);
  const [policyTab, setPolicyTab] = useState<PolicyTab>('privacy');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [referralOpen, setReferralOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('sign_in');
  const [downloadPromptDismissed, setDownloadPromptDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('chanakya_download_prompt_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [broadcasts, setBroadcasts] = useState<BroadcastRecord[]>([]);
  const [broadcastInboxOpen, setBroadcastInboxOpen] = useState(false);
  const [dismissedBroadcastIds, setDismissedBroadcastIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('chanakya_dismissed_broadcasts');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });

  const loadBroadcasts = useCallback(async () => {
    try {
      const items = await fetchPublicBroadcasts();
      setBroadcasts(items);
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    void loadBroadcasts();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadBroadcasts();
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [loadBroadcasts]);

  const dismissBroadcast = useCallback((id: string) => {
    setDismissedBroadcastIds((prev) => {
      const next = Array.from(new Set([id, ...prev])).slice(0, 40);
      try {
        localStorage.setItem('chanakya_dismissed_broadcasts', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const unreadBroadcasts = useMemo(
    () => broadcasts.filter((b) => !dismissedBroadcastIds.includes(b.id)),
    [broadcasts, dismissedBroadcastIds]
  );
  const activeBannerNotice = unreadBroadcasts[0] || null;

  // Support shareable legal links & referral invite links (e.g. /?ref=CHAN-XXXX)
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const param = searchParams.get('policy')?.toLowerCase();
    if (
      param === 'privacy' ||
      param === 'terms' ||
      param === 'refund' ||
      param === 'pricing' ||
      param === 'contact'
    ) {
      setPolicyTab(param);
      setPoliciesOpen(true);
    }
    const refParam = searchParams.get('ref');
    if (refParam) {
      savePendingReferralCode(refParam);
    }

    const actionParam = searchParams.get('action')?.toLowerCase();
    const sharedUrl = searchParams.get('url')?.trim() || '';
    const sharedText = searchParams.get('text')?.trim() || '';
    const sharedTitle = searchParams.get('title')?.trim() || '';
    const directPrompt = searchParams.get('prompt')?.replace(/^web\+chanakya:\/?\/?/, '').trim() || '';

    const combinedShare = [sharedTitle, sharedText, sharedUrl].filter(Boolean).join('\n').trim();
    const ytMatch = combinedShare.match(
      /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)[^\s]+/i
    );

    if (actionParam === 'notes') {
      setNotesPdfInitialUrl(ytMatch?.[0] || '');
      setNotesPdfOpen(true);
    } else if (actionParam === 'imagelab') {
      setImageLabOpen(true);
    } else if (actionParam === 'voice') {
      setLiveVoiceOpen(true);
    } else if (actionParam === 'new') {
      setActiveId(null);
    } else if (actionParam === 'share' && combinedShare) {
      if (ytMatch?.[0]) {
        setNotesPdfInitialUrl(ytMatch[0]);
        setNotesPdfOpen(true);
      } else {
        setInput(combinedShare);
      }
    } else if (directPrompt) {
      setInput(directPrompt);
    }
  }, []);

  // Global Ctrl+K / Cmd+K Command Palette shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const appShellRef = useRef<HTMLDivElement>(null);

  // Keep mobile / Android APK WebView composer anchored when the virtual keyboard ACTUALLY opens.
  // Never override height when the keyboard is closed so `fixed inset-0` always matches the real visible screen/iframe.
  useEffect(() => {
    const syncViewportHeight = () => {
      const shell = appShellRef.current;
      const vv = window.visualViewport;
      if (!shell) return;

      const layoutHeight = window.innerHeight || document.documentElement.clientHeight;
      if (vv && layoutHeight > 0 && vv.height < layoutHeight - 100) {
        // Virtual keyboard is open — pin shell strictly to the visible viewport slice
        shell.style.top = `${Math.max(0, Math.round(vv.offsetTop))}px`;
        shell.style.bottom = 'auto';
        shell.style.height = `${Math.round(vv.height)}px`;
      } else {
        // Normal browsing / iframe preview — let CSS `fixed inset-0` lock to real viewport
        shell.style.top = '';
        shell.style.bottom = '';
        shell.style.height = '';
      }

      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
    };

    syncViewportHeight();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewportHeight);
    vv?.addEventListener('scroll', syncViewportHeight);
    window.addEventListener('resize', syncViewportHeight);
    return () => {
      vv?.removeEventListener('resize', syncViewportHeight);
      vv?.removeEventListener('scroll', syncViewportHeight);
      window.removeEventListener('resize', syncViewportHeight);
    };
  }, []);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevMsgCountRef = useRef<number>(0);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const loadedMessagesRef = useRef<Set<string>>(new Set());
  const cloudCreatedConvsRef = useRef<Set<string>>(new Set());
  const loginTrackedUidRef = useRef<string | null>(null);
  const languageRef = useRef(settings.language);

  useEffect(() => {
    languageRef.current = settings.language;
  }, [settings.language]);

  const isAdmin = useMemo(() => isOwnerAdminUser(user), [user]);
  const isAdFree = isAdmin || settings.plan === 'pro';
  const adsenseConfig = useAdsenseConfig(isAdFree);

  const isOnline = useOnlineStatus();
  const {
    isInstallable,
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
  } = usePWAInstall();

  const allGems = useMemo(() => [...DEFAULT_GEMS, ...customGems], [customGems]);
  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) || null,
    [conversations, activeId]
  );
  const activeGem = useMemo(
    () =>
      allGems.find((g) => g.id === (activeConversation?.gemId || activeGemId)) ||
      DEFAULT_GEMS[0],
    [allGems, activeConversation?.gemId, activeGemId]
  );

  // Persist state
  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    saveCustomGems(customGems);
  }, [customGems]);

  useEffect(() => {
    saveSettings(settings);
    const root = document.documentElement;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && mq.matches);
      root.classList.toggle('dark', dark);
    };
    apply();
    if (settings.theme === 'system') {
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [settings]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const handleDownloadApp = useCallback(async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        showToast('EVARADO app installed! Open it directly from your Home Screen.');
        return;
      }
    }
    setInstallModalOpen(true);
  }, [install, isInstallable, showToast]);

  const requireSignedInAction = useCallback(
    (toastMsg?: string): boolean => {
      if (!user) {
        setAuthModalMode('sign_in');
        setAuthModalOpen(true);
        if (toastMsg) showToast(toastMsg);
        return false;
      }
      if (!user.emailVerified) {
        setAuthModalMode('verify_email');
        setAuthModalOpen(true);
        showToast('Please verify your email address before chatting.');
        return false;
      }
      return true;
    },
    [showToast, user]
  );

  const activateImageMode = useCallback(
    (style?: string, ratio?: string) => {
      if (!requireSignedInAction('Please sign in to create images in chat.')) return;
      setImageMode(true);
      if (style) setImageStyle(style);
      if (ratio) setImageRatio(ratio);
      showToast('Image Mode ON — jo image ya poster chahiye seedha chat mein likhein!');
      window.setTimeout(() => composerInputRef.current?.focus(), 60);
    },
    [requireSignedInAction, showToast]
  );

  const navigateToChat = useCallback(
    (opts?: { model?: ModelTier; tool?: 'notes' | 'builder' | 'studio' }) => {
      setShowWebsite(false);
      try {
        window.history.pushState({}, '', '/');
      } catch {
        // ignore iframe history restriction
      }
      if (opts?.model) {
        setModelTier(opts.model);
      }
      if (opts?.tool === 'notes') {
        setNotesPdfOpen(true);
      } else if (opts?.tool === 'builder') {
        if (requireSignedInAction('Please sign in to open App Builder.')) {
          setBuilderOpen(true);
        }
      } else if (opts?.tool === 'studio') {
        activateImageMode('Photo', '1:1');
      }
    },
    [activateImageMode, requireSignedInAction]
  );

  // Capture any Google OAuth redirect login result on mobile/WebView browsers
  useEffect(() => {
    let cancelled = false;
    void checkGoogleRedirectResult().then(({ user: redirectUser, error: redirectErr }) => {
      if (cancelled) return;
      if (redirectErr) {
        showToast(redirectErr);
      } else if (redirectUser) {
        showToast(`Welcome, ${redirectUser.displayName || 'back'}!`);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // Enforce strict model tier access (Owner -> all models, Razorpay Pro -> Flash/Lite/Thinking, Free/Unverified -> Flash/Lite)
  useEffect(() => {
    if (!user || !user.emailVerified) {
      if (modelTier === 'thinking' || modelTier === 'ultra') {
        setModelTier('flash');
      }
      return;
    }
    if (!isAdmin && modelTier === 'ultra') {
      setModelTier('flash');
    } else if (!isAdmin && settings.plan !== 'pro' && modelTier === 'thinking') {
      setModelTier('flash');
    }
  }, [isAdmin, modelTier, settings.plan, user]);

  // Sync authoritative server-side monthly credit quota & plan
  const userUid = user?.uid ?? null;
  const userVerified = Boolean(user?.emailVerified);
  const refreshUsage = useCallback(async () => {
    try {
      const currentUser = auth.currentUser;
      const token = currentUser ? await currentUser.getIdToken() : null;
      const res = await fetch('/api/usage', {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        date?: string;
        month?: string;
        used?: number;
        limit?: number | null;
        bonusCredits?: number;
        bonusExpiresAt?: number | null;
        remaining?: number | null;
        plan?: PlanTier;
      };
      const monthKey = data.month || data.date;
      if (typeof monthKey === 'string' && typeof data.used === 'number') {
        const limitVal =
          typeof data.limit === 'number'
            ? data.limit
            : data.plan === 'free'
              ? FREE_MONTHLY_LIMIT
              : undefined;
        setUsage({
          date: monthKey,
          count: data.used,
          limit: limitVal,
          bonusCredits: typeof data.bonusCredits === 'number' ? data.bonusCredits : 0,
          bonusExpiresAt: data.bonusExpiresAt ?? null,
        });
      }
      if (!currentUser || !currentUser.emailVerified) {
        setSettings((prev) => (prev.plan === 'free' ? prev : { ...prev, plan: 'free' }));
        return;
      }
      const authoritativePlan: PlanTier = isOwnerAdminUser(currentUser)
        ? 'pro'
        : data.plan === 'pro'
          ? 'pro'
          : 'free';
      setSettings((prev) =>
        prev.plan === authoritativePlan ? prev : { ...prev, plan: authoritativePlan }
      );
    } catch {
      // Offline / transient — keep local usage fallback, never promote Pro offline unless owner
      if (isOwnerAdminUser(auth.currentUser)) {
        setSettings((prev) => (prev.plan === 'pro' ? prev : { ...prev, plan: 'pro' }));
      }
    }
  }, []);

  useEffect(() => {
    void refreshUsage();
  }, [refreshUsage, userUid, userVerified, authRefreshTick]);

  // Discover FreeLLMAPI agent modes & model pool safely via backend
  useEffect(() => {
    let active = true;
    fetch('/api/gateway/models')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setGatewayCatalog({
          configured: Boolean(data.configured),
          online: Boolean(data.online),
          agents: Array.isArray(data.agents) && data.agents.length > 0 ? data.agents : GATEWAY_AGENT_MODES,
          models: Array.isArray(data.models) ? data.models : [],
        });
      })
      .catch(() => {
        // Silent fallback — native EVARADO models remain online
      });
    return () => {
      active = false;
    };
  }, [authRefreshTick]);

  // Save media drafts locally for offline / guest continuity
  useEffect(() => {
    saveLocalDrafts(mediaDrafts);
  }, [mediaDrafts]);

  const hydrateUserSession = useCallback(
    async (nextUser: User | null) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        loadedMessagesRef.current.clear();
        cloudCreatedConvsRef.current.clear();
        loginTrackedUidRef.current = null;
        setSettings((prev) => (prev.plan === 'free' ? prev : { ...prev, plan: 'free' }));
        return;
      }

      if (!nextUser.emailVerified) {
        setSettings((prev) => (prev.plan === 'free' ? prev : { ...prev, plan: 'free' }));
        setAuthModalMode('verify_email');
        showToast('Please verify your email to unlock chatting and cloud sync');
        return;
      }

      const ownerFlag = isOwnerAdminUser(nextUser);
      const initialPlan: PlanTier = ownerFlag ? 'pro' : 'free';

      const [profileRes, convsRes, gemsRes, draftsRes] = await Promise.allSettled([
        upsertUserProfile(nextUser, ownerFlag),
        fetchUserConversations(nextUser.uid),
        fetchCustomGemsCloud(nextUser.uid),
        fetchMediaDraftsCloud(nextUser.uid),
      ]);

      const profile = profileRes.status === 'fulfilled' ? profileRes.value : null;
      const cloudConvs = convsRes.status === 'fulfilled' ? convsRes.value : [];
      const cloudGems = gemsRes.status === 'fulfilled' ? gemsRes.value : [];
      const cloudDrafts = draftsRes.status === 'fulfilled' ? draftsRes.value : [];

      if (
        profileRes.status === 'rejected' &&
        convsRes.status === 'rejected' &&
        gemsRes.status === 'rejected'
      ) {
        console.error('Cloud sync hydration failed:', profileRes.reason);
        showToast('Signed in, but cloud sync is temporarily unavailable');
      }

      if (loginTrackedUidRef.current !== nextUser.uid) {
        loginTrackedUidRef.current = nextUser.uid;
        let shouldTrackLogin = true;
        try {
          const trackKey = `chanakya_login_tracked_${nextUser.uid}`;
          const lastTracked = Number(sessionStorage.getItem(trackKey) || 0);
          if (Date.now() - lastTracked < 15 * 60 * 1000) {
            shouldTrackLogin = false;
          } else {
            sessionStorage.setItem(trackKey, String(Date.now()));
          }
        } catch {
          // ignore sessionStorage issues
        }
        if (shouldTrackLogin) {
          void recordAdminLogin(nextUser, initialPlan, languageRef.current);
        }
      }

      const fallbackFirstName = (nextUser.displayName || '').split(/\s+/)[0] || '';
      setSettings((prev) => ({
        ...prev,
        plan: ownerFlag ? 'pro' : 'free',
        userName: prev.userName || profile?.displayName.split(/\s+/)[0] || fallbackFirstName,
      }));

      if (cloudConvs.length > 0) {
        cloudConvs.forEach((c) => cloudCreatedConvsRef.current.add(c.id));
        setConversations((prev) => {
          const byId = new Map<string, Conversation>();
          cloudConvs.forEach((c) => byId.set(c.id, c));
          prev.forEach((localC) => {
            if (!byId.has(localC.id)) byId.set(localC.id, localC);
            else {
              const cloudMatch = byId.get(localC.id)!;
              if (localC.messages.length > 0 && cloudMatch.messages.length === 0) {
                byId.set(localC.id, { ...cloudMatch, messages: localC.messages });
              }
            }
          });
          return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
        });
      }

      if (cloudGems.length > 0) {
        setCustomGems((prev) => {
          const ids = new Set(cloudGems.map((g) => g.id));
          return [...cloudGems, ...prev.filter((g) => !ids.has(g.id))];
        });
      }

      if (cloudDrafts.length > 0) {
        setMediaDrafts((prev) => {
          const ids = new Set(cloudDrafts.map((d) => d.id));
          return [...cloudDrafts, ...prev.filter((d) => !ids.has(d.id))];
        });
      }

      // Auto-claim pending ?ref= referral code once account is signed in & verified
      const pendingRef = peekPendingReferralCode();
      if (pendingRef) {
        try {
          const idToken = await nextUser.getIdToken();
          const refRes = await fetch('/api/referral/claim', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ code: pendingRef }),
          });
          if (refRes.ok) {
            const refData = (await refRes.json()) as { creditsAwarded?: number };
            clearPendingReferralCode();
            showToast(
              `Referral code applied! Bonus +${refData.creditsAwarded ?? 50} credits granted.`
            );
            void refreshUsage();
          } else if (refRes.status >= 400 && refRes.status < 500) {
            clearPendingReferralCode();
          }
        } catch {
          // keep pending code if offline
        }
      }
    },
    [refreshUsage, showToast]
  );

  // Subscribe to Firebase Auth & hydrate user cloud data once authenticated
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      void hydrateUserSession(nextUser);
    });
    return () => unsub();
  }, [hydrateUserSession]);

  const handleSignIn = useCallback(() => {
    setAuthModalMode(user && !user.emailVerified ? 'verify_email' : 'sign_in');
    setAuthModalOpen(true);
  }, [user]);

  const handleSignOut = useCallback(async () => {
    setAccountMenuOpen(false);
    try {
      clearWorkspaceAccessToken();
      await signOut(auth);
      showToast('Signed out');
    } catch {
      showToast('Unable to sign out right now');
    }
  }, [showToast]);

  const handleSelectConversation = useCallback(
    async (id: string) => {
      stopSpeech();
      setActiveId(id);
      const found = conversations.find((c) => c.id === id);
      if (found) setActiveGemId(found.gemId);

      if (
        user &&
        user.emailVerified &&
        cloudCreatedConvsRef.current.has(id) &&
        !loadedMessagesRef.current.has(id) &&
        found &&
        found.messages.length === 0
      ) {
        loadedMessagesRef.current.add(id);
        try {
          const msgs = await fetchConversationMessages(user.uid, id);
          if (msgs.length > 0) {
            setConversations((prev) =>
              prev.map((c) => (c.id === id ? { ...c, messages: msgs } : c))
            );
          }
        } catch (err) {
          loadedMessagesRef.current.delete(id);
          console.error('Failed to load conversation messages:', err);
        }
      }
    },
    [conversations, stopSpeech, user]
  );

  const handleSaveMediaDraft = useCallback(
    async (draft: Omit<MediaDraftRecord, 'createdAt'>) => {
      const full: MediaDraftRecord = { ...draft, createdAt: Date.now() };
      setMediaDrafts((prev) => [full, ...prev].slice(0, 30));
      if (user && user.emailVerified) {
        try {
          await saveMediaDraftCloud(user.uid, draft);
        } catch (err) {
          console.error('Failed to sync draft:', err);
        }
      }
    },
    [user]
  );

  const handleDeleteMediaDraft = useCallback(
    async (draftId: string) => {
      setMediaDrafts((prev) => prev.filter((d) => d.id !== draftId));
      if (user && user.emailVerified) {
        try {
          await deleteMediaDraftCloud(user.uid, draftId);
        } catch (err) {
          console.error('Failed to delete cloud draft:', err);
        }
      }
    },
    [user]
  );

  const handleSaveCreation = useCallback(
    (creation: SavedCreationPayload) => {
      const now = Date.now();
      const prefix =
        creation.kind === 'image'
          ? 'Image'
          : creation.kind === 'video'
            ? 'Video'
            : creation.kind === 'song'
              ? 'Song'
              : creation.kind === 'website'
                ? 'Website'
                : creation.kind === 'notes'
                  ? 'Notes PDF'
                  : 'Toolbox';
      const safeTitle = `${prefix}: ${(creation.title || 'Untitled').trim()}`.slice(0, 120);
      const gemId = CREATION_GEM_IDS[creation.kind];
      const convId = `c_${creation.kind}_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const userMsgId = `m_${now.toString(36)}_u`;
      const assistantMsgId = `m_${(now + 1).toString(36)}_a`;

      const fullAssistantText = creation.websiteHtml
        ? `${creation.summary}\n\n\`\`\`html\n${creation.websiteHtml}\n\`\`\``
        : creation.summary;

      const userMessage: ChatMessage = {
        id: userMsgId,
        role: 'user',
        text: (creation.prompt || safeTitle).slice(0, 4000),
        createdAt: now,
      };

      const assistantMessage: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        text: fullAssistantText,
        createdAt: now + 1,
        modelTier,
        ...(creation.kind === 'image' && creation.imageDataUrl
          ? {
              generatedImage: {
                dataUrl: creation.imageDataUrl,
                svg: '',
                title: creation.title || 'Saved Poster',
              },
            }
          : {}),
      };

      const newConv: Conversation = {
        id: convId,
        title: safeTitle,
        createdAt: now,
        updatedAt: now,
        pinned: false,
        gemId,
        modelTier,
        messages: [userMessage, assistantMessage],
      };

      setConversations((prev) => [newConv, ...prev]);

      // Sync to Firestore safely (respecting the 20,000-char chat message limit)
      if (user && user.emailVerified) {
        const cloudAssistantText =
          fullAssistantText.length <= 19500
            ? fullAssistantText
            : creation.websiteHtml
              ? `${creation.summary}\n\n*(Full HTML code saved locally on this device — size ${(creation.websiteHtml.length / 1000).toFixed(1)} KB.${creation.liveUrl ? ` Live link: ${creation.liveUrl}` : ''})*`
              : fullAssistantText.slice(0, 19500);

        void (async () => {
          try {
            await createConversationCloud(user.uid, {
              id: convId,
              title: safeTitle,
              createdAt: now,
              updatedAt: now,
              pinned: false,
              gemId,
              modelTier,
            });
            await saveChatMessageCloud(user.uid, convId, userMessage);
            await saveChatMessageCloud(user.uid, convId, {
              id: assistantMsgId,
              role: 'assistant',
              text: cloudAssistantText,
              createdAt: now + 1,
              modelTier,
            });
            loadedMessagesRef.current.add(convId);
          } catch (err) {
            console.error('Failed to sync saved creation to cloud:', err);
          }
        })();
      }
    },
    [modelTier, user]
  );

  // Smart auto-scroll: follow new messages and streaming text ONLY if user is near bottom
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const msgCount = activeConversation?.messages.length ?? 0;
    const isNewMessage = msgCount > prevMsgCountRef.current;
    prevMsgCountRef.current = msgCount;
    if (msgCount === 0) return;

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (isNewMessage || (isStreaming && distanceFromBottom < 160)) {
      el.scrollTop = el.scrollHeight;
    }
  }, [
    activeConversation?.messages.length,
    isStreaming,
    activeConversation?.messages[activeConversation.messages.length - 1]?.text,
  ]);

  const handleSpeak = useCallback(
    (id: string, text: string) => {
      void speakRealistic(id, text);
    },
    [speakRealistic]
  );

  const handleAddFiles = useCallback(
    async (files: FileList) => {
      const list = Array.from(files).slice(0, Math.max(0, 5 - attachments.length));
      if (list.length === 0) {
        showToast('Maximum 5 attachments per message');
        return;
      }
      const processed = await Promise.all(list.map(fileToAttachment));
      const valid = processed.filter((x): x is AttachmentItem => x !== null);
      if (valid.length < list.length) {
        showToast('Some files were skipped (limit 10 MB per file)');
      }
      setAttachments((prev) => [...prev, ...valid]);
    },
    [attachments.length, showToast]
  );

  const handleNewChat = useCallback(() => {
    abortRef.current?.abort();
    stopSpeech();
    setIsStreaming(false);
    setActiveId(null);
    setInput('');
    setAttachments([]);
  }, [stopSpeech]);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    setIsStreaming(false);
  }, []);

  const fetchAutoTitle = useCallback(
    async (convId: string, prompt: string) => {
      if (!user || !user.emailVerified) return;
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/title', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ prompt }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (typeof data.title === 'string' && data.title.trim()) {
          const nextTitle = data.title.trim();
          setConversations((prev) =>
            prev.map((c) => (c.id === convId ? { ...c, title: nextTitle } : c))
          );
          if (cloudCreatedConvsRef.current.has(convId)) {
            void updateConversationTitleCloud(user.uid, convId, nextTitle).catch(() => {});
          }
        }
      } catch {
        // ignore title fetch failures
      }
    },
    [user]
  );

  const sendMessage = useCallback(
    async (
      overridePrompt?: string,
      overrideGemId?: string,
      regenerateFromId?: string,
      editFromMessageId?: string
    ) => {
      const promptText = (overridePrompt ?? input).trim();
      const filesToSend = overridePrompt ? [] : attachments;

      if (!promptText && filesToSend.length === 0) return;
      if (isStreaming) return;

      if (!requireSignedInAction('Please sign in or create an account to chat with EVARADO.')) {
        return;
      }

      // Free unlimited chat & image generation enabled — no blocking credit wall

      if (!isOnline) {
        showToast('You are offline. Reconnect to send a message.');
        return;
      }

      const targetGemId = overrideGemId || activeConversation?.gemId || activeGemId;
      const targetGem = allGems.find((g) => g.id === targetGemId) || DEFAULT_GEMS[0];
      const effectiveTier: ModelTier =
        modelTier === 'ultra' && !isAdmin
          ? 'flash'
          : modelTier;

      const userMsgId = makeId();
      const assistantMsgId = makeId();
      const now = Date.now();

      const userMessage: ChatMessage = {
        id: userMsgId,
        role: 'user',
        text: promptText,
        createdAt: now,
        attachments: filesToSend.map((f) => ({
          id: f.id,
          name: f.name,
          mimeType: f.mimeType,
          size: f.size,
          previewUrl: f.previewUrl,
        })),
      };

      const existingForIntent = activeId ? conversations.find((c) => c.id === activeId) : undefined;
      const truncateId = editFromMessageId || regenerateFromId;
      const priorForIntent = existingForIntent
        ? truncateId
          ? (() => {
              const i = existingForIntent.messages.findIndex((m) => m.id === truncateId);
              return i >= 0 ? existingForIntent.messages.slice(0, i) : existingForIntent.messages;
            })()
          : existingForIntent.messages
        : [];
      const lastAssistantForIntent = [...priorForIntent].reverse().find((m) => m.role === 'assistant');
      const slashStyleMatchPre = promptText.trim().match(/^\/(poster|logo|image|draw)\b\s*/i);
      const isImageIntentEarly =
        filesToSend.length === 0 &&
        (imageMode ||
          isImageGenerationIntent(promptText) ||
          Boolean(lastAssistantForIntent?.generatedImage && isImageFollowupEdit(promptText)));
      const ratioHintEarly = resolveRatioFromPrompt(
        promptText,
        slashStyleMatchPre && slashStyleMatchPre[1].toLowerCase() === 'poster' ? '9:16' : imageRatio
      );

      const placeholderAssistant: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        text: '',
        createdAt: now + 1,
        modelTier: effectiveTier,
        ...(isImageIntentEarly
          ? { isGeneratingImage: true, imageRatioHint: ratioHintEarly }
          : {}),
      };

      let convId = activeId;
      let priorMessages: ChatMessage[] = [];
      let isFirstMessage = false;

      if (!convId || !conversations.some((c) => c.id === convId)) {
        convId = makeId();
        isFirstMessage = true;
        const newConv: Conversation = {
          id: convId,
          title: promptText.slice(0, 38) || 'New chat',
          createdAt: now,
          updatedAt: now,
          gemId: isImageIntentEarly ? CREATION_GEM_IDS.image : targetGem.id,
          modelTier: effectiveTier,
          messages: [userMessage, placeholderAssistant],
        };
        setConversations((prev) => [newConv, ...prev]);
        setActiveId(convId);
      } else {
        const existing = conversations.find((c) => c.id === convId);
        priorMessages = existing ? existing.messages : [];
        let replacedIds: string[] = [];
        let editedFirst = false;
        if (editFromMessageId) {
          const idx = priorMessages.findIndex((m) => m.id === editFromMessageId);
          if (idx >= 0) {
            replacedIds = priorMessages.slice(idx).map((m) => m.id);
            editedFirst = idx === 0;
            priorMessages = priorMessages.slice(0, idx);
          }
        } else if (regenerateFromId) {
          const idx = priorMessages.findIndex((m) => m.id === regenerateFromId);
          if (idx >= 0) {
            replacedIds = priorMessages.slice(idx).map((m) => m.id);
            priorMessages = priorMessages.slice(0, idx);
          }
        }
        if (replacedIds.length > 0 && user && user.emailVerified && convId && cloudCreatedConvsRef.current.has(convId)) {
          void deleteChatMessagesCloud(user.uid, convId, replacedIds);
          if (editedFirst && promptText) {
            void updateConversationTitleCloud(user.uid, convId, promptText.slice(0, 38)).catch(() => {});
          }
        }
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  ...(editedFirst && promptText ? { title: promptText.slice(0, 38) } : {}),
                  updatedAt: now,
                  modelTier: effectiveTier,
                  messages: editFromMessageId
                    ? [...priorMessages, userMessage, placeholderAssistant]
                    : regenerateFromId
                      ? [...priorMessages, placeholderAssistant]
                      : [...c.messages, userMessage, placeholderAssistant],
                }
              : c
          )
        );
      }

      const lastAssistantMsg = [...priorMessages]
        .reverse()
        .find((m) => m.role === 'assistant');
      const previousImageMeta =
        filesToSend.length === 0 &&
        lastAssistantMsg?.generatedImage &&
        isImageFollowupEdit(promptText)
          ? lastAssistantMsg.generatedImage
          : null;
      const slashStyleMatch = promptText.trim().match(/^\/(poster|logo|image|draw)\b\s*/i);
      const cleanImagePrompt = slashStyleMatch
        ? promptText.trim().slice(slashStyleMatch[0].length).trim() || promptText.trim()
        : promptText;
      const effectiveImageStyle = slashStyleMatch
        ? slashStyleMatch[1].toLowerCase() === 'poster'
          ? 'Poster'
          : slashStyleMatch[1].toLowerCase() === 'logo'
            ? 'Logo'
            : imageStyle
        : imageStyle;
      const effectiveImageRatio = slashStyleMatch && slashStyleMatch[1].toLowerCase() === 'poster'
        ? '9:16'
        : imageRatio;
      const isImageIntent =
        filesToSend.length === 0 &&
        (imageMode || isImageGenerationIntent(promptText) || Boolean(previousImageMeta));
      if (isFirstMessage && isImageIntent && convId) {
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, gemId: CREATION_GEM_IDS.image } : c))
        );
      }
      const actionCost = isImageIntent ? CREDIT_COSTS.image : CREDIT_COSTS.chat;
      if (!overridePrompt) {
        setInput('');
        setAttachments([]);
      }
      setStreamSearching(false);
      setIsStreaming(true);
      setUsage((prev) => incrementUsage(prev, actionCost));

      const controller = new AbortController();
      abortRef.current = controller;

      const historyPayload = (regenerateFromId ? priorMessages.slice(0, -1) : priorMessages)
        .filter((m) => !m.isError && m.text.trim())
        .slice(-12)
        .map((m) => ({ role: m.role, text: m.text }));

      try {
        const idToken = user ? await user.getIdToken() : null;

        // Free ChatGPT-style in-chat HD image generation & editing (saved to left Sidebar Media history)
        if (isImageIntent) {
          const imgRes = await fetch('/api/media/generate-image', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
            },
            signal: controller.signal,
            body: JSON.stringify({
              prompt: cleanImagePrompt,
              style: effectiveImageStyle,
              aspectRatio: resolveRatioFromPrompt(promptText, effectiveImageRatio),
              ...(gatewayModel ? { gatewayModel } : {}),
              ...(previousImageMeta?.enhancedPrompt || previousImageMeta?.title
                ? { previousPrompt: previousImageMeta.enhancedPrompt || previousImageMeta.title }
                : {}),
              ...(previousImageMeta?.svg ? { previousSvg: previousImageMeta.svg } : {}),
            }),
          });
          const rawImgText = await imgRes.text();
          let imgData: {
            url?: string;
            dataUrl?: string;
            svg?: string;
            title?: string;
            enhancedPrompt?: string;
            ratio?: string;
            provider?: 'hd-photo' | 'vector';
            edited?: boolean;
            error?: string;
          } = {};
          if (rawImgText) {
            try {
              imgData = JSON.parse(rawImgText) as typeof imgData;
            } catch {
              imgData = {
                error:
                  imgRes.status === 504 || imgRes.status === 502
                    ? 'Image generation timed out — please tap Retry.'
                    : 'Server returned an unexpected response while creating the image. Please try again.',
              };
            }
          }
          if (!imgRes.ok || (!imgData.url && !imgData.dataUrl)) {
            if (imgRes.status === 401) {
              setAuthModalMode(user && !user.emailVerified ? 'verify_email' : 'sign_in');
              setAuthModalOpen(true);
            }
            throw new Error(imgData.error || 'Could not generate image right now.');
          }
          const resolvedUrl = imgData.url || imgData.dataUrl!;
          const generatedImageObj: ChatMessage['generatedImage'] = {
            dataUrl: imgData.dataUrl || resolvedUrl,
            url: imgData.url || resolvedUrl,
            ...(imgData.svg ? { svg: imgData.svg } : {}),
            ...(imgData.ratio ? { ratio: imgData.ratio } : {}),
            ...(imgData.enhancedPrompt ? { enhancedPrompt: imgData.enhancedPrompt } : {}),
            provider: imgData.provider || (imgData.svg ? 'vector' : 'hd-photo'),
            title: imgData.title || 'EVARADO Artwork',
          };
          const caption = imgData.edited
            ? `Aapki image update ho gayi hai (**${generatedImageObj.title}**). Neeche se **Download HD** karein, ya aur change bolkar edit karwa sakte hain!`
            : `Yeh rahi aapki image (**${generatedImageObj.title}**). Neeche se **Download HD** kar sakte hain — style, lighting ya ratio badalne ke liye bas niche click karein ya chat mein bol dein!`;
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    gemId: c.gemId === 'general' ? CREATION_GEM_IDS.image : c.gemId,
                    updatedAt: Date.now(),
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            text: caption,
                            isGeneratingImage: false,
                            justGenerated: true,
                            generatedImage: generatedImageObj,
                            followups: [
                              'Is image ke colors aur vibrant banao',
                              'Cinematic dark lighting & glowing aura add karo',
                              'Ise 16:9 wide poster style me banao',
                            ],
                          }
                        : m
                    ),
                  }
                : c
            )
          );
          if (user && user.emailVerified && convId) {
            const capturedConvId = convId;
            const imgConvTitle = cleanImagePrompt.slice(0, 38) || 'Generated image';
            void (async () => {
              try {
                if (!cloudCreatedConvsRef.current.has(capturedConvId)) {
                  await createConversationCloud(user.uid, {
                    id: capturedConvId,
                    title: imgConvTitle,
                    createdAt: now,
                    updatedAt: now,
                    pinned: false,
                    gemId: CREATION_GEM_IDS.image,
                    modelTier: effectiveTier,
                  });
                  cloudCreatedConvsRef.current.add(capturedConvId);
                } else {
                  await touchConversationCloud(user.uid, capturedConvId, effectiveTier);
                }
                await saveChatMessageCloud(user.uid, capturedConvId, userMessage);
                await saveChatMessageCloud(user.uid, capturedConvId, {
                  id: assistantMsgId,
                  role: 'assistant',
                  text: caption,
                  createdAt: now + 1,
                  modelTier: effectiveTier,
                  generatedImage: generatedImageObj,
                });
                loadedMessagesRef.current.add(capturedConvId);
              } catch (err) {
                console.error('Failed to sync generated image chat:', err);
              }
            })();
            void incrementAdminUserCounter(user.uid, 'studioCount');
            void recordAnalyticsEvent(
              user.uid,
              'studio_image',
              effectiveTier,
              CREATION_GEM_IDS.image,
              settings.language
            );
          }
          return;
        }

        const res = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          signal: controller.signal,
          body: JSON.stringify({
            prompt: promptText,
            modelTier: effectiveTier,
            ...(gatewayModel ? { gatewayModel } : {}),
            systemInstruction: targetGem.systemInstruction,
            useSearch,
            codexMode,
            language: settings.language,
            history: historyPayload,
            clientContext: buildClientContext(),
            attachments: filesToSend.map((f) => ({
              name: f.name,
              mimeType: f.mimeType,
              data: f.data,
            })),
          }),
        });

        if (!res.ok || !res.body) {
          let errMsg = 'Could not reach EVARADO. Please try again.';
          try {
            const j = await res.json();
            if (j?.error) errMsg = j.error;
          } catch {
            // ignore
          }
          if (res.status === 401) {
            setAuthModalMode(user && !user.emailVerified ? 'verify_email' : 'sign_in');
            setAuthModalOpen(true);
          }
          throw new Error(errMsg);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let fullText = '';
        let fullThought = '';
        let sources: SourceCitation[] = [];
        let gotError: string | null = null;
        let rafPending = false;
        let textDirty = false;
        let thoughtDirty = false;

        const flushStreamFrame = () => {
          rafPending = false;
          if (!textDirty && !thoughtDirty) return;
          const nextText = fullText;
          const nextThought = fullThought;
          const updateText = textDirty;
          const updateThought = thoughtDirty;
          textDirty = false;
          thoughtDirty = false;

          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    updatedAt: Date.now(),
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            ...(updateText ? { text: nextText } : {}),
                            ...(updateThought ? { thought: nextThought } : {}),
                          }
                        : m
                    ),
                  }
                : c
            )
          );
        };

        const scheduleStreamFrame = () => {
          if (rafPending) return;
          rafPending = true;
          requestAnimationFrame(flushStreamFrame);
        };

        const processSseEventBlock = (raw: string) => {
          const dataLines = raw
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim());
          if (dataLines.length === 0) return;

          for (const dataStr of dataLines) {
            if (!dataStr || dataStr === '[DONE]') continue;
            let payload: Record<string, unknown>;
            try {
              payload = JSON.parse(dataStr);
            } catch {
              continue;
            }

            if (payload.type === 'status' && typeof payload.searching === 'boolean') {
              setStreamSearching(payload.searching);
            } else if (payload.type === 'delta' && typeof payload.text === 'string') {
              fullText += payload.text;
              textDirty = true;
              scheduleStreamFrame();
            } else if (payload.type === 'thought' && typeof payload.text === 'string') {
              fullThought += payload.text;
              thoughtDirty = true;
              scheduleStreamFrame();
            } else if (payload.type === 'thought_full' && typeof payload.text === 'string') {
              fullThought = payload.text;
              thoughtDirty = true;
              scheduleStreamFrame();
            } else if (payload.type === 'sources' && Array.isArray(payload.sources)) {
              sources = payload.sources as SourceCitation[];
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === convId
                    ? {
                        ...c,
                        messages: c.messages.map((m) =>
                          m.id === assistantMsgId ? { ...m, sources } : m
                        ),
                      }
                    : c
                )
              );
            } else if (payload.type === 'followups' && Array.isArray(payload.items)) {
              const items = payload.items.filter(
                (q): q is string => typeof q === 'string' && q.trim().length > 0
              );
              if (items.length > 0) {
                setConversations((prev) =>
                  prev.map((c) =>
                    c.id === convId
                      ? {
                          ...c,
                          messages: c.messages.map((m) =>
                            m.id === assistantMsgId ? { ...m, followups: items } : m
                          ),
                        }
                      : c
                  )
                );
              }
            } else if (payload.type === 'notice' && typeof payload.message === 'string') {
              showToast(payload.message);
            } else if (payload.type === 'error' && typeof payload.message === 'string') {
              gotError = payload.message;
            }
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            buffer += decoder.decode();
            const trailingEvents = buffer.split(/\r?\n\r?\n/);
            for (const raw of trailingEvents) {
              if (raw.trim()) processSseEventBlock(raw);
            }
            buffer = '';
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split(/\r?\n\r?\n/);
          buffer = events.pop() || '';
          for (const raw of events) {
            processSseEventBlock(raw);
          }
        }

        flushStreamFrame();

        if (gotError && fullText) {
          fullText = `${fullText}\n\n> ⚠️ *Response stopped early: ${gotError} — tap Regenerate to continue.*`;
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    updatedAt: Date.now(),
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, text: fullText } : m
                    ),
                  }
                : c
            )
          );
        } else if ((gotError && !fullText) || (!fullText && !controller.signal.aborted)) {
          const fallbackMsg =
            gotError || 'No reply received. Please tap Regenerate or try again.';
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, text: fallbackMsg, isError: true }
                        : m
                    ),
                  }
                : c
            )
          );
        } else if (fullText && settings.autoSpeak) {
          handleSpeak(assistantMsgId, fullText);
        }

        if (isFirstMessage && convId && promptText) {
          void fetchAutoTitle(convId, promptText);
        }

        // Mirror completed turn to Firestore when authenticated & verified
        if (user && user.emailVerified && convId && !regenerateFromId) {
          const capturedConvId = convId;
          const convTitle = promptText.slice(0, 38) || 'New chat';
          void (async () => {
            try {
              if (!cloudCreatedConvsRef.current.has(capturedConvId)) {
                await createConversationCloud(user.uid, {
                  id: capturedConvId,
                  title: convTitle,
                  createdAt: now,
                  updatedAt: now,
                  gemId: targetGem.id,
                  modelTier: effectiveTier,
                  pinned: false,
                });
                cloudCreatedConvsRef.current.add(capturedConvId);
              } else {
                await touchConversationCloud(user.uid, capturedConvId, effectiveTier);
              }
              await saveChatMessageCloud(user.uid, capturedConvId, userMessage);
              if (fullText) {
                await saveChatMessageCloud(user.uid, capturedConvId, {
                  id: assistantMsgId,
                  role: 'assistant',
                  text: fullText,
                  createdAt: Date.now(),
                  modelTier: effectiveTier,
                });
              }
              void incrementAdminUserCounter(user.uid, 'messageCount');
              void recordAnalyticsEvent(
                user.uid,
                useSearch ? 'search_chat' : 'chat',
                effectiveTier,
                targetGem.id,
                settings.language
              );
            } catch (syncErr) {
              console.error('Background chat sync failed:', syncErr);
            }
          })();
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') {
          // Keep whatever was streamed
        } else {
          const msg =
            err instanceof Error
              ? err.message
              : 'Something went wrong while generating a response.';
          setConversations((prev) =>
            prev.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? m.text.trim()
                          ? {
                              ...m,
                              isGeneratingImage: false,
                              text: `${m.text}\n\n> ⚠️ *Connection interrupted: ${msg} — tap Regenerate to continue.*`,
                            }
                          : { ...m, text: msg, isGeneratingImage: false, isError: true }
                        : m
                    ),
                  }
                : c
            )
          );
        }
      } finally {
        setIsStreaming(false);
        setStreamSearching(false);
        abortRef.current = null;
        void refreshUsage();
      }
    },
    [
      activeConversation?.gemId,
      activeGemId,
      activeId,
      allGems,
      attachments,
      conversations,
      fetchAutoTitle,
      handleSpeak,
      imageMode,
      imageRatio,
      imageStyle,
      input,
      isAdmin,
      isOnline,
      isStreaming,
      modelTier,
      refreshUsage,
      requireSignedInAction,
      settings.autoSpeak,
      settings.language,
      settings.plan,
      showToast,
      useSearch,
      codexMode,
      user,
      gatewayModel,
    ]
  );

  const handleSelectGatewayModel = (nextModel: string | null) => {
    setModelMenuOpen(false);
    setGatewayModel(nextModel);
    try {
      if (nextModel) localStorage.setItem('chanakya_gateway_model', nextModel);
      else localStorage.removeItem('chanakya_gateway_model');
    } catch {
      // ignore storage errors
    }
  };

  const handleSelectModel = (tier: ModelTier) => {
    setModelMenuOpen(false);
    const option = MODEL_OPTIONS.find((m) => m.id === tier);
    if (option?.ownerOnly && !isAdmin) {
      showToast('EVARADO Ultra is reserved exclusively for the owner account.');
      return;
    }
    handleSelectGatewayModel(null);
    setModelTier(tier);
    setSettings((prev) => ({ ...prev, defaultModel: tier }));
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied to clipboard');
    } catch {
      showToast('Unable to copy');
    }
  };

  const handleShare = async (text: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'EVARADO', text });
        return;
      } catch {
        // user cancelled or unavailable
      }
    }
    await handleCopy(text);
  };

  const handleFeedback = (msgId: string, value: 'up' | 'down') => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeId
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === msgId ? { ...m, feedback: m.feedback === value ? null : value } : m
              ),
            }
          : c
      )
    );
    if (user && user.emailVerified) {
      const targetMsg = activeConversation?.messages.find((m) => m.id === msgId);
      void recordUserFeedbackCloud(
        user.uid,
        value,
        targetMsg?.modelTier || modelTier,
        activeConversation?.gemId || activeGemId
      );
    }
    showToast(value === 'up' ? 'Thanks for the feedback' : 'Noted — we will improve');
  };

  const handleTransformReply = useCallback(
    async (text: string, mode: string): Promise<string | null> => {
      if (!requireSignedInAction('Please sign in to transform replies.')) {
        return null;
      }
      try {
        const token = user ? await user.getIdToken() : null;
        const res = await fetch('/api/transform', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ text, mode }),
        });
        const data = (await res.json()) as { result?: string; error?: string; code?: string; used?: number };
        if (!res.ok) {
          if (res.status === 401) {
            setAuthModalMode(user && !user.emailVerified ? 'verify_email' : 'sign_in');
            setAuthModalOpen(true);
          }
          showToast(data.error || 'Could not transform reply.');
          return null;
        }
        void refreshUsage();
        return data.result || null;
      } catch {
        showToast('Network error while transforming reply.');
        return null;
      }
    },
    [refreshUsage, requireSignedInAction, showToast, user]
  );

  const handleRegenerate = (assistantMsg: ChatMessage) => {
    if (!activeConversation) return;
    const idx = activeConversation.messages.findIndex((m) => m.id === assistantMsg.id);
    if (idx <= 0) return;
    const prevUser = activeConversation.messages[idx - 1];
    if (prevUser.role !== 'user') return;
    void sendMessage(prevUser.text, activeConversation.gemId, assistantMsg.id);
  };

  const handleEditMessage = (userMsg: ChatMessage, newText: string) => {
    if (!activeConversation || isStreaming) return;
    const trimmed = newText.trim();
    if (!trimmed) return;
    void sendMessage(trimmed, activeConversation.gemId, undefined, userMsg.id);
  };

  const handleLiveTurnComplete = useCallback(
    (userText: string, aiText: string) => {
      const now = Date.now();
      const effectiveVoiceTier: ModelTier = isAdmin
        ? modelTier
        : modelTier === 'thinking' || modelTier === 'ultra'
          ? 'flash'
          : modelTier;
      const userM: ChatMessage = { id: makeId(), role: 'user', text: userText, createdAt: now };
      const aiM: ChatMessage = {
        id: makeId(),
        role: 'assistant',
        text: aiText,
        createdAt: now + 1,
        modelTier: effectiveVoiceTier,
      };
      setUsage((prev) => incrementUsage(prev));

      let targetConvId = activeId;
      const voiceTitle = userText.slice(0, 38) || 'Voice chat';
      if (!targetConvId) {
        targetConvId = makeId();
        setConversations((prev) => [
          {
            id: targetConvId!,
            title: voiceTitle,
            createdAt: now,
            updatedAt: now,
            gemId: activeGem.id,
            modelTier: effectiveVoiceTier,
            messages: [userM, aiM],
          },
          ...prev,
        ]);
        setActiveId(targetConvId);
      } else {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConvId ? { ...c, updatedAt: now, messages: [...c.messages, userM, aiM] } : c
          )
        );
      }
      if (user && user.emailVerified) {
        const syncConvId = targetConvId;
        void (async () => {
          try {
            if (!cloudCreatedConvsRef.current.has(syncConvId)) {
              await createConversationCloud(user.uid, {
                id: syncConvId,
                title: voiceTitle,
                createdAt: now,
                updatedAt: now,
                pinned: false,
                gemId: activeGem.id,
                modelTier: effectiveVoiceTier,
              });
              cloudCreatedConvsRef.current.add(syncConvId);
            } else {
              await touchConversationCloud(user.uid, syncConvId, effectiveVoiceTier);
            }
            await saveChatMessageCloud(user.uid, syncConvId, userM);
            await saveChatMessageCloud(user.uid, syncConvId, aiM);
            loadedMessagesRef.current.add(syncConvId);
          } catch (err) {
            console.error('Failed to sync voice chat turn:', err);
          }
        })();
        void incrementAdminUserCounter(user.uid, 'messageCount');
        void recordAnalyticsEvent(
          user.uid,
          'voice_chat',
          effectiveVoiceTier,
          activeGem.id,
          settings.language
        );
      }
    },
    [activeGem.id, activeId, isAdmin, modelTier, settings.language, user]
  );

  const handleExportChats = () => {
    const blob = new Blob([JSON.stringify(conversations, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ovysha-ai-chats-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Chats exported');
  };

  const handleClearAll = () => {
    clearAllStoredData();
    setConversations([]);
    setCustomGems([]);
    setActiveId(null);
    setActiveGemId('general');
    setUsage({ date: new Date().toISOString().slice(0, 7), count: 0, limit: FREE_MONTHLY_LIMIT, bonusCredits: 0 });
    showToast('All local data cleared');
  };

  const handleVerifiedPlanActivated = (nextPlan: PlanTier) => {
    setSettings((prev) => ({ ...prev, plan: nextPlan }));
    if (nextPlan === 'free' && !isAdmin && modelTier === 'ultra') {
      setModelTier('flash');
    }
    void refreshUsage();
    if (user && user.emailVerified) {
      void recordAnalyticsEvent(
        user.uid,
        'plan_upgrade',
        modelTier,
        activeGem.id,
        settings.language
      );
    }
  };

  const greeting = getGreetingCopy(settings.language, settings.userName);
  const currentModelOption = MODEL_OPTIONS.find((m) => m.id === modelTier) || MODEL_OPTIONS[0];
  const isDarkNow =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setIsDragging(false);
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      void handleAddFiles(e.dataTransfer.files);
    }
  };

  if (showWebsite) {
    return (
      <>
        <ChanakyaWebsite
          user={user}
          authReady={authReady}
          isAdmin={isAdmin}
          plan={settings.plan}
          isPWAInstalled={isInstalled}
          themeMode={settings.theme}
          onToggleTheme={() =>
            setSettings((prev) => {
              const currentlyDark =
                prev.theme === 'dark' ||
                (prev.theme === 'system' &&
                  typeof window !== 'undefined' &&
                  window.matchMedia('(prefers-color-scheme: dark)').matches);
              return { ...prev, theme: currentlyDark ? 'light' : 'dark' };
            })
          }
          onOpenChat={navigateToChat}
          onOpenAdmin={() => setAdminOpen(true)}
          onSignIn={handleSignIn}
          onSignOut={() => void handleSignOut()}
          onInstallApp={() => void handleDownloadApp()}
          onOpenUpgrade={() => {
            setUpgradeOpen(true);
          }}
          onOpenPolicies={() => {
            setPolicyTab('privacy');
            setPoliciesOpen(true);
          }}
          onShowToast={showToast}
        />

        {toast && (
          <div className="fixed bottom-6 left-1/2 z-[80] -translate-x-1/2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#060708] shadow-2xl">
            {toast}
          </div>
        )}

        <AuthModal
          open={authModalOpen}
          initialMode={authModalMode}
          user={user}
          onClose={() => setAuthModalOpen(false)}
          onShowToast={showToast}
          onAuthenticated={(authedUser) => {
            setAuthRefreshTick((t) => t + 1);
            void hydrateUserSession(authedUser);
          }}
        />

        <InstallAppModal
          open={installModalOpen}
          onClose={() => setInstallModalOpen(false)}
          isInstallable={isInstallable}
          isInstalled={isInstalled}
          isIOS={isIOS}
          isMac={isMac}
          isSafari={isSafari}
          isWindows={isWindows}
          isAndroid={isAndroid}
          isInIframe={isInIframe}
          isInAppBrowser={isInAppBrowser}
          swReady={swReady}
          onInstall={install}
          onOpenPlayStoreKit={() => setPlayStoreOpen(true)}
          onShowToast={showToast}
        />

        <PlayStoreModal
          open={playStoreOpen}
          onClose={() => setPlayStoreOpen(false)}
          isInstallable={isInstallable}
          isInstalled={isInstalled}
          isIOS={isIOS}
          onInstall={() => {
            void handleDownloadApp();
          }}
          onOpenPolicies={() => {
            setPolicyTab('privacy');
            setPoliciesOpen(true);
          }}
        />

        <UpgradeModal
          open={upgradeOpen}
          onClose={() => setUpgradeOpen(false)}
          plan={settings.plan}
          limitReached={false}
          billingCycle={settings.billingCycle}
          onChangeCycle={(billingCycle) => setSettings((prev) => ({ ...prev, billingCycle }))}
          onShowToast={showToast}
          onPlanActivated={handleVerifiedPlanActivated}
          onRequireAuth={() =>
            requireSignedInAction('Please sign in or create an account first to upgrade.')
          }
          onOpenPolicy={(tab) => {
            setPolicyTab(tab);
            setPoliciesOpen(true);
          }}
          onOpenPlayStore={() => {
            setUpgradeOpen(false);
            setPlayStoreOpen(true);
          }}
        />

        <LegalPoliciesModal
          open={policiesOpen}
          initialTab={policyTab}
          onClose={() => setPoliciesOpen(false)}
        />

        {isAdmin && (
          <AdminDashboardModal
            open={adminOpen}
            onClose={() => setAdminOpen(false)}
            onShowToast={showToast}
            onBroadcastsChanged={() => void loadBroadcasts()}
          />
        )}
      </>
    );
  }

  return (
    <div
      ref={appShellRef}
      className="fixed inset-0 flex w-full overflow-hidden bg-[#f6f8fa] text-slate-900 dark:bg-[#060708] dark:text-[#f3f4f6]"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {/* Sidebar */}
      <Sidebar
        open={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        onCollapseDesktop={() => setSidebarOpen(false)}
        conversations={conversations}
        activeId={activeId}
        onSelectConversation={(id) => void handleSelectConversation(id)}
        onNewChat={handleNewChat}
        onRenameConversation={(id, title) => {
          setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
          if (user && user.emailVerified && cloudCreatedConvsRef.current.has(id)) {
            void updateConversationTitleCloud(user.uid, id, title).catch(() => {});
          }
        }}
        onTogglePinConversation={(id) => {
          const found = conversations.find((c) => c.id === id);
          const nextPinned = !found?.pinned;
          setConversations((prev) =>
            prev.map((c) => (c.id === id ? { ...c, pinned: nextPinned } : c))
          );
          if (user && user.emailVerified && cloudCreatedConvsRef.current.has(id)) {
            void updateConversationPinCloud(user.uid, id, nextPinned).catch(() => {});
          }
        }}
        onDeleteConversation={(id) => {
          setConversations((prev) => prev.filter((c) => c.id !== id));
          if (activeId === id) setActiveId(null);
          if (user && user.emailVerified && cloudCreatedConvsRef.current.has(id)) {
            cloudCreatedConvsRef.current.delete(id);
            void deleteConversationCloud(user.uid, id).catch(() => {});
          }
        }}
        onOpenGems={() => setGemsOpen(true)}
        onOpenStudio={() => activateImageMode('Photo', '1:1')}
        onOpenVideoStudio={() => {
          setStudioInitialTab('video');
          setStudioOpen(true);
        }}
        onOpenToolbox={() => {
          if (!requireSignedInAction('Please sign in to open EVARADO Toolbox.')) return;
          setToolboxTab('arena');
          setToolboxOpen(true);
        }}
        onOpenBuilder={() => {
          if (!requireSignedInAction('Please sign in to open App Builder.')) return;
          setBuilderOpen(true);
        }}
        onOpenConnectedApps={() => setConnectedOpen(true)}
        onOpenApiKeys={() => setApiKeysOpen(true)}
        onOpenReferral={() => setReferralOpen(true)}
        onOpenUpgrade={() => {
          setUpgradeOpen(true);
        }}
        onOpenPlayStore={() => setPlayStoreOpen(true)}
        onOpenWebsite={() => navigateToWebsite('home')}
        onOpenWebsiteAdmin={() => navigateToWebsite('admin')}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenPolicies={() => {
          setPolicyTab('privacy');
          setPoliciesOpen(true);
        }}
        plan={settings.plan}
        usage={usage}
        adsenseConfig={adsenseConfig}
        canInstallPWA={isInstallable}
        isPWAInstalled={isInstalled}
        onInstallPWA={() => void handleDownloadApp()}
        user={user}
        authReady={authReady}
        isAdmin={isAdmin}
        onOpenAdmin={() => setAdminOpen(true)}
        onSignIn={handleSignIn}
        onSignOut={() => void handleSignOut()}
      />

      {/* Main Column */}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#f6f8fa] dark:bg-[#060708]">
        {/* Atmospheric EVARADO Backdrop behind Header, Chat Viewport & Composer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          {/* Obsidian / Lime ambient aura matching EVARADO Website */}
          <div className="absolute -top-32 right-0 h-[420px] w-[420px] rounded-full bg-[#76b900]/[0.08] blur-[120px] dark:bg-[#76b900]/[0.11]" />
          <div className="absolute bottom-0 left-1/4 h-[340px] w-[340px] rounded-full bg-teal-500/[0.06] blur-[110px] dark:bg-cyan-500/[0.07]" />

          {!chatBgFailed && (
            <img
              src={isDarkNow ? chanakyaBgDark : chanakyaBgLight}
              alt=""
              decoding="async"
              fetchPriority="low"
              referrerPolicy="no-referrer"
              onError={() => setChatBgFailed(true)}
              className={`h-full w-full object-cover transition-opacity duration-500 ease-out ${
                isDarkNow
                  ? 'object-[86%_18%] grayscale brightness-[0.38] contrast-[1.18] sm:object-[82%_20%] lg:object-[right_center]'
                  : 'object-[86%_22%] sm:object-[80%_28%] lg:object-[right_center]'
              } ${activeConversation ? 'opacity-20' : 'opacity-45 dark:opacity-55'}`}
            />
          )}

          {/* Crisp Contrast Scrim matching flagship obsidian/light editorial surface */}
          <div
            className={`absolute inset-0 transition-opacity duration-500 ease-out ${
              activeConversation
                ? 'bg-gradient-to-r from-[#f6f8fa]/96 via-[#f6f8fa]/90 to-[#f6f8fa]/82 dark:from-[#060708]/96 dark:via-[#060708]/90 dark:to-[#060708]/80'
                : 'bg-gradient-to-r from-[#f6f8fa]/96 via-[#f6f8fa]/82 to-[#f6f8fa]/52 dark:from-[#060708]/95 dark:via-[#060708]/78 dark:to-[#060708]/45'
            }`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#f6f8fa] via-transparent to-[#f6f8fa]/70 dark:from-[#060708] dark:via-transparent dark:to-[#060708]/70" />
        </div>

        {/* Top Bar — Flagship EVARADO Website 3-Zone Architectural Header */}
        <header className="pt-safe relative z-30 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-900/10 bg-white/88 px-3 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#060708]/90 sm:gap-4 sm:px-5">
          {/* Left: Menu + Wordmark + Model selector */}
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Open menu"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-slate-900/10 text-slate-700 transition-colors hover:border-[#76b900]/50 dark:border-white/12 dark:text-[#d1d5db] dark:hover:text-white ${
                sidebarOpen ? 'lg:hidden' : ''
              }`}
            >
              <Menu className="h-4.5 w-4.5" />
            </button>

            <div className="relative flex min-w-0 items-center">
              <button
                type="button"
                onClick={() => setModelMenuOpen((v) => !v)}
                aria-label={`EVARADO — ${gatewayModel ? (gatewayCatalog.agents.find((a) => a.id === gatewayModel)?.label || gatewayModel) : currentModelOption.label} model`}
                className="flex h-10 max-w-full items-center gap-2 rounded-lg border border-transparent px-2 transition-colors hover:border-slate-900/10 hover:bg-slate-100/80 dark:hover:border-white/10 dark:hover:bg-white/[0.05]"
              >
                <LuminaStar size={24} />
                <span className="truncate font-display text-[16px] font-bold tracking-tight text-slate-900 dark:text-white sm:text-lg">
                  EVARADO
                </span>
                <span className="hidden max-w-[140px] truncate rounded border border-[#76b900]/35 bg-[#76b900]/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#4f8500] dark:text-[#96e31a] sm:inline">
                  {gatewayModel
                    ? gatewayCatalog.agents.find((a) => a.id === gatewayModel)?.label || gatewayModel
                    : currentModelOption.label}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-[#9ca3af]" />
              </button>

              {modelMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setModelMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="custom-scrollbar absolute left-0 top-12 z-50 max-h-[75vh] w-80 overflow-y-auto rounded-2xl bg-white py-2 shadow-2xl ring-1 ring-black/10 dark:bg-[#0f0f11] dark:ring-white/15">
                    <div className="px-4 py-1.5 text-xs font-medium text-[#5f6368] dark:text-[#a1a1aa]">
                      EVARADO Core Models
                    </div>
                    {MODEL_OPTIONS.map((opt) => {
                      const active = !gatewayModel && opt.id === modelTier;
                      const locked = Boolean(opt.ownerOnly && !isAdmin);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectModel(opt.id)}
                          className="flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[#f0f4f9] dark:hover:bg-[#222225]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                                {opt.label}
                              </span>
                              {opt.badge && (
                                <span
                                  className={`text-[11px] font-medium ${
                                    opt.ownerOnly
                                      ? 'text-[#1a73e8] dark:text-[#f4f4f5]'
                                      : 'text-[#4f8500] dark:text-[#96e31a]'
                                  }`}
                                >
                                  {opt.badge}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                              {opt.tagline}
                            </p>
                          </div>
                          <div className="mt-0.5 shrink-0">
                            {locked ? (
                              <Lock className="h-4 w-4 text-[#5f6368] dark:text-[#a1a1aa]" />
                            ) : active ? (
                              <Check className="h-4 w-4 text-[#1a73e8] dark:text-[#f4f4f5]" />
                            ) : null}
                          </div>
                        </button>
                      );
                    })}

                    <div className="my-1.5 border-t border-black/[0.06] dark:border-white/[0.08]" />
                    <div className="flex items-center justify-between px-4 py-1.5">
                      <span className="text-xs font-medium text-[#5f6368] dark:text-[#a1a1aa]">
                        AI Agents &amp; Multi-Model Pool
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          gatewayCatalog.configured
                            ? 'bg-[#76b900]/15 text-[#4f8500] dark:text-[#96e31a]'
                            : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                        }`}
                      >
                        {gatewayCatalog.configured ? 'Pool Active' : 'Auto Backup'}
                      </span>
                    </div>

                    {gatewayCatalog.agents.map((agent) => {
                      const active = gatewayModel === agent.id;
                      return (
                        <button
                          key={agent.id}
                          type="button"
                          onClick={() => handleSelectGatewayModel(agent.id)}
                          className="flex w-full items-start justify-between gap-3 px-4 py-2 text-left transition-colors hover:bg-[#f0f4f9] dark:hover:bg-[#222225]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                                {agent.label}
                              </span>
                              <span className="rounded bg-[#76b900]/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#4f8500] dark:text-[#96e31a]">
                                Agent
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                              {agent.tagline}
                            </p>
                          </div>
                          <div className="mt-0.5 shrink-0">
                            {active ? (
                              <Check className="h-4 w-4 text-[#1a73e8] dark:text-[#f4f4f5]" />
                            ) : null}
                          </div>
                        </button>
                      );
                    })}

                    {gatewayCatalog.models
                      .filter(
                        (m) =>
                          !gatewayCatalog.agents.some(
                            (a) => a.id.toLowerCase() === m.id.toLowerCase()
                          )
                      )
                      .slice(0, 10)
                      .map((m) => {
                        const active = gatewayModel === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => handleSelectGatewayModel(m.id)}
                            className="flex w-full items-center justify-between gap-3 px-4 py-2 text-left transition-colors hover:bg-[#f0f4f9] dark:hover:bg-[#222225]"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-mono text-xs font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                                {m.id}
                              </div>
                              {m.ownedBy && (
                                <div className="truncate text-[10px] text-[#5f6368] dark:text-[#a1a1aa]">
                                  {m.ownedBy}
                                </div>
                              )}
                            </div>
                            {active && (
                              <Check className="h-4 w-4 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]" />
                            )}
                          </button>
                        );
                      })}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right: Studio + Cmd+K + Download + Upgrade + Alerts + Mode + Account */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => activateImageMode('Photo', '1:1')}
              aria-label="Create Image in chat"
              title="Create Image in chat"
              className={`hidden h-9 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:inline-flex ${
                imageMode
                  ? 'border-[#76b900] bg-[#76b900]/15 text-[#365314] dark:text-[#b4f24a]'
                  : 'border-slate-900/12 bg-white text-slate-800 hover:border-[#76b900]/60 dark:border-white/12 dark:bg-[#0e1114] dark:text-[#e5e7eb] dark:hover:border-[#76b900]/60'
              }`}
            >
              <Wand2 className="h-3.5 w-3.5 text-[#5a9400] dark:text-[#76b900]" />
              <span>Create Image</span>
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Quick command palette"
              title="Quick jump (Ctrl+K)"
              className="hidden h-9 items-center gap-1.5 rounded-md border border-slate-900/10 bg-slate-100 px-2.5 text-xs text-slate-600 transition-colors hover:border-[#76b900]/50 dark:border-white/10 dark:bg-[#0e1114] dark:text-[#9ca3af] md:inline-flex"
            >
              <Search className="h-3.5 w-3.5" />
              <kbd className="font-mono text-[10px]">Ctrl K</kbd>
            </button>

            {!isInstalled && (
              <button
                type="button"
                onClick={() => void handleDownloadApp()}
                aria-label="Download EVARADO app"
                title="Download App"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[#76b900] px-3 text-xs font-bold whitespace-nowrap text-[#060708] transition-colors hover:bg-[#8ad300]"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden min-[420px]:inline">Download App</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setUpgradeOpen(true)}
              aria-label={settings.plan === 'pro' ? 'Pro plan active' : 'Upgrade to Pro'}
              title={settings.plan === 'pro' ? 'Pro plan active' : 'Upgrade to Pro'}
              className={`inline-flex h-9 w-9 items-center justify-center gap-1.5 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors sm:w-auto sm:px-3 ${
                settings.plan === 'pro'
                  ? 'border-[#76b900]/45 bg-[#76b900]/12 text-[#437100] dark:text-[#b4f24a]'
                  : 'border-slate-900/12 bg-white text-slate-800 hover:border-[#76b900]/50 dark:border-white/12 dark:bg-[#0e1114] dark:text-[#e5e7eb]'
              }`}
            >
              <Crown className="h-3.5 w-3.5 shrink-0 text-[#b06000] dark:text-[#fdd663]" />
              <span className="hidden sm:inline">{settings.plan === 'pro' ? 'Pro' : 'Upgrade'}</span>
            </button>

            <button
              type="button"
              onClick={() => setBroadcastInboxOpen(true)}
              aria-label="Updates and announcements"
              title="Updates & Notices"
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#444746] transition-colors hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#222225] sm:h-10 sm:w-10"
            >
              <Bell className="h-4.5 w-4.5" />
              {unreadBroadcasts.length > 0 && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#ea4335] ring-2 ring-white dark:ring-black" />
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  theme: isDarkNow ? 'light' : 'dark',
                }))
              }
              aria-label={isDarkNow ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDarkNow ? 'Light mode' : 'Dark mode'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#444746] transition-colors hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#222225] sm:h-10 sm:w-10"
            >
              {isDarkNow ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
            </button>

            {authReady && (
              <div className="relative">
                {user ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setAccountMenuOpen((v) => !v)}
                      aria-label="Account menu"
                      className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full ring-1 ring-black/10 transition-transform hover:scale-105 dark:ring-white/15"
                    >
                      {user.photoURL ? (
                        <img
                          src={user.photoURL}
                          alt={user.displayName || 'Account'}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center bg-[#1a73e8] text-xs font-semibold text-white">
                          {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                        </span>
                      )}
                    </button>

                    {accountMenuOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-40"
                          onClick={() => setAccountMenuOpen(false)}
                          aria-hidden="true"
                        />
                        <div className="absolute right-0 top-11 z-50 w-64 overflow-hidden rounded-2xl bg-white p-2 shadow-2xl ring-1 ring-black/10 dark:bg-[#0f0f11] dark:ring-white/15">
                          <div className="flex items-center gap-3 px-2.5 py-2">
                            {user.photoURL ? (
                              <img
                                src={user.photoURL}
                                alt={user.displayName || 'Account'}
                                referrerPolicy="no-referrer"
                                className="h-10 w-10 shrink-0 rounded-full object-cover"
                              />
                            ) : (
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1a73e8] text-sm font-semibold text-white">
                                {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                                {user.displayName || 'EVARADO User'}
                              </p>
                              <p className="truncate text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                                {user.email}
                              </p>
                            </div>
                          </div>
                          <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setAccountMenuOpen(false);
                                  navigateToWebsite('admin');
                                }}
                                className="mb-0.5 flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#4f8500] hover:bg-[#76b900]/12 dark:text-[#96e31a]"
                              >
                                <ShieldCheck className="h-4 w-4" />
                                <span>Website Visit Dashboard</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAccountMenuOpen(false);
                                  setAdminOpen(true);
                                }}
                                className="mb-0.5 flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-[#d1d5db] dark:hover:bg-white/[0.08]"
                              >
                                <ShieldCheck className="h-4 w-4 text-[#76b900]" />
                                <span>Full App Admin</span>
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleSignOut()}
                            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#1f1f1f] hover:bg-[#f0f4f9] dark:text-[#f4f4f5] dark:hover:bg-[#222225]"
                          >
                            <LogOut className="h-4 w-4 text-[#5f6368] dark:text-[#a1a1aa]" />
                            <span>Sign out</span>
                          </button>
                        </div>
                      </>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleSignIn}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-[#1a73e8] px-3 py-1.5 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black dark:hover:bg-white sm:min-h-[38px] sm:px-3.5"
                  >
                    <LogIn className="hidden h-3.5 w-3.5 min-[380px]:block" />
                    <span>Sign in</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </header>

        {/* English Website App Download Banner (shown to web visitors until installed or dismissed) */}
        {!isInstalled && !downloadPromptDismissed && (
          <div
            role="region"
            aria-label="Download EVARADO app"
            className="relative z-20 mx-3 mb-1.5 flex shrink-0 items-center justify-between gap-3 rounded-2xl border border-[#1a73e8]/25 bg-[#eaf2ff]/95 px-3.5 py-2 text-xs text-[#041e49] shadow-sm backdrop-blur-md dark:border-white/[0.24]/25 dark:bg-[#1c1c1f]/95 dark:text-[#f4f4f5] sm:mx-5"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <Download className="h-4 w-4 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]" />
              <span className="font-medium leading-snug">
                For a better experience, please download our app
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleDownloadApp()}
                className="rounded-full bg-[#1a73e8] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black"
              >
                Download App
              </button>
              <button
                type="button"
                onClick={() => {
                  setDownloadPromptDismissed(true);
                  try {
                    sessionStorage.setItem('chanakya_download_prompt_dismissed', '1');
                  } catch {
                    // ignore storage errors
                  }
                }}
                aria-label="Dismiss download prompt"
                className="flex h-7 w-7 items-center justify-center rounded-full text-[#444746] hover:bg-black/10 dark:text-[#d4d4d8] dark:hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Live Admin Broadcast / Update Banner */}
        <BroadcastBanner
          notice={activeBannerNotice}
          onDismiss={dismissBroadcast}
          onOpenInbox={() => setBroadcastInboxOpen(true)}
        />

        {/* Scrollable Chat Viewport */}
        <main
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
            setShowScrollDown(Boolean(activeConversation) && dist > 160);
          }}
          className="custom-scrollbar relative z-10 min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain px-4 pb-10 pt-3 [touch-action:pan-y] [-webkit-overflow-scrolling:touch] [overflow-anchor:none] sm:px-6"
        >
          {!activeConversation ? (
            /* Flagship EVARADO Website-Style Welcome Stage */
            <div className="flex w-full flex-col">
              <div className="mx-auto w-full max-w-[920px] py-5 sm:py-12">
                <div className="mb-8 sm:mb-10">
                  <p className="mb-3 inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#4f8500] dark:text-[#76b900]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#76b900]" />
                    <span>Intelligence Platform · Made by Adarsh Pal</span>
                  </p>
                  <h1 className="font-display text-[clamp(2.15rem,5vw,3.65rem)] font-bold leading-[1.07] tracking-[-0.03em] text-slate-900 dark:text-white [text-wrap:balance]">
                    {greeting.headline}
                  </h1>
                  <p className="mt-2.5 max-w-2xl font-display text-[clamp(1.1rem,2.6vw,1.5rem)] font-medium leading-[1.3] tracking-[-0.015em] text-slate-600 dark:text-[#a3a8ae]">
                    {activeGem.id === 'general' ? greeting.subline : `Chatting with ${activeGem.name}`}
                  </p>
                  {activeGem.id !== 'general' && (
                    <p className="mt-2 text-sm text-slate-500 dark:text-[#9ca3af]">
                      {activeGem.shortDesc}
                    </p>
                  )}
                </div>

                {/* 4 Architectural Capability Cards (Flagship Website Style) */}
                <div className="mb-6 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => {
                      if (!requireSignedInAction('Please sign in to open Answer Arena.')) return;
                      setToolboxTab('arena');
                      setToolboxOpen(true);
                    }}
                    className="group flex min-h-[116px] flex-col justify-between rounded-2xl border border-slate-900/10 bg-white p-4.5 text-left transition-colors hover:border-[#76b900]/60 dark:border-white/[0.09] dark:bg-[#0e1114] dark:hover:border-[#76b900]/60"
                  >
                    <Columns2 className="h-5 w-5 text-[#5a9400] dark:text-[#76b900]" />
                    <div>
                      <div className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Answer Arena
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-[#9ca3af]">
                        Compare 2 AI styles live
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!requireSignedInAction('Please sign in to open App Builder.')) return;
                      setBuilderOpen(true);
                    }}
                    className="group flex min-h-[116px] flex-col justify-between rounded-2xl border border-slate-900/10 bg-white p-4.5 text-left transition-colors hover:border-[#76b900]/60 dark:border-white/[0.09] dark:bg-[#0e1114] dark:hover:border-[#76b900]/60"
                  >
                    <Code2 className="h-5 w-5 text-[#5a9400] dark:text-[#76b900]" />
                    <div>
                      <div className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        App Builder
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-[#9ca3af]">
                        Generate &amp; host live apps
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => activateImageMode('Photo', '1:1')}
                    className="group flex min-h-[116px] flex-col justify-between rounded-2xl border border-slate-900/10 bg-white p-4.5 text-left transition-colors hover:border-[#76b900]/60 dark:border-white/[0.09] dark:bg-[#0e1114] dark:hover:border-[#76b900]/60"
                  >
                    <Wand2 className="h-5 w-5 text-[#5a9400] dark:text-[#76b900]" />
                    <div>
                      <div className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Create Image
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-[#9ca3af]">
                        HD photos, posters &amp; logos in chat
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!requireSignedInAction('Please sign in to start Live Voice.')) return;
                      setLiveVoiceOpen(true);
                    }}
                    className="group flex min-h-[116px] flex-col justify-between rounded-2xl border border-slate-900/10 bg-white p-4.5 text-left transition-colors hover:border-[#76b900]/60 dark:border-white/[0.09] dark:bg-[#0e1114] dark:hover:border-[#76b900]/60"
                  >
                    <AudioLines className="h-5 w-5 text-[#5a9400] dark:text-[#76b900]" />
                    <div>
                      <div className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Live Voice
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-[#9ca3af]">
                        Hands-free talk mode
                      </div>
                    </div>
                  </button>
                </div>

                {/* Curated Starter Suggestions */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {activeGem.starters.slice(0, 4).map((starter) => (
                    <button
                      key={starter}
                      type="button"
                      onClick={() => void sendMessage(starter, activeGem.id)}
                      className="group flex min-h-[54px] items-center justify-between gap-3 rounded-xl border border-slate-900/10 bg-white/90 px-4 py-3 text-left transition-colors hover:border-[#76b900]/55 dark:border-white/[0.08] dark:bg-[#0b0d10]/92 dark:hover:border-[#76b900]/55"
                    >
                      <span className="text-[13.5px] font-medium leading-snug text-slate-800 dark:text-[#e5e7eb]">
                        {starter}
                      </span>
                      <span className="shrink-0 text-sm font-bold text-[#5a9400] transition-transform group-hover:translate-x-0.5 dark:text-[#76b900]">
                        →
                      </span>
                    </button>
                  ))}
                </div>

                {/* Quick Gem Switcher (Architectural Tabs) */}
                <div className="mt-6 flex flex-wrap items-center gap-2">
                  {allGems.slice(0, 6).map((gem) => {
                    const selected = gem.id === activeGem.id;
                    return (
                      <button
                        key={gem.id}
                        type="button"
                        onClick={() => setActiveGemId(gem.id)}
                        className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                          selected
                            ? 'border-[#76b900] bg-[#76b900] text-[#060708]'
                            : 'border-slate-900/10 bg-white text-slate-700 hover:border-[#76b900]/50 dark:border-white/10 dark:bg-[#0e1114] dark:text-[#cbd5e1] dark:hover:text-white'
                        }`}
                      >
                        <GemIcon iconKey={gem.iconKey} className="h-3.5 w-3.5" />
                        <span>{gem.name}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Non-intrusive Google AdSense placement (Free & guest users only) */}
                {!isAdFree && (
                  <AdSenseBanner
                    placement="banner"
                    adFree={isAdFree}
                    config={adsenseConfig}
                    className="mt-6"
                  />
                )}
              </div>
            </div>
          ) : (
            /* Active Conversation Thread — Clean edge-to-edge mobile reading flow */
            <div className="mx-auto w-full max-w-[780px] space-y-6 py-4 sm:py-6">
              {activeConversation.messages.map((msg, idx) => {
                const isLast = idx === activeConversation.messages.length - 1;
                return (
                  <MessageItem
                    key={msg.id}
                    message={msg}
                    isStreaming={isStreaming && isLast && msg.role === 'assistant'}
                    isSearching={streamSearching}
                    isSpeaking={speakingId === msg.id || loadingSpeechId === msg.id}
                    onCopy={handleCopy}
                    onSpeak={handleSpeak}
                    onFeedback={handleFeedback}
                    onShare={handleShare}
                    onShowToast={showToast}
                    onIterateWebsite={(instruction, currentHtml, siteTitle) => {
                      const trimmedHtml = currentHtml.slice(0, 42000);
                      const followPrompt = `Update the website "${siteTitle}" with this change while keeping all existing sections, styling, and working features intact.\n\nRequested update:\n${instruction}\n\nOutput the complete updated HTML document inside a \`\`\`html code block.\n\nCurrent HTML:\n\`\`\`html\n${trimmedHtml}\n\`\`\``;
                      void sendMessage(followPrompt, activeConversation.gemId);
                    }}
                    onOpenBuilderWithSite={(siteTitle, siteHtml) => {
                      if (!requireSignedInAction('Please sign in to open App Builder Studio.')) return;
                      setBuilderInitialSite({ title: siteTitle, html: siteHtml });
                      setBuilderOpen(true);
                    }}
                    onConvertYouTubeToPdf={(url) => {
                      if (!requireSignedInAction('Please sign in to create Notes PDF.')) return;
                      setNotesPdfInitialUrl(url);
                      setNotesPdfOpen(true);
                    }}
                    onTransform={
                      msg.role === 'assistant' && !isStreaming ? handleTransformReply : undefined
                    }
                    onFollowup={
                      isLast && !isStreaming
                        ? (q) => void sendMessage(q, activeConversation.gemId)
                        : undefined
                    }
                    onRegenerate={
                      isLast && msg.role === 'assistant' && !isStreaming
                        ? () => handleRegenerate(msg)
                        : undefined
                    }
                    onEditMessage={
                      msg.role === 'user' && !isStreaming ? handleEditMessage : undefined
                    }
                  />
                );
              })}
            </div>
          )}
        </main>

        {/* Floating Scroll-to-Bottom Arrow Button */}
        {showScrollDown && activeConversation && (
          <div className="pointer-events-none relative z-30 h-0">
            <button
              type="button"
              onClick={() => {
                const el = scrollRef.current;
                if (!el) return;
                el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
              }}
              aria-label="Scroll to latest message"
              title="Jump to bottom"
              className="pointer-events-auto absolute bottom-3 left-1/2 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full border border-slate-900/12 bg-white/90 text-slate-800 shadow-lg backdrop-blur-md transition-transform hover:scale-105 active:scale-95 dark:border-white/15 dark:bg-[#14171a]/90 dark:text-white"
            >
              <ArrowDown className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Bottom Floating Composer */}
        <Composer
          value={input}
          onChange={setInput}
          onSend={() => void sendMessage()}
          onStop={handleStop}
          isStreaming={isStreaming}
          attachments={attachments}
          onAddFiles={(files) => void handleAddFiles(files)}
          onRemoveAttachment={(id) =>
            setAttachments((prev) => prev.filter((a) => a.id !== id))
          }
          useSearch={useSearch}
          onToggleSearch={() =>
            setUseSearch((v) => {
              const next = !v;
              try {
                localStorage.setItem('chanakya_live_search', next ? '1' : '0');
              } catch {
                // ignore storage errors
              }
              return next;
            })
          }
          codexMode={codexMode}
          onToggleCodex={() =>
            setCodexMode((v) => {
              const next = !v;
              try {
                localStorage.setItem('chanakya_codex_mode', next ? '1' : '0');
              } catch {
                // ignore storage errors
              }
              if (next) {
                showToast('EVARADO Codex enabled — deep verified coding mode');
              }
              return next;
            })
          }
          onOpenLiveVoice={() => {
            if (!requireSignedInAction('Please sign in to start Live Voice.')) return;
            setLiveVoiceOpen(true);
          }}
          onOpenStudio={() => activateImageMode('Photo', '1:1')}
          onOpenImageLab={() => setImageLabOpen(true)}
          onOpenNotesPdf={() => {
            if (!requireSignedInAction('Please sign in to create Notes PDF.')) return;
            setNotesPdfInitialUrl('');
            setNotesPdfOpen(true);
          }}
          placeholder={
            activeGem.id === 'general'
              ? greeting.placeholder
              : `Ask ${activeGem.name} anything...`
          }
          language={settings.language}
          authLocked={!user || !user.emailVerified}
          onRequireAuth={() =>
            requireSignedInAction('Please sign in or create an account to chat with EVARADO.')
          }
          onOpenPolicies={() => {
            setPolicyTab('privacy');
            setPoliciesOpen(true);
          }}
          onShowToast={showToast}
          imageMode={imageMode}
          imageStyle={imageStyle}
          imageRatio={imageRatio}
          composerInputRef={composerInputRef}
          onToggleImageMode={(next, style, ratio) => {
            const enable = typeof next === 'boolean' ? next : !imageMode;
            if (enable) {
              activateImageMode(style, ratio);
            } else {
              setImageMode(false);
            }
          }}
          onChangeImageStyle={setImageStyle}
          onChangeImageRatio={setImageRatio}
        />
      </div>

      {/* Drag & drop overlay */}
      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#1a73e8]/10 backdrop-blur-[2px]">
          <div className="flex flex-col items-center gap-3 rounded-3xl bg-white px-10 py-8 shadow-2xl ring-2 ring-[#1a73e8] dark:bg-[#0f0f11] dark:ring-white/[0.25]">
            <LuminaStar size={36} />
            <p className="font-display text-base font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
              Drop photos or files to attach
            </p>
          </div>
        </div>
      )}

      {/* Offline indicator */}
      {!isOnline && (
        <div className="fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-[#b06000] px-4 py-2 text-xs font-medium text-white shadow-lg">
          <WifiOff className="h-3.5 w-3.5" />
          <span>Offline mode — showing saved chats</span>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#1f1f1f] px-4 py-2 text-xs font-medium text-white shadow-lg dark:bg-[#f4f4f5] dark:text-black">
          {toast}
        </div>
      )}

      {/* Modals & Live Voice Overlay */}
      <LiveVoiceOverlay
        open={liveVoiceOpen}
        onClose={() => setLiveVoiceOpen(false)}
        language={settings.language}
        modelTier={modelTier}
        isOwner={isAdmin}
        systemInstruction={activeGem.systemInstruction}
        selectedVoiceId={settings.selectedVoiceId}
        onSelectVoice={(voiceId) =>
          setSettings((prev) => ({ ...prev, selectedVoiceId: voiceId }))
        }
        initialHistory={
          activeConversation?.messages
            .filter((m) => !m.isError && m.text.trim())
            .slice(-8)
            .map((m) => ({ role: m.role, text: m.text })) || []
        }
        clientContext={buildClientContext()}
        onTurnComplete={handleLiveTurnComplete}
        onRequireAuth={() =>
          requireSignedInAction('Please sign in or create an account to use Live Voice.')
        }
      />

      <GemsModal
        open={gemsOpen}
        onClose={() => setGemsOpen(false)}
        gems={allGems}
        activeGemId={activeGem.id}
        onSelectGem={(id) => {
          setActiveGemId(id);
          if (activeId) setActiveId(null);
        }}
        onCreateGem={(gem) => {
          setCustomGems((prev) => [...prev, gem]);
          if (user && user.emailVerified) {
            void saveCustomGemCloud(user.uid, gem).catch(() => {});
            void recordAnalyticsEvent(
              user.uid,
              'gem_created',
              modelTier,
              gem.id,
              settings.language
            );
          }
        }}
        onDeleteGem={(id) => {
          setCustomGems((prev) => prev.filter((g) => g.id !== id));
          if (activeGemId === id) setActiveGemId('general');
          if (user && user.emailVerified) {
            void deleteCustomGemCloud(user.uid, id).catch(() => {});
          }
        }}
      />

      <CreateStudioModal
        open={studioOpen}
        onClose={() => setStudioOpen(false)}
        language={settings.language}
        plan={settings.plan}
        selectedVoiceId={settings.selectedVoiceId}
        initialTab={studioInitialTab}
        gatewayModel={gatewayModel || undefined}
        drafts={mediaDrafts}
        isSignedIn={Boolean(user && user.emailVerified)}
        onSaveDraft={handleSaveMediaDraft}
        onDeleteDraft={handleDeleteMediaDraft}
        onSaveCreation={handleSaveCreation}
        onShowToast={showToast}
        onSendPromptToChat={(promptText) => {
          setInput(promptText);
        }}
        onStudioAction={(action) => {
          if (user && user.emailVerified) {
            void recordAnalyticsEvent(user.uid, action, modelTier, activeGem.id, settings.language);
            if (action !== 'studio_prompt') {
              void incrementAdminUserCounter(user.uid, 'studioCount');
            }
          }
        }}
        onRequireAuth={() =>
          requireSignedInAction('Please sign in or create an account to use Create Studio.')
        }
        onUsageRefresh={() => void refreshUsage()}
      />

      {isAdmin && (
        <AdminDashboardModal
          open={adminOpen}
          onClose={() => setAdminOpen(false)}
          onShowToast={showToast}
          onBroadcastsChanged={() => void loadBroadcasts()}
        />
      )}

      <BroadcastInboxModal
        open={broadcastInboxOpen}
        onClose={() => setBroadcastInboxOpen(false)}
        broadcasts={broadcasts}
      />

      <ToolboxModal
        open={toolboxOpen}
        initialTab={toolboxTab}
        onClose={() => setToolboxOpen(false)}
        onSendToChat={(p) => {
          setInput(p);
          setActiveId(null);
        }}
        onShowToast={showToast}
        onSaveCreation={handleSaveCreation}
        onRequireAuth={() =>
          requireSignedInAction('Please sign in or create an account to use EVARADO Toolbox.')
        }
      />

      <YouTubeNotesModal
        open={notesPdfOpen}
        initialUrl={notesPdfInitialUrl}
        onClose={() => {
          setNotesPdfOpen(false);
          setNotesPdfInitialUrl('');
        }}
        onShowToast={showToast}
        onSaveCreation={handleSaveCreation}
        onRequireAuth={() =>
          requireSignedInAction('Please sign in or create an account to create Notes PDF.')
        }
      />

      <ImageLabModal
        open={imageLabOpen}
        onClose={() => setImageLabOpen(false)}
        onShowToast={showToast}
        onAttachFile={(file) => {
          const dt = new DataTransfer();
          dt.items.add(file);
          void handleAddFiles(dt.files);
        }}
        onSaveCreation={handleSaveCreation}
        onOpenStudio={() => {
          setImageLabOpen(false);
          activateImageMode('Photo', '1:1');
        }}
        onOpenNotesPdf={() => {
          if (!requireSignedInAction('Please sign in to create Notes PDF.')) return;
          setNotesPdfInitialUrl('');
          setNotesPdfOpen(true);
        }}
      />

      <AppBuilderModal
        open={builderOpen}
        onClose={() => {
          setBuilderOpen(false);
          setBuilderInitialSite(null);
        }}
        plan={settings.plan}
        isOwner={isAdmin}
        initialSite={builderInitialSite}
        onClearInitialSite={() => setBuilderInitialSite(null)}
        onSaveCreation={handleSaveCreation}
        onShowToast={showToast}
        onRequireAuth={() =>
          requireSignedInAction('Please sign in or create an account to use EVARADO App Builder.')
        }
        onOpenUpgrade={() => {
          setUpgradeOpen(true);
        }}
        onUsageRefresh={() => void refreshUsage()}
      />

      <ConnectedAppsModal
        open={connectedOpen}
        onClose={() => setConnectedOpen(false)}
        user={user}
        onShowToast={showToast}
        onOpenScriptStudio={() => {
          setToolboxTab('script');
          setToolboxOpen(true);
        }}
        onOpenCreateStudio={() => {
          setConnectedOpen(false);
          setStudioInitialTab('video');
          setStudioOpen(true);
        }}
      />

      <CommandPaletteModal
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        conversations={conversations}
        isDarkNow={isDarkNow}
        onNewChat={handleNewChat}
        onOpenArena={() => {
          if (!requireSignedInAction('Please sign in to open Answer Arena.')) return;
          setToolboxTab('arena');
          setToolboxOpen(true);
        }}
        onOpenScript={() => {
          if (!requireSignedInAction('Please sign in to open Script Studio.')) return;
          setToolboxTab('script');
          setToolboxOpen(true);
        }}
        onOpenFinance={() => {
          if (!requireSignedInAction('Please sign in to open Finance tools.')) return;
          setToolboxTab('finance');
          setToolboxOpen(true);
        }}
        onOpenBuilder={() => {
          if (!requireSignedInAction('Please sign in to open App Builder.')) return;
          setBuilderOpen(true);
        }}
        onOpenConnectedApps={() => setConnectedOpen(true)}
        onOpenStudio={() => {
          setPaletteOpen(false);
          setStudioInitialTab('video');
          setStudioOpen(true);
        }}
        onOpenGems={() => setGemsOpen(true)}
        onOpenApiKeys={() => setApiKeysOpen(true)}
        onToggleTheme={() =>
          setSettings((prev) => ({ ...prev, theme: isDarkNow ? 'light' : 'dark' }))
        }
        onSelectConversation={(id) => void handleSelectConversation(id)}
      />

      <ApiKeysModal
        open={apiKeysOpen}
        onClose={() => setApiKeysOpen(false)}
        isSignedIn={Boolean(user && user.emailVerified)}
        plan={settings.plan}
        onSignIn={handleSignIn}
        onOpenUpgrade={() => {
          setUpgradeOpen(true);
        }}
        onShowToast={showToast}
      />

      <ReferralModal
        open={referralOpen}
        onClose={() => setReferralOpen(false)}
        isSignedIn={Boolean(user && user.emailVerified)}
        onRequireAuth={() =>
          requireSignedInAction('Please sign in or create an account to view and share your referral code.')
        }
        onShowToast={showToast}
        onUsageUpdated={() => void refreshUsage()}
      />

      <UpgradeModal
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        plan={settings.plan}
        limitReached={false}
        billingCycle={settings.billingCycle}
        onChangeCycle={(billingCycle) => setSettings((prev) => ({ ...prev, billingCycle }))}
        onShowToast={showToast}
        onPlanActivated={handleVerifiedPlanActivated}
        onRequireAuth={() =>
          requireSignedInAction('Please sign in or create an account first to upgrade.')
        }
        onOpenPolicy={(tab) => {
          setPolicyTab(tab);
          setPoliciesOpen(true);
        }}
        onOpenPlayStore={() => {
          setUpgradeOpen(false);
          setPlayStoreOpen(true);
        }}
      />

      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        user={user}
        onClose={() => setAuthModalOpen(false)}
        onShowToast={showToast}
        onAuthenticated={(authedUser) => {
          setAuthRefreshTick((t) => t + 1);
          void hydrateUserSession(authedUser);
        }}
      />

      <InstallAppModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        isIOS={isIOS}
        isMac={isMac}
        isSafari={isSafari}
        isWindows={isWindows}
        isAndroid={isAndroid}
        isInIframe={isInIframe}
        isInAppBrowser={isInAppBrowser}
        swReady={swReady}
        onInstall={install}
        onOpenPlayStoreKit={() => setPlayStoreOpen(true)}
        onShowToast={showToast}
      />

      <PlayStoreModal
        open={playStoreOpen}
        onClose={() => setPlayStoreOpen(false)}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        isIOS={isIOS}
        onInstall={() => {
          void handleDownloadApp();
        }}
        onOpenPolicies={() => {
          setPolicyTab('privacy');
          setPoliciesOpen(true);
        }}
      />

      <LegalPoliciesModal
        open={policiesOpen}
        initialTab={policyTab}
        onClose={() => setPoliciesOpen(false)}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
        onExportChats={handleExportChats}
        onClearAll={handleClearAll}
        autoLocationEnabled={autoLocationEnabled}
        onToggleAutoLocation={setAutoLocationEnabled}
        locationLabel={locationLabel}
        timezone={userTimezone}
        locating={locating}
        locationError={locationError}
        onDetectGps={() => void detectGpsLocation(true)}
        speakingId={speakingId}
        loadingSpeechId={loadingSpeechId}
        onPreviewVoice={(voiceId, previewText) =>
          void speakRealistic(`preview_${voiceId}`, previewText, { voiceId })
        }
        updateAvailable={updateAvailable}
        checkingUpdate={checkingUpdate}
        updatingApp={updatingApp}
        onCheckUpdate={async () => {
          const status = await checkForUpdate(true);
          if (status === 'update') {
            showToast('New update found! Tap "Update now" to apply.');
          } else if (status === 'latest') {
            showToast('You are already on the latest version.');
          } else {
            showToast('Could not check for updates right now.');
          }
        }}
        onApplyUpdate={() => void applyUpdate()}
      />

      {/* Non-blocking auto-update banner */}
      {updateAvailable && (
        <div className="fixed left-1/2 top-4 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[#1a73e8]/30 bg-[#1f1f1f] px-4 py-2 text-xs text-white shadow-xl backdrop-blur-md dark:border-white/[0.24]/35 dark:bg-[#0a0a0c]">
          <RefreshCw className={`h-3.5 w-3.5 text-[#8ab4f8] ${updatingApp ? 'animate-spin' : ''}`} />
          <span className="font-medium">New update available</span>
          <button
            type="button"
            onClick={() => void applyUpdate()}
            disabled={updatingApp}
            className="rounded-full bg-[#1a73e8] px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#1557b0] disabled:opacity-60"
          >
            {updatingApp ? 'Updating...' : 'Update now'}
          </button>
        </div>
      )}
    </div>
  );
}
