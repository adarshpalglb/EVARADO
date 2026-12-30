import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Code2,
  Columns2,
  KeyRound,
  MessageSquare,
  Moon,
  Plug2,
  Plus,
  Search,
  Sparkles,
  Sun,
  Video,
  Wand2,
} from 'lucide-react';
import { Conversation } from '../lib/types';

export interface PaletteAction {
  id: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  conversations: Conversation[];
  isDarkNow: boolean;
  onNewChat: () => void;
  onOpenArena: () => void;
  onOpenScript: () => void;
  onOpenFinance: () => void;
  onOpenBuilder: () => void;
  onOpenConnectedApps: () => void;
  onOpenStudio: () => void;
  onOpenGems: () => void;
  onOpenApiKeys: () => void;
  onToggleTheme: () => void;
  onSelectConversation: (id: string) => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  onClose,
  conversations,
  isDarkNow,
  onNewChat,
  onOpenArena,
  onOpenScript,
  onOpenFinance,
  onOpenBuilder,
  onOpenConnectedApps,
  onOpenStudio,
  onOpenGems,
  onOpenApiKeys,
  onToggleTheme,
  onSelectConversation,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const actions = useMemo<PaletteAction[]>(() => {
    const quick: PaletteAction[] = [
      { id: 'new', label: 'New chat', hint: 'Start fresh', icon: <Plus className="h-4 w-4" />, onSelect: onNewChat },
      { id: 'arena', label: 'Answer Arena', hint: 'Compare 2 AI styles', icon: <Columns2 className="h-4 w-4" />, onSelect: onOpenArena },
      { id: 'script', label: 'Viral Script Studio', hint: 'Reels / Shorts', icon: <Video className="h-4 w-4" />, onSelect: onOpenScript },
      { id: 'finance', label: 'EMI / SIP / GST Calculator', hint: 'INR + AI tips', icon: <Calculator className="h-4 w-4" />, onSelect: onOpenFinance },
      { id: 'builder', label: 'App Builder', hint: 'Generate live apps', icon: <Code2 className="h-4 w-4" />, onSelect: onOpenBuilder },
      { id: 'connected', label: 'Connected Apps', hint: 'Gmail, Calendar, Drive', icon: <Plug2 className="h-4 w-4" />, onSelect: onOpenConnectedApps },
      { id: 'studio', label: 'Video & Song Studio', hint: 'AI Video, Song & Posters', icon: <Wand2 className="h-4 w-4" />, onSelect: onOpenStudio },
      { id: 'gems', label: 'Gems & assistants', hint: 'Switch persona', icon: <Sparkles className="h-4 w-4" />, onSelect: onOpenGems },
      { id: 'keys', label: 'EVARADO API Keys', hint: 'Developer keys', icon: <KeyRound className="h-4 w-4" />, onSelect: onOpenApiKeys },
      {
        id: 'theme',
        label: isDarkNow ? 'Switch to light mode' : 'Switch to dark mode',
        hint: 'Appearance',
        icon: isDarkNow ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />,
        onSelect: onToggleTheme,
      },
    ];
    const recents: PaletteAction[] = conversations.slice(0, 8).map((c) => ({
      id: `chat_${c.id}`,
      label: c.title,
      hint: 'Recent chat',
      icon: <MessageSquare className="h-4 w-4" />,
      onSelect: () => onSelectConversation(c.id),
    }));
    const q = query.trim().toLowerCase();
    const combined = [...quick, ...recents];
    return q ? combined.filter((a) => `${a.label} ${a.hint || ''}`.toLowerCase().includes(q)) : combined;
  }, [
    conversations,
    isDarkNow,
    onNewChat,
    onOpenApiKeys,
    onOpenArena,
    onOpenBuilder,
    onOpenConnectedApps,
    onOpenFinance,
    onOpenGems,
    onOpenScript,
    onOpenStudio,
    onSelectConversation,
    onToggleTheme,
    query,
  ]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick command palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-[12vh] backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10 dark:bg-[#0f0f11] dark:ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-black/[0.08] px-4 py-3 dark:border-white/[0.08]">
          <Search className="h-4.5 w-4.5 text-[#5f6368] dark:text-[#a1a1aa]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && actions[0]) {
                actions[0].onSelect();
                onClose();
              }
            }}
            placeholder="Jump to a tool, action, or chat..."
            className="min-w-0 flex-1 bg-transparent text-sm text-[#1f1f1f] placeholder-[#5f6368] outline-none dark:text-[#f4f4f5] dark:placeholder-[#9aa0a6]"
          />
          <kbd className="rounded bg-[#f0f4f9] px-1.5 py-0.5 font-mono text-[10px] text-[#5f6368] dark:bg-[#1c1c1f] dark:text-[#a1a1aa]">
            ESC
          </kbd>
        </div>

        <div className="custom-scrollbar max-h-80 overflow-y-auto p-2">
          {actions.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#5f6368] dark:text-[#a1a1aa]">
              No matching commands found.
            </p>
          ) : (
            actions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  item.onSelect();
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-[#1f1f1f] transition-colors hover:bg-[#f0f4f9] dark:text-[#f4f4f5] dark:hover:bg-[#222225]"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="text-[#5f6368] dark:text-[#a1a1aa]">{item.icon}</span>
                  <span className="truncate font-medium">{item.label}</span>
                </span>
                {item.hint && (
                  <span className="shrink-0 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                    {item.hint}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
