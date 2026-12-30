import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Copy,
  Crown,
  DollarSign,
  Download,
  ExternalLink,
  Gift,
  Megaphone,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Shuffle,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  TrendingUp,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  type AdminEventRow,
  type AdminFeedbackRow,
  adminToggleUserPlan,
  type AdminUserRow,
  type BroadcastLevel,
  type BroadcastRecord,
  createAdminBroadcast,
  createAdminGiftCode,
  deleteAdminBroadcast,
  deleteAdminGiftCode,
  fetchAdminAdsenseConfig,
  fetchAdminBroadcasts,
  fetchAdminDashboardData,
  fetchAdminGiftCodes,
  type GiftCodeAdminRow,
  OWNER_ADMIN_EMAIL,
  saveAdminAdsenseConfig,
  type ServerMetricsSnapshot,
  toggleAdminBroadcast,
  toggleAdminGiftCode,
} from '../lib/adminAnalytics';

type AdminTab = 'overview' | 'users' | 'codes' | 'broadcasts' | 'adsense' | 'activity' | 'feedback';

interface AdminDashboardModalProps {
  open: boolean;
  onClose: () => void;
  onShowToast: (msg: string) => void;
  onBroadcastsChanged?: () => void;
}

const EVENT_LABELS: Record<string, string> = {
  signup: 'New signup',
  login: 'Signed in',
  chat: 'Chat sent',
  search_chat: 'Live search chat',
  voice_chat: 'Voice turn',
  studio_prompt: 'AI prompt enhanced',
  studio_image: 'PNG poster exported',
  studio_video: 'WebM clip exported',
  plan_upgrade: 'Plan changed',
  gem_created: 'Custom Gem created',
};

function formatRelative(ms: number): string {
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function formatDuration(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  return `${hrs}h ${remM}m`;
}

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  open,
  onClose,
  onShowToast,
  onBroadcastsChanged,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [events, setEvents] = useState<AdminEventRow[]>([]);
  const [feedback, setFeedback] = useState<AdminFeedbackRow[]>([]);
  const [serverStats, setServerStats] = useState<ServerMetricsSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [planFilter, setPlanFilter] = useState<'all' | 'free' | 'pro'>('all');
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [broadcasts, setBroadcasts] = useState<BroadcastRecord[]>([]);
  const [giftCodes, setGiftCodes] = useState<GiftCodeAdminRow[]>([]);
  const [newCode, setNewCode] = useState('');
  const [newCodeMaxUses, setNewCodeMaxUses] = useState('10');
  const [newCodeNote, setNewCodeNote] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);
  const [bcTitle, setBcTitle] = useState('');
  const [bcMessage, setBcMessage] = useState('');
  const [bcLevel, setBcLevel] = useState<BroadcastLevel>('update');
  const [bcBusy, setBcBusy] = useState(false);
  const [confirmDeleteBc, setConfirmDeleteBc] = useState<string | null>(null);
  const [adsEnabled, setAdsEnabled] = useState(false);
  const [adsClientId, setAdsClientId] = useState('');
  const [adsBannerSlot, setAdsBannerSlot] = useState('');
  const [adsSidebarSlot, setAdsSidebarSlot] = useState('');
  const [adsBusy, setAdsBusy] = useState(false);
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, notices, adsCfg, codes] = await Promise.all([
        fetchAdminDashboardData(),
        fetchAdminBroadcasts().catch(() => [] as BroadcastRecord[]),
        fetchAdminAdsenseConfig().catch(() => null),
        fetchAdminGiftCodes().catch(() => [] as GiftCodeAdminRow[]),
      ]);
      setUsers(data.users);
      setEvents(data.events);
      setFeedback(data.feedback);
      setBroadcasts(notices);
      setGiftCodes(codes);
      if (adsCfg) {
        setAdsEnabled(adsCfg.enabled);
        setAdsClientId(adsCfg.clientId);
        setAdsBannerSlot(adsCfg.bannerSlot);
        setAdsSidebarSlot(adsCfg.sidebarSlot);
      }

      const token = await auth.currentUser?.getIdToken().catch(() => null);
      if (token) {
        const resp = await fetch('/api/admin/metrics', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (resp.ok) {
          setServerStats((await resp.json()) as ServerMetricsSnapshot);
        }
      }
    } catch (err) {
      let msg = 'Could not load owner analytics right now.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          msg = parsed?.error || msg;
        } catch {
          msg = err.message || msg;
        }
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void loadAll();
  }, [open, loadAll]);

  const metrics = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();

    const totalUsers = users.length;
    const newToday = users.filter((u) => u.firstSeenAt >= todayMs).length;
    const activeToday = users.filter((u) => u.lastLoginAt >= todayMs).length;
    const proUsers = users.filter((u) => u.plan === 'pro').length;
    const totalLogins = users.reduce((s, u) => s + u.loginCount, 0);
    const totalMessages = users.reduce((s, u) => s + u.messageCount, 0);
    const totalStudio = users.reduce((s, u) => s + u.studioCount, 0);

    const upCount = feedback.filter((f) => f.rating === 'up').length;
    const downCount = feedback.filter((f) => f.rating === 'down').length;
    const ratingTotal = upCount + downCount;
    const satisfactionPct = ratingTotal > 0 ? Math.round((upCount / ratingTotal) * 100) : null;

    // 7-day activity buckets
    const days: Array<{ key: string; label: string; count: number; signups: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-IN', { weekday: 'short' });
      days.push({ key, label, count: 0, signups: 0 });
    }
    const dayMap = new Map(days.map((d) => [d.key, d]));
    events.forEach((ev) => {
      const key = new Date(ev.createdAt).toISOString().slice(0, 10);
      const bucket = dayMap.get(key);
      if (bucket) {
        bucket.count += 1;
        if (ev.eventType === 'signup') bucket.signups += 1;
      }
    });

    // Breakdown by device & language
    const devices = { mobile: 0, desktop: 0, tablet: 0 };
    const languages: Record<string, number> = {};
    users.forEach((u) => {
      devices[u.device] = (devices[u.device] || 0) + 1;
      languages[u.language] = (languages[u.language] || 0) + 1;
    });

    // Feedback by model tier
    const tierStats: Record<string, { up: number; down: number }> = {
      flash: { up: 0, down: 0 },
      lite: { up: 0, down: 0 },
      thinking: { up: 0, down: 0 },
    };
    feedback.forEach((f) => {
      if (!tierStats[f.modelTier]) tierStats[f.modelTier] = { up: 0, down: 0 };
      tierStats[f.modelTier][f.rating] += 1;
    });

    // Top Gems
    const gemCounts: Record<string, number> = {};
    events.forEach((ev) => {
      if (ev.eventType === 'chat' || ev.eventType === 'search_chat' || ev.eventType === 'voice_chat') {
        gemCounts[ev.gemId] = (gemCounts[ev.gemId] || 0) + 1;
      }
    });
    const topGems = Object.entries(gemCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return {
      totalUsers,
      newToday,
      activeToday,
      proUsers,
      totalLogins,
      totalMessages,
      totalStudio,
      upCount,
      downCount,
      satisfactionPct,
      days,
      devices,
      languages,
      tierStats,
      topGems,
    };
  }, [users, events, feedback]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (planFilter !== 'all' && u.plan !== planFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.device.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, planFilter]);

  const userLookup = useMemo(() => {
    const map = new Map<string, AdminUserRow>();
    users.forEach((u) => map.set(u.uid, u));
    return map;
  }, [users]);

  const handleToggleUserPlan = async (target: AdminUserRow, nextPlan: 'free' | 'pro') => {
    if (target.email.toLowerCase() === OWNER_ADMIN_EMAIL) return;
    setUpdatingUid(target.uid);
    try {
      await adminToggleUserPlan(target.uid, nextPlan);
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, plan: nextPlan } : u))
      );
      onShowToast(`${target.displayName} moved to ${nextPlan.toUpperCase()}`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not update user plan');
    } finally {
      setUpdatingUid(null);
    }
  };

  const generateRandomCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 6; i += 1) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    setNewCode(`CHANAKYA-${suffix}`);
  };

  const handleCreateGiftCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newCode.trim().toUpperCase();
    if (!cleaned) {
      onShowToast('Enter a code or click Random');
      return;
    }
    const parsedMax = Number(newCodeMaxUses.trim() === '' ? '0' : newCodeMaxUses);
    if (!Number.isFinite(parsedMax) || parsedMax < 0) {
      onShowToast('Max uses must be 0 (unlimited) or a positive number');
      return;
    }
    setCodeBusy(true);
    try {
      const updated = await createAdminGiftCode(cleaned, Math.floor(parsedMax), newCodeNote);
      setGiftCodes(updated);
      setNewCode('');
      setNewCodeNote('');
      setNewCodeMaxUses('10');
      onShowToast(`Gift code ${cleaned} created!`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not create gift code');
    } finally {
      setCodeBusy(false);
    }
  };

  const handleToggleGiftCode = async (row: GiftCodeAdminRow) => {
    setCodeBusy(true);
    try {
      const updated = await toggleAdminGiftCode(row.code, !row.active);
      setGiftCodes(updated);
      onShowToast(row.active ? `${row.code} paused` : `${row.code} resumed`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not update gift code');
    } finally {
      setCodeBusy(false);
    }
  };

  const handleDeleteGiftCode = async (code: string) => {
    setCodeBusy(true);
    try {
      const updated = await deleteAdminGiftCode(code);
      setGiftCodes(updated);
      setConfirmDeleteCode(null);
      onShowToast(`${code} deleted`);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not delete gift code');
    } finally {
      setCodeBusy(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onShowToast(`Copied ${code}`);
    } catch {
      onShowToast('Could not copy code');
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bcTitle.trim() || !bcMessage.trim()) {
      onShowToast('Enter both title and message');
      return;
    }
    setBcBusy(true);
    try {
      const updated = await createAdminBroadcast(bcTitle, bcMessage, bcLevel);
      setBroadcasts(updated);
      setBcTitle('');
      setBcMessage('');
      onBroadcastsChanged?.();
      onShowToast('Broadcast notification sent to all users!');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not send notification');
    } finally {
      setBcBusy(false);
    }
  };

  const handleToggleBroadcast = async (row: BroadcastRecord) => {
    setBcBusy(true);
    try {
      const updated = await toggleAdminBroadcast(row.id, !row.active);
      setBroadcasts(updated);
      onBroadcastsChanged?.();
      onShowToast(row.active ? 'Notification paused' : 'Notification resumed');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not update notification');
    } finally {
      setBcBusy(false);
    }
  };

  const handleDeleteBroadcast = async (id: string) => {
    setBcBusy(true);
    try {
      const updated = await deleteAdminBroadcast(id);
      setBroadcasts(updated);
      setConfirmDeleteBc(null);
      onBroadcastsChanged?.();
      onShowToast('Notification deleted');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not delete notification');
    } finally {
      setBcBusy(false);
    }
  };

  const handleSaveAdsense = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanClient = adsClientId.trim();
    const cleanBanner = adsBannerSlot.trim();
    const cleanSidebar = adsSidebarSlot.trim();
    if (cleanClient && !/^ca-pub-\d{10,20}$/.test(cleanClient)) {
      onShowToast('Publisher ID format: ca-pub- followed by 10–20 digits');
      return;
    }
    if (cleanBanner && !/^\d{6,20}$/.test(cleanBanner)) {
      onShowToast('Banner Slot ID should contain digits only');
      return;
    }
    if (cleanSidebar && !/^\d{6,20}$/.test(cleanSidebar)) {
      onShowToast('Sidebar Slot ID should contain digits only');
      return;
    }
    if (adsEnabled && !cleanClient) {
      onShowToast('Enter your Google AdSense Publisher ID first');
      return;
    }
    setAdsBusy(true);
    try {
      const saved = await saveAdminAdsenseConfig({
        enabled: adsEnabled,
        clientId: cleanClient,
        bannerSlot: cleanBanner,
        sidebarSlot: cleanSidebar,
      });
      setAdsEnabled(saved.enabled);
      setAdsClientId(saved.clientId);
      setAdsBannerSlot(saved.bannerSlot);
      setAdsSidebarSlot(saved.sidebarSlot);
      window.dispatchEvent(new Event('chanakya:adsense-updated'));
      onShowToast(saved.enabled ? 'Google AdSense saved & enabled!' : 'AdSense settings saved');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Could not save AdSense settings');
    } finally {
      setAdsBusy(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Name',
      'Email',
      'Plan',
      'Logins',
      'Chats',
      'Studio Creations',
      'Device',
      'Language',
      'First Seen',
      'Last Active',
    ];
    const rows = users.map((u) => [
      `"${u.displayName.replace(/"/g, '""')}"`,
      `"${u.email.replace(/"/g, '""')}"`,
      u.plan,
      u.loginCount,
      u.messageCount,
      u.studioCount,
      u.device,
      u.language,
      new Date(u.firstSeenAt).toISOString(),
      new Date(u.lastLoginAt).toISOString(),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ovysha-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('Users CSV downloaded');
  };

  if (!open) return null;

  const width = 760;
  const height = 210;
  const padX = 28;
  const padY = 22;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const maxDayCount = Math.max(4, ...metrics.days.map((d) => d.count));

  const chartPoints = metrics.days.map((d, idx) => {
    const x = metrics.days.length > 1 ? padX + (idx / (metrics.days.length - 1)) * innerW : width / 2;
    const y = height - padY - (d.count / maxDayCount) * innerH;
    return { ...d, x, y };
  });

  const buildSmoothPath = (pts: Array<{ x: number; y: number }>) => {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let path = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = (p0.x + p1.x) / 2;
      path += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
    }
    return path;
  };

  const chartLinePath = buildSmoothPath(chartPoints);
  const chartAreaPath =
    chartPoints.length > 0
      ? `${chartLinePath} L ${chartPoints[chartPoints.length - 1].x} ${height - padY} L ${chartPoints[0].x} ${height - padY} Z`
      : '';

  const activeDayPoint =
    hoveredDayIdx !== null && chartPoints[hoveredDayIdx]
      ? chartPoints[hoveredDayIdx]
      : chartPoints[chartPoints.length - 1] || null;

  const TAB_META: Record<AdminTab, { title: string; desc: string }> = {
    overview: {
      title: 'Owner Intelligence Overview',
      desc: 'Live signed-in users, 7-day liquid usage flow, server latency, and assistant satisfaction.',
    },
    users: {
      title: 'Users & Plan Access',
      desc: 'Search signed-in accounts, inspect activity counts, and grant or revoke EVARADO Pro.',
    },
    codes: {
      title: 'Gift & Promo Codes',
      desc: 'Create redeemable Pro codes with custom usage limits and live redemption tracking.',
    },
    broadcasts: {
      title: 'Live Broadcasts & Updates',
      desc: 'Publish real-time banners and bell inbox updates for all guests and signed-in users.',
    },
    adsense: {
      title: 'Google AdSense Console',
      desc: 'Configure monetization slots for Free & guest visitors while keeping Pro users ad-free.',
    },
    activity: {
      title: 'Real-Time Activity Feed',
      desc: 'Stream of sign-ins, chats, live web searches, voice turns, and studio creations.',
    },
    feedback: {
      title: 'AI Quality & Ratings',
      desc: 'Mode-by-mode satisfaction scores from user thumbs up and thumbs down feedback.',
    },
  };

  const totalDevices =
    metrics.devices.mobile + metrics.devices.desktop + metrics.devices.tablet;
  const maxGemCount = Math.max(1, ...metrics.topGems.map(([, c]) => c));
  const maxLangCount = Math.max(1, ...Object.values(metrics.languages));

  return (
    <div
      className="chanakya-admin-glass fixed inset-0 z-50 flex overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="EVARADO Owner Admin Panel"
    >
      {/* Ambient Liquid Flow Mesh Backdrop */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="liquid-blob-a absolute -top-28 -left-24 h-[440px] w-[440px] rounded-full bg-[#76b900]/22 blur-[110px] dark:bg-[#76b900]/18" />
        <div className="liquid-blob-b absolute top-1/4 -right-28 h-[500px] w-[500px] rounded-full bg-cyan-400/24 blur-[125px] dark:bg-cyan-500/16" />
        <div className="liquid-blob-c absolute -bottom-28 left-1/3 h-[460px] w-[460px] rounded-full bg-emerald-400/20 blur-[125px] dark:bg-teal-500/14" />
      </div>

      {/* Left Frosted Glass Navigation Rail */}
      <aside className="relative z-10 hidden w-[252px] shrink-0 flex-col border-r border-slate-900/10 bg-white/55 p-4 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0a0e12]/60 md:flex">
        <div className="liquid-glass-card mb-6 overflow-hidden rounded-2xl p-3">
          <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
          <div className="relative flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#76b900] text-[#060708] shadow-lg shadow-[#76b900]/25">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold leading-tight text-slate-900 dark:text-white">
                EVARADO Admin
              </div>
              <div className="truncate text-[11px] font-medium text-[#4d8400] dark:text-[#96e31a]">
                Liquid Glass Console
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5">
          {[
            { id: 'overview' as AdminTab, label: 'Overview', icon: BarChart3 },
            { id: 'users' as AdminTab, label: `Users (${users.length})`, icon: Users },
            { id: 'codes' as AdminTab, label: `Gift Codes (${giftCodes.length})`, icon: Gift },
            { id: 'broadcasts' as AdminTab, label: `Updates (${broadcasts.length})`, icon: Megaphone },
            { id: 'adsense' as AdminTab, label: 'AdSense', icon: DollarSign },
            { id: 'activity' as AdminTab, label: 'Activity Feed', icon: Activity },
            { id: 'feedback' as AdminTab, label: 'AI Quality', icon: ThumbsUp },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex min-h-[42px] w-full items-center gap-3 rounded-xl border px-3 text-left text-sm font-medium whitespace-nowrap transition-all ${
                  active
                    ? 'border-[#76b900]/45 bg-[#76b900]/16 font-semibold text-[#3f6b00] shadow-sm shadow-[#76b900]/10 dark:border-[#76b900]/45 dark:bg-[#76b900]/16 dark:text-[#c6f36b]'
                    : 'border-transparent text-slate-600 hover:bg-slate-900/[0.05] hover:text-slate-900 dark:text-[#cbd5e1] dark:hover:bg-white/[0.07] dark:hover:text-white'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-[#5a9400] dark:text-[#76b900]' : ''
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={handleExportCsv}
          className="liquid-glass-pill flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold text-slate-900 transition-opacity hover:opacity-90 dark:text-white"
        >
          <Download className="h-4 w-4 text-[#5a9400] dark:text-[#76b900]" />
          <span>Export Users CSV</span>
        </button>
      </aside>

      {/* Main Content */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Frosted Top Bar */}
        <header className="pt-safe flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-900/10 bg-white/55 px-4 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0a0e12]/58 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#76b900] shadow-[0_0_8px_#76b900]" />
            <h1 className="font-display truncate text-base font-bold whitespace-nowrap text-slate-900 dark:text-white">
              EVARADO Owner Analytics
            </h1>
            <span className="hidden text-xs font-medium text-slate-500 dark:text-[#9ca3af] sm:inline">
              / {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              className="liquid-glass-pill inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap text-slate-900 transition-opacity hover:opacity-90 disabled:opacity-60 dark:text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin panel"
              className="liquid-glass-pill flex h-9 w-9 items-center justify-center rounded-xl text-slate-700 transition-colors hover:text-slate-900 dark:text-[#d4d4d8] dark:hover:text-white"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </header>

        {/* Frosted Mobile Tab Bar */}
        <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-slate-900/10 bg-white/45 px-3 py-2 backdrop-blur-xl dark:border-white/10 dark:bg-[#0a0e12]/50 md:hidden">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'users', label: `Users (${users.length})` },
              { id: 'codes', label: `Codes (${giftCodes.length})` },
              { id: 'broadcasts', label: `Updates (${broadcasts.length})` },
              { id: 'adsense', label: 'AdSense' },
              { id: 'activity', label: 'Activity' },
              { id: 'feedback', label: 'AI Quality' },
            ] as Array<{ id: AdminTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[34px] shrink-0 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                tab === item.id
                  ? 'border-[#76b900]/50 bg-[#76b900]/20 text-[#3f6b00] dark:text-[#c6f36b]'
                  : 'border-transparent text-slate-600 dark:text-[#a1a1aa]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Viewport */}
        <main className="custom-scrollbar flex-1 overflow-y-auto p-4 sm:p-6">
          {/* Compact Liquid Glass Hero Banner */}
          <div className="mx-auto mb-5 max-w-6xl">
            <div className="liquid-glass-card overflow-hidden rounded-3xl p-5 sm:p-6">
              <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
              <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#4d8400] dark:text-[#96e31a]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#76b900]" />
                    <span>Live Chatbot Analytics · Owner Only</span>
                  </div>
                  <h2 className="mt-1.5 font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                    {TAB_META[tab].title}
                  </h2>
                  <p className="mt-1 max-w-2xl text-xs text-slate-600 dark:text-[#9ca3af] sm:text-[13px]">
                    {TAB_META[tab].desc}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#76b900] px-4 text-xs font-bold text-[#060708] transition-colors hover:bg-[#8ad300]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {error && (
            <div className="mx-auto mb-5 max-w-6xl rounded-2xl border border-red-500/35 bg-red-500/12 px-4 py-3 text-sm font-medium text-red-700 backdrop-blur-xl dark:text-red-300">
              {error}
            </div>
          )}

          {loading && users.length === 0 ? (
            <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="liquid-glass-card h-28 animate-pulse rounded-3xl"
                />
              ))}
            </div>
          ) : tab === 'overview' ? (
            <div className="mx-auto max-w-6xl space-y-5">
              {/* Primary Liquid Glass KPI Strip */}
              <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
                {[
                  {
                    label: 'Total signed-in users',
                    value: metrics.totalUsers,
                    sub: `${metrics.activeToday} active today`,
                    icon: Users,
                    accent: 'from-[#76b900]/30 to-emerald-500/10',
                  },
                  {
                    label: 'New users today',
                    value: metrics.newToday,
                    sub: `${metrics.proUsers} Pro accounts`,
                    icon: Crown,
                    accent: 'from-cyan-500/30 to-sky-500/10',
                  },
                  {
                    label: 'Total logins',
                    value: metrics.totalLogins,
                    sub: 'Across all devices',
                    icon: Activity,
                    accent: 'from-emerald-500/30 to-teal-500/10',
                  },
                  {
                    label: 'AI chats & creations',
                    value: metrics.totalMessages + metrics.totalStudio,
                    sub: `${metrics.totalMessages} chats · ${metrics.totalStudio} studio`,
                    icon: Zap,
                    accent: 'from-teal-400/30 to-[#76b900]/10',
                  },
                ].map((kpi) => {
                  const Icon = kpi.icon;
                  return (
                    <div
                      key={kpi.label}
                      className="liquid-glass-card overflow-hidden rounded-3xl p-4 sm:p-5"
                    >
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute -top-8 -right-8 h-24 w-24 rounded-full bg-gradient-to-br blur-2xl ${kpi.accent}`}
                      />
                      <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                      <div className="relative">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11.5px] font-medium text-slate-600 dark:text-[#9ca3af]">
                            {kpi.label}
                          </span>
                          <span className="liquid-glass-pill flex h-8 w-8 shrink-0 items-center justify-center rounded-xl">
                            <Icon className="h-4 w-4 text-[#4d8400] dark:text-[#96e31a]" />
                          </span>
                        </div>
                        <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white sm:text-3xl">
                          {kpi.value.toLocaleString()}
                        </div>
                        <div className="mt-1 text-[11px] font-medium text-[#4d8400] dark:text-[#96e31a]">
                          {kpi.sub}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 7-Day Liquid Flow Area Chart + Live Server & Satisfaction Split */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="liquid-glass-card overflow-hidden rounded-3xl p-5 sm:p-6 lg:col-span-2">
                  <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                  <div className="relative">
                    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4d8400] dark:text-[#96e31a]">
                          <TrendingUp className="h-3.5 w-3.5" />
                          <span>Liquid Usage Flow</span>
                        </div>
                        <h3 className="mt-0.5 font-display text-base font-bold text-slate-900 dark:text-white">
                          7-Day Usage Activity
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-[#9ca3af]">
                          Real sign-ins, chats, voice turns &amp; studio exports
                        </p>
                      </div>

                      {activeDayPoint && (
                        <div className="liquid-glass-pill rounded-xl px-3.5 py-2 text-right">
                          <div className="text-[10.5px] font-medium text-slate-500 dark:text-[#9ca3af]">
                            {activeDayPoint.label} ({activeDayPoint.key.slice(5)})
                          </div>
                          <div className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                            {activeDayPoint.count} events ·{' '}
                            <span className="text-[#4d8400] dark:text-[#96e31a]">
                              {activeDayPoint.signups} signups
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="relative w-full overflow-x-auto">
                      <svg
                        viewBox={`0 0 ${width} ${height}`}
                        className="h-[210px] w-full min-w-[440px]"
                        onMouseLeave={() => setHoveredDayIdx(null)}
                      >
                        <defs>
                          <linearGradient id="chatLiquidFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#76b900" stopOpacity="0.45" />
                            <stop offset="55%" stopColor="#14b8a6" stopOpacity="0.16" />
                            <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.02" />
                          </linearGradient>
                          <linearGradient id="chatLiquidStroke" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" stopColor="#76b900" />
                            <stop offset="50%" stopColor="#14b8a6" />
                            <stop offset="100%" stopColor="#38bdf8" />
                          </linearGradient>
                        </defs>

                        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                          const y = height - padY - t * innerH;
                          return (
                            <line
                              key={t}
                              x1={padX}
                              y1={y}
                              x2={width - padX}
                              y2={y}
                              stroke="currentColor"
                              strokeOpacity="0.09"
                              strokeDasharray="4 4"
                            />
                          );
                        })}

                        {chartAreaPath && <path d={chartAreaPath} fill="url(#chatLiquidFill)" />}
                        {chartLinePath && (
                          <path
                            d={chartLinePath}
                            fill="none"
                            stroke="url(#chatLiquidStroke)"
                            strokeWidth="3"
                            strokeLinecap="round"
                          />
                        )}

                        {chartPoints.map((pt, idx) => {
                          const isHovered = hoveredDayIdx === idx;
                          return (
                            <g
                              key={pt.key}
                              onMouseEnter={() => setHoveredDayIdx(idx)}
                              className="cursor-pointer"
                            >
                              <rect
                                x={pt.x - 32}
                                y={0}
                                width={64}
                                height={height}
                                fill="transparent"
                              />
                              {isHovered && (
                                <line
                                  x1={pt.x}
                                  y1={padY}
                                  x2={pt.x}
                                  y2={height - padY}
                                  stroke="#76b900"
                                  strokeOpacity="0.4"
                                  strokeDasharray="3 3"
                                />
                              )}
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={isHovered ? 6 : 3.5}
                                fill="#76b900"
                                stroke="#ffffff"
                                strokeWidth={isHovered ? 2.5 : 1.5}
                              />
                              <text
                                x={pt.x}
                                y={height - 4}
                                textAnchor="middle"
                                fontSize="11"
                                fill="currentColor"
                                opacity={isHovered ? '1' : '0.62'}
                              >
                                {pt.label}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  </div>
                </div>

                {/* Live Server Runtime Stats + Satisfaction Glass Cards */}
                <div className="space-y-4">
                  <div className="liquid-glass-card overflow-hidden rounded-3xl p-5">
                    <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                    <div className="relative">
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Live Server Metrics
                      </h3>
                      <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-[#9ca3af]">
                        Since latest server restart
                      </p>
                      <dl className="mt-3.5 space-y-2.5 text-xs">
                        {[
                          ['Uptime', serverStats ? formatDuration(serverStats.uptimeSec) : '—'],
                          ['Chat requests', serverStats ? serverStats.totalChats : '—'],
                          ['Prompt enhancements', serverStats ? serverStats.totalEnhancedPrompts : '—'],
                          [
                            'Avg first token',
                            serverStats && serverStats.avgFirstTokenMs > 0
                              ? `${serverStats.avgFirstTokenMs} ms`
                              : '—',
                          ],
                          ['API errors', serverStats ? serverStats.totalErrors : '—'],
                        ].map(([k, v]) => (
                          <div
                            key={String(k)}
                            className="flex items-center justify-between border-b border-slate-900/6 pb-1.5 last:border-b-0 last:pb-0 dark:border-white/[0.06]"
                          >
                            <dt className="text-slate-600 dark:text-[#9ca3af]">{k}</dt>
                            <dd className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                              {v}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  </div>

                  <div className="liquid-glass-card overflow-hidden rounded-3xl p-5">
                    <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                    <div className="relative">
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        AI Satisfaction
                      </h3>
                      <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                        {metrics.satisfactionPct !== null ? `${metrics.satisfactionPct}%` : 'No votes yet'}
                      </div>
                      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                        <div
                          className="liquid-flow-bar h-full rounded-full transition-all duration-500"
                          style={{ width: `${metrics.satisfactionPct ?? 0}%` }}
                        />
                      </div>
                      <p className="mt-2 text-xs text-slate-600 dark:text-[#9ca3af]">
                        {metrics.upCount} helpful · {metrics.downCount} needs work
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Device, Language & Top Gems Liquid Glass Row */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="liquid-glass-card overflow-hidden rounded-3xl p-5">
                  <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                  <div className="relative">
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Devices
                    </h3>
                    <div className="mt-3.5 space-y-3 text-xs">
                      {(['mobile', 'desktop', 'tablet'] as const).map((k) => {
                        const val = metrics.devices[k];
                        const pct = totalDevices > 0 ? Math.round((val / totalDevices) * 100) : 0;
                        return (
                          <div key={k}>
                            <div className="mb-1 flex items-center justify-between">
                              <span className="capitalize text-slate-600 dark:text-[#9ca3af]">{k}</span>
                              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                                {val} ({pct}%)
                              </span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                              <div
                                className="liquid-flow-bar h-full rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="liquid-glass-card overflow-hidden rounded-3xl p-5">
                  <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                  <div className="relative">
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Languages
                    </h3>
                    <div className="mt-3.5 space-y-3 text-xs">
                      {Object.keys(metrics.languages).length === 0 ? (
                        <p className="text-slate-500 dark:text-[#9ca3af]">No user data yet.</p>
                      ) : (
                        Object.entries(metrics.languages).map(([lang, count]) => {
                          const pct = Math.round((count / maxLangCount) * 100);
                          return (
                            <div key={lang}>
                              <div className="mb-1 flex items-center justify-between">
                                <span className="capitalize text-slate-600 dark:text-[#9ca3af]">
                                  {lang}
                                </span>
                                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                                  {count}
                                </span>
                              </div>
                              <div className="h-1.5 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                                <div
                                  className="h-full rounded-full bg-[#76b900]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>

                <div className="liquid-glass-card overflow-hidden rounded-3xl p-5">
                  <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                  <div className="relative">
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Most Used Assistants
                    </h3>
                    <div className="mt-3.5 space-y-3 text-xs">
                      {metrics.topGems.length === 0 ? (
                        <p className="text-slate-500 dark:text-[#9ca3af]">
                          No chat events recorded yet.
                        </p>
                      ) : (
                        metrics.topGems.map(([gemId, count]) => {
                          const pct = Math.round((count / maxGemCount) * 100);
                          return (
                            <div key={gemId}>
                              <div className="mb-1 flex items-center justify-between gap-2">
                                <span className="truncate capitalize text-slate-600 dark:text-[#9ca3af]">
                                  {gemId}
                                </span>
                                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                                  {count}
                                </span>
                              </div>
                              <div className="h-1.5 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                                <div
                                  className="liquid-flow-bar h-full rounded-full"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : tab === 'users' ? (
            <div className="mx-auto max-w-6xl space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative max-w-sm flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-[#9ca3af]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by name, email, or device"
                    className="liquid-glass-pill min-h-[42px] w-full rounded-xl pl-10 pr-3.5 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-[#76b900]/60 dark:text-white dark:placeholder-[#9ca3af]"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <div className="liquid-glass-pill inline-flex rounded-xl p-1">
                    {(['all', 'free', 'pro'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setPlanFilter(f)}
                        className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors ${
                          planFilter === f
                            ? 'bg-[#76b900] text-[#060708]'
                            : 'text-slate-600 hover:text-slate-900 dark:text-[#9ca3af] dark:hover:text-white'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="liquid-glass-pill inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-slate-900 dark:text-white md:hidden"
                  >
                    <Download className="h-3.5 w-3.5 text-[#5a9400] dark:text-[#76b900]" />
                    <span>CSV</span>
                  </button>
                </div>
              </div>

              <div className="liquid-glass-card overflow-hidden rounded-3xl">
                <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                <div className="relative overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-900/10 text-slate-500 dark:border-white/10 dark:text-[#9ca3af]">
                        <th className="px-4 py-3.5 font-semibold">User</th>
                        <th className="px-4 py-3.5 font-semibold">Plan</th>
                        <th className="px-4 py-3.5 text-right font-semibold">Logins</th>
                        <th className="px-4 py-3.5 text-right font-semibold">Chats</th>
                        <th className="px-4 py-3.5 text-right font-semibold">Studio</th>
                        <th className="px-4 py-3.5 font-semibold">Device</th>
                        <th className="px-4 py-3.5 font-semibold">Joined</th>
                        <th className="px-4 py-3.5 font-semibold">Last Active</th>
                        <th className="px-4 py-3.5 text-right font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.length === 0 ? (
                        <tr>
                          <td
                            colSpan={9}
                            className="px-4 py-12 text-center text-sm text-slate-500 dark:text-[#9ca3af]"
                          >
                            No matching users yet. Once people sign in with Google, they will appear here.
                          </td>
                        </tr>
                      ) : (
                        filteredUsers.map((u) => (
                          <tr
                            key={u.uid}
                            className="border-b border-slate-900/6 transition-colors last:border-b-0 hover:bg-slate-900/[0.03] dark:border-white/[0.06] dark:hover:bg-white/[0.04]"
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                {u.photoURL ? (
                                  <img
                                    src={u.photoURL}
                                    alt={u.displayName}
                                    referrerPolicy="no-referrer"
                                    className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-white/20"
                                  />
                                ) : (
                                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#76b900]/20 text-xs font-bold text-[#4d8400] dark:text-[#96e31a]">
                                    {(u.displayName || u.email || 'U').slice(0, 1).toUpperCase()}
                                  </span>
                                )}
                                <div className="min-w-0">
                                  <div className="truncate font-semibold text-slate-900 dark:text-white">
                                    {u.displayName}
                                  </div>
                                  <div className="truncate text-[11px] text-slate-500 dark:text-[#9ca3af]">
                                    {u.email}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 font-medium capitalize">
                              {u.plan === 'pro' ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-[#fdd663]">
                                  <Crown className="h-3.5 w-3.5" />
                                  Pro
                                </span>
                              ) : (
                                <span className="text-slate-500 dark:text-[#9ca3af]">Free</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-slate-900 dark:text-white">
                              {u.loginCount}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-slate-900 dark:text-white">
                              {u.messageCount}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-slate-900 dark:text-white">
                              {u.studioCount}
                            </td>
                            <td className="px-4 py-3 capitalize text-slate-600 dark:text-[#9ca3af]">
                              {u.device} · {u.language}
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums text-slate-500 dark:text-[#9ca3af]">
                              {new Date(u.firstSeenAt).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                              })}
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums text-slate-500 dark:text-[#9ca3af]">
                              {formatRelative(u.lastLoginAt)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {u.email.toLowerCase() === OWNER_ADMIN_EMAIL ? (
                                <span className="text-[11px] font-bold text-[#4d8400] dark:text-[#96e31a]">
                                  Owner · All Models
                                </span>
                              ) : u.plan === 'pro' ? (
                                <button
                                  type="button"
                                  disabled={updatingUid === u.uid}
                                  onClick={() => void handleToggleUserPlan(u, 'free')}
                                  className="liquid-glass-pill rounded-lg px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap text-slate-800 disabled:opacity-50 dark:text-white"
                                >
                                  {updatingUid === u.uid ? 'Saving...' : 'Set Free'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={updatingUid === u.uid}
                                  onClick={() => void handleToggleUserPlan(u, 'pro')}
                                  className="rounded-lg bg-[#76b900] px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap text-[#060708] hover:bg-[#8ad300] disabled:opacity-50"
                                >
                                  {updatingUid === u.uid ? 'Saving...' : 'Grant Pro'}
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : tab === 'codes' ? (
            <div className="mx-auto max-w-4xl space-y-5">
              {/* Create Gift / Promo Code Glass Card */}
              <form
                onSubmit={(e) => void handleCreateGiftCode(e)}
                className="liquid-glass-card overflow-hidden rounded-3xl p-5 sm:p-6"
              >
                <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                <div className="relative">
                  <div className="mb-2 flex items-center gap-2">
                    <Gift className="h-4.5 w-4.5 text-[#5a9400] dark:text-[#76b900]" />
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Create Gift / Promo Code
                    </h3>
                  </div>
                  <p className="mb-4 text-xs text-slate-600 dark:text-[#9ca3af]">
                    Create a redeemable code that unlocks EVARADO Pro for users inside the Upgrade
                    popup. Set Max Uses to <span className="font-mono font-semibold">0</span> for unlimited redemptions.
                  </p>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                    <div className="flex gap-2 sm:col-span-5">
                      <input
                        type="text"
                        value={newCode}
                        onChange={(e) => setNewCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                        placeholder="e.g. CHANAKYA50"
                        maxLength={32}
                        disabled={codeBusy}
                        aria-label="Gift code"
                        className="min-h-[42px] flex-1 rounded-xl border border-slate-900/12 bg-white/75 px-3.5 font-mono text-xs uppercase text-slate-900 outline-none focus:border-[#76b900] dark:border-white/15 dark:bg-black/45 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={generateRandomCode}
                        disabled={codeBusy}
                        title="Generate random code"
                        className="liquid-glass-pill inline-flex min-h-[42px] shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-semibold text-slate-900 disabled:opacity-50 dark:text-white"
                      >
                        <Shuffle className="h-3.5 w-3.5 text-[#5a9400] dark:text-[#76b900]" />
                        <span>Random</span>
                      </button>
                    </div>

                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={newCodeMaxUses}
                      onChange={(e) => setNewCodeMaxUses(e.target.value)}
                      placeholder="Max uses (0 = ∞)"
                      disabled={codeBusy}
                      aria-label="Maximum uses"
                      className="min-h-[42px] rounded-xl border border-slate-900/12 bg-white/75 px-3.5 font-mono text-xs text-slate-900 outline-none focus:border-[#76b900] sm:col-span-3 dark:border-white/15 dark:bg-black/45 dark:text-white"
                    />

                    <input
                      type="text"
                      value={newCodeNote}
                      onChange={(e) => setNewCodeNote(e.target.value)}
                      placeholder="Note (optional, e.g. VIP friends)"
                      maxLength={80}
                      disabled={codeBusy}
                      aria-label="Gift code note"
                      className="min-h-[42px] rounded-xl border border-slate-900/12 bg-white/75 px-3.5 text-xs text-slate-900 outline-none focus:border-[#76b900] sm:col-span-4 dark:border-white/15 dark:bg-black/45 dark:text-white"
                    />
                  </div>

                  <div className="mt-4 flex items-center justify-end">
                    <button
                      type="submit"
                      disabled={codeBusy || !newCode.trim()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#76b900] px-4 text-xs font-bold text-[#060708] hover:bg-[#8ad300] disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{codeBusy ? 'Creating...' : 'Create Gift Code'}</span>
                    </button>
                  </div>
                </div>
              </form>

              {/* Existing Gift Codes Glass List */}
              <div className="liquid-glass-card overflow-hidden rounded-3xl">
                <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                <div className="relative">
                  {giftCodes.length === 0 ? (
                    <p className="px-6 py-12 text-center text-sm text-slate-500 dark:text-[#9ca3af]">
                      No gift codes yet. Create one above to share Pro access with friends or promo campaigns.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-900/8 dark:divide-white/[0.07]">
                      {giftCodes.map((row) => {
                        const isConfirming = confirmDeleteCode === row.code;
                        const exhausted = row.maxUses > 0 && row.usedCount >= row.maxUses;
                        return (
                          <li
                            key={row.code}
                            className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-slate-900/[0.025] sm:flex-row sm:items-center sm:justify-between dark:hover:bg-white/[0.03]"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-sm font-bold tracking-wide text-slate-900 dark:text-white">
                                  {row.code}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyCode(row.code)}
                                  aria-label={`Copy ${row.code}`}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-slate-900/[0.07] hover:text-slate-900 dark:text-[#9ca3af] dark:hover:bg-white/10 dark:hover:text-white"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                                <span aria-hidden="true" className="text-slate-400/50">·</span>
                                <span
                                  className={`text-[11px] font-semibold ${
                                    !row.active
                                      ? 'text-amber-600 dark:text-[#fdd663]'
                                      : exhausted
                                        ? 'text-red-600 dark:text-red-300'
                                        : 'text-[#4d8400] dark:text-[#96e31a]'
                                  }`}
                                >
                                  {!row.active ? 'Paused' : exhausted ? 'Limit reached' : 'Active'}
                                </span>
                                <span aria-hidden="true" className="text-slate-400/50">·</span>
                                <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#9ca3af]">
                                  {row.usedCount} / {row.maxUses === 0 ? '∞' : row.maxUses} used
                                </span>
                                <span aria-hidden="true" className="text-slate-400/50">·</span>
                                <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#9ca3af]">
                                  {formatRelative(row.createdAt)}
                                </span>
                              </div>
                              {row.note && (
                                <p className="text-xs text-slate-600 dark:text-[#9ca3af]">
                                  {row.note}
                                </p>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                disabled={codeBusy}
                                onClick={() => void handleToggleGiftCode(row)}
                                className="liquid-glass-pill inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-slate-900 disabled:opacity-50 dark:text-white"
                              >
                                {row.active ? (
                                  <>
                                    <Pause className="h-3.5 w-3.5" />
                                    <span>Pause</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-3.5 w-3.5" />
                                    <span>Resume</span>
                                  </>
                                )}
                              </button>

                              {isConfirming ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={codeBusy}
                                    onClick={() => void handleDeleteGiftCode(row.code)}
                                    className="min-h-[34px] rounded-lg bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCode(null)}
                                    className="liquid-glass-pill min-h-[34px] rounded-lg px-2.5 text-xs font-medium text-slate-600 dark:text-[#9ca3af]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={codeBusy}
                                  onClick={() => setConfirmDeleteCode(row.code)}
                                  aria-label={`Delete ${row.code}`}
                                  className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-600 hover:bg-red-500/20 disabled:opacity-50 dark:text-red-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          ) : tab === 'broadcasts' ? (
            <div className="mx-auto max-w-4xl space-y-5">
              {/* Compose Broadcast Notification Glass Card */}
              <form
                onSubmit={(e) => void handleSendBroadcast(e)}
                className="liquid-glass-card overflow-hidden rounded-3xl p-5 sm:p-6"
              >
                <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                <div className="relative">
                  <div className="mb-3 flex items-center gap-2">
                    <Megaphone className="h-4.5 w-4.5 text-[#5a9400] dark:text-[#76b900]" />
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                      Send Update or Broadcast
                    </h3>
                  </div>
                  <p className="mb-4 text-xs text-slate-600 dark:text-[#9ca3af]">
                    Messages sent here appear live as a dismissible banner and inside the Bell updates
                    inbox for all users (guests and signed-in accounts).
                  </p>

                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <input
                        type="text"
                        value={bcTitle}
                        onChange={(e) => setBcTitle(e.target.value)}
                        placeholder="Short title (e.g. New Feature / Maintenance Notice)"
                        maxLength={80}
                        disabled={bcBusy}
                        aria-label="Broadcast title"
                        className="min-h-[42px] rounded-xl border border-slate-900/12 bg-white/75 px-3.5 text-xs text-slate-900 outline-none focus:border-[#76b900] sm:col-span-8 dark:border-white/15 dark:bg-black/45 dark:text-white"
                      />
                      <select
                        value={bcLevel}
                        onChange={(e) => setBcLevel(e.target.value as BroadcastLevel)}
                        disabled={bcBusy}
                        aria-label="Notification type"
                        className="min-h-[42px] rounded-xl border border-slate-900/12 bg-white/75 px-3 text-xs text-slate-900 outline-none focus:border-[#76b900] sm:col-span-4 dark:border-white/15 dark:bg-[#0e1318] dark:text-white"
                      >
                        <option value="update">Update / New feature</option>
                        <option value="info">General notice</option>
                        <option value="warning">Alert / Issue report</option>
                      </select>
                    </div>

                    <textarea
                      value={bcMessage}
                      onChange={(e) => setBcMessage(e.target.value)}
                      placeholder="Write your update or problem details clearly for users..."
                      rows={3}
                      maxLength={500}
                      disabled={bcBusy}
                      aria-label="Broadcast message"
                      className="w-full rounded-xl border border-slate-900/12 bg-white/75 px-3.5 py-2.5 text-xs leading-relaxed text-slate-900 outline-none focus:border-[#76b900] dark:border-white/15 dark:bg-black/45 dark:text-white"
                    />

                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#9ca3af]">
                        {bcMessage.length} / 500
                      </span>
                      <button
                        type="submit"
                        disabled={bcBusy || !bcTitle.trim() || !bcMessage.trim()}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#76b900] px-4 text-xs font-bold text-[#060708] hover:bg-[#8ad300] disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{bcBusy ? 'Sending...' : 'Send to all users'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </form>

              {/* Broadcast History Glass Card */}
              <div className="liquid-glass-card overflow-hidden rounded-3xl">
                <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                <div className="relative">
                  {broadcasts.length === 0 ? (
                    <p className="px-6 py-12 text-center text-sm text-slate-500 dark:text-[#9ca3af]">
                      No broadcasts sent yet. Post an update or alert above to notify everyone.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-900/8 dark:divide-white/[0.07]">
                      {broadcasts.map((row) => {
                        const isConfirming = confirmDeleteBc === row.id;
                        const badgeClass =
                          row.level === 'warning'
                            ? 'text-red-600 dark:text-red-300'
                            : row.level === 'update'
                              ? 'text-[#4d8400] dark:text-[#96e31a]'
                              : 'text-slate-500 dark:text-[#9ca3af]';
                        return (
                          <li
                            key={row.id}
                            className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-slate-900/[0.025] sm:flex-row sm:items-start sm:justify-between dark:hover:bg-white/[0.03]"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-slate-900 dark:text-white">
                                  {row.title}
                                </span>
                                <span className={`text-[11px] font-semibold capitalize ${badgeClass}`}>
                                  {row.level === 'warning' ? 'Alert' : row.level}
                                </span>
                                <span
                                  className={`text-[11px] font-semibold ${
                                    row.active
                                      ? 'text-[#4d8400] dark:text-[#96e31a]'
                                      : 'text-amber-600 dark:text-[#fdd663]'
                                  }`}
                                >
                                  {row.active ? 'Live' : 'Hidden'}
                                </span>
                                <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#9ca3af]">
                                  {formatRelative(row.createdAt)}
                                </span>
                              </div>
                              <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-[#d4d4d8]">
                                {row.message}
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                disabled={bcBusy}
                                onClick={() => void handleToggleBroadcast(row)}
                                className="liquid-glass-pill inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-slate-900 disabled:opacity-50 dark:text-white"
                              >
                                {row.active ? (
                                  <>
                                    <Pause className="h-3.5 w-3.5" />
                                    <span>Hide</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-3.5 w-3.5" />
                                    <span>Show</span>
                                  </>
                                )}
                              </button>

                              {isConfirming ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={bcBusy}
                                    onClick={() => void handleDeleteBroadcast(row.id)}
                                    className="min-h-[34px] rounded-lg bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBc(null)}
                                    className="liquid-glass-pill min-h-[34px] rounded-lg px-2.5 text-xs font-medium text-slate-600 dark:text-[#9ca3af]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={bcBusy}
                                  onClick={() => setConfirmDeleteBc(row.id)}
                                  aria-label={`Delete ${row.title}`}
                                  className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-600 hover:bg-red-500/20 disabled:opacity-50 dark:text-red-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          ) : tab === 'adsense' ? (
            <div className="mx-auto max-w-3xl space-y-5">
              <form
                onSubmit={(e) => void handleSaveAdsense(e)}
                className="liquid-glass-card overflow-hidden rounded-3xl p-5 sm:p-6"
              >
                <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                <div className="relative">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <DollarSign className="h-4.5 w-4.5 text-[#5a9400] dark:text-[#76b900]" />
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Google AdSense Setup
                      </h3>
                    </div>
                    <label className="liquid-glass-pill inline-flex cursor-pointer items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                      <input
                        type="checkbox"
                        checked={adsEnabled}
                        onChange={(e) => setAdsEnabled(e.target.checked)}
                        disabled={adsBusy}
                        className="h-4 w-4 rounded accent-[#76b900]"
                      />
                      <span>{adsEnabled ? 'Ads Enabled' : 'Ads Off'}</span>
                    </label>
                  </div>
                  <p className="mb-4 text-xs leading-relaxed text-slate-600 dark:text-[#9ca3af]">
                    Ads are shown strictly to Free and signed-out visitors. EVARADO Pro subscribers
                    and the Owner account remain 100% ad-free. After Google AdSense approves your
                    domain, paste your real Publisher ID and Ad Unit Slot IDs below.
                  </p>

                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="adsense-client-id"
                        className="mb-1 block text-xs font-semibold text-slate-900 dark:text-white"
                      >
                        Publisher ID (Client ID)
                      </label>
                      <input
                        id="adsense-client-id"
                        type="text"
                        value={adsClientId}
                        onChange={(e) => setAdsClientId(e.target.value)}
                        placeholder="ca-pub-1234567890123456"
                        disabled={adsBusy}
                        className="min-h-[42px] w-full rounded-xl border border-slate-900/12 bg-white/75 px-3.5 font-mono text-xs text-slate-900 outline-none focus:border-[#76b900] dark:border-white/15 dark:bg-black/45 dark:text-white"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="adsense-banner-slot"
                          className="mb-1 block text-xs font-semibold text-slate-900 dark:text-white"
                        >
                          Welcome Banner Slot ID
                        </label>
                        <input
                          id="adsense-banner-slot"
                          type="text"
                          value={adsBannerSlot}
                          onChange={(e) => setAdsBannerSlot(e.target.value.replace(/\D/g, ''))}
                          placeholder="e.g. 1234567890"
                          disabled={adsBusy}
                          className="min-h-[42px] w-full rounded-xl border border-slate-900/12 bg-white/75 px-3.5 font-mono text-xs text-slate-900 outline-none focus:border-[#76b900] dark:border-white/15 dark:bg-black/45 dark:text-white"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="adsense-sidebar-slot"
                          className="mb-1 block text-xs font-semibold text-slate-900 dark:text-white"
                        >
                          Sidebar Slot ID (optional)
                        </label>
                        <input
                          id="adsense-sidebar-slot"
                          type="text"
                          value={adsSidebarSlot}
                          onChange={(e) => setAdsSidebarSlot(e.target.value.replace(/\D/g, ''))}
                          placeholder="e.g. 9876543210"
                          disabled={adsBusy}
                          className="min-h-[42px] w-full rounded-xl border border-slate-900/12 bg-white/75 px-3.5 font-mono text-xs text-slate-900 outline-none focus:border-[#76b900] dark:border-white/15 dark:bg-black/45 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <a
                        href="/ads.txt"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4d8400] hover:underline dark:text-[#96e31a]"
                      >
                        <span>Check /ads.txt</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>

                      <button
                        type="submit"
                        disabled={adsBusy}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#76b900] px-4 text-xs font-bold text-[#060708] hover:bg-[#8ad300] disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>{adsBusy ? 'Saving...' : 'Save AdSense Settings'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </form>

              <div className="liquid-glass-card overflow-hidden rounded-3xl p-5 text-xs leading-relaxed text-slate-700 dark:text-[#d4d4d8]">
                <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                <div className="relative">
                  <h3 className="font-display mb-2 text-sm font-bold text-slate-900 dark:text-white">
                    Quick Verification Checklist
                  </h3>
                  <ul className="list-disc space-y-1.5 pl-4">
                    <li>
                      Once your Publisher ID is saved, <code className="font-mono text-[#4d8400] dark:text-[#96e31a]">/ads.txt</code>{' '}
                      automatically serves your verified Google seller line.
                    </li>
                    <li>
                      Google&apos;s AdSense script and <code className="font-mono text-[#4d8400] dark:text-[#96e31a]">google-adsense-account</code>{' '}
                      verification tag load dynamically only for Free &amp; guest users.
                    </li>
                    <li>
                      You can also configure <code className="font-mono">ADSENSE_CLIENT_ID</code>,{' '}
                      <code className="font-mono">ADSENSE_SLOT_BANNER</code>, and{' '}
                      <code className="font-mono">ADSENSE_SLOT_SIDEBAR</code> in your environment
                      secrets.
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          ) : tab === 'activity' ? (
            <div className="liquid-glass-card mx-auto max-w-4xl overflow-hidden rounded-3xl">
              <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
              <div className="relative">
                {events.length === 0 ? (
                  <p className="px-6 py-12 text-center text-sm text-slate-500 dark:text-[#9ca3af]">
                    No activity logged yet. Sign-ins, chats, voice turns, and studio exports will stream here.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-900/8 dark:divide-white/[0.07]">
                    {events.slice(0, 100).map((ev) => {
                      const who = userLookup.get(ev.userId);
                      return (
                        <li
                          key={ev.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-xs transition-colors hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.03]"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {who?.displayName || ev.userId.slice(0, 8)}
                            </span>
                            <span className="mx-1.5 text-slate-400/60">·</span>
                            <span className="font-semibold text-[#4d8400] dark:text-[#96e31a]">
                              {EVENT_LABELS[ev.eventType] || ev.eventType}
                            </span>
                            <span className="mx-1.5 text-slate-400/60">·</span>
                            <span className="capitalize text-slate-500 dark:text-[#9ca3af]">
                              {ev.modelTier} / {ev.gemId} / {ev.device}
                            </span>
                          </div>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-[#9ca3af]">
                            {formatRelative(ev.createdAt)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-4xl space-y-5">
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
                {(['flash', 'lite', 'thinking', 'ultra'] as const).map((tier) => {
                  const s = metrics.tierStats[tier] || { up: 0, down: 0 };
                  const total = s.up + s.down;
                  const pct = total > 0 ? Math.round((s.up / total) * 100) : null;
                  return (
                    <div
                      key={tier}
                      className="liquid-glass-card overflow-hidden rounded-3xl p-4 sm:p-5"
                    >
                      <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                      <div className="relative">
                        <div className="text-xs font-semibold capitalize text-slate-600 dark:text-[#9ca3af]">
                          {tier} mode
                        </div>
                        <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                          {pct !== null ? `${pct}%` : '—'}
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                          <div
                            className="liquid-flow-bar h-full rounded-full"
                            style={{ width: `${pct ?? 0}%` }}
                          />
                        </div>
                        <div className="mt-2 flex items-center gap-3 text-xs">
                          <span className="inline-flex items-center gap-1 font-semibold text-[#4d8400] dark:text-[#96e31a]">
                            <ThumbsUp className="h-3.5 w-3.5" /> {s.up}
                          </span>
                          <span className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400">
                            <ThumbsDown className="h-3.5 w-3.5" /> {s.down}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="liquid-glass-card overflow-hidden rounded-3xl">
                <div className="liquid-glass-sheen pointer-events-none absolute inset-0" />
                <div className="relative">
                  {feedback.length === 0 ? (
                    <p className="px-6 py-12 text-center text-sm text-slate-500 dark:text-[#9ca3af]">
                      When users tap thumbs up or thumbs down on replies, their quality ratings appear here.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-900/8 dark:divide-white/[0.07]">
                      {feedback.slice(0, 60).map((f) => {
                        const who = userLookup.get(f.userId);
                        return (
                          <li
                            key={f.id}
                            className="flex items-center justify-between gap-3 px-5 py-3.5 text-xs transition-colors hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.03]"
                          >
                            <div className="flex items-center gap-2.5">
                              {f.rating === 'up' ? (
                                <ThumbsUp className="h-4 w-4 text-[#4d8400] dark:text-[#96e31a]" />
                              ) : (
                                <ThumbsDown className="h-4 w-4 text-red-600 dark:text-red-400" />
                              )}
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {who?.displayName || f.userId.slice(0, 8)}
                              </span>
                              <span className="text-slate-500 dark:text-[#9ca3af]">
                                rated {f.modelTier} / {f.gemId}
                              </span>
                            </div>
                            <span className="font-mono tabular-nums text-slate-500 dark:text-[#9ca3af]">
                              {formatRelative(f.createdAt)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
