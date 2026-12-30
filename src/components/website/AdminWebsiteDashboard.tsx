import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Laptop,
  Loader2,
  Lock,
  Monitor,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Smartphone,
  Tablet,
  TrendingUp,
  Users,
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import { DEFAULT_DOWNLOAD_URL, type WebsitePage } from './data';

interface DailyPoint {
  date: string;
  visits: number;
  uniqueVisitors: number;
  downloadClicks: number;
}

interface RecentVisit {
  id: string;
  page: WebsitePage;
  device: 'mobile' | 'desktop' | 'tablet';
  referrer: string;
  visitorTag: string;
  timestamp: number;
}

interface SiteAnalyticsSummary {
  totalVisits: number;
  uniqueVisitors: number;
  todayVisits: number;
  todayUniqueVisitors: number;
  downloadClicks: number;
  todayDownloadClicks: number;
  pageCounts: Record<WebsitePage, number>;
  deviceCounts: {
    mobile: number;
    desktop: number;
    tablet: number;
  };
  topReferrers: Array<{ source: string; count: number }>;
  daily: DailyPoint[];
  recentVisits: RecentVisit[];
  updatedAt: number;
}

interface DownloadConfig {
  apkUrl: string;
  playStoreUrl: string;
  releaseNotes: string;
  updatedAt: number;
}

interface AdminWebsiteDashboardProps {
  isAdmin: boolean;
  isSignedIn: boolean;
  isLight: boolean;
  downloadConfig: DownloadConfig;
  onDownloadConfigSaved: (next: DownloadConfig) => void;
  onSignIn: () => void;
  onOpenFullAdmin: () => void;
  onNavigate: (page: WebsitePage) => void;
  onShowToast: (msg: string) => void;
}

const PAGE_LABELS: Array<{ key: WebsitePage; label: string }> = [
  { key: 'home', label: 'Home (/erapo)' },
  { key: 'models', label: 'Models' },
  { key: 'features', label: 'Features' },
  { key: 'api-keys', label: 'API Keys' },
  { key: 'download', label: 'Download' },
  { key: 'about', label: 'About' },
];

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function shortDateLabel(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  return `${monthNames[m] || parts[1]} ${d}`;
}

export const AdminWebsiteDashboard: React.FC<AdminWebsiteDashboardProps> = ({
  isAdmin,
  isSignedIn,
  isLight,
  downloadConfig,
  onDownloadConfigSaved,
  onSignIn,
  onOpenFullAdmin,
  onNavigate,
  onShowToast,
}) => {
  const [analytics, setAnalytics] = useState<SiteAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Download link editor state
  const [apkUrl, setApkUrl] = useState(downloadConfig.apkUrl || DEFAULT_DOWNLOAD_URL);
  const [playStoreUrl, setPlayStoreUrl] = useState(downloadConfig.playStoreUrl || '');
  const [releaseNotes, setReleaseNotes] = useState(downloadConfig.releaseNotes || '');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState<string | null>(null);

  useEffect(() => {
    setApkUrl(downloadConfig.apkUrl || DEFAULT_DOWNLOAD_URL);
    setPlayStoreUrl(downloadConfig.playStoreUrl || '');
    setReleaseNotes(downloadConfig.releaseNotes || '');
  }, [downloadConfig.apkUrl, downloadConfig.playStoreUrl, downloadConfig.releaseNotes]);

  const fetchAnalytics = useCallback(async () => {
    if (!isAdmin || !auth.currentUser) return;
    setLoading(true);
    setError(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/admin/site-analytics', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not load website visit analytics.');
      setAnalytics(data.analytics as SiteAnalyticsSummary);
      if (data.downloadConfig) {
        onDownloadConfigSaved(data.downloadConfig as DownloadConfig);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch analytics.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, onDownloadConfigSaved]);

  useEffect(() => {
    if (isAdmin) {
      void fetchAnalytics();
    }
  }, [isAdmin, fetchAnalytics]);

  const handleResetAnalytics = async () => {
    if (!isAdmin || !auth.currentUser || resetting) return;
    setResetting(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/admin/site-analytics/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to reset analytics.');
      setAnalytics(data.analytics as SiteAnalyticsSummary);
      setConfirmReset(false);
      onShowToast('Website visit counters reset');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setResetting(false);
    }
  };

  const handleSaveLinks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !auth.currentUser || savingConfig) return;
    setSavingConfig(true);
    setConfigMsg(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/admin/download-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          apkUrl: apkUrl.trim() || DEFAULT_DOWNLOAD_URL,
          playStoreUrl: playStoreUrl.trim(),
          releaseNotes: releaseNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not update download link.');
      if (data.config) {
        onDownloadConfigSaved(data.config as DownloadConfig);
      }
      setConfigMsg('Saved live across the website!');
      onShowToast('Real download link updated');
    } catch (err) {
      setConfigMsg(err instanceof Error ? err.message : 'Failed to save link.');
    } finally {
      setSavingConfig(false);
    }
  };

  // Build smooth SVG path for 14-day liquid area chart
  const chartData = useMemo(() => {
    const daily = analytics?.daily || [];
    const width = 760;
    const height = 230;
    const padX = 28;
    const padY = 24;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;
    const maxVal = Math.max(4, ...daily.map((d) => Math.max(d.visits, d.downloadClicks)));

    const points = daily.map((d, idx) => {
      const x = daily.length > 1 ? padX + (idx / (daily.length - 1)) * innerW : width / 2;
      const y = height - padY - (d.visits / maxVal) * innerH;
      const dlY = height - padY - (d.downloadClicks / maxVal) * innerH;
      return { ...d, x, y, dlY };
    });

    const buildSmoothPath = (pts: Array<{ x: number; y: number }>) => {
      if (pts.length === 0) return '';
      if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
      let d = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 0; i < pts.length - 1; i += 1) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cx = (p0.x + p1.x) / 2;
        d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
      }
      return d;
    };

    const linePath = buildSmoothPath(points);
    const dlLinePath = buildSmoothPath(points.map((p) => ({ x: p.x, y: p.dlY })));
    const areaPath =
      points.length > 0
        ? `${linePath} L ${points[points.length - 1].x} ${height - padY} L ${points[0].x} ${height - padY} Z`
        : '';

    return { width, height, padX, padY, maxVal, points, linePath, dlLinePath, areaPath };
  }, [analytics]);

  const totalPageHits = useMemo(() => {
    if (!analytics) return 0;
    return PAGE_LABELS.reduce((sum, item) => sum + (analytics.pageCounts[item.key] || 0), 0);
  }, [analytics]);

  const totalDevices = useMemo(() => {
    if (!analytics) return 0;
    return (
      analytics.deviceCounts.mobile +
      analytics.deviceCounts.desktop +
      analytics.deviceCounts.tablet
    );
  }, [analytics]);

  const activePoint =
    hoveredIdx !== null && chartData.points[hoveredIdx]
      ? chartData.points[hoveredIdx]
      : chartData.points[chartData.points.length - 1] || null;

  const headingText = isLight ? 'text-slate-900' : 'text-white';
  const bodyText = isLight ? 'text-slate-700' : 'text-[#d1d5db]';
  const mutedText = isLight ? 'text-slate-500' : 'text-[#9ca3af]';
  const subtleDivider = isLight ? 'border-slate-900/10' : 'border-white/10';
  const accentText = isLight ? 'text-[#4d8400]' : 'text-[#96e31a]';

  // Liquid Flow Background Layer (shared for locked & unlocked states)
  const liquidBackground = (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
      <div
        className={`liquid-blob-a absolute -top-24 -left-24 h-[420px] w-[420px] rounded-full blur-[110px] ${
          isLight ? 'bg-[#76b900]/22' : 'bg-[#76b900]/18'
        }`}
      />
      <div
        className={`liquid-blob-b absolute top-1/4 -right-28 h-[480px] w-[480px] rounded-full blur-[120px] ${
          isLight ? 'bg-cyan-400/24' : 'bg-cyan-500/16'
        }`}
      />
      <div
        className={`liquid-blob-c absolute -bottom-24 left-1/3 h-[440px] w-[440px] rounded-full blur-[120px] ${
          isLight ? 'bg-emerald-400/20' : 'bg-teal-500/14'
        }`}
      />
    </div>
  );

  // Access Gate
  if (!isSignedIn || !isAdmin) {
    return (
      <section className="relative min-h-[76vh] overflow-hidden py-20">
        {liquidBackground}
        <div className="relative mx-auto flex max-w-lg flex-col items-center px-5 text-center sm:px-8">
          <div className="liquid-glass-card w-full overflow-hidden rounded-3xl p-8 sm:p-10">
            <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
            <div className="relative">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#76b900]/40 bg-[#76b900]/15">
                <Lock className="h-6 w-6 text-[#76b900]" />
              </div>
              <h1 className={`mt-5 font-display text-2xl font-bold ${headingText}`}>
                Owner Admin Dashboard
              </h1>
              <p className={`mt-3 text-sm leading-relaxed ${mutedText}`}>
                {!isSignedIn
                  ? 'Sign in with the owner Google account (adarshpal923592@gmail.com) to view live website visits, unique visitors, and manage download links.'
                  : 'This analytics dashboard is restricted to the ERAPO owner account.'}
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                {!isSignedIn ? (
                  <button
                    type="button"
                    onClick={onSignIn}
                    data-keep-white="true"
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#76b900] px-6 text-sm font-bold text-[#060708] transition-colors hover:bg-[#8ad300]"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>Sign in as Owner</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className={`liquid-glass-pill inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold ${headingText}`}
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back to Website</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="relative min-h-[82vh] overflow-hidden py-10 sm:py-14">
      {liquidBackground}

      <div className="relative mx-auto max-w-[1240px] px-5 sm:px-8">
        {/* Top Glass Hero Header */}
        <div className="liquid-glass-card overflow-hidden rounded-3xl p-6 sm:p-8">
          <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
          <div className="relative flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div>
              <div className={`inline-flex items-center gap-2 text-xs font-semibold ${accentText}`}>
                <span className="h-2 w-2 rounded-full bg-[#76b900]" />
                <span>Live Website Analytics · Owner Only</span>
              </div>
              <h1 className={`mt-2 font-display text-2xl font-bold tracking-tight sm:text-4xl ${headingText}`}>
                ERAPO Website Admin Dashboard
              </h1>
              <p className={`mt-2 max-w-2xl text-sm ${mutedText}`}>
                Real-time website visits, unique visitors, device breakdown, traffic sources, and
                direct download link control in a liquid glass console.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void fetchAnalytics()}
                disabled={loading}
                className={`liquid-glass-pill inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-60 ${headingText}`}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>

              <button
                type="button"
                onClick={onOpenFullAdmin}
                data-keep-white="true"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#76b900] px-4 text-xs font-bold text-[#060708] transition-colors hover:bg-[#8ad300]"
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>Full App Admin</span>
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className={`liquid-glass-pill inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium ${mutedText} hover:text-red-400`}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-1.5">
                  <span className="text-[11px] font-semibold text-red-400">Clear stats?</span>
                  <button
                    type="button"
                    disabled={resetting}
                    onClick={() => void handleResetAnalytics()}
                    className="rounded-md bg-red-500 px-2.5 py-1 text-[11px] font-bold text-white"
                  >
                    {resetting ? '...' : 'Yes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium ${mutedText}`}
                  >
                    No
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-5 rounded-2xl border border-red-500/35 bg-red-500/10 px-5 py-3 text-xs font-medium text-red-300 backdrop-blur-xl">
            {error}
          </div>
        )}

        {/* Top 4 Liquid Glass KPI Cards */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: 'Total Website Visits',
              value: analytics?.totalVisits ?? 0,
              sub: `${analytics?.todayVisits ?? 0} visits today`,
              icon: Eye,
              accent: 'from-[#76b900]/30 to-emerald-500/10',
            },
            {
              label: 'Unique Visitors',
              value: analytics?.uniqueVisitors ?? 0,
              sub: `${analytics?.todayUniqueVisitors ?? 0} unique today`,
              icon: Users,
              accent: 'from-cyan-500/30 to-sky-500/10',
            },
            {
              label: 'Today Traffic',
              value: analytics?.todayVisits ?? 0,
              sub: 'UTC daily rolling count',
              icon: Activity,
              accent: 'from-teal-500/30 to-emerald-500/10',
            },
            {
              label: 'Download Clicks',
              value: analytics?.downloadClicks ?? 0,
              sub: `${analytics?.todayDownloadClicks ?? 0} clicks today`,
              icon: Download,
              accent: 'from-lime-400/30 to-[#76b900]/10',
            },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className="liquid-glass-card overflow-hidden rounded-2xl p-5 sm:p-6"
              >
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b ${kpi.accent}`}
                />
                <div className="relative flex items-start justify-between gap-3">
                  <div>
                    <p className={`text-xs font-medium ${mutedText}`}>{kpi.label}</p>
                    <div className={`mt-2.5 font-mono text-3xl font-bold tabular-nums ${headingText}`}>
                      {loading && !analytics ? (
                        <Loader2 className="h-6 w-6 animate-spin text-[#76b900]" />
                      ) : (
                        kpi.value.toLocaleString()
                      )}
                    </div>
                    <p className={`mt-1.5 text-[11px] font-medium ${accentText}`}>{kpi.sub}</p>
                  </div>
                  <div className={`liquid-glass-pill flex h-10 w-10 shrink-0 items-center justify-center rounded-xl`}>
                    <Icon className="h-4.5 w-4.5 text-[#76b900]" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Main Bento Row: 14-Day Liquid Flow Chart + Live Download Link Control */}
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* 14-Day Liquid Area Flow Chart */}
          <div className="liquid-glass-card overflow-hidden rounded-3xl p-6 sm:p-7 lg:col-span-8">
            <div className="liquid-glass-sheen pointer-events-none absolute inset-0 opacity-60" />
            <div className="relative">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${accentText}`}>
                    <TrendingUp className="h-3.5 w-3.5" />
                    <span>14-Day Traffic Flow</span>
                  </div>
                  <h2 className={`mt-1 font-display text-lg font-bold ${headingText}`}>
                    Daily Visits &amp; Download Activity
                  </h2>
                </div>

                {activePoint && (
                  <div className="liquid-glass-pill rounded-2xl px-3.5 py-2 text-right">
                    <div className={`text-[11px] font-medium ${mutedText}`}>
                      {shortDateLabel(activePoint.date)}
                    </div>
                    <div className="mt-0.5 flex items-center gap-3 font-mono text-xs tabular-nums">
                      <span className={headingText}>{activePoint.visits} visits</span>
                      <span className="text-cyan-400">{activePoint.downloadClicks} clicks</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Smooth Responsive SVG Liquid Chart */}
              <div className="mt-5 w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${chartData.width} ${chartData.height}`}
                  className="h-56 w-full min-w-[460px]"
                  role="img"
                  aria-label="14-day website visits line chart"
                >
                  <defs>
                    <linearGradient id="liquidVisitFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#76b900" stopOpacity={isLight ? 0.36 : 0.42} />
                      <stop offset="60%" stopColor="#14b8a6" stopOpacity={0.14} />
                      <stop offset="100%" stopColor="#06b6d4" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="liquidVisitStroke" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#76b900" />
                      <stop offset="50%" stopColor="#14b8a6" />
                      <stop offset="100%" stopColor="#38bdf8" />
                    </linearGradient>
                  </defs>

                  {/* Subtle horizontal guide lines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                    const y = chartData.padY + t * (chartData.height - chartData.padY * 2);
                    return (
                      <line
                        key={t}
                        x1={chartData.padX}
                        x2={chartData.width - chartData.padX}
                        y1={y}
                        y2={y}
                        stroke={isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.08)'}
                        strokeDasharray="4 6"
                      />
                    );
                  })}

                  {chartData.areaPath && (
                    <path d={chartData.areaPath} fill="url(#liquidVisitFill)" />
                  )}
                  {chartData.dlLinePath && (
                    <path
                      d={chartData.dlLinePath}
                      fill="none"
                      stroke="#06b6d4"
                      strokeWidth={2}
                      strokeDasharray="5 5"
                      strokeLinecap="round"
                      opacity={0.75}
                    />
                  )}
                  {chartData.linePath && (
                    <path
                      d={chartData.linePath}
                      fill="none"
                      stroke="url(#liquidVisitStroke)"
                      strokeWidth={3.2}
                      strokeLinecap="round"
                    />
                  )}

                  {chartData.points.map((pt, idx) => {
                    const isActive =
                      hoveredIdx === idx ||
                      (hoveredIdx === null && idx === chartData.points.length - 1);
                    return (
                      <g
                        key={pt.date}
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={pt.x - 18}
                          y={0}
                          width={36}
                          height={chartData.height}
                          fill="transparent"
                        />
                        {isActive && (
                          <line
                            x1={pt.x}
                            x2={pt.x}
                            y1={chartData.padY}
                            y2={chartData.height - chartData.padY}
                            stroke="rgba(118,185,0,0.4)"
                            strokeWidth={1.5}
                          />
                        )}
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isActive ? 6 : 3.5}
                          fill={isActive ? '#76b900' : isLight ? '#ffffff' : '#0b0d0f'}
                          stroke={isActive ? '#ffffff' : '#76b900'}
                          strokeWidth={isActive ? 2.5 : 2}
                        />
                        {(idx % 2 === 0 || idx === chartData.points.length - 1) && (
                          <text
                            x={pt.x}
                            y={chartData.height - 6}
                            textAnchor="middle"
                            fontSize="10"
                            fill={isLight ? '#475569' : '#9ca3af'}
                          >
                            {shortDateLabel(pt.date)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className={`mt-2 flex flex-wrap items-center gap-5 text-[11px] ${mutedText}`}>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-5 rounded-full bg-gradient-to-r from-[#76b900] via-teal-400 to-sky-400" />
                  <span>Website Visits</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-5 border-t-2 border-dashed border-cyan-400" />
                  <span>Download Clicks</span>
                </span>
              </div>
            </div>
          </div>

          {/* Direct Download Link Manager Card */}
          <div className="liquid-glass-card overflow-hidden rounded-3xl p-6 sm:p-7 lg:col-span-4">
            <div className="liquid-glass-sheen pointer-events-none absolute inset-0 opacity-60" />
            <div className="relative flex h-full flex-col justify-between">
              <div>
                <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${accentText}`}>
                  <Globe className="h-3.5 w-3.5" />
                  <span>Download Destination</span>
                </div>
                <h2 className={`mt-1 font-display text-lg font-bold ${headingText}`}>
                  Real App Download Link
                </h2>
                <p className={`mt-1.5 text-xs leading-relaxed ${mutedText}`}>
                  Updates immediately on the Download page, Share button, and Copy Link box.
                </p>

                <form onSubmit={(e) => void handleSaveLinks(e)} className="mt-5 space-y-3.5">
                  <div>
                    <label className={`mb-1 block text-[11px] font-medium ${mutedText}`}>
                      Primary App / APK URL
                    </label>
                    <input
                      type="url"
                      value={apkUrl}
                      onChange={(e) => setApkUrl(e.target.value)}
                      placeholder={DEFAULT_DOWNLOAD_URL}
                      className={`h-10 w-full rounded-xl border px-3 font-mono text-xs outline-none focus:border-[#76b900] ${
                        isLight
                          ? 'border-slate-900/15 bg-white/85 text-slate-900'
                          : 'border-white/15 bg-black/35 text-white'
                      }`}
                    />
                  </div>
                  <div>
                    <label className={`mb-1 block text-[11px] font-medium ${mutedText}`}>
                      Google Play URL (optional)
                    </label>
                    <input
                      type="url"
                      value={playStoreUrl}
                      onChange={(e) => setPlayStoreUrl(e.target.value)}
                      placeholder="https://play.google.com/store/apps/..."
                      className={`h-10 w-full rounded-xl border px-3 font-mono text-xs outline-none focus:border-[#76b900] ${
                        isLight
                          ? 'border-slate-900/15 bg-white/85 text-slate-900'
                          : 'border-white/15 bg-black/35 text-white'
                      }`}
                    />
                  </div>
                  <div>
                    <label className={`mb-1 block text-[11px] font-medium ${mutedText}`}>
                      Release Note
                    </label>
                    <input
                      type="text"
                      maxLength={240}
                      value={releaseNotes}
                      onChange={(e) => setReleaseNotes(e.target.value)}
                      placeholder="Official ERAPO app"
                      className={`h-10 w-full rounded-xl border px-3 text-xs outline-none focus:border-[#76b900] ${
                        isLight
                          ? 'border-slate-900/15 bg-white/85 text-slate-900'
                          : 'border-white/15 bg-black/35 text-white'
                      }`}
                    />
                  </div>

                  {configMsg && <p className={`text-xs font-medium ${accentText}`}>{configMsg}</p>}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="submit"
                      disabled={savingConfig}
                      data-keep-white="true"
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#76b900] px-4 text-xs font-bold text-[#060708] transition-colors hover:bg-[#8ad300] disabled:opacity-60"
                    >
                      {savingConfig ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      <span>Save Live</span>
                    </button>
                    <a
                      href={apkUrl || DEFAULT_DOWNLOAD_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`liquid-glass-pill inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold ${headingText}`}
                    >
                      <span>Test Link</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>

        {/* Second Row: Page Breakdown + Device & Traffic Sources */}
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* Page-by-Page Breakdown */}
          <div className="liquid-glass-card rounded-3xl p-6 sm:p-7 lg:col-span-7">
            <h2 className={`font-display text-lg font-bold ${headingText}`}>Visits by Page</h2>
            <p className={`mt-1 text-xs ${mutedText}`}>
              Which website sections users explore most.
            </p>
            <div className="mt-5 space-y-4">
              {PAGE_LABELS.map((item) => {
                const count = analytics?.pageCounts[item.key] || 0;
                const pct = totalPageHits > 0 ? Math.round((count / totalPageHits) * 100) : 0;
                return (
                  <div key={item.key}>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => onNavigate(item.key)}
                        className={`font-medium hover:underline ${bodyText}`}
                      >
                        {item.label}
                      </button>
                      <span className={`font-mono tabular-nums ${mutedText}`}>
                        {count.toLocaleString()} ({pct}%)
                      </span>
                    </div>
                    <div
                      className={`h-2.5 w-full overflow-hidden rounded-full ${
                        isLight ? 'bg-slate-900/10' : 'bg-white/10'
                      }`}
                    >
                      <div
                        className="liquid-flow-bar h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.max(pct, count > 0 ? 4 : 0)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Devices & Top Referrers */}
          <div className="flex flex-col gap-6 lg:col-span-5">
            <div className="liquid-glass-card rounded-3xl p-6">
              <h2 className={`font-display text-lg font-bold ${headingText}`}>Device Split</h2>
              <div className="mt-4 grid grid-cols-3 gap-3">
                {[
                  { label: 'Mobile', count: analytics?.deviceCounts.mobile || 0, icon: Smartphone },
                  { label: 'Desktop', count: analytics?.deviceCounts.desktop || 0, icon: Monitor },
                  { label: 'Tablet', count: analytics?.deviceCounts.tablet || 0, icon: Tablet },
                ].map((dev) => {
                  const Icon = dev.icon;
                  const pct = totalDevices > 0 ? Math.round((dev.count / totalDevices) * 100) : 0;
                  return (
                    <div key={dev.label} className="liquid-glass-pill rounded-2xl p-3.5 text-center">
                      <Icon className="mx-auto h-4 w-4 text-[#76b900]" />
                      <div className={`mt-2 font-mono text-lg font-bold tabular-nums ${headingText}`}>
                        {pct}%
                      </div>
                      <div className={`text-[11px] ${mutedText}`}>
                        {dev.label} ({dev.count})
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="liquid-glass-card flex-1 rounded-3xl p-6">
              <h2 className={`font-display text-lg font-bold ${headingText}`}>Traffic Sources</h2>
              <div className="mt-4 space-y-2.5">
                {analytics && analytics.topReferrers.length > 0 ? (
                  analytics.topReferrers.map((ref) => (
                    <div
                      key={ref.source}
                      className={`flex items-center justify-between border-b pb-2 text-xs last:border-b-0 last:pb-0 ${subtleDivider}`}
                    >
                      <span className={`font-medium ${bodyText}`}>{ref.source}</span>
                      <span className={`font-mono font-semibold tabular-nums ${accentText}`}>
                        {ref.count.toLocaleString()}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className={`text-xs ${mutedText}`}>
                    Traffic sources will appear automatically as visitors arrive.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Recent Website Visits Table */}
        <div className="liquid-glass-card mt-6 overflow-hidden rounded-3xl p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className={`font-display text-lg font-bold ${headingText}`}>
                Recent Website Visits
              </h2>
              <p className={`mt-0.5 text-xs ${mutedText}`}>
                Anonymous hashed visitor IDs — zero raw IPs stored.
              </p>
            </div>
            <span className={`font-mono text-[11px] ${mutedText}`}>
              Showing latest {analytics?.recentVisits.length || 0}
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left text-xs">
              <thead>
                <tr className={`border-b ${subtleDivider} ${mutedText}`}>
                  <th className="py-3 pr-4 font-medium">Page</th>
                  <th className="py-3 pr-4 font-medium">Visitor Tag</th>
                  <th className="py-3 pr-4 font-medium">Device</th>
                  <th className="py-3 pr-4 font-medium">Source</th>
                  <th className="py-3 text-right font-medium">Time</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isLight ? 'divide-slate-900/5' : 'divide-white/5'}`}>
                {analytics && analytics.recentVisits.length > 0 ? (
                  analytics.recentVisits.map((v) => (
                    <tr key={v.id} className={bodyText}>
                      <td className="py-3 pr-4 font-semibold capitalize">
                        <span className={headingText}>{v.page}</span>
                      </td>
                      <td className={`py-3 pr-4 font-mono text-[11px] ${accentText}`}>
                        #{v.visitorTag}
                      </td>
                      <td className="py-3 pr-4 capitalize">
                        <span className="inline-flex items-center gap-1.5">
                          {v.device === 'mobile' ? (
                            <Smartphone className="h-3.5 w-3.5 text-[#76b900]" />
                          ) : v.device === 'tablet' ? (
                            <Tablet className="h-3.5 w-3.5 text-cyan-400" />
                          ) : (
                            <Laptop className="h-3.5 w-3.5 text-emerald-400" />
                          )}
                          {v.device}
                        </span>
                      </td>
                      <td className={`py-3 pr-4 ${mutedText}`}>{v.referrer}</td>
                      <td className={`py-3 text-right font-mono tabular-nums ${mutedText}`}>
                        {formatRelativeTime(v.timestamp)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className={`py-8 text-center text-xs ${mutedText}`}>
                      No visits logged yet — open any page like Home, Models, or Download to record
                      the first live visit.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
};
