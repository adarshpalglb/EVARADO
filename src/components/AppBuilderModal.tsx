import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Globe,
  History,
  Loader2,
  Lock,
  Rocket,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  buildZipBlob,
  bundleFilesToHtml,
  ProjectFile,
  splitHtmlIntoFiles,
  triggerFileDownload,
} from '../lib/projectFiles';
import { CREDIT_COSTS, PlanTier, type SavedCreationPayload } from '../lib/types';
import { CreditSymbol } from './CreditSymbol';
import { WebStudioPanel } from './WebStudioPanel';

interface HostedSiteItem {
  slug: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

interface BuildVersion {
  id: string;
  title: string;
  code: string;
  prompt: string;
  modelLabel: string;
  createdAt: number;
}

interface AppBuilderModalProps {
  open: boolean;
  onClose: () => void;
  plan: PlanTier;
  isOwner?: boolean;
  initialSite?: { title: string; html: string } | null;
  onClearInitialSite?: () => void;
  onSaveCreation?: (creation: SavedCreationPayload) => void;
  onShowToast: (msg: string) => void;
  onLimitReached?: (used?: number) => void;
  onRequireAuth?: () => void;
  onOpenUpgrade: () => void;
  onUsageRefresh?: () => void;
}

const STARTERS = [
  'Expense tracker dashboard with ₹ INR balance, analytics chart & CSV export',
  'Modern portfolio website for a creator with project gallery & contact modal',
  'Pomodoro focus studio with ambient timer, session stats & task board',
  'GST invoice generator for Indian freelancers with printable PDF layout',
];

const QUICK_REFINEMENTS = [
  'Add dark / light theme toggle',
  'Add working contact form & toast',
  'Add pricing section with 3 cards',
  'Add customer testimonials & FAQ accordion',
  'Save user data in localStorage',
  'Add smooth scroll animations & mobile menu',
];

export const AppBuilderModal: React.FC<AppBuilderModalProps> = ({
  open,
  onClose,
  plan,
  isOwner = false,
  initialSite = null,
  onClearInitialSite,
  onSaveCreation,
  onShowToast,
  onLimitReached,
  onRequireAuth,
  onOpenUpgrade,
  onUsageRefresh,
}) => {
  const [prompt, setPrompt] = useState('');
  const [refinement, setRefinement] = useState('');
  const [code, setCode] = useState('');
  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>([]);
  const [appTitle, setAppTitle] = useState('');
  const [modelLabel, setModelLabel] = useState<string>(
    isOwner ? 'EVARADO Ultra (Paid Flagship)' : plan === 'pro' ? 'Thinking Pro (Paid)' : 'Flash Builder'
  );
  const [versions, setVersions] = useState<BuildVersion[]>([]);
  const [loading, setLoading] = useState(false);
  const [buildStatus, setBuildStatus] = useState<string>('');
  const [buildChars, setBuildChars] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'preview' | 'split' | 'code'>('split');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [copied, setCopied] = useState(false);

  // Pro Live Website Hosting state
  const [hostModalOpen, setHostModalOpen] = useState(false);
  const [siteTitleInput, setSiteTitleInput] = useState('');
  const [siteSlugInput, setSiteSlugInput] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null);
  const [hostedSites, setHostedSites] = useState<HostedSiteItem[]>([]);
  const [sitesLoading, setSitesLoading] = useState(false);
  const [deletingSlug, setDeletingSlug] = useState<string | null>(null);
  const [copiedLiveUrl, setCopiedLiveUrl] = useState(false);

  const canHostLive = isOwner || plan === 'pro';

  const fetchHostedSites = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) return;
    setSitesLoading(true);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/sites', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { sites?: HostedSiteItem[] };
      if (Array.isArray(data.sites)) setHostedSites(data.sites);
    } catch {
      // ignore transient failures
    } finally {
      setSitesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void fetchHostedSites();
      if (initialSite && initialSite.html) {
        const nextTitle = initialSite.title || 'EVARADO Website';
        setCode(initialSite.html);
        setProjectFiles(splitHtmlIntoFiles(initialSite.html, nextTitle));
        setAppTitle(nextTitle);
        setSiteTitleInput(nextTitle);
        setViewMode(window.innerWidth >= 1024 ? 'split' : 'preview');
        setVersions((prev) => [
          {
            id: `v_${Date.now().toString(36)}`,
            title: nextTitle,
            code: initialSite.html,
            prompt: 'Opened from chat',
            modelLabel,
            createdAt: Date.now(),
          },
          ...prev.filter((v) => v.code !== initialSite.html).slice(0, 9),
        ]);
        onClearInitialSite?.();
      }
    } else {
      setHostModalOpen(false);
      setPublishedUrl(null);
    }
  }, [open, fetchHostedSites, initialSite, onClearInitialSite, modelLabel]);

  useEffect(() => {
    setModelLabel(
      isOwner
        ? 'EVARADO Ultra (Paid Flagship)'
        : plan === 'pro'
          ? 'Thinking Pro (Paid)'
          : 'Flash Builder'
    );
  }, [isOwner, plan]);

  if (!open) return null;

  const generate = async (idea: string, previousCode?: string) => {
    const clean = idea.trim();
    if (!clean || loading) return;
    setLoading(true);
    setBuildChars(0);
    setBuildStatus('Starting EVARADO Studio Builder...');
    setError(null);
    try {
      const token = auth.currentUser
        ? await auth.currentUser.getIdToken().catch(() => null)
        : null;
      const res = await fetch('/api/builder/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ prompt: clean, previousCode }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('text/event-stream') || !res.body) {
        const rawText = await res.text().catch(() => '');
        let data: { error?: string; codeErr?: string; code?: string; used?: number } = {};
        try {
          data = rawText ? (JSON.parse(rawText) as typeof data) : {};
        } catch {
          data = {};
        }
        if (res.status === 401) {
          onShowToast(data.error || 'Please sign in to use EVARADO App Builder.');
          onClose();
          onRequireAuth?.();
          return;
        }
        if (
          res.status === 429 &&
          (data.codeErr === 'DAILY_LIMIT_EXCEEDED' || data.code === 'DAILY_LIMIT_EXCEEDED') &&
          onLimitReached
        ) {
          onLimitReached(data.used);
        }
        setError(data.error || `Server error (HTTP ${res.status}). Please retry.`);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completed = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() || '';
        for (const block of blocks) {
          const line = block.trim();
          if (!line.startsWith('data:')) continue;
          let payload: Record<string, unknown>;
          try {
            payload = JSON.parse(line.slice(5).trim()) as Record<string, unknown>;
          } catch {
            continue;
          }
          if (payload.type === 'status' && typeof payload.message === 'string') {
            setBuildStatus(payload.message);
            if (typeof payload.modelLabel === 'string') setModelLabel(payload.modelLabel);
          } else if (payload.type === 'progress' && typeof payload.chars === 'number') {
            setBuildChars(payload.chars);
            setBuildStatus(`Writing responsive UI & JS... (${(payload.chars / 1000).toFixed(1)} KB)`);
          } else if (payload.type === 'error' && typeof payload.message === 'string') {
            setError(payload.message);
            completed = true;
          } else if (payload.type === 'done' && typeof payload.code === 'string') {
            const resolvedTitle =
              typeof payload.title === 'string' && payload.title ? payload.title : 'EVARADO App';
            const resolvedModel =
              typeof payload.modelLabel === 'string' ? payload.modelLabel : modelLabel;
            const builtHtml = payload.code as string;
            setCode(builtHtml);
            setProjectFiles(splitHtmlIntoFiles(builtHtml, resolvedTitle));
            setAppTitle(resolvedTitle);
            setSiteTitleInput(resolvedTitle);
            setModelLabel(resolvedModel);
            setViewMode((prev) => (prev === 'preview' ? 'preview' : window.innerWidth >= 1024 ? 'split' : 'preview'));
            setVersions((prev) => [
              {
                id: `v_${Date.now().toString(36)}`,
                title: resolvedTitle,
                code: builtHtml,
                prompt: clean,
                modelLabel: resolvedModel,
                createdAt: Date.now(),
              },
              ...prev.slice(0, 9),
            ]);
            onSaveCreation?.({
              kind: 'website',
              title: resolvedTitle,
              prompt: clean,
              summary: `Yeh rahi aapki saved website (**${resolvedTitle}**). Live preview, files/code editor aur **Open in App Builder Studio** neeche ready hain!`,
              websiteHtml: builtHtml,
            });
            setRefinement('');
            onUsageRefresh?.();
            onShowToast(
              plan === 'free'
                ? `Website ready & saved in Recent (${CREDIT_COSTS.website} credits)`
                : 'Website ready & saved in Recent!'
            );
            completed = true;
          }
        }
      }

      if (!completed) {
        setError('Connection ended before the app finished building. Please try again.');
      }
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : '';
      setError(
        msg
          ? `Could not build app: ${msg}`
          : 'Could not reach the server. Please check your connection and try again.'
      );
    } finally {
      setLoading(false);
      setBuildStatus('');
    }
  };

  const handleCopy = async () => {
    const html = projectFiles.length > 0 ? bundleFilesToHtml(projectFiles, appTitle || 'EVARADO App') : code;
    if (!html) return;
    try {
      await navigator.clipboard.writeText(html);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      onShowToast('HTML code copied');
    } catch {
      onShowToast('Unable to copy');
    }
  };

  const getLatestHtml = () =>
    projectFiles.length > 0 ? bundleFilesToHtml(projectFiles, appTitle || 'EVARADO App') : code;

  const handleDownload = () => {
    const html = getLatestHtml();
    if (!html) return;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const safeName =
      appTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 32) || 'chanakya-app';
    triggerFileDownload(blob, `${safeName}.html`);
    onShowToast('Downloaded standalone .html app');
  };

  const handleDownloadZip = () => {
    if (projectFiles.length === 0) return;
    const safeName =
      appTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 32) || 'chanakya-app';
    triggerFileDownload(buildZipBlob(projectFiles), `${safeName}.zip`);
    onShowToast(`Downloaded ${safeName}.zip (${projectFiles.length} files)`);
  };

  const handleOpenHostPanel = () => {
    setPublishedUrl(null);
    if (!siteTitleInput && appTitle) setSiteTitleInput(appTitle);
    setHostModalOpen(true);
    void fetchHostedSites();
  };

  const handlePublishSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code || publishing) return;
    if (!canHostLive) {
      onClose();
      onOpenUpgrade();
      return;
    }

    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      onClose();
      onRequireAuth?.();
      return;
    }

    setPublishing(true);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/sites', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: (siteTitleInput || appTitle || 'EVARADO Website').trim(),
          slug: siteSlugInput.trim() || undefined,
          html: getLatestHtml(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        code?: string;
        livePath?: string;
        site?: HostedSiteItem;
      };

      if (res.status === 403 && data.code === 'PRO_REQUIRED') {
        onShowToast(data.error || 'Upgrade to EVARADO Pro to host websites live.');
        setHostModalOpen(false);
        onClose();
        onOpenUpgrade();
        return;
      }
      if (!res.ok || !data.livePath) {
        onShowToast(data.error || 'Could not publish site.');
        return;
      }

      const fullUrl = `${window.location.origin}${data.livePath}`;
      setPublishedUrl(fullUrl);
      if (data.site) {
        setSiteSlugInput(data.site.slug);
        setHostedSites((prev) => [
          data.site!,
          ...prev.filter((s) => s.slug !== data.site!.slug),
        ]);
      }
      const siteTitle = (siteTitleInput || appTitle || 'EVARADO Website').trim();
      onSaveCreation?.({
        kind: 'website',
        title: siteTitle,
        prompt: `Published live website: ${siteTitle}`,
        summary: `Aapki website (**${siteTitle}**) live publish ho gayi hai!\n\n**Live URL:** [${fullUrl}](${fullUrl})`,
        websiteHtml: getLatestHtml(),
        liveUrl: fullUrl,
      });
      onShowToast('Website published live & saved in Recent!');
    } catch {
      onShowToast('Network error while publishing website.');
    } finally {
      setPublishing(false);
    }
  };

  const handleDeleteSite = async (slug: string) => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    setDeletingSlug(slug);
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch(`/api/sites/${encodeURIComponent(slug)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setHostedSites((prev) => prev.filter((s) => s.slug !== slug));
        if (publishedUrl && publishedUrl.endsWith(`/site/${slug}`)) {
          setPublishedUrl(null);
        }
        onShowToast('Hosted website removed');
      }
    } finally {
      setDeletingSlug(null);
    }
  };

  const copyLiveLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLiveUrl(true);
      onShowToast('Live website URL copied');
      window.setTimeout(() => setCopiedLiveUrl(false), 1800);
    } catch {
      onShowToast('Unable to copy');
    }
  };

  const currentFiles =
    projectFiles.length > 0
      ? projectFiles
      : code
        ? splitHtmlIntoFiles(code, appTitle || 'EVARADO Website')
        : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="EVARADO Studio App Builder"
      className="fixed inset-0 z-50 flex flex-col bg-[#f8fafd] dark:bg-black"
    >
      {/* Top Studio Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-black/[0.08] bg-white px-4 py-3 sm:px-6 dark:border-white/[0.08] dark:bg-[#0f0f11]">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0ea5a4]/12 text-[#0ea5a4] dark:bg-[#5eead4]/15 dark:text-[#5eead4]">
            <Code2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                EVARADO Studio · App Builder
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                  isOwner || plan === 'pro'
                    ? 'bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]'
                    : 'bg-[#f0f4f9] text-[#444746] dark:bg-[#1c1c1f] dark:text-[#d4d4d8]'
                }`}
              >
                {isOwner || plan === 'pro' ? <Crown className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
                <span>{modelLabel}</span>
              </span>
              {plan === 'free' && !isOwner && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#fef7e0] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#b06000] dark:bg-[#3a2f15] dark:text-[#fdd663]">
                  <CreditSymbol size={11} />
                  <span>{CREDIT_COSTS.website} credits / build</span>
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
              AI Studio live code + interactive preview · Paid Pro unlocks live website hosting
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {code && (
            <>

              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 rounded-full bg-[#f0f4f9] px-3 py-1.5 text-xs font-medium text-[#1f1f1f] hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>Copy</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadZip}
                className="inline-flex items-center gap-1 rounded-full bg-[#f0f4f9] px-3 py-1.5 text-xs font-medium text-[#1f1f1f] hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>.zip</span>
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="hidden items-center gap-1 rounded-full bg-[#f0f4f9] px-3 py-1.5 text-xs font-medium text-[#1f1f1f] hover:bg-[#e1e6ed] sm:inline-flex dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>.html</span>
              </button>

              <button
                type="button"
                onClick={handleOpenHostPanel}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-tr from-[#1a73e8] to-[#0ea5a4] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-95"
              >
                {canHostLive ? <Rocket className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                <span>Host Live</span>
              </button>
            </>
          )}

          {hostedSites.length > 0 && !code && (
            <button
              type="button"
              onClick={handleOpenHostPanel}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#eaf2ff] px-3.5 py-1.5 text-xs font-medium text-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Hosted Sites ({hostedSites.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close app builder"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left AI Studio Control Rail */}
        <div className="custom-scrollbar flex w-full shrink-0 flex-col gap-4 overflow-y-auto border-b border-black/[0.08] bg-white p-4 lg:w-84 lg:border-b-0 lg:border-r dark:border-white/[0.08] dark:bg-[#0f0f11]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void generate(prompt);
            }}
            className="space-y-3"
          >
            <label className="block text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
              Describe the website or app you want to build
            </label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={4}
              placeholder="e.g. 'Ek clean SaaS landing page ya expense tracker website banao jisme analytics aur dark mode ho'"
              className="w-full rounded-2xl bg-[#f8fafd] p-3 text-sm text-[#1f1f1f] placeholder-[#5f6368] ring-1 ring-black/10 outline-none focus:ring-2 focus:ring-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:placeholder-[#9aa0a6] dark:ring-white/10"
            />
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#1a73e8] py-2.5 text-sm font-medium text-white hover:bg-[#1557b0] disabled:opacity-55 dark:bg-[#f4f4f5] dark:text-black"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              <span>
                {loading
                  ? buildStatus || 'Building...'
                  : plan === 'free' && !isOwner
                    ? `Build Website (${CREDIT_COSTS.website} credits)`
                    : 'Build Website'}
              </span>
            </button>
          </form>

          {/* Live AI Studio Build Progress Indicator */}
          {loading && (
            <div className="rounded-2xl bg-[#f0f4f9] p-3 text-xs dark:bg-[#1c1c1f]">
              <div className="flex items-center justify-between font-medium text-[#1a73e8] dark:text-[#f4f4f5]">
                <span>Generating with {modelLabel}</span>
                {buildChars > 0 && (
                  <span className="tabular-nums">{(buildChars / 1000).toFixed(1)} KB</span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                {buildStatus || 'Preparing layout, responsive CSS & interactive state...'}
              </p>
            </div>
          )}

          {code && (
            <div className="space-y-2.5 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void generate(refinement, getLatestHtml());
                }}
                className="space-y-2"
              >
                <label className="block text-xs font-semibold text-[#444746] dark:text-[#d4d4d8]">
                  Iterate &amp; add new features
                </label>
                <input
                  type="text"
                  value={refinement}
                  onChange={(e) => setRefinement(e.target.value)}
                  placeholder="e.g. 'Add pricing cards & WhatsApp button'"
                  className="w-full rounded-xl bg-[#f8fafd] px-3 py-2 text-xs text-[#1f1f1f] ring-1 ring-black/10 outline-none focus:ring-2 focus:ring-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:ring-white/10"
                />
                <button
                  type="submit"
                  disabled={loading || !refinement.trim()}
                  className="w-full rounded-full bg-[#1a73e8] py-2 text-xs font-semibold text-white hover:bg-[#1557b0] disabled:opacity-50 dark:bg-[#f4f4f5] dark:text-black"
                >
                  Apply feature update
                </button>
              </form>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_REFINEMENTS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={loading}
                    onClick={() => void generate(chip, getLatestHtml())}
                    className="rounded-lg bg-[#f8fafd] px-2.5 py-1 text-[10.5px] font-medium text-[#444746] ring-1 ring-black/[0.07] hover:bg-[#eaf2ff] hover:text-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#d4d4d8] dark:ring-white/10"
                  >
                    + {chip}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Version Checkpoints */}
          {versions.length > 1 && (
            <div className="space-y-1.5 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#5f6368] dark:text-[#a1a1aa]">
                <History className="h-3.5 w-3.5" />
                <span>Build Checkpoints ({versions.length})</span>
              </div>
              <div className="space-y-1">
                {versions.slice(0, 4).map((v, idx) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setCode(v.code);
                      setProjectFiles(splitHtmlIntoFiles(v.code, v.title));
                      setAppTitle(v.title);
                      onShowToast(`Restored build v${versions.length - idx}`);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                      v.code === code
                        ? 'bg-[#eaf2ff] font-semibold text-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]'
                        : 'text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#222225]'
                    }`}
                  >
                    <span className="truncate">
                      v{versions.length - idx}: {v.prompt}
                    </span>
                    <RotateCcw className="h-3 w-3 shrink-0 opacity-70" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-[#fce8e6] px-3 py-2 text-xs text-[#8c1d18] dark:bg-[#3c2322] dark:text-[#f6aea9]">
              {error}
            </div>
          )}

          {/* Pro Hosting Callout */}
          <div className="rounded-2xl bg-[#f8fafd] p-3 ring-1 ring-black/[0.06] dark:bg-[#1c1c1f]/70 dark:ring-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                <Globe className="h-3.5 w-3.5 text-[#0ea5a4]" />
                Live Website Hosting
              </span>
              {!canHostLive && (
                <span className="rounded-full bg-[#fef7e0] px-2 py-0.5 text-[10px] font-semibold text-[#b06000] dark:bg-[#3a2f15] dark:text-[#fdd663]">
                  Pro Paid Model
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#5f6368] dark:text-[#a1a1aa]">
              {canHostLive
                ? 'Your Paid Pro/Owner plan uses Paid AI models and lets you publish websites live to a shareable link.'
                : 'Free users can build & download HTML apps (100 credits). Paid Pro plan is required to host websites live online.'}
            </p>
            <button
              type="button"
              onClick={handleOpenHostPanel}
              className="mt-2 w-full rounded-xl bg-[#1f1f1f] py-1.5 text-[11px] font-semibold text-white hover:opacity-90 dark:bg-[#f4f4f5] dark:text-black"
            >
              {canHostLive ? 'Open Hosting & Live Sites' : 'Upgrade to Pro for Live Hosting'}
            </button>
          </div>

          <div className="mt-auto space-y-1.5 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
            <p className="text-[11px] font-medium text-[#5f6368] dark:text-[#a1a1aa]">
              Quick AI Studio templates
            </p>
            {STARTERS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setPrompt(s);
                  void generate(s);
                }}
                className="block w-full rounded-xl px-2.5 py-2 text-left text-xs text-[#444746] transition-colors hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#222225]"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Right Live Preview / Split / Code with Side File Explorer */}
        <div className="flex min-h-[380px] min-w-0 flex-1 flex-col overflow-hidden bg-[#eef2f7] dark:bg-[#050506]">
          {!code ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <Sparkles className="mx-auto mb-3 h-10 w-10 text-[#0ea5a4] dark:text-[#5eead4]" />
              <h3 className="font-display text-lg font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                Build &amp; Inspect Websites like AI Studio
              </h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#5f6368] dark:text-[#a1a1aa]">
                Describe any website, landing page, or app. EVARADO builds complete responsive code with instant live preview, a side Files &amp; Code menu (`index.html`, `styles.css`, `app.js`), live editing, `.zip` download, and iterative feature upgrades.
              </p>
            </div>
          ) : (
            <WebStudioPanel
              title={appTitle || 'EVARADO Website'}
              files={currentFiles}
              onFilesChange={setProjectFiles}
              entryHtml={code}
              mode="fullscreen"
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              viewport={viewport}
              onViewportChange={setViewport}
              onShowToast={onShowToast}
            />
          )}
        </div>
      </div>

      {/* Pro-Only Live Website Hosting Dialog */}
      {hostModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          onClick={() => setHostModalOpen(false)}
        >
          <div
            className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10 dark:bg-[#0f0f11] dark:ring-white/15"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-black/[0.08] px-5 py-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <Globe className="h-5 w-5 text-[#0ea5a4] dark:text-[#5eead4]" />
                <div>
                  <h3 className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    Live Website Hosting
                  </h3>
                  <p className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                    Publish your AI Studio website to a public sandboxed URL
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHostModalOpen(false)}
                aria-label="Close hosting panel"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#222225]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="custom-scrollbar flex-1 space-y-4 overflow-y-auto p-5">
              {!canHostLive ? (
                <div className="rounded-2xl bg-[#fef7e0] p-4 text-xs text-[#704000] ring-1 ring-[#b06000]/20 dark:bg-[#3a2f15] dark:text-[#fdd663]">
                  <div className="flex items-center gap-2 font-semibold">
                    <Crown className="h-4 w-4" />
                    <span>Paid Pro Plan Required for Hosting</span>
                  </div>
                  <p className="mt-1.5 leading-relaxed opacity-90">
                    Website generation works on the Free plan ({CREDIT_COSTS.website} credits), and you can download the <code className="font-mono">.html</code> anytime. To host websites live online using EVARADO’s Paid Models, upgrade to <strong>EVARADO Pro</strong> via Razorpay or International Card.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setHostModalOpen(false);
                      onClose();
                      onOpenUpgrade();
                    }}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#1a73e8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1557b0]"
                  >
                    <Crown className="h-3.5 w-3.5" />
                    <span>Upgrade to EVARADO Pro</span>
                  </button>
                </div>
              ) : (
                code && (
                  <form onSubmit={(e) => void handlePublishSite(e)} className="space-y-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                        Website title
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={siteTitleInput}
                        onChange={(e) => setSiteTitleInput(e.target.value)}
                        placeholder="My Portfolio Website"
                        className="min-h-[40px] w-full rounded-xl bg-[#f8fafd] px-3.5 text-sm text-[#1f1f1f] ring-1 ring-black/10 outline-none focus:ring-2 focus:ring-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:ring-white/15"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                        Custom URL slug (optional)
                      </label>
                      <div className="flex items-center rounded-xl bg-[#f8fafd] px-3 ring-1 ring-black/10 dark:bg-[#1c1c1f] dark:ring-white/15">
                        <span className="text-xs text-[#5f6368] dark:text-[#a1a1aa]">/site/</span>
                        <input
                          type="text"
                          maxLength={48}
                          value={siteSlugInput}
                          onChange={(e) =>
                            setSiteSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))
                          }
                          placeholder="auto-generated-from-title"
                          className="min-h-[40px] w-full bg-transparent px-1 text-sm text-[#1f1f1f] outline-none dark:text-[#f4f4f5]"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={publishing}
                      className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-tr from-[#1a73e8] to-[#0ea5a4] text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
                    >
                      {publishing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Rocket className="h-4 w-4" />
                      )}
                      <span>{publishing ? 'Publishing live...' : 'Publish Website Live'}</span>
                    </button>
                  </form>
                )
              )}

              {publishedUrl && (
                <div className="rounded-2xl bg-[#e6f4ea] p-3.5 text-xs ring-1 ring-[#188038]/25 dark:bg-[#162d20] dark:ring-[#81c995]/30">
                  <p className="font-semibold text-[#137333] dark:text-[#81c995]">
                    Website is Live!
                  </p>
                  <p className="mt-1 truncate font-mono text-[11px] text-[#1f1f1f] dark:text-[#f4f4f5]">
                    {publishedUrl}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void copyLiveLink(publishedUrl)}
                      className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1f1f1f] ring-1 ring-black/10 dark:bg-black dark:text-[#f4f4f5]"
                    >
                      {copiedLiveUrl ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>Copy URL</span>
                    </button>
                    <a
                      href={publishedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-[#137333] px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>Open Live Site</span>
                    </a>
                  </div>
                </div>
              )}

              {/* My Hosted Sites List */}
              <div className="border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-[#444746] dark:text-[#d4d4d8]">
                    Your Hosted Websites ({hostedSites.length})
                  </h4>
                  {sitesLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#5f6368]" />}
                </div>
                {hostedSites.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-black/15 py-5 text-center text-xs text-[#5f6368] dark:border-white/15 dark:text-[#a1a1aa]">
                    No hosted websites yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {hostedSites.map((site) => {
                      const liveUrl = `${window.location.origin}/site/${site.slug}`;
                      return (
                        <div
                          key={site.slug}
                          className="flex items-center justify-between gap-2 rounded-2xl bg-[#f8fafd] px-3.5 py-2.5 ring-1 ring-black/[0.06] dark:bg-[#1c1c1f] dark:ring-white/10"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                              {site.title}
                            </p>
                            <p className="truncate font-mono text-[10.5px] text-[#5f6368] dark:text-[#a1a1aa]">
                              /site/{site.slug}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void copyLiveLink(liveUrl)}
                              aria-label="Copy site URL"
                              className="flex h-8 w-8 items-center justify-center rounded-full text-[#444746] hover:bg-black/5 dark:text-[#d4d4d8] dark:hover:bg-white/10"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <a
                              href={`/site/${site.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label="Open live site"
                              className="flex h-8 w-8 items-center justify-center rounded-full text-[#1a73e8] hover:bg-[#eaf2ff] dark:text-[#f4f4f5] dark:hover:bg-[#222225]"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                            <button
                              type="button"
                              disabled={deletingSlug === site.slug}
                              onClick={() => void handleDeleteSite(site.slug)}
                              aria-label="Unpublish site"
                              className="flex h-8 w-8 items-center justify-center rounded-full text-[#b3261e] hover:bg-[#fce8e6] disabled:opacity-50 dark:text-[#f28b82] dark:hover:bg-[#3c2322]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
