import React from 'react';
import { FileDown, X } from 'lucide-react';
import { auth } from '../lib/firebase';
import type { SavedCreationPayload } from '../lib/types';
import { YouTubeNotesPanel } from './YouTubeNotesPanel';

interface YouTubeNotesModalProps {
  open: boolean;
  initialUrl?: string;
  onClose: () => void;
  onShowToast: (msg: string) => void;
  onSaveCreation?: (creation: SavedCreationPayload) => void;
  onLimitReached?: (used?: number) => void;
  onRequireAuth?: () => void;
}

export const YouTubeNotesModal: React.FC<YouTubeNotesModalProps> = ({
  open,
  initialUrl = '',
  onClose,
  onShowToast,
  onSaveCreation,
  onLimitReached,
  onRequireAuth,
}) => {
  if (!open) return null;

  const authHeaders = async (): Promise<Record<string, string>> => {
    const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const handleApiError = (
    status: number,
    data: { error?: string; code?: string; used?: number }
  ) => {
    if (status === 401) {
      onShowToast(data.error || 'Please sign in to create Notes PDF.');
      onClose();
      onRequireAuth?.();
      return;
    }
    if (status === 429 && data.code === 'DAILY_LIMIT_EXCEEDED' && onLimitReached) {
      onLimitReached(data.used);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Notes PDF Maker"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-black/[0.08] bg-white shadow-2xl sm:max-h-[92vh] sm:rounded-3xl dark:border-white/[0.1] dark:bg-[#0f0f11]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-black/[0.08] px-4 py-3.5 sm:px-6 sm:py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#eaf2ff] text-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]">
              <FileDown className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-[#1f1f1f] sm:text-lg dark:text-[#f4f4f5]">
                Notes PDF Maker
              </h2>
              <p className="text-[11px] text-[#5f6368] sm:text-xs dark:text-[#a1a1aa]">
                YouTube, Topic/Text ya Video/Images se HD Hindi &amp; English PDF
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Notes PDF"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="custom-scrollbar flex-1 overflow-y-auto p-4 sm:p-6">
          <YouTubeNotesPanel
            initialUrl={initialUrl}
            authHeaders={authHeaders}
            onShowToast={onShowToast}
            onSaveCreation={onSaveCreation}
            onApiError={handleApiError}
          />
        </div>
      </div>
    </div>
  );
};
