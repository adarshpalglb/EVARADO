import React from 'react';
import {
  Download,
  Loader2,
  Mail,
  MapPin,
  Monitor,
  Moon,
  RefreshCw,
  Square,
  Sun,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { AppSettings, LanguageMode, ThemeMode } from '../lib/types';
import { DEFAULT_VOICE_ID, VOICE_PERSONAS } from '../lib/voices';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onExportChats: () => void;
  onClearAll: () => void;
  autoLocationEnabled?: boolean;
  onToggleAutoLocation?: (enabled: boolean) => void;
  locationLabel?: string | null;
  timezone?: string;
  locating?: boolean;
  locationError?: string | null;
  onDetectGps?: () => void;
  speakingId?: string | null;
  loadingSpeechId?: string | null;
  onPreviewVoice?: (voiceId: string, previewText: string) => void;
  updateAvailable?: boolean;
  checkingUpdate?: boolean;
  updatingApp?: boolean;
  onCheckUpdate?: () => void;
  onApplyUpdate?: () => void;
}

const LANGUAGES: Array<{ id: LanguageMode; label: string }> = [
  { id: 'auto', label: 'Auto detect' },
  { id: 'en', label: 'English' },
  { id: 'hinglish', label: 'Hinglish' },
  { id: 'hi', label: 'Hindi (हिन्दी)' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  settings,
  onUpdateSettings,
  onExportChats,
  onClearAll,
  autoLocationEnabled = true,
  onToggleAutoLocation,
  locationLabel,
  timezone,
  locating = false,
  locationError,
  onDetectGps,
  speakingId,
  loadingSpeechId,
  onPreviewVoice,
  updateAvailable = false,
  checkingUpdate = false,
  updatingApp = false,
  onCheckUpdate,
  onApplyUpdate,
}) => {
  if (!open) return null;

  const themes: Array<{ id: ThemeMode; label: string; icon: React.ReactNode }> = [
    { id: 'light', label: 'Light', icon: <Sun className="h-4 w-4" /> },
    { id: 'dark', label: 'Dark', icon: <Moon className="h-4 w-4" /> },
    { id: 'system', label: 'System', icon: <Monitor className="h-4 w-4" /> },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-[#0f0f11]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-black/[0.08] px-6 py-4 dark:border-white/[0.08]">
          <h2 className="font-display text-lg font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="custom-scrollbar flex-1 space-y-6 overflow-y-auto p-6">
          {/* Display Name */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
              Your name (optional)
            </label>
            <input
              type="text"
              maxLength={30}
              value={settings.userName}
              onChange={(e) => onUpdateSettings({ userName: e.target.value })}
              placeholder="Shown in greeting"
              className="w-full rounded-xl bg-[#f0f4f9] px-3.5 py-2.5 text-sm text-[#1f1f1f] outline-none focus:ring-2 focus:ring-[#1a73e8]/50 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
            />
          </div>

          {/* Theme */}
          <div>
            <div className="mb-2 text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
              Theme
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#f0f4f9] p-1 dark:bg-[#1c1c1f]">
              {themes.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: t.id })}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition-colors ${
                    settings.theme === t.id
                      ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-black dark:text-[#f4f4f5]'
                      : 'text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-[#e3e3e3]'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Reply language */}
          <div>
            <div className="mb-2 text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
              Preferred reply language
            </div>
            <div className="grid grid-cols-2 gap-2">
              {LANGUAGES.map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => onUpdateSettings({ language: lang.id })}
                  className={`min-h-[40px] rounded-xl px-3 text-xs font-medium transition-colors ${
                    settings.language === lang.id
                      ? 'bg-[#d3e3fd] text-[#041e49] dark:bg-[#27272a] dark:text-[#f4f4f5]'
                      : 'bg-[#f0f4f9] text-[#1f1f1f] hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          {/* Auto-speak replies */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                Read replies aloud automatically
              </div>
              <div className="text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                Speak assistant answers after they finish streaming
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoSpeak}
              onClick={() => onUpdateSettings({ autoSpeak: !settings.autoSpeak })}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                settings.autoSpeak ? 'bg-[#1a73e8] dark:bg-[#f4f4f5]' : 'bg-black/20 dark:bg-white/20'
              }`}
            >
              <span
                className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  settings.autoSpeak ? 'left-6' : 'left-1'
                }`}
              />
            </button>
          </div>

          {/* Realistic Voices Picker */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                Voice &amp; Talking (8 Clear Voices)
              </p>
              <span className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                Real-sounding HD audio
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {VOICE_PERSONAS.map((v) => {
                const isSelected = (settings.selectedVoiceId || DEFAULT_VOICE_ID) === v.id;
                const previewKey = `preview_${v.id}`;
                const isPlaying = speakingId === previewKey;
                const isLoading = loadingSpeechId === previewKey;
                return (
                  <div
                    key={v.id}
                    className={`flex items-center justify-between gap-2 rounded-2xl p-2.5 transition-colors ${
                      isSelected
                        ? 'bg-[#e8f0fe] ring-1 ring-[#1a73e8]/50 dark:bg-[#27272a]/60 dark:ring-white/[0.25]/50'
                        : 'bg-[#f0f4f9] hover:bg-[#e4ebf3] dark:bg-[#1c1c1f] dark:hover:bg-[#27272a]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ selectedVoiceId: v.id })}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-block h-2 w-2 shrink-0 rounded-full bg-gradient-to-tr ${v.accentClass}`}
                        />
                        <span className="truncate text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                          {v.name}
                        </span>
                        <span className="text-[10px] font-medium text-[#5f6368] dark:text-[#a1a1aa]">
                          · {v.gender === 'male' ? 'M' : 'F'}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[10.5px] text-[#5f6368] dark:text-[#a1a1aa]">
                        {v.toneTag} · {v.langLabel}
                      </p>
                    </button>
                    {onPreviewVoice && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateSettings({ selectedVoiceId: v.id });
                          onPreviewVoice(v.id, v.previewText);
                        }}
                        aria-label={isPlaying ? `Stop ${v.name} preview` : `Preview ${v.name} voice`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#1a73e8] shadow-sm transition-colors hover:bg-[#d2e3fc] dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:hover:bg-[#323236]"
                      >
                        {isLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : isPlaying ? (
                          <Square className="h-3 w-3 fill-current" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Auto Location & Time */}
          {onToggleAutoLocation && (
            <div className="space-y-2.5 rounded-2xl bg-[#f0f4f9] p-4 dark:bg-[#1c1c1f]">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]" />
                  <div>
                    <p className="text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                      Auto location &amp; local time
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                      {autoLocationEnabled
                        ? locationLabel || 'Detecting city automatically...'
                        : 'Off — weather uses asked city'}
                      {timezone ? ` · ${timezone}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoLocationEnabled}
                  onClick={() => onToggleAutoLocation(!autoLocationEnabled)}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                    autoLocationEnabled ? 'bg-[#1a73e8] dark:bg-[#f4f4f5]' : 'bg-black/20 dark:bg-white/20'
                  }`}
                >
                  <span
                    className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      autoLocationEnabled ? 'left-6' : 'left-1'
                    }`}
                  />
                </button>
              </div>
              {autoLocationEnabled && onDetectGps && (
                <button
                  type="button"
                  onClick={onDetectGps}
                  disabled={locating}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-medium text-[#1a73e8] transition-colors hover:bg-[#e8f0fe] disabled:opacity-60 dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                >
                  {locating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <MapPin className="h-3.5 w-3.5" />
                  )}
                  <span>{locating ? 'Updating GPS...' : 'Use exact GPS location'}</span>
                </button>
              )}
              {locationError && (
                <p className="text-[11px] text-[#b3261e] dark:text-[#f28b82]">{locationError}</p>
              )}
            </div>
          )}

          {/* Customer Service */}
          <div className="rounded-2xl bg-[#f0f4f9] p-4 dark:bg-[#1c1c1f]">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
              <Mail className="h-4 w-4 text-[#1a73e8] dark:text-[#f4f4f5]" />
              <span>Customer Service &amp; Help</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#5f6368] dark:text-[#a1a1aa]">
              Facing any problem with your account, credits, billing, or app? Email us directly:
            </p>
            <a
              href="mailto:chanakaya.ai@gmail.com"
              className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1a73e8] underline dark:text-[#f4f4f5]"
            >
              chanakaya.ai@gmail.com
            </a>
          </div>

          {/* App Updates */}
          {(onCheckUpdate || onApplyUpdate) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#f0f4f9] p-4 dark:bg-[#1c1c1f]">
              <div className="flex items-start gap-2.5">
                <RefreshCw
                  className={`mt-0.5 h-4 w-4 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5] ${
                    checkingUpdate || updatingApp ? 'animate-spin' : ''
                  }`}
                />
                <div>
                  <p className="text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    App Updates
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                    {updateAvailable
                      ? 'New version ready — tap Update now to load latest fixes'
                      : 'Pulls latest version without deleting chats or login'}
                  </p>
                </div>
              </div>
              {updateAvailable && onApplyUpdate ? (
                <button
                  type="button"
                  onClick={onApplyUpdate}
                  disabled={updatingApp}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#1a73e8] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1557b0] disabled:opacity-60 dark:bg-[#f4f4f5] dark:text-black"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${updatingApp ? 'animate-spin' : ''}`} />
                  <span>{updatingApp ? 'Updating...' : 'Update now'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onCheckUpdate}
                  disabled={checkingUpdate}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-medium text-[#1a73e8] transition-colors hover:bg-[#e8f0fe] disabled:opacity-60 dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                  <span>{checkingUpdate ? 'Checking...' : 'Check for updates'}</span>
                </button>
              )}
            </div>
          )}

          {/* Data actions */}
          <div className="space-y-2 border-t border-black/[0.08] pt-4 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={onExportChats}
              className="flex min-h-[42px] w-full items-center gap-3 rounded-xl bg-[#f0f4f9] px-4 py-2 text-sm font-medium text-[#1f1f1f] transition-colors hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
            >
              <Download className="h-4 w-4" />
              <span>Export chat history (.json)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClearAll();
                onClose();
              }}
              className="flex min-h-[42px] w-full items-center gap-3 rounded-xl px-4 py-2 text-sm font-medium text-[#b3261e] transition-colors hover:bg-[#fce8e6] dark:text-[#f28b82] dark:hover:bg-[#3c2322]"
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear all chats & data</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
