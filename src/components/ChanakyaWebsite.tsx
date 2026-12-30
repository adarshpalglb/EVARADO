import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LuminaStar } from './LuminaStar';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  Code2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  RefreshCw,
  Settings2,
  Share2,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import heroComputeImg from '../assets/images/chanakya_hero_compute_1798633471722.jpg';
import modelsChipImg from '../assets/images/chanakya_models_chip_1798633472848.jpg';
import appMobileImg from '../assets/images/chanakya_app_mobile_1798633472319.jpg';
import devApiImg from '../assets/images/chanakya_dev_api_1798633471762.jpg';
import { auth } from '../lib/firebase';
import { FREE_DAILY_LIMIT, type ModelTier, type PlanTier } from '../lib/types';
import {
  DEFAULT_DOWNLOAD_URL,
  FEATURE_ITEMS,
  MODEL_SPECS,
  parseWebsitePageFromPath,
  WEBSITE_PATHS,
  type WebsitePage,
} from './website/data';
import { WebsiteFooter } from './website/WebsiteFooter';
import { ModelsPage } from './website/ModelsPage';
import { FeaturesPage } from './website/FeaturesPage';
import { AboutPage } from './website/AboutPage';
import { AdminWebsiteDashboard } from './website/AdminWebsiteDashboard';

interface ApiKeyRecord {
  id: string;
  label: string;
  keyPrefix: string;
  plan: PlanTier;
  createdAt: number;
  lastUsedAt: number | null;
  requestCount: number;
  revoked: boolean;
}

interface AppDownloadConfig {
  apkUrl: string;
  playStoreUrl: string;
  releaseNotes: string;
  updatedAt: number;
}

interface ChanakyaWebsiteProps {
  initialPage?: WebsitePage;
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  plan: PlanTier;
  isPWAInstalled: boolean;
  themeMode?: 'light' | 'dark' | 'system';
  onToggleTheme?: () => void;
  onOpenChat: (opts?: { model?: ModelTier; tool?: 'notes' | 'builder' | 'studio' }) => void;
  onOpenAdmin: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onInstallApp: () => void;
  onOpenUpgrade: () => void;
  onOpenPolicies: () => void;
  onShowToast: (msg: string) => void;
}

type CodeLang = 'curl' | 'js' | 'python';

const NAV_LINKS: Array<{ id: WebsitePage; label: string }> = [
  { id: 'models', label: 'Models' },
  { id: 'features', label: 'Features' },
  { id: 'api-keys', label: 'API Keys' },
  { id: 'download', label: 'Download' },
  { id: 'about', label: 'About' },
];

export const ChanakyaWebsite: React.FC<ChanakyaWebsiteProps> = ({
  initialPage = 'home',
  user,
  authReady,
  isAdmin,
  plan,
  isPWAInstalled,
  themeMode = 'dark',
  onToggleTheme,
  onOpenChat,
  onOpenAdmin,
  onSignIn,
  onSignOut,
  onInstallApp,
  onOpenUpgrade,
  onOpenPolicies,
  onShowToast,
}) => {
  const [page, setPage] = useState<WebsitePage>(() => {
    if (typeof window === 'undefined') return initialPage;
    return parseWebsitePageFromPath(window.location.pathname, window.location.search) || initialPage;
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Real Developer API Keys state
  const [keys, setKeys] = useState<ApiKeyRecord[]>([]);
  const [keysLoading, setKeysLoading] = useState(false);
  const [creatingKey, setCreatingKey] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [keyLabel, setKeyLabel] = useState('');
  const [keyError, setKeyError] = useState<string | null>(null);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [codeLang, setCodeLang] = useState<CodeLang>('curl');
  const [snippetModel, setSnippetModel] = useState<ModelTier>('flash');
  const [copiedCode, setCopiedCode] = useState(false);

  // Direct Download Config state (server-persisted, owner editable)
  const [downloadConfig, setDownloadConfig] = useState<AppDownloadConfig>({
    apkUrl: DEFAULT_DOWNLOAD_URL,
    playStoreUrl: '',
    releaseNotes: 'Official ERAPO web & mobile app experience.',
    updatedAt: 0,
  });
  const [editingLinks, setEditingLinks] = useState(false);
  const [draftApkUrl, setDraftApkUrl] = useState(DEFAULT_DOWNLOAD_URL);
  const [draftPlayUrl, setDraftPlayUrl] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [savingLinks, setSavingLinks] = useState(false);
  const [linksError, setLinksError] = useState<string | null>(null);
  const [copiedAppLink, setCopiedAppLink] = useState(false);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true
  );
  const lastTrackedVisitRef = useRef<string>('');

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isLight = themeMode === 'light' || (themeMode === 'system' && !systemDark);

  const isSignedIn = Boolean(user && user.emailVerified);
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://chanakaya.ai.studio';
  const appUrl = DEFAULT_DOWNLOAD_URL;

  // Sync page with browser back/forward
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPop = () => {
      const parsed = parseWebsitePageFromPath(window.location.pathname, window.location.search);
      if (parsed) {
        setPage(parsed);
        scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const scrollToSection = useCallback((sectionId?: string, instant = false) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    if (!sectionId) {
      container.scrollTo({ top: 0, behavior: instant ? 'auto' : 'smooth' });
      return;
    }
    const performScroll = (attemptsLeft: number) => {
      const target = document.getElementById(sectionId);
      if (target) {
        const containerRect = container.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        const offsetTop = container.scrollTop + (targetRect.top - containerRect.top) - 76;
        container.scrollTo({
          top: Math.max(0, offsetTop),
          behavior: instant ? 'auto' : 'smooth',
        });
        return;
      }
      if (attemptsLeft > 0) {
        window.setTimeout(() => performScroll(attemptsLeft - 1), 60);
      }
    };
    window.requestAnimationFrame(() => performScroll(5));
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash.replace(/^#/, '').trim();
    if (hash) {
      scrollToSection(hash, true);
    }
  }, [scrollToSection]);

  const navigateTo = useCallback(
    (nextPage: WebsitePage, sectionId?: string) => {
      setPage(nextPage);
      setMobileMenuOpen(false);
      setAccountMenuOpen(false);
      try {
        const nextUrl = sectionId
          ? `${WEBSITE_PATHS[nextPage]}#${sectionId}`
          : WEBSITE_PATHS[nextPage];
        window.history.pushState({}, '', nextUrl);
      } catch {
        // ignore iframe history restriction
      }
      scrollToSection(sectionId, false);
    },
    [scrollToSection]
  );

  // Load real public download link config
  useEffect(() => {
    let active = true;
    fetch('/api/site/download-config', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data?.config) return;
        const cfg = data.config as AppDownloadConfig;
        const resolvedApk = cfg.apkUrl?.trim() ? cfg.apkUrl.trim() : DEFAULT_DOWNLOAD_URL;
        setDownloadConfig({ ...cfg, apkUrl: resolvedApk });
        setDraftApkUrl(resolvedApk);
        setDraftPlayUrl(cfg.playStoreUrl || '');
        setDraftNotes(cfg.releaseNotes || '');
      })
      .catch(() => {
        // keep default https://chanakaya.ai.studio/
      });
    return () => {
      active = false;
    };
  }, []);

  // Track real website page visits (deduplicated per route visit render)
  useEffect(() => {
    if (page === 'admin') return;
    if (lastTrackedVisitRef.current === page) return;
    lastTrackedVisitRef.current = page;

    let visitorId = '';
    try {
      const storageKey = 'chanakya_site_vid';
      visitorId = localStorage.getItem(storageKey) || '';
      if (!visitorId) {
        visitorId = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
        localStorage.setItem(storageKey, visitorId);
      }
    } catch {
      visitorId = '';
    }

    fetch('/api/site/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        page,
        visitorId,
        referrer: typeof document !== 'undefined' ? document.referrer || '' : '',
      }),
      keepalive: true,
    }).catch(() => {
      // non-blocking analytics
    });
  }, [page]);

  const trackDownloadClick = useCallback(() => {
    fetch('/api/site/download-click', {
      method: 'POST',
      keepalive: true,
    }).catch(() => {
      // non-blocking analytics
    });
  }, []);

  const fetchKeys = useCallback(async () => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) return;
    setKeysLoading(true);
    setKeyError(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/keys', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not load API keys.');
      setKeys(Array.isArray(data.keys) ? data.keys : []);
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Unable to fetch API keys.');
    } finally {
      setKeysLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isSignedIn) {
      void fetchKeys();
    } else {
      setKeys([]);
      setNewlyCreatedKey(null);
    }
  }, [isSignedIn, fetchKeys]);

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn || creatingKey || !auth.currentUser) return;
    setCreatingKey(true);
    setKeyError(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ label: keyLabel.trim() || 'Production Key' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not generate API key.');
      setNewlyCreatedKey(data.fullKey || null);
      setKeyLabel('');
      setCopiedKey(false);
      if (data.key) {
        setKeys((prev) => [data.key as ApiKeyRecord, ...prev]);
      }
      onShowToast('New API key created');
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Could not create API key.');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeKey = async (id: string) => {
    if (!auth.currentUser) return;
    setRevokingId(id);
    setKeyError(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch(`/api/keys/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not revoke API key.');
      setKeys((prev) => prev.map((k) => (k.id === id ? { ...k, revoked: true } : k)));
      onShowToast('API key revoked');
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Could not revoke key.');
    } finally {
      setRevokingId(null);
    }
  };

  const handleSaveDownloadLinks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || savingLinks) return;
    setSavingLinks(true);
    setLinksError(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/admin/download-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          apkUrl: draftApkUrl.trim(),
          playStoreUrl: draftPlayUrl.trim(),
          releaseNotes: draftNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not save download links.');
      if (data.config) {
        setDownloadConfig(data.config as AppDownloadConfig);
      }
      setEditingLinks(false);
      onShowToast('App download links saved!');
    } catch (err) {
      setLinksError(err instanceof Error ? err.message : 'Failed to save links.');
    } finally {
      setSavingLinks(false);
    }
  };

  const copyText = async (value: string, onDone?: () => void) => {
    try {
      await navigator.clipboard.writeText(value);
      onDone?.();
      onShowToast('Copied to clipboard');
    } catch {
      onShowToast('Could not copy automatically');
    }
  };

  const handleShareAppLink = async () => {
    const targetUrl = downloadConfig.playStoreUrl || downloadConfig.apkUrl || appUrl;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'ERAPO',
          text: 'Try ERAPO — fast chat, Hinglish & Hindi notes PDF, artwork, app builder, and developer API.',
          url: targetUrl,
        });
        return;
      } catch {
        // fallback to copy
      }
    }
    await copyText(targetUrl, () => {
      setCopiedAppLink(true);
      window.setTimeout(() => setCopiedAppLink(false), 2000);
    });
  };

  const apiKeyPlaceholder = newlyCreatedKey || 'ovy_live_YOUR_API_KEY';
  const codeSnippets: Record<CodeLang, string> = {
    curl: `curl -X POST "${origin}/api/v1/chat" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${apiKeyPlaceholder}" \\
  -d '{
    "prompt": "Explain Newton second law in Hinglish with example",
    "model": "${snippetModel}"
  }'`,
    js: `const response = await fetch("${origin}/api/v1/chat", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": "Bearer ${apiKeyPlaceholder}"
  },
  body: JSON.stringify({
    prompt: "Write a clean React hook for debounced search",
    model: "${snippetModel}"
  })
});

const data = await response.json();
console.log(data.text);`,
    python: `import requests

res = requests.post(
    "${origin}/api/v1/chat",
    headers={"Authorization": "Bearer ${apiKeyPlaceholder}"},
    json={
        "prompt": "Summarize Mughal administration for UPSC prelims",
        "model": "${snippetModel}"
    },
    timeout=30,
)
print(res.json()["text"])`,
  };

  const activeKeys = keys.filter((k) => !k.revoked);
  const directDownloadLink = downloadConfig.apkUrl || downloadConfig.playStoreUrl || DEFAULT_DOWNLOAD_URL;

  return (
    <div
      ref={scrollContainerRef}
      className={`chanakya-site fixed inset-0 flex flex-col overflow-y-auto overflow-x-hidden scroll-smooth antialiased selection:bg-[#76b900] selection:text-[#060708] ${
        isLight ? 'site-light' : ''
      }`}
    >
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 shrink-0 border-b border-white/[0.08] bg-[#060708]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-8 px-5 sm:px-8">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex shrink-0 items-center gap-2 whitespace-nowrap font-display text-lg font-bold tracking-tight text-white"
          >
            <LuminaStar size={26} />
            <span>ERAPO</span>
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-7 text-sm font-medium md:flex"
          >
            {NAV_LINKS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                  page === item.id
                    ? 'border-[#76b900] text-white'
                    : 'border-transparent text-[#a3a8ae] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Mode toggle + 1 primary action (Sign in or Account dropdown with owner Admin Panel) */}
          <div className="relative flex shrink-0 items-center gap-2.5">
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
                title={isLight ? 'Dark mode' : 'Light mode'}
                className="flex h-10 w-10 items-center justify-center rounded-md border border-white/15 bg-white/[0.05] text-white transition-colors hover:bg-white/[0.12] shrink-0"
              >
                {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </button>
            )}
            {!authReady ? (
              <div className="h-9 w-24 rounded-md bg-white/[0.06]" />
            ) : user ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((v) => !v)}
                  className="inline-flex h-10 items-center gap-2 rounded-md border border-white/15 bg-white/[0.05] px-3 text-sm font-medium text-white transition-colors hover:bg-white/[0.1] whitespace-nowrap shrink-0"
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-6 w-6 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#76b900] text-xs font-bold text-[#060708]">
                      {(user.displayName || user.email || 'U')[0].toUpperCase()}
                    </span>
                  )}
                  <span className="hidden max-w-[120px] truncate sm:inline">
                    {user.displayName?.split(' ')[0] || 'Account'}
                  </span>
                </button>

                {accountMenuOpen && (
                  <div
                    className="absolute right-0 mt-2 w-60 rounded-xl border border-white/10 bg-[#101214] p-2 shadow-2xl"
                    onMouseLeave={() => setAccountMenuOpen(false)}
                  >
                    <div className="border-b border-white/[0.08] px-3 py-2">
                      <p className="truncate text-xs font-semibold text-white">
                        {user.displayName || 'ERAPO User'}
                      </p>
                      <p className="truncate text-[11px] text-[#9ca3af]">{user.email}</p>
                      <p className="mt-1 text-[11px] text-[#76b900]">
                        {isAdmin ? 'Owner Admin · Pro' : plan === 'pro' ? 'Pro Plan' : 'Free Plan'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onOpenChat();
                      }}
                      className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#e5e7eb] hover:bg-white/[0.08]"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>Open Web Chat</span>
                    </button>

                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => navigateTo('admin')}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#76b900] hover:bg-[#76b900]/10"
                        >
                          <BarChart3 className="h-3.5 w-3.5" />
                          <span>Website Admin Dashboard</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            onOpenAdmin();
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#e5e7eb] hover:bg-white/[0.08]"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-[#76b900]" />
                          <span>Full App Admin</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => navigateTo('api-keys')}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#e5e7eb] hover:bg-white/[0.08]"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>API Keys</span>
                    </button>

                    {plan === 'free' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onOpenUpgrade();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#d1d5db] hover:bg-white/[0.08]"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5 text-[#76b900]" />
                        <span>Upgrade to Pro</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onSignOut();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#f87171] hover:bg-white/[0.08]"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign out</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex h-10 items-center justify-center rounded-md bg-[#76b900] px-4 text-sm font-semibold text-[#060708] transition-colors hover:bg-[#8ad300] whitespace-nowrap shrink-0"
              >
                Sign in
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="flex h-10 w-10 items-center justify-center rounded-md border border-white/15 text-white md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-white/[0.08] bg-[#0b0d0f] px-5 py-4 md:hidden">
            <nav className="flex flex-col gap-2 text-sm font-medium text-[#d1d5db]">
              <button
                type="button"
                onClick={() => navigateTo('home')}
                className={`py-2 text-left ${page === 'home' ? 'text-[#76b900]' : 'hover:text-white'}`}
              >
                Home
              </button>
              {NAV_LINKS.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => navigateTo(link.id)}
                  className={`py-2 text-left ${page === link.id ? 'text-[#76b900]' : 'hover:text-white'}`}
                >
                  {link.label}
                </button>
              ))}
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => navigateTo('admin')}
                    className={`inline-flex items-center gap-2 py-2 text-left font-semibold ${
                      page === 'admin' ? 'text-[#76b900]' : 'text-[#76b900]'
                    }`}
                  >
                    <BarChart3 className="h-4 w-4" />
                    <span>Website Admin Dashboard</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenAdmin();
                    }}
                    className="inline-flex items-center gap-2 py-2 text-left font-medium hover:text-white"
                  >
                    <ShieldCheck className="h-4 w-4 text-[#76b900]" />
                    <span>Full App Admin</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenChat();
                }}
                className="mt-2 inline-flex h-11 items-center justify-center gap-2 rounded-md bg-white px-4 text-sm font-semibold text-[#060708]"
              >
                <span>Open Web Chat</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </nav>
          </div>
        )}
      </header>

      {/* Main Routed Page Content */}
      <main className="flex-1">
        {page === 'home' && (
          <>
            {/* Hero Stage */}
            <section
              data-hero-stage="true"
              className="relative overflow-hidden border-b border-white/[0.08]"
            >
              <div className="absolute inset-0 bg-[#060708]">
                <img
                  src={heroComputeImg}
                  alt="ERAPO neural compute core sculpture"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-center opacity-70"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-r from-[#060708] via-[#060708]/80 to-[#060708]/35"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#060708] via-transparent to-[#060708]/40"
                />
              </div>

              <div className="relative mx-auto flex min-h-[600px] max-w-[1240px] flex-col justify-center px-5 py-20 sm:px-8 lg:min-h-[650px]">
                <div className="max-w-2xl">
                  <p className="mb-4 text-xs font-medium tracking-wide text-[#9ca3af]">
                    Intelligence Platform <span aria-hidden="true" className="mx-2 text-white/30">·</span> Made by Adarsh Pal
                  </p>
                  <h1
                    className="font-display text-[clamp(2.4rem,4.6vw,4.15rem)] font-bold leading-[1.06] tracking-[-0.03em] text-white"
                    style={{ textWrap: 'balance' }}
                  >
                    Built for speed, clarity, and real work.
                  </h1>
                  <p className="mt-6 max-w-xl text-base leading-relaxed text-[#c5cbd3] sm:text-lg">
                    Fast multilingual AI chat, live web search, Hindi &amp; English PDF study notes,
                    custom HD artwork, instant websites, and a developer REST API — all in one
                    unified platform.
                  </p>

                  <div className="mt-9 flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={() => navigateTo('download')}
                      className="inline-flex h-12 items-center gap-2 rounded-md bg-[#76b900] px-6 text-sm font-bold text-[#060708] transition-colors hover:bg-[#8ad300] whitespace-nowrap shrink-0"
                    >
                      <Download className="h-4 w-4" />
                      <span>Download App</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenChat()}
                      className="inline-flex h-12 items-center gap-2 rounded-md border border-white/25 bg-black/40 px-6 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:border-white/50 hover:bg-white/10 whitespace-nowrap shrink-0"
                    >
                      <span>Open Web Chat</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Quick Metric Strip */}
            <section className="border-b border-white/[0.08] bg-[#0a0c0e]">
              <div className="mx-auto grid max-w-[1240px] grid-cols-2 gap-8 px-5 py-10 sm:px-8 lg:grid-cols-4">
                <div>
                  <div className="font-mono text-2xl font-bold tabular-nums text-white sm:text-3xl">
                    4 Engines
                  </div>
                  <div className="mt-1 text-xs text-[#9ca3af]">Flash, Lite, Pro &amp; Ultra</div>
                </div>
                <div>
                  <div className="font-mono text-2xl font-bold tabular-nums text-white sm:text-3xl">
                    {FREE_DAILY_LIMIT.toLocaleString()}
                  </div>
                  <div className="mt-1 text-xs text-[#9ca3af]">Free monthly credits</div>
                </div>
                <div>
                  <div className="font-mono text-2xl font-bold tabular-nums text-white sm:text-3xl">
                    10+ Tools
                  </div>
                  <div className="mt-1 text-xs text-[#9ca3af]">PDF, Studio, Builder, Voice &amp; API</div>
                </div>
                <div>
                  <div className="font-mono text-2xl font-bold tabular-nums text-white sm:text-3xl">
                    10+ Langs
                  </div>
                  <div className="mt-1 text-xs text-[#9ca3af]">English, Hinglish &amp; Hindi</div>
                </div>
              </div>
            </section>

            {/* Explore Separate Pages Hub */}
            <section className="border-b border-white/[0.08] bg-[#060708] py-20">
              <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
                <div className="max-w-xl">
                  <p className="text-xs font-semibold text-[#76b900]">Explore Platform</p>
                  <h2
                    className="mt-2 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl"
                    style={{ textWrap: 'balance' }}
                  >
                    Everything organized cleanly by section.
                  </h2>
                </div>

                <div className="mt-10 grid gap-5 md:grid-cols-12">
                  {/* Models card */}
                  <button
                    type="button"
                    data-hero-stage="true"
                    data-preserve-dark="true"
                    onClick={() => navigateTo('models')}
                    className="group relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0e1114] text-left transition-colors hover:border-[#76b900]/50 md:col-span-7"
                  >
                    <img
                      src={modelsChipImg}
                      alt="ERAPO silicon model engines"
                      referrerPolicy="no-referrer"
                      className="h-56 w-full object-cover opacity-80 transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#060708] via-[#060708]/55 to-transparent"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-7">
                      <p className="text-xs font-semibold text-[#76b900]">Models</p>
                      <h3 className="mt-1.5 font-display text-2xl font-bold text-white">
                        Flash, Lite, Pro &amp; Ultra explained
                      </h3>
                      <p className="mt-2 max-w-md text-xs leading-relaxed text-[#c5cbd3]">
                        Learn how each reasoning engine works, compare speeds, and launch any model
                        straight in chat.
                      </p>
                      <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-white">
                        <span>Explore Models Page</span>
                        <ArrowRight className="h-3.5 w-3.5 text-[#76b900]" />
                      </span>
                    </div>
                  </button>

                  {/* Features card */}
                  <button
                    type="button"
                    onClick={() => navigateTo('features')}
                    className="group flex flex-col justify-between rounded-2xl border border-white/[0.09] bg-[#0e1114] p-7 text-left transition-colors hover:border-[#76b900]/50 md:col-span-5"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#76b900]">Features</p>
                      <h3 className="mt-2 font-display text-2xl font-bold text-white">
                        See every tool &amp; creation inside ERAPO.
                      </h3>
                      <ul className="mt-5 space-y-2 text-xs text-[#b9c1ca]">
                        {FEATURE_ITEMS.slice(0, 5).map((f) => (
                          <li key={f.id} className="flex items-center gap-2">
                            <span className="font-mono text-[#76b900]">{f.num}</span>
                            <span className="truncate">{f.title}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <span className="mt-6 inline-flex items-center gap-1 text-xs font-semibold text-[#76b900]">
                      <span>View All {FEATURE_ITEMS.length} Features</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </button>

                  {/* API Keys card */}
                  <button
                    type="button"
                    onClick={() => navigateTo('api-keys')}
                    className="group flex flex-col justify-between rounded-2xl border border-white/[0.09] bg-[#0e1114] p-7 text-left transition-colors hover:border-[#76b900]/50 md:col-span-4"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#76b900]">Developers</p>
                      <h3 className="mt-2 font-display text-xl font-bold text-white">
                        API Keys &amp; Docs
                      </h3>
                      <p className="mt-2 text-xs leading-relaxed text-[#a3a8ae]">
                        Sign in with Google to generate revocable Bearer keys and call ERAPO
                        from any app or script.
                      </p>
                    </div>
                    <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-[#76b900]">
                      <span>Open API Portal</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </button>

                  {/* Download card */}
                  <button
                    type="button"
                    onClick={() => navigateTo('download')}
                    className="group flex flex-col justify-between rounded-2xl border border-white/[0.09] bg-[#0e1114] p-7 text-left transition-colors hover:border-[#76b900]/50 md:col-span-4"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#76b900]">Apps</p>
                      <h3 className="mt-2 font-display text-xl font-bold text-white">
                        Download ERAPO App
                      </h3>
                      <p className="mt-2 text-xs leading-relaxed text-[#a3a8ae]">
                        Direct APK download link, Android/iOS install guide, and shareable web app
                        launcher.
                      </p>
                    </div>
                    <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-[#76b900]">
                      <span>Go to Download Page</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </button>

                  {/* About card */}
                  <button
                    type="button"
                    onClick={() => navigateTo('about')}
                    className="group flex flex-col justify-between rounded-2xl border border-white/[0.09] bg-[#0e1114] p-7 text-left transition-colors hover:border-[#76b900]/50 md:col-span-4"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#76b900]">About</p>
                      <h3 className="mt-2 font-display text-xl font-bold text-white">
                        About ERAPO
                      </h3>
                      <p className="mt-2 text-xs leading-relaxed text-[#a3a8ae]">
                        Our mission, principles, FAQ, privacy standards, and the story behind
                        ERAPO by Adarsh Pal.
                      </p>
                    </div>
                    <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-[#76b900]">
                      <span>Read About Page</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </button>
                </div>
              </div>
            </section>

            {/* Bottom Call To Action */}
            <section className="bg-[#0a0c0e] py-16">
              <div className="mx-auto flex max-w-[1240px] flex-col items-start justify-between gap-6 px-5 sm:flex-row sm:items-center sm:px-8">
                <div>
                  <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">
                    Ready to try ERAPO?
                  </h2>
                  <p className="mt-2 text-sm text-[#9ca3af]">
                    Start free with Google Sign-In and {FREE_DAILY_LIMIT.toLocaleString()} monthly
                    credits.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenChat()}
                    className="inline-flex h-11 items-center gap-2 rounded-md bg-[#76b900] px-5 text-sm font-bold text-[#060708] hover:bg-[#8ad300]"
                  >
                    <span>Open Web Chat</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => navigateTo('admin')}
                      className="inline-flex h-11 items-center gap-2 rounded-md border border-[#76b900]/40 bg-[#76b900]/10 px-4 text-sm font-semibold text-[#c6f36b] hover:bg-[#76b900]/20"
                    >
                      <BarChart3 className="h-4 w-4" />
                      <span>Website Admin</span>
                    </button>
                  )}
                </div>
              </div>
            </section>
          </>
        )}

        {page === 'models' && (
          <ModelsPage
            onTryModel={(model) => onOpenChat({ model })}
            onNavigate={navigateTo}
          />
        )}

        {page === 'features' && (
          <FeaturesPage
            onOpenChat={(opts) => onOpenChat(opts)}
            onNavigate={navigateTo}
          />
        )}

        {page === 'api-keys' && (
          <section className="py-14 sm:py-20">
            <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
              {/* Editorial Banner */}
              <div
                data-hero-stage="true"
                data-preserve-dark="true"
                className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0d1012]"
              >
                <img
                  src={devApiImg}
                  alt="Dark architectural data center corridor representing ERAPO API infrastructure"
                  referrerPolicy="no-referrer"
                  className="h-56 w-full object-cover opacity-55 sm:h-64"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-r from-[#060708] via-[#060708]/75 to-transparent"
                />
                <div className="absolute inset-0 flex flex-col justify-center p-7 sm:p-10">
                  <p className="text-xs font-semibold text-[#76b900]">Developer Platform</p>
                  <h1
                    className="mt-2 max-w-xl font-display text-3xl font-bold tracking-tight text-white sm:text-4xl"
                    style={{ textWrap: 'balance' }}
                  >
                    API Keys &amp; Developer Quickstart
                  </h1>
                  <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#c5cbd3]">
                    Generate revocable <span className="font-mono text-white">ovy_live_</span> keys
                    backed by your Google account and call any ERAPO model over HTTPS.
                  </p>
                </div>
              </div>

              <div className="mt-8 grid gap-6 lg:grid-cols-12">
                {/* Live Key Console */}
                <div className="rounded-2xl border border-white/[0.09] bg-[#0e1114] p-6 sm:p-7 lg:col-span-6">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <KeyRound className="h-5 w-5 text-[#76b900]" />
                      <h2 className="font-display text-lg font-semibold text-white">
                        Your API Keys
                      </h2>
                    </div>
                    {isSignedIn && (
                      <button
                        type="button"
                        onClick={() => void fetchKeys()}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#a3a8ae] hover:text-white"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${keysLoading ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                      </button>
                    )}
                  </div>

                  {!isSignedIn ? (
                    <div className="mt-6 rounded-xl border border-white/[0.08] bg-[#090b0d] px-6 py-10 text-center">
                      <ShieldCheck className="mx-auto mb-3 h-8 w-8 text-[#76b900]" />
                      <h3 className="font-display text-base font-semibold text-white">
                        Sign in with Google to manage keys
                      </h3>
                      <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-[#9ca3af]">
                        Uses the exact same verified Google / Email authentication as ERAPO.
                        Keys are hashed server-side and revocable anytime.
                      </p>
                      <button
                        type="button"
                        onClick={onSignIn}
                        className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-md bg-[#76b900] px-5 text-sm font-bold text-[#060708] transition-colors hover:bg-[#8ad300]"
                      >
                        <span>Continue with Google</span>
                      </button>
                    </div>
                  ) : (
                    <div className="mt-5 space-y-4">
                      {newlyCreatedKey && (
                        <div className="rounded-xl border border-[#76b900]/40 bg-[#76b900]/10 p-4">
                          <div className="flex items-start gap-2.5">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#a4e632]" />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-[#c6f36b]">
                                Copy your secret key now — it is shown only once.
                              </p>
                              <div className="mt-2 flex items-center gap-2 rounded-lg bg-[#060708] px-3 py-2 font-mono text-xs text-white">
                                <span className="min-w-0 flex-1 select-all truncate">
                                  {newlyCreatedKey}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyText(newlyCreatedKey, () => {
                                      setCopiedKey(true);
                                      window.setTimeout(() => setCopiedKey(false), 2000);
                                    })
                                  }
                                  className="inline-flex shrink-0 items-center gap-1 rounded bg-[#76b900] px-2.5 py-1 font-sans text-xs font-bold text-[#060708]"
                                >
                                  {copiedKey ? (
                                    <Check className="h-3.5 w-3.5" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                  <span>{copiedKey ? 'Copied' : 'Copy'}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      <form
                        onSubmit={(e) => void handleCreateKey(e)}
                        className="flex flex-col gap-2.5 sm:flex-row"
                      >
                        <input
                          type="text"
                          value={keyLabel}
                          onChange={(e) => setKeyLabel(e.target.value)}
                          maxLength={60}
                          placeholder="Key label (e.g. Android App, WhatsApp Bot)"
                          aria-label="New API key label"
                          className="h-11 min-w-0 flex-1 rounded-md border border-white/15 bg-[#060708] px-3.5 text-sm text-white placeholder-[#6b7280] outline-none focus:border-[#76b900]"
                        />
                        <button
                          type="submit"
                          disabled={creatingKey}
                          className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#76b900] px-4 text-sm font-bold text-[#060708] transition-colors hover:bg-[#8ad300] disabled:opacity-60 whitespace-nowrap"
                        >
                          {creatingKey ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Plus className="h-4 w-4" />
                          )}
                          <span>Generate Key</span>
                        </button>
                      </form>

                      {keyError && (
                        <p className="rounded-lg bg-red-950/60 px-3.5 py-2 text-xs text-red-200">
                          {keyError}
                        </p>
                      )}

                      <div className="divide-y divide-white/[0.07] overflow-hidden rounded-xl border border-white/[0.08] bg-[#090b0d]">
                        {keysLoading && keys.length === 0 ? (
                          <p className="py-8 text-center text-xs text-[#8b949e]">Loading keys...</p>
                        ) : activeKeys.length === 0 ? (
                          <p className="py-8 text-center text-xs text-[#8b949e]">
                            No active keys yet. Create your first key above.
                          </p>
                        ) : (
                          activeKeys.map((k) => (
                            <div
                              key={k.id}
                              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-sm font-medium text-white">
                                    {k.label}
                                  </span>
                                  <span className="font-mono text-[11px] text-[#76b900]">
                                    {k.keyPrefix}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-[11px] tabular-nums text-[#8b949e]">
                                  {k.requestCount} requests
                                  <span aria-hidden="true" className="mx-1.5">·</span>
                                  Created {new Date(k.createdAt).toLocaleDateString()}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={revokingId === k.id}
                                onClick={() => void handleRevokeKey(k.id)}
                                className="inline-flex items-center gap-1 rounded-md border border-red-500/25 px-2.5 py-1.5 text-xs font-medium text-red-300 transition-colors hover:bg-red-950/60 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Revoke</span>
                              </button>
                            </div>
                          ))
                        )}
                      </div>

                      <p className="text-[11px] text-[#8b949e]">
                        {plan === 'pro'
                          ? 'Pro account active: priority access across chat and API.'
                          : `Free account: ${FREE_DAILY_LIMIT.toLocaleString()} monthly credits shared across chat and API.`}
                      </p>
                    </div>
                  )}
                </div>

                {/* Code Quickstart Console */}
                <div className="flex flex-col rounded-2xl border border-white/[0.09] bg-[#0e1114] p-6 sm:p-7 lg:col-span-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Code2 className="h-5 w-5 text-[#76b900]" />
                      <h2 className="font-display text-lg font-semibold text-white">
                        Code Examples
                      </h2>
                    </div>

                    <div className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#060708] p-1">
                      {(['curl', 'js', 'python'] as CodeLang[]).map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => setCodeLang(lang)}
                          className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            codeLang === lang
                              ? 'bg-[#76b900] font-semibold text-[#060708]'
                              : 'text-[#9ca3af] hover:text-white'
                          }`}
                        >
                          {lang === 'curl' ? 'cURL' : lang === 'js' ? 'JavaScript' : 'Python'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Model Parameter Switch */}
                  <div className="mt-4 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-[#8b949e]">Model:</span>
                    {MODEL_SPECS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSnippetModel(m.id)}
                        className={`rounded border px-2 py-1 font-mono text-[11px] transition-colors ${
                          snippetModel === m.id
                            ? 'border-[#76b900] bg-[#76b900]/15 text-[#c6f36b]'
                            : 'border-white/10 text-[#9ca3af] hover:text-white'
                        }`}
                      >
                        {m.id}
                      </button>
                    ))}
                  </div>

                  <div className="relative mt-4 flex-1 overflow-hidden rounded-xl border border-white/[0.08] bg-[#060708]">
                    <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5 text-[11px] text-[#8b949e]">
                      <span className="font-mono">POST /api/v1/chat</span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(codeSnippets[codeLang], () => {
                            setCopiedCode(true);
                            window.setTimeout(() => setCopiedCode(false), 1800);
                          })
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#d1d5db] hover:text-white"
                      >
                        {copiedCode ? (
                          <Check className="h-3.5 w-3.5 text-[#76b900]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <pre className="custom-scrollbar overflow-x-auto p-4 font-mono text-xs leading-relaxed text-[#e5e7eb]">
                      <code>{codeSnippets[codeLang]}</code>
                    </pre>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#8b949e]">
                    <span>Returns JSON with generated text &amp; usage metadata</span>
                    <span className="inline-flex items-center gap-1 text-[#c5cbd3]">
                      <Cpu className="h-3.5 w-3.5 text-[#76b900]" />
                      <span>HTTPS secured</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Endpoint Reference Table */}
              <div className="mt-8 overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0b0d0f]">
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[#8b949e]">
                      <th className="px-6 py-4">Field</th>
                      <th className="px-6 py-4">Type</th>
                      <th className="px-6 py-4">Required</th>
                      <th className="px-6 py-4">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-[#d1d5db]">
                    <tr>
                      <td className="px-6 py-3.5 font-mono text-[#76b900]">Authorization</td>
                      <td className="px-6 py-3.5 font-mono">Header</td>
                      <td className="px-6 py-3.5">Yes</td>
                      <td className="px-6 py-3.5 text-[#9ca3af]">
                        Bearer token format: <span className="font-mono text-white">Bearer ovy_live_...</span>
                      </td>
                    </tr>
                    <tr>
                      <td className="px-6 py-3.5 font-mono text-[#76b900]">prompt</td>
                      <td className="px-6 py-3.5 font-mono">string</td>
                      <td className="px-6 py-3.5">Yes</td>
                      <td className="px-6 py-3.5 text-[#9ca3af]">
                        User question or instruction (up to 8,000 characters).
                      </td>
                    </tr>
                    <tr>
                      <td className="px-6 py-3.5 font-mono text-[#76b900]">model</td>
                      <td className="px-6 py-3.5 font-mono">string</td>
                      <td className="px-6 py-3.5">No</td>
                      <td className="px-6 py-3.5 text-[#9ca3af]">
                        One of <span className="font-mono text-white">flash</span>,{' '}
                        <span className="font-mono text-white">lite</span>,{' '}
                        <span className="font-mono text-white">thinking</span>, or{' '}
                        <span className="font-mono text-white">ultra</span>. Defaults to{' '}
                        <span className="font-mono text-white">flash</span>.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {page === 'download' && (
          <section className="py-14 sm:py-20">
            <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
              <div className="grid items-stretch gap-8 lg:grid-cols-12">
                <div
                  data-hero-stage="true"
                  data-preserve-dark="true"
                  className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#060708] lg:col-span-5"
                >
                  <img
                    src={appMobileImg}
                    alt="ERAPO mobile smartphone resting on dark basalt plinth"
                    referrerPolicy="no-referrer"
                    className="h-72 w-full object-cover lg:h-full"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#060708]/85 via-transparent to-transparent"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-6">
                    <div className="text-xs text-[#a3a8ae]">Cross-Platform</div>
                    <div className="mt-1 font-display text-lg font-bold text-white">
                      Android · iPhone · Desktop
                    </div>
                  </div>
                </div>

                <div className="flex flex-col justify-center lg:col-span-7">
                  <p className="text-xs font-semibold text-[#76b900]">Get ERAPO</p>
                  <h1
                    className="mt-2 font-display text-[clamp(2rem,4vw,3.2rem)] font-bold leading-[1.08] tracking-tight text-white"
                    style={{ textWrap: 'balance' }}
                  >
                    Download the app or launch straight in your browser.
                  </h1>
                  <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#a3a8ae] sm:text-base">
                    Install ERAPO on your phone or laptop for full-screen speed, PDF study
                    tools, and synced Google account history across devices.
                  </p>

                  {downloadConfig.releaseNotes && (
                    <p className="mt-3 text-xs text-[#c5cbd3]">
                      Latest update: {downloadConfig.releaseNotes}
                    </p>
                  )}

                  {/* Real Working Download & Direct Link Buttons */}
                  <div className="mt-7 flex flex-wrap items-center gap-3">
                    {directDownloadLink && (
                      <a
                        href={directDownloadLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={trackDownloadClick}
                        className="inline-flex h-12 items-center gap-2 rounded-md bg-[#76b900] px-6 text-sm font-bold text-[#060708] transition-colors hover:bg-[#8ad300] whitespace-nowrap shrink-0"
                      >
                        <Download className="h-4 w-4" />
                        <span>Download ERAPO App</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}

                    {downloadConfig.playStoreUrl && (
                      <a
                        href={downloadConfig.playStoreUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={trackDownloadClick}
                        className="inline-flex h-12 items-center gap-2 rounded-md border border-[#76b900]/60 bg-[#76b900]/10 px-5 text-sm font-semibold text-[#c6f36b] transition-colors hover:bg-[#76b900]/20 whitespace-nowrap shrink-0"
                      >
                        <Smartphone className="h-4 w-4" />
                        <span>Google Play</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        trackDownloadClick();
                        onInstallApp();
                      }}
                      className="inline-flex h-12 items-center gap-2 rounded-md border border-white/20 bg-white/[0.06] px-6 text-sm font-bold text-white transition-colors hover:bg-white/[0.12] whitespace-nowrap shrink-0"
                    >
                      <Download className="h-4 w-4" />
                      <span>{isPWAInstalled ? 'App Installed' : 'Install as App'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenChat()}
                      className="inline-flex h-12 items-center gap-2 rounded-md border border-white/20 bg-transparent px-5 text-sm font-semibold text-white transition-colors hover:bg-white/[0.08] whitespace-nowrap shrink-0"
                    >
                      <span>Launch Web App</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Direct Shareable App Link Box */}
                  <div className="mt-6 flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.1] bg-[#0a0c0e] p-2.5">
                    <span className="min-w-0 flex-1 truncate px-2 font-mono text-xs text-[#d1d5db]">
                      {directDownloadLink || appUrl}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void copyText(directDownloadLink || appUrl, () => {
                          setCopiedAppLink(true);
                          window.setTimeout(() => setCopiedAppLink(false), 2000);
                        })
                      }
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-white/[0.08] px-3 text-xs font-medium text-white hover:bg-white/[0.15]"
                    >
                      {copiedAppLink ? (
                        <Check className="h-3.5 w-3.5 text-[#76b900]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedAppLink ? 'Copied' : 'Copy Direct Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareAppLink()}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-white/[0.08] px-3 text-xs font-medium text-white hover:bg-white/[0.15]"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Share</span>
                    </button>
                  </div>

                  {/* Owner-Only Direct APK / Play Store Link Editor */}
                  {isAdmin && (
                    <div className="mt-5">
                      {!editingLinks ? (
                        <div className="flex flex-wrap items-center gap-4">
                          <button
                            type="button"
                            onClick={() => setEditingLinks(true)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#76b900] hover:underline"
                          >
                            <Settings2 className="h-3.5 w-3.5" />
                            <span>
                              {downloadConfig.apkUrl || downloadConfig.playStoreUrl
                                ? 'Edit direct APK / Play Store download link'
                                : 'Owner: Add direct APK / Play Store link'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => navigateTo('admin')}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#d1d5db] hover:text-white"
                          >
                            <BarChart3 className="h-3.5 w-3.5 text-[#76b900]" />
                            <span>Website Visit Dashboard</span>
                          </button>
                          <button
                            type="button"
                            onClick={onOpenAdmin}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#d1d5db] hover:text-white"
                          >
                            <ShieldCheck className="h-3.5 w-3.5 text-[#76b900]" />
                            <span>Full App Admin</span>
                          </button>
                        </div>
                      ) : (
                        <form
                          onSubmit={(e) => void handleSaveDownloadLinks(e)}
                          className="space-y-3 rounded-xl border border-white/15 bg-[#101316] p-4"
                        >
                          <div className="flex items-center justify-between">
                            <h3 className="text-xs font-semibold text-white">
                              Configure Direct Download Links (Owner Only)
                            </h3>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLinks(false);
                                setLinksError(null);
                              }}
                              className="text-xs text-[#9ca3af] hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-[11px] text-[#9ca3af]">
                                Direct APK Download URL (https://)
                              </label>
                              <input
                                type="url"
                                value={draftApkUrl}
                                onChange={(e) => setDraftApkUrl(e.target.value)}
                                placeholder="https://example.com/chanakya-ai.apk"
                                className="h-10 w-full rounded-md border border-white/15 bg-[#060708] px-3 text-xs text-white placeholder-[#6b7280] outline-none focus:border-[#76b900]"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[11px] text-[#9ca3af]">
                                Google Play Store URL (optional)
                              </label>
                              <input
                                type="url"
                                value={draftPlayUrl}
                                onChange={(e) => setDraftPlayUrl(e.target.value)}
                                placeholder="https://play.google.com/store/apps/..."
                                className="h-10 w-full rounded-md border border-white/15 bg-[#060708] px-3 text-xs text-white placeholder-[#6b7280] outline-none focus:border-[#76b900]"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] text-[#9ca3af]">
                              Short Release Note (optional)
                            </label>
                            <input
                              type="text"
                              maxLength={240}
                              value={draftNotes}
                              onChange={(e) => setDraftNotes(e.target.value)}
                              placeholder="e.g. Hindi PDF notes upgrade, faster chat streaming"
                              className="h-10 w-full rounded-md border border-white/15 bg-[#060708] px-3 text-xs text-white placeholder-[#6b7280] outline-none focus:border-[#76b900]"
                            />
                          </div>

                          {linksError && <p className="text-xs text-red-300">{linksError}</p>}

                          <button
                            type="submit"
                            disabled={savingLinks}
                            className="inline-flex h-10 items-center gap-2 rounded-md bg-[#76b900] px-4 text-xs font-bold text-[#060708] hover:bg-[#8ad300] disabled:opacity-60"
                          >
                            {savingLinks && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            <span>Save Download Links</span>
                          </button>
                        </form>
                      )}
                    </div>
                  )}

                  {/* 3 Platform Quick Guides */}
                  <div className="mt-8 grid gap-5 border-t border-white/[0.08] pt-6 sm:grid-cols-3">
                    <div className="rounded-xl border border-white/[0.07] bg-[#0d1013] p-4">
                      <h3 className="text-xs font-semibold text-white">Android</h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#9ca3af]">
                        Tap Install App or use the direct APK link above for full-screen mobile
                        use.
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/[0.07] bg-[#0d1013] p-4">
                      <h3 className="text-xs font-semibold text-white">iPhone &amp; iPad</h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#9ca3af]">
                        Open in Safari, tap Share, and select Add to Home Screen.
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/[0.07] bg-[#0d1013] p-4">
                      <h3 className="text-xs font-semibold text-white">Windows &amp; Mac</h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#9ca3af]">
                        Click Install in Chrome or Edge to pin ERAPO as a desktop app.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {page === 'about' && (
          <AboutPage
            onOpenChat={() => onOpenChat()}
            onNavigate={navigateTo}
            onOpenPolicies={onOpenPolicies}
          />
        )}

        {page === 'admin' && (
          <AdminWebsiteDashboard
            isAdmin={isAdmin}
            isSignedIn={isSignedIn}
            isLight={isLight}
            downloadConfig={downloadConfig}
            onDownloadConfigSaved={(next) => {
              setDownloadConfig(next);
              setDraftApkUrl(next.apkUrl || DEFAULT_DOWNLOAD_URL);
              setDraftPlayUrl(next.playStoreUrl || '');
              setDraftNotes(next.releaseNotes || '');
            }}
            onSignIn={onSignIn}
            onOpenFullAdmin={onOpenAdmin}
            onNavigate={navigateTo}
            onShowToast={onShowToast}
          />
        )}
      </main>

      {/* Shared Multi-Column Footer on Every Page */}
      <WebsiteFooter
        activePage={page}
        isAdmin={isAdmin}
        onNavigate={navigateTo}
        onOpenChat={() => onOpenChat()}
        onOpenAdmin={onOpenAdmin}
        onOpenUpgrade={onOpenUpgrade}
        onOpenPolicies={onOpenPolicies}
      />
    </div>
  );
};
