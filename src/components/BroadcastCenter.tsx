import React from 'react';
import { AlertTriangle, Bell, Info, Sparkles, X } from 'lucide-react';
import type { BroadcastRecord } from '../lib/adminAnalytics';

interface BroadcastBannerProps {
  notice: BroadcastRecord | null;
  onDismiss: (id: string) => void;
  onOpenInbox: () => void;
}

function levelClasses(level: BroadcastRecord['level']) {
  if (level === 'warning') {
    return {
      bar: 'border-[#f2b8b5] bg-[#fce8e6]/95 text-[#8c1d18] dark:border-[#7f1d1d] dark:bg-[#3c2322]/95 dark:text-[#f6aea9]',
      icon: AlertTriangle,
      label: 'Alert',
    };
  }
  if (level === 'update') {
    return {
      bar: 'border-[#a8c7fa] bg-[#e8f0fe]/95 text-[#041e49] dark:border-white/[0.14] dark:bg-[#1c1c1f]/95 dark:text-[#e4e4e7]',
      icon: Sparkles,
      label: 'Update',
    };
  }
  return {
    bar: 'border-black/10 bg-[#f8fafd]/95 text-[#1f1f1f] dark:border-white/12 dark:bg-[#0f0f11]/95 dark:text-[#f4f4f5]',
    icon: Info,
    label: 'Notice',
  };
}

export const BroadcastBanner: React.FC<BroadcastBannerProps> = ({
  notice,
  onDismiss,
  onOpenInbox,
}) => {
  if (!notice) return null;
  const style = levelClasses(notice.level);
  const Icon = style.icon;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`relative z-20 mx-3 mt-1.5 flex items-start justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-xs shadow-sm backdrop-blur-md sm:mx-5 ${style.bar}`}
    >
      <button
        type="button"
        onClick={onOpenInbox}
        className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
      >
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 font-semibold">
            <span>{notice.title}</span>
            <span className="text-[10.5px] font-medium opacity-75">· {style.label}</span>
          </div>
          <p className="mt-0.5 line-clamp-2 leading-relaxed opacity-90">{notice.message}</p>
        </div>
      </button>
      <button
        type="button"
        onClick={() => onDismiss(notice.id)}
        aria-label="Dismiss announcement"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full opacity-75 transition-opacity hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

interface BroadcastInboxModalProps {
  open: boolean;
  onClose: () => void;
  broadcasts: BroadcastRecord[];
}

function formatWhen(ms: number): string {
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const BroadcastInboxModal: React.FC<BroadcastInboxModalProps> = ({
  open,
  onClose,
  broadcasts,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Updates and announcements"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-[#0f0f11]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-black/[0.08] px-5 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Bell className="h-4.5 w-4.5 text-[#1a73e8] dark:text-[#f4f4f5]" />
            <h2 className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
              Updates & Notices
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close updates"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="custom-scrollbar flex-1 space-y-3 overflow-y-auto p-5">
          {broadcasts.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#5f6368] dark:text-[#a1a1aa]">
              No active updates or announcements right now. Everything is running smoothly.
            </div>
          ) : (
            broadcasts.map((item) => {
              const style = levelClasses(item.level);
              const Icon = style.icon;
              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border p-4 text-xs ${style.bar}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.title}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[10.5px] opacity-75">
                      {formatWhen(item.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap leading-relaxed opacity-90">
                    {item.message}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
