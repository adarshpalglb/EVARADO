import React, { useMemo, useState } from 'react';
import { LuminaStar } from './LuminaStar';
import { OFFICIAL_WEBSITE_URL } from './website/data';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Crown,
  Download,
  FileDown,
  FileText,
  Gift,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Layers,
  LogIn,
  LogOut,
  MessageSquare,
  MoreVertical,
  Music,
  PanelLeftClose,
  Pencil,
  Pin,
  Plug2,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  Conversation,
  CREATION_GEM_IDS,
  PlanTier,
  UsageState,
} from '../lib/types';
import { type AdSenseConfig } from '../lib/adminAnalytics';
import { AdSenseBanner } from './AdSenseBanner';
import { CreditSymbol } from './CreditSymbol';

interface SidebarProps {
  open: boolean;
  onCloseMobile: () => void;
  onCollapseDesktop: () => void;
  conversations: Conversation[];
  activeId: string | null;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onTogglePinConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenGems: () => void;
  onOpenStudio: () => void;
  onOpenVideoStudio?: () => void;
  onOpenToolbox: () => void;
  onOpenBuilder: () => void;
  onOpenConnectedApps: () => void;
  onOpenApiKeys: () => void;
  onOpenReferral: () => void;
  onOpenUpgrade: () => void;
  onOpenPlayStore: () => void;
  onOpenWebsite?: () => void;
  onOpenWebsiteAdmin?: () => void;
  onOpenSettings: () => void;
  onOpenPolicies: () => void;
  plan: PlanTier;
  usage: UsageState;
  canInstallPWA: boolean;
  isPWAInstalled: boolean;
  onInstallPWA: () => void;
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  onOpenAdmin: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  adsenseConfig?: AdSenseConfig | null;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  onCloseMobile,
  onCollapseDesktop,
  conversations,
  activeId,
  onSelectConversation,
  onNewChat,
  onRenameConversation,
  onTogglePinConversation,
  onDeleteConversation,
  onOpenGems,
  onOpenStudio,
  onOpenVideoStudio,
  onOpenToolbox,
  onOpenBuilder,
  onOpenConnectedApps,
  onOpenApiKeys,
  onOpenReferral,
  onOpenUpgrade,
  onOpenPlayStore,
  onOpenWebsite,
  onOpenWebsiteAdmin,
  onOpenSettings,
  onOpenPolicies,
  plan,
  usage,
  canInstallPWA,
  isPWAInstalled,
  onInstallPWA,
  user,
  authReady,
  isAdmin,
  onOpenAdmin,
  onSignIn,
  onSignOut,
  adsenseConfig = null,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'chats' | 'media' | 'sites' | 'notes'>('all');
  const [menuId, setMenuId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [toolsCollapsed, setToolsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('chanakya_sidebar_tools_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [toolsTab, setToolsTab] = useState<'tools' | 'account'>('tools');

  const toggleToolsCollapsed = () => {
    setToolsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('chanakya_sidebar_tools_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleDownloadApp = () => {
    onInstallPWA();
    if (window.innerWidth < 1024) onCloseMobile();
  };

  const hasSavedCreations = useMemo(
    () =>
      conversations.some(
        (c) =>
          c.gemId === CREATION_GEM_IDS.image ||
          c.gemId === CREATION_GEM_IDS.video ||
          c.gemId === CREATION_GEM_IDS.song ||
          c.gemId === CREATION_GEM_IDS.website ||
          c.gemId === CREATION_GEM_IDS.notes ||
          c.gemId === CREATION_GEM_IDS.toolbox
      ),
    [conversations]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const byTab = conversations.filter((c) => {
      if (historyFilter === 'all') return true;
      const isMedia =
        c.gemId === CREATION_GEM_IDS.image ||
        c.gemId === CREATION_GEM_IDS.video ||
        c.gemId === CREATION_GEM_IDS.song;
      const isSite = c.gemId === CREATION_GEM_IDS.website;
      const isNoteOrTool =
        c.gemId === CREATION_GEM_IDS.notes || c.gemId === CREATION_GEM_IDS.toolbox;
      if (historyFilter === 'media') return isMedia;
      if (historyFilter === 'sites') return isSite;
      if (historyFilter === 'notes') return isNoteOrTool;
      return !isMedia && !isSite && !isNoteOrTool;
    });
    const list = q ? byTab.filter((c) => c.title.toLowerCase().includes(q)) : byTab;
    return [...list].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
  }, [conversations, historyFilter, searchQuery]);

  const startEdit = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditingTitle(conv.title);
    setMenuId(null);
  };

  const commitEdit = () => {
    if (editingId && editingTitle.trim()) {
      onRenameConversation(editingId, editingTitle.trim());
    }
    setEditingId(null);
    setEditingTitle('');
  };

  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Chat history and tools"
        className={`fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col border-r border-slate-900/10 bg-[#f6f8fa] transition-transform duration-200 ease-out dark:border-white/[0.08] dark:bg-[#0a0c0e] lg:static lg:z-auto ${
          open ? 'translate-x-0 lg:flex' : '-translate-x-full lg:hidden'
        }`}
      >
        {/* Top bar inside sidebar */}
        <div className="pt-safe flex h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-900/[0.07] px-3.5 dark:border-white/[0.07]">
          <div className="flex min-w-0 items-center gap-2">
            <LuminaStar size={22} />
            <span className="truncate font-display text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              EVARADO
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {onOpenWebsite && (
              <a
                href={OFFICIAL_WEBSITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (window.innerWidth < 1024) onCloseMobile();
                }}
                aria-label="Open official website (eraapo.ai.studio)"
                title="Official Website — eraapo.ai.studio"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-900/12 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition-colors hover:border-[#76b900]/60 hover:text-slate-900 dark:border-white/12 dark:bg-white/[0.04] dark:text-[#d1d5db] dark:hover:border-[#76b900]/60 dark:hover:text-white"
              >
                <Globe className="h-3.5 w-3.5 text-[#5a9400] dark:text-[#76b900]" />
                <span>Site</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) onCloseMobile();
                else onCollapseDesktop();
              }}
              aria-label="Close sidebar"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-900/10 text-slate-600 transition-colors hover:bg-slate-200/70 focus-visible:outline-2 focus-visible:outline-[#76b900] dark:border-white/10 dark:text-[#a3a8ae] dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <PanelLeftClose className="hidden h-4 w-4 lg:block" />
              <X className="h-4 w-4 lg:hidden" />
            </button>
          </div>
        </div>

        {/* Primary New Chat button */}
        <div className="px-3 pb-3 pt-3">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              if (window.innerWidth < 1024) onCloseMobile();
            }}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#76b900] px-4 text-sm font-bold text-[#060708] transition-colors hover:bg-[#8ad300] focus-visible:outline-2 focus-visible:outline-[#76b900]"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>New chat</span>
          </button>

          {/* Search box */}
          {conversations.length > 3 && (
            <div className="relative mt-2.5">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-[#8b949e]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chats & creations"
                aria-label="Search chats and saved creations"
                className="w-full rounded-lg border border-slate-900/10 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 outline-none transition-colors focus:border-[#76b900] dark:border-white/10 dark:bg-[#0e1114] dark:text-[#f3f4f6] dark:placeholder-[#6b7280]"
              />
            </div>
          )}

          {/* Filter chips when saved images, videos, songs, or websites exist */}
          {hasSavedCreations && (
            <div className="mt-2 flex items-center gap-1 overflow-x-auto pb-0.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'chats', label: 'Chats' },
                  { id: 'media', label: 'Media' },
                  { id: 'sites', label: 'Sites' },
                  { id: 'notes', label: 'Notes' },
                ] as const
              ).map((chip) => {
                const active = historyFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setHistoryFilter(chip.id)}
                    className={`shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-[#76b900] bg-[#76b900] font-bold text-[#060708]'
                        : 'border-slate-900/10 bg-white text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-[#0e1114] dark:text-[#a3a8ae] dark:hover:text-white'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Part 1: Independently Scrollable Recent Chats */}
        <div className="custom-scrollbar min-h-[110px] flex-1 overflow-y-auto overscroll-contain px-3 pb-2">
          <div className="sticky top-0 z-10 mb-1.5 flex items-center justify-between bg-[#f6f8fa]/95 px-2 py-1 backdrop-blur-sm dark:bg-[#0a0c0e]/95">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8b949e]">
              Recent
            </span>
            {filtered.length > 0 && (
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#8b949e]">
                {filtered.length}
              </span>
            )}
          </div>

          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-xs text-[#5f6368] dark:text-[#a1a1aa]">
              {searchQuery ? 'No matching chats found.' : 'Your conversations will appear here.'}
            </p>
          ) : (
            <ul className="space-y-0.5">
              {filtered.map((conv) => {
                const isActive = conv.id === activeId;
                const isEditing = editingId === conv.id;

                return (
                  <li key={conv.id} className="group relative">
                    {isEditing ? (
                      <div className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1.5 dark:bg-[#1c1c1f]">
                        <input
                          type="text"
                          autoFocus
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitEdit();
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="min-w-0 flex-1 bg-transparent text-sm text-[#1f1f1f] outline-none dark:text-[#f4f4f5]"
                        />
                        <button
                          type="button"
                          onClick={commitEdit}
                          aria-label="Save title"
                          className="flex h-7 w-7 items-center justify-center rounded-full text-[#1a73e8] hover:bg-[#e8f0fe] dark:text-[#f4f4f5] dark:hover:bg-[#2c2c30]"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div
                        className={`flex min-h-[40px] items-center rounded-lg border pr-1 transition-colors ${
                          isActive
                            ? 'border-[#76b900]/45 bg-[#76b900]/12 text-slate-900 dark:text-white'
                            : 'border-transparent text-slate-700 hover:border-slate-900/10 hover:bg-white dark:text-[#d1d5db] dark:hover:border-white/[0.08] dark:hover:bg-[#101316]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectConversation(conv.id);
                            if (window.innerWidth < 1024) onCloseMobile();
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2 text-left text-sm"
                        >
                          {conv.pinned ? (
                            <Pin className="h-3.5 w-3.5 shrink-0 opacity-75" />
                          ) : conv.gemId === CREATION_GEM_IDS.image ? (
                            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]" />
                          ) : conv.gemId === CREATION_GEM_IDS.video ? (
                            <Video className="h-3.5 w-3.5 shrink-0 text-[#7c3aed] dark:text-[#f4f4f5]" />
                          ) : conv.gemId === CREATION_GEM_IDS.song ? (
                            <Music className="h-3.5 w-3.5 shrink-0 text-[#d97706] dark:text-[#f4f4f5]" />
                          ) : conv.gemId === CREATION_GEM_IDS.website ? (
                            <Globe className="h-3.5 w-3.5 shrink-0 text-[#0f9d58] dark:text-[#f4f4f5]" />
                          ) : conv.gemId === CREATION_GEM_IDS.notes ? (
                            <FileDown className="h-3.5 w-3.5 shrink-0 text-[#d93025] dark:text-[#f4f4f5]" />
                          ) : conv.gemId === CREATION_GEM_IDS.toolbox ? (
                            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]" />
                          ) : (
                            <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-65" />
                          )}
                          <span className="truncate font-medium">{conv.title}</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMenuId(menuId === conv.id ? null : conv.id);
                          }}
                          aria-label="Chat options"
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-opacity hover:bg-black/5 dark:hover:bg-white/10 ${
                            menuId === conv.id || isActive
                              ? 'opacity-100'
                              : 'opacity-0 focus:opacity-100 group-hover:opacity-100'
                          }`}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </div>
                    )}

                    {/* Context menu */}
                    {menuId === conv.id && (
                      <>
                        <div
                          className="fixed inset-0 z-10"
                          onClick={() => setMenuId(null)}
                          aria-hidden="true"
                        />
                        <div className="absolute right-2 top-10 z-20 w-40 overflow-hidden rounded-2xl bg-white py-1.5 shadow-lg ring-1 ring-black/10 dark:bg-[#1c1c1f] dark:ring-white/10">
                          <button
                            type="button"
                            onClick={() => {
                              onTogglePinConversation(conv.id);
                              setMenuId(null);
                            }}
                            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-[#1f1f1f] hover:bg-[#f0f4f9] dark:text-[#f4f4f5] dark:hover:bg-[#2e2e32]"
                          >
                            <Pin className="h-4 w-4" />
                            <span>{conv.pinned ? 'Unpin' : 'Pin'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(conv)}
                            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-[#1f1f1f] hover:bg-[#f0f4f9] dark:text-[#f4f4f5] dark:hover:bg-[#2e2e32]"
                          >
                            <Pencil className="h-4 w-4" />
                            <span>Rename</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteConversation(conv.id);
                              setMenuId(null);
                            }}
                            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-[#b3261e] hover:bg-[#fce8e6] dark:text-[#f28b82] dark:hover:bg-[#3c2322]"
                          >
                            <Trash2 className="h-4 w-4" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {plan !== 'pro' && !isAdmin && (
            <AdSenseBanner
              placement="sidebar"
              adFree={false}
              config={adsenseConfig}
              className="mt-4 px-1"
            />
          )}
        </div>

        {/* Part 2: Collapsible & Independently Scrollable Tools / Account Panel */}
        <div className="pb-safe flex shrink-0 flex-col border-t border-slate-900/10 bg-[#eef2f6]/90 dark:border-white/[0.08] dark:bg-[#060708]/95">
          {/* Control Header: 2-part Tab Switcher + Side Download App + Minimize Toggle */}
          <div className="flex items-center justify-between gap-1.5 px-2.5 py-2">
            <div
              role="tablist"
              aria-label="Sidebar menu sections"
              className="flex min-w-0 flex-1 items-center gap-0.5 rounded-lg border border-slate-900/10 bg-white/70 p-0.5 dark:border-white/[0.08] dark:bg-[#0e1114]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={!toolsCollapsed && toolsTab === 'tools'}
                onClick={() => {
                  setToolsTab('tools');
                  if (toolsCollapsed) toggleToolsCollapsed();
                }}
                className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  !toolsCollapsed && toolsTab === 'tools'
                    ? 'bg-[#76b900] text-[#060708]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-[#9ca3af] dark:hover:text-white'
                }`}
              >
                Tools
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={!toolsCollapsed && toolsTab === 'account'}
                onClick={() => {
                  setToolsTab('account');
                  if (toolsCollapsed) toggleToolsCollapsed();
                }}
                className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  !toolsCollapsed && toolsTab === 'account'
                    ? 'bg-[#76b900] text-[#060708]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-[#9ca3af] dark:hover:text-white'
                }`}
              >
                Account
              </button>
            </div>

            {!isPWAInstalled && (
              <button
                type="button"
                onClick={handleDownloadApp}
                aria-label="Download app"
                title="Download App"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e8f0fe] text-[#1a73e8] transition-colors hover:bg-[#d3e3fd] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#2a2a2e]"
              >
                <Download className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={toggleToolsCollapsed}
              aria-expanded={!toolsCollapsed}
              aria-label={toolsCollapsed ? 'Expand menu section' : 'Minimize menu section'}
              title={toolsCollapsed ? 'Show menu' : 'Minimize menu'}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#444746] transition-colors hover:bg-black/[0.06] dark:text-[#d4d4d8] dark:hover:bg-white/[0.08]"
            >
              {toolsCollapsed ? (
                <ChevronUp className="h-4.5 w-4.5" />
              ) : (
                <ChevronDown className="h-4.5 w-4.5" />
              )}
            </button>
          </div>

          {/* Independently Scrollable Body */}
          {!toolsCollapsed && (
            <div className="custom-scrollbar max-h-[32dvh] space-y-0.5 overflow-y-auto overscroll-contain px-2.5 pb-2 sm:max-h-[36dvh] lg:max-h-[42vh]">
              {toolsTab === 'tools' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenStudio();
                      if (window.innerWidth < 1024) onCloseMobile();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm font-medium text-[#1f1f1f] transition-colors hover:bg-[#dfe5ef] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                  >
                    <Wand2 className="h-4 w-4 shrink-0 text-[#5a9400] dark:text-[#76b900]" />
                    <span className="truncate">Create Image</span>
                  </button>

                  {onOpenVideoStudio && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenVideoStudio();
                        if (window.innerWidth < 1024) onCloseMobile();
                      }}
                      className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm font-medium text-[#1f1f1f] transition-colors hover:bg-[#dfe5ef] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                    >
                      <Video className="h-4 w-4 shrink-0 text-[#0ea5a4] dark:text-[#38bdf8]" />
                      <span className="truncate">Video &amp; Song Studio</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onOpenToolbox();
                      if (window.innerWidth < 1024) onCloseMobile();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm font-medium text-[#1f1f1f] transition-colors hover:bg-[#dfe5ef] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                  >
                    <Layers className="h-4 w-4 shrink-0 text-[#7c6cf6] dark:text-[#a78bfa]" />
                    <span className="truncate">EVARADO Toolbox</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onOpenBuilder();
                      if (window.innerWidth < 1024) onCloseMobile();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm font-medium text-[#1f1f1f] transition-colors hover:bg-[#dfe5ef] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                  >
                    <Sparkles className="h-4 w-4 shrink-0 text-[#0ea5a4] dark:text-[#5eead4]" />
                    <span className="truncate">App Builder</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onOpenConnectedApps();
                      if (window.innerWidth < 1024) onCloseMobile();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm font-medium text-[#1f1f1f] transition-colors hover:bg-[#dfe5ef] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                  >
                    <Plug2 className="h-4 w-4 shrink-0 text-[#ea4335] dark:text-[#f28b82]" />
                    <span className="truncate">Connected Apps</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onOpenGems();
                      if (window.innerWidth < 1024) onCloseMobile();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm text-[#1f1f1f] transition-colors hover:bg-[#dfe5ef] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                  >
                    <Sparkles className="h-4 w-4 shrink-0 text-[#444746] dark:text-[#d4d4d8]" />
                    <span className="truncate">Gems & assistants</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onOpenApiKeys();
                      if (window.innerWidth < 1024) onCloseMobile();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm text-[#1f1f1f] transition-colors hover:bg-[#dfe5ef] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                  >
                    <KeyRound className="h-4 w-4 shrink-0 text-[#444746] dark:text-[#d4d4d8]" />
                    <span className="truncate">API Keys</span>
                  </button>
                </>
              ) : (
                <>
                  {/* Free unlimited status (no blocking chat or image limits) */}
                  {plan === 'free' && (
                    <div className="mb-1.5 rounded-xl border border-[#76b900]/25 bg-[#76b900]/[0.08] px-3 py-2 dark:bg-[#76b900]/[0.1]">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#2d4d00] dark:text-[#c7f57a]">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <CreditSymbol size={14} />
                          <span>Free Plan</span>
                        </span>
                        <span className="font-mono text-[10px] font-bold uppercase tracking-wide">
                          Unlimited
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10.5px] text-[#3f6212]/90 dark:text-[#a3e635]/80">
                        Chat &amp; AI images freely — no limits{usage.count > 0 ? ` · ${usage.count.toLocaleString()} used` : ''}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onOpenReferral();
                      if (window.innerWidth < 1024) onCloseMobile();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm font-medium text-[#188038] transition-colors hover:bg-[#e6f4ea] dark:text-[#81c995] dark:hover:bg-[#133822]"
                  >
                    <Gift className="h-4 w-4 shrink-0" />
                    <span className="truncate">Refer &amp; Earn Credits</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onOpenUpgrade();
                      if (window.innerWidth < 1024) onCloseMobile();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm font-medium text-[#1f1f1f] transition-colors hover:bg-[#dfe5ef] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                  >
                    <Crown className="h-4 w-4 shrink-0 text-[#b06000] dark:text-[#fdd663]" />
                    <span className="truncate">
                      {plan === 'pro' ? 'EVARADO Pro active' : 'Upgrade to Pro'}
                    </span>
                  </button>

                  {isAdmin && (
                    <>
                      {onOpenWebsiteAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenWebsiteAdmin();
                            if (window.innerWidth < 1024) onCloseMobile();
                          }}
                          className="flex min-h-[38px] w-full items-center gap-3 rounded-lg border border-[#76b900]/35 bg-[#76b900]/12 px-3 py-1.5 text-xs font-semibold text-[#4f8500] transition-colors hover:bg-[#76b900]/20 dark:text-[#96e31a]"
                        >
                          <ShieldCheck className="h-4 w-4 shrink-0" />
                          <span className="truncate">Website Visit Dashboard</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onOpenAdmin();
                          if (window.innerWidth < 1024) onCloseMobile();
                        }}
                        className="flex min-h-[38px] w-full items-center gap-3 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/70 dark:text-[#d1d5db] dark:hover:bg-[#101316]"
                      >
                        <ShieldCheck className="h-4 w-4 shrink-0 text-[#76b900]" />
                        <span className="truncate">Full App Admin</span>
                      </button>
                    </>
                  )}

                  {!isPWAInstalled && (
                    <button
                      type="button"
                      onClick={() => {
                        onInstallPWA();
                        if (window.innerWidth < 1024) onCloseMobile();
                      }}
                      className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm font-medium text-[#1a73e8] transition-colors hover:bg-[#dfe5ef] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                    >
                      <Download className="h-4 w-4 shrink-0" />
                      <span className="truncate">Download App</span>
                    </button>
                  )}

                  {onOpenWebsite && (
                    <a
                      href={OFFICIAL_WEBSITE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        if (window.innerWidth < 1024) onCloseMobile();
                      }}
                      className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm text-[#1f1f1f] transition-colors hover:bg-[#dfe5ef] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                    >
                      <Globe className="h-4 w-4 shrink-0 text-[#444746] dark:text-[#d4d4d8]" />
                      <span className="truncate">Official Website</span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onOpenPlayStore();
                      if (window.innerWidth < 1024) onCloseMobile();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm text-[#1f1f1f] transition-colors hover:bg-[#dfe5ef] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                  >
                    <Smartphone className="h-4 w-4 shrink-0 text-[#444746] dark:text-[#d4d4d8]" />
                    <span className="truncate">Play Store kit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onOpenSettings();
                      if (window.innerWidth < 1024) onCloseMobile();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm text-[#1f1f1f] transition-colors hover:bg-[#dfe5ef] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                  >
                    <Settings className="h-4 w-4 shrink-0 text-[#444746] dark:text-[#d4d4d8]" />
                    <span className="truncate">Settings</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onOpenPolicies();
                      if (window.innerWidth < 1024) onCloseMobile();
                    }}
                    className="flex min-h-[40px] w-full items-center gap-3 rounded-full px-3 py-1.5 text-sm text-[#1f1f1f] transition-colors hover:bg-[#dfe5ef] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-[#444746] dark:text-[#d4d4d8]" />
                    <span className="truncate">Policies & Terms</span>
                  </button>
                </>
              )}
            </div>
          )}

          {/* Compact Pinned User Strip (always visible whether expanded or minimized) */}
          {authReady && (
            <div className="border-t border-slate-900/10 px-2.5 pt-2 dark:border-white/[0.08]">
              {user ? (
                <div className="flex items-center gap-2.5 rounded-xl border border-slate-900/10 bg-white px-2.5 py-2 dark:border-white/[0.08] dark:bg-[#0e1114]">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Account'}
                      referrerPolicy="no-referrer"
                      className="h-8 w-8 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#76b900] text-xs font-bold text-[#060708]">
                      {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                      {user.displayName || 'EVARADO User'}
                    </p>
                    <p className="flex items-center gap-1 truncate text-[10.5px] text-slate-500 dark:text-[#9ca3af]">
                      {plan === 'free' ? (
                        <>
                          <CreditSymbol size={11} />
                          <span className="font-medium text-[#5a9400] dark:text-[#96e31a]">Free · Unlimited</span>
                        </>
                      ) : (
                        <span className="font-medium text-[#5a9400] dark:text-[#76b900]">Pro · Unlimited</span>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onSignOut}
                    aria-label="Sign out"
                    title="Sign out"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-red-600 dark:text-[#9ca3af] dark:hover:bg-white/[0.08] dark:hover:text-red-400"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onSignIn();
                    if (window.innerWidth < 1024) onCloseMobile();
                  }}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-900/15 bg-white px-3 text-xs font-semibold text-slate-900 transition-colors hover:border-[#76b900] dark:border-white/15 dark:bg-[#0e1114] dark:text-white dark:hover:border-[#76b900]"
                >
                  <LogIn className="h-4 w-4 text-[#5a9400] dark:text-[#76b900]" />
                  <span>Sign in / Create account</span>
                </button>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
