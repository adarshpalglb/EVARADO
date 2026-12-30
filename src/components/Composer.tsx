import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  AudioLines,
  Camera,
  FileDown,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Square,
  Terminal,
  Wand2,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { AttachmentItem, LanguageMode } from '../lib/types';
import { LiveCameraModal } from './LiveCameraModal';

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  attachments: AttachmentItem[];
  onAddFiles: (files: FileList) => void;
  onRemoveAttachment: (id: string) => void;
  useSearch: boolean;
  onToggleSearch: () => void;
  codexMode?: boolean;
  onToggleCodex?: () => void;
  onOpenLiveVoice: () => void;
  onOpenStudio: () => void;
  onOpenImageLab?: () => void;
  onOpenNotesPdf?: () => void;
  placeholder: string;
  language: LanguageMode;
  disabled?: boolean;
  authLocked?: boolean;
  onRequireAuth?: () => void;
  onOpenPolicies?: () => void;
  onShowToast?: (msg: string) => void;
  imageMode?: boolean;
  imageStyle?: string;
  imageRatio?: string;
  onToggleImageMode?: (next?: boolean, style?: string, ratio?: string) => void;
  onChangeImageStyle?: (style: string) => void;
  onChangeImageRatio?: (ratio: string) => void;
  composerInputRef?: React.RefObject<HTMLTextAreaElement | null>;
}

interface SlashCommandItem {
  cmd: string;
  label: string;
  desc: string;
  insert: string;
  action?: 'image' | 'poster' | 'logo';
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  { cmd: '/image', label: 'Create Image', desc: 'Generate real HD photo or artwork in chat', insert: '', action: 'image' },
  { cmd: '/poster', label: 'Design Poster', desc: 'Bold event, YouTube or promo poster in chat', insert: '', action: 'poster' },
  { cmd: '/logo', label: 'Create Logo', desc: 'Clean modern brand logo inside chat', insert: '', action: 'logo' },
  { cmd: '/video-prompt', label: 'Video Prompt', desc: 'Cinematic prompt for Sora / Veo / Runway / Kling', insert: '/video-prompt ' },
  { cmd: '/audio-prompt', label: 'Audio / Music Prompt', desc: 'Song, BGM or voiceover prompt for Suno / Udio', insert: '/audio-prompt ' },
  { cmd: '/image-prompt', label: 'Image Prompt Writer', desc: 'Detailed Midjourney / Flux / SDXL prompt', insert: '/image-prompt ' },
  { cmd: '/7marks', label: '7 Marks Exam Answer', desc: 'Full 550–750 word theory answer with headings', insert: '/7marks ' },
  { cmd: '/10marks', label: '10 Marks Long Answer', desc: 'Complete 900–1250 word scoring answer', insert: '/10marks ' },
  { cmd: '/200words', label: 'Exact 200 Words', desc: 'Crisp reply strictly around 200 words', insert: '/200words ' },
  { cmd: '/explain', label: 'Easy Human Explain', desc: 'Simple friendly explanation with daily-life example', insert: '/explain ' },
];

const IMAGE_STYLES = ['Photo', 'Poster', 'Logo', 'Anime', '3D'];
const IMAGE_RATIOS = ['1:1', '16:9', '9:16', '4:3'];

export const Composer: React.FC<ComposerProps> = ({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  attachments,
  onAddFiles,
  onRemoveAttachment,
  useSearch,
  onToggleSearch,
  codexMode = false,
  onToggleCodex,
  onOpenLiveVoice,
  onOpenStudio,
  onOpenImageLab,
  onOpenNotesPdf,
  placeholder,
  language,
  disabled = false,
  authLocked = false,
  onRequireAuth,
  onOpenPolicies,
  onShowToast,
  imageMode = false,
  imageStyle = 'Photo',
  imageRatio = '1:1',
  onToggleImageMode,
  onChangeImageStyle,
  onChangeImageRatio,
  composerInputRef,
}) => {
  const internalTextareaRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = composerInputRef ?? internalTextareaRef;
  const imageInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [commandsOpen, setCommandsOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [typePulseKey, setTypePulseKey] = useState(0);
  const [isTyping, setIsTyping] = useState(false);
  const typingTimerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const maxRecordTimerRef = useRef<number | null>(null);

  // Auto-resize textarea cleanly without forcing unnecessary jump on clear
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!value) {
      el.style.height = 'auto';
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  const keepBottomLocked = () => {
    if (typeof window === 'undefined') return;
    window.scrollTo(0, 0);
    window.setTimeout(() => window.scrollTo(0, 0), 80);
    window.setTimeout(() => window.scrollTo(0, 0), 240);
  };

  const cleanupDictation = () => {
    if (maxRecordTimerRef.current) {
      window.clearTimeout(maxRecordTimerRef.current);
      maxRecordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  };

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      cleanupDictation();
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    };
  }, []);

  const handleTextChange = (nextVal: string) => {
    onChange(nextVal);
    if (nextVal.startsWith('/') && !nextVal.includes(' ')) {
      setCommandsOpen(true);
    } else if (commandsOpen && (!nextVal.startsWith('/') || nextVal.includes(' '))) {
      setCommandsOpen(false);
    }
    setIsTyping(true);
    setTypePulseKey((k) => k + 1);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => setIsTyping(false), 650);
  };

  const slashQuery = value.startsWith('/') && !value.includes(' ') ? value.toLowerCase() : '';
  const filteredCommands = slashQuery
    ? SLASH_COMMANDS.filter(
        (c) => c.cmd.includes(slashQuery) || c.label.toLowerCase().includes(slashQuery.slice(1))
      )
    : SLASH_COMMANDS;

  const applySlashCommand = (item: SlashCommandItem) => {
    setCommandsOpen(false);
    if (item.action === 'image') {
      onChange('');
      onToggleImageMode?.(true, 'Photo', imageRatio);
    } else if (item.action === 'poster') {
      onChange('');
      onToggleImageMode?.(true, 'Poster', '9:16');
    } else if (item.action === 'logo') {
      onChange('');
      onToggleImageMode?.(true, 'Logo', '1:1');
    } else {
      onChange(item.insert);
    }
    window.setTimeout(() => textareaRef.current?.focus(), 30);
  };

  const transcribeDictationBlob = async (blob: Blob, mimeType: string, baseText: string) => {
    if (blob.size < 600) {
      onShowToast?.('Kuch sunai nahi diya — thoda zor se bolkar try karein.');
      return;
    }
    setIsTranscribing(true);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.emailVerified) {
        onRequireAuth?.();
        return;
      }
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          const idx = result.indexOf(',');
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Audio read error'));
        reader.readAsDataURL(blob);
      });
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/audio/transcribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ audioBase64: base64, mimeType, language }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Voice transcription failed');
      }
      const spoken = (data.text || '').trim();
      if (spoken) {
        handleTextChange(baseText + spoken);
      } else {
        onShowToast?.('Kuch sunai nahi diya — dobara bolkar try karein.');
      }
    } catch (err) {
      onShowToast?.(err instanceof Error ? err.message : 'Microphone error. Please try again.');
    } finally {
      setIsTranscribing(false);
    }
  };

  const toggleVoiceInput = async () => {
    if (authLocked && onRequireAuth) {
      onRequireAuth();
      return;
    }
    if (isTranscribing) return;

    if (isListening) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          cleanupDictation();
        }
      } else {
        recognitionRef.current?.stop();
      }
      setIsListening(false);
      return;
    }

    const baseText = value ? `${value.trim()} ` : '';

    // Primary: reliable MediaRecorder + Gemini 3.5 Transcribe (works across browsers & iframes)
    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices?.getUserMedia &&
      typeof MediaRecorder !== 'undefined'
    ) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        mediaStreamRef.current = stream;
        const candidates = [
          'audio/webm;codecs=opus',
          'audio/webm',
          'audio/mp4',
          'audio/ogg;codecs=opus',
          'audio/ogg',
        ];
        const mimeType = candidates.find((m) => {
          try {
            return MediaRecorder.isTypeSupported(m);
          } catch {
            return false;
          }
        }) || '';
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 })
          : new MediaRecorder(stream);
        audioChunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };
        recorder.onstop = () => {
          const usedMime = recorder.mimeType || mimeType || 'audio/webm';
          const blob = new Blob(audioChunksRef.current, { type: usedMime });
          audioChunksRef.current = [];
          cleanupDictation();
          setIsListening(false);
          void transcribeDictationBlob(blob, usedMime, baseText);
        };
        mediaRecorderRef.current = recorder;
        setIsListening(true);
        recorder.start(250);
        onShowToast?.('Boliye... khatam hone par mic dobara tap karein');
        maxRecordTimerRef.current = window.setTimeout(() => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
          }
        }, 25000);
        return;
      } catch (err) {
        cleanupDictation();
        setIsListening(false);
        const name = (err as Error)?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          onShowToast?.('Microphone blocked! Browser address bar me mic permission Allow karein.');
          return;
        }
        onShowToast?.('Microphone start nahi ho paya.');
        return;
      }
    }

    // Fallback: Web Speech API
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      onShowToast?.('Voice input is not supported in this browser.');
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = language === 'hi' ? 'hi-IN' : language === 'hinglish' ? 'en-IN' : 'en-US';

    rec.onresult = (event) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      handleTextChange(baseText + transcript);
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);

    recognitionRef.current = rec;
    setIsListening(true);
    try {
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const canSend = (value.trim().length > 0 || attachments.length > 0) && !disabled;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (isStreaming) return;
      if (authLocked && onRequireAuth) {
        onRequireAuth();
        return;
      }
      if (canSend) onSend();
    }
  };

  return (
    <div className="relative z-30 w-full shrink-0 border-t border-slate-900/10 bg-[#f6f8fa] pt-2 shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.12)] dark:border-white/[0.1] dark:bg-[#060708] dark:shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.65)]">
      <div className="pb-safe mx-auto w-full max-w-[820px] px-2.5 pt-1 sm:px-5">
      {authLocked && onRequireAuth && (
        <div className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-[#76b900]/35 bg-[#76b900]/10 px-4 py-2 text-xs text-slate-900 backdrop-blur-md dark:text-[#f3f4f6]">
          <span className="flex items-center gap-2 font-medium">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#5a9400] dark:text-[#76b900]" />
            <span>Sign in or create an account to chat with EVARADO.</span>
          </span>
          <button
            type="button"
            onClick={onRequireAuth}
            className="shrink-0 rounded-md bg-[#76b900] px-3.5 py-1 text-[11px] font-bold text-[#060708] transition-colors hover:bg-[#8ad300]"
          >
            Sign in
          </button>
        </div>
      )}
      {(attachMenuOpen || commandsOpen) && (
        <div
          className="fixed inset-0 z-30"
          onClick={() => {
            setAttachMenuOpen(false);
            setCommandsOpen(false);
          }}
          aria-hidden="true"
        />
      )}

      {/* Slash Commands Palette */}
      {commandsOpen && filteredCommands.length > 0 && (
        <div className="absolute bottom-full left-3 right-3 z-50 mb-2 mx-auto max-w-[780px] overflow-hidden rounded-2xl border border-slate-900/12 bg-white/98 p-1.5 shadow-2xl backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#0e1114]/98">
          <div className="flex items-center justify-between px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9ca3af]">
            <span>Commands — Poster, Image, Video/Audio Prompt, Exam</span>
            <button
              type="button"
              onClick={() => setCommandsOpen(false)}
              className="rounded px-1.5 py-0.5 text-[10px] hover:bg-black/5 dark:hover:bg-white/10"
            >
              ESC
            </button>
          </div>
          <div className="custom-scrollbar grid max-h-60 grid-cols-1 gap-0.5 overflow-y-auto sm:grid-cols-2">
            {filteredCommands.map((item) => (
              <button
                key={item.cmd}
                type="button"
                onClick={() => applySlashCommand(item)}
                className="flex items-start gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[#76b900]/12 dark:hover:bg-[#76b900]/15"
              >
                <span className="mt-0.5 shrink-0 rounded bg-[#76b900]/15 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-[#3f6212] dark:text-[#a8ee3b]">
                  {item.cmd}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                    {item.label}
                  </div>
                  <div className="truncate text-[10.5px] text-slate-500 dark:text-[#9ca3af]">
                    {item.desc}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <div
        className={`relative z-40 rounded-2xl border transition-colors ${
          imageMode || useSearch || isTyping || isListening
            ? 'border-[#76b900]/65 shadow-[0_0_0_1px_rgba(118,185,0,0.22),0_12px_36px_-18px_rgba(118,185,0,0.4)]'
            : 'border-slate-900/12 focus-within:border-[#76b900]/75 dark:border-white/[0.12] dark:focus-within:border-[#76b900]/75'
        } bg-white/95 dark:bg-[#0e1114]/95`}
      >
        <div className="relative rounded-2xl px-3 py-2.5 backdrop-blur-md sm:px-4">
          {/* Inline ChatGPT-style Image Mode bar */}
          {imageMode && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#76b900]/35 bg-[#76b900]/[0.09] px-2.5 py-1.5 dark:bg-[#76b900]/[0.12]">
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#365314] dark:text-[#b4f24a]">
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Image Mode</span>
                </span>
                {IMAGE_STYLES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => onChangeImageStyle?.(st)}
                    className={`rounded-md px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                      imageStyle === st
                        ? 'bg-[#76b900] text-[#060708]'
                        : 'bg-white/70 text-slate-700 hover:bg-white dark:bg-black/35 dark:text-[#d1d5db] dark:hover:bg-black/60'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                {IMAGE_RATIOS.map((rt) => (
                  <button
                    key={rt}
                    type="button"
                    onClick={() => onChangeImageRatio?.(rt)}
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                      imageRatio === rt
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-[#060708]'
                        : 'text-slate-600 hover:bg-white/60 dark:text-[#cbd5e1] dark:hover:bg-white/10'
                    }`}
                  >
                    {rt}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onToggleImageMode?.(false)}
                  aria-label="Exit Image Mode"
                  title="Exit Image Mode"
                  className="ml-1 flex h-5 w-5 items-center justify-center rounded-full text-slate-600 hover:bg-black/10 dark:text-[#d1d5db] dark:hover:bg-white/15"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          {/* Attached files preview row */}
          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2 px-1">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="relative flex items-center gap-2 overflow-hidden rounded-2xl bg-white pr-2.5 shadow-sm ring-1 ring-black/[0.06] dark:bg-[#1c1c1f] dark:ring-white/[0.08]"
                >
                  {att.previewUrl && att.mimeType.startsWith('image/') ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="h-12 w-12 object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#27272a] dark:text-[#f4f4f5]">
                      <FileText className="h-5 w-5" />
                    </div>
                  )}
                  <span className="max-w-[140px] truncate text-xs font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                    {att.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(att.id)}
                    aria-label={`Remove ${att.name}`}
                    className="flex h-6 w-6 items-center justify-center rounded-full text-[#444746] hover:bg-black/10 dark:text-[#d4d4d8] dark:hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Textarea */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onFocus={keepBottomLocked}
            onChange={(e) => handleTextChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              isTranscribing
                ? 'Converting voice to text...'
                : isListening
                  ? 'Listening... tap mic again when done'
                  : imageMode
                    ? `Describe your ${imageStyle.toLowerCase()} (${imageRatio})... e.g. Diwali poster with glowing diyas`
                  : codexMode
                    ? 'EVARADO Codex: write, debug, or verify code...'
                  : useSearch
                    ? 'Search the live web with EVARADO...'
                    : `${placeholder}  (Type / for commands)`
            }
            disabled={disabled}
            aria-label="Message input"
            className="custom-scrollbar block max-h-[160px] min-h-[40px] w-full resize-none bg-transparent px-2 py-2 text-[0.975rem] leading-relaxed text-[#1f1f1f] placeholder-[#5f6368] outline-none dark:text-[#f4f4f5] dark:placeholder-[#9aa0a6]"
          />

          {/* Bottom toolbar row */}
          <div className="mt-1 flex items-center justify-between gap-1.5">
            {/* Left tools */}
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
              {/* + Upload menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (authLocked && onRequireAuth) {
                      onRequireAuth();
                      return;
                    }
                    setAttachMenuOpen((v) => !v);
                  }}
                  aria-label="Attach files"
                  title="Add photos or files"
                  className="flex h-10 w-10 items-center justify-center rounded-full text-[#444746] transition-colors hover:bg-black/[0.06] focus-visible:outline-2 focus-visible:outline-[#1a73e8] dark:text-[#d4d4d8] dark:hover:bg-white/[0.08]"
                >
                  <Plus className={`h-5 w-5 transition-transform ${attachMenuOpen ? 'rotate-45' : ''}`} />
                </button>

                {attachMenuOpen && (
                  <div className="absolute bottom-12 left-0 z-50 w-64 overflow-hidden rounded-2xl bg-white py-1.5 shadow-2xl ring-1 ring-black/10 dark:bg-[#0f0f11] dark:ring-white/15">
                      <button
                        type="button"
                        onClick={() => {
                          setAttachMenuOpen(false);
                          imageInputRef.current?.click();
                        }}
                        className="flex min-h-[42px] w-full items-center gap-3 px-4 py-2 text-left text-sm text-[#1f1f1f] hover:bg-[#f0f4f9] dark:text-[#f4f4f5] dark:hover:bg-[#2e2e32]"
                      >
                        <ImageIcon className="h-4 w-4 text-[#1a73e8] dark:text-[#f4f4f5]" />
                        <span>Upload image</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAttachMenuOpen(false);
                          setCameraOpen(true);
                        }}
                        className="flex min-h-[42px] w-full items-center gap-3 px-4 py-2 text-left text-sm text-[#1f1f1f] hover:bg-[#f0f4f9] dark:text-[#f4f4f5] dark:hover:bg-[#2e2e32]"
                      >
                        <Camera className="h-4 w-4 text-[#188038] dark:text-[#81c995]" />
                        <span>Camera (Live photo)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAttachMenuOpen(false);
                          docInputRef.current?.click();
                        }}
                        className="flex min-h-[42px] w-full items-center gap-3 px-4 py-2 text-left text-sm text-[#1f1f1f] hover:bg-[#f0f4f9] dark:text-[#f4f4f5] dark:hover:bg-[#2e2e32]"
                      >
                        <FileText className="h-4 w-4 text-[#b06000] dark:text-[#fdd663]" />
                        <span>Upload file</span>
                      </button>
                      <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />
                      <div className="px-4 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#71717a]">
                        Image &amp; Study Tools
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAttachMenuOpen(false);
                          if (onToggleImageMode) {
                            onToggleImageMode(true, 'Photo', imageRatio);
                          } else {
                            onOpenStudio();
                          }
                        }}
                        className="flex min-h-[42px] w-full items-center gap-3 px-4 py-2 text-left text-sm font-medium text-[#437100] hover:bg-[#f0f4f9] dark:text-[#b4f24a] dark:hover:bg-[#2e2e32]"
                      >
                        <Wand2 className="h-4 w-4 shrink-0" />
                        <span>Create image (in chat)</span>
                      </button>
                      {onOpenImageLab && (
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            onOpenImageLab();
                          }}
                          className="flex min-h-[42px] w-full items-center gap-3 px-4 py-2 text-left text-sm font-medium text-[#1f1f1f] hover:bg-[#f0f4f9] dark:text-[#f4f4f5] dark:hover:bg-[#2e2e32]"
                        >
                          <Sparkles className="h-4 w-4 shrink-0 text-[#d97706] dark:text-[#f4f4f5]" />
                          <span className="truncate">Compress / Fix Lighting</span>
                        </button>
                      )}
                      {onOpenNotesPdf && (
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            onOpenNotesPdf();
                          }}
                          className="flex min-h-[42px] w-full items-center gap-3 px-4 py-2 text-left text-sm font-medium text-[#1f1f1f] hover:bg-[#f0f4f9] dark:text-[#f4f4f5] dark:hover:bg-[#2e2e32]"
                        >
                          <FileDown className="h-4 w-4 shrink-0 text-[#d93025] dark:text-[#f28b82]" />
                          <span>YouTube Notes PDF</span>
                        </button>
                      )}
                    </div>
                )}
              </div>

              {/* Web search grounding toggle */}
              <button
                type="button"
                onClick={onToggleSearch}
                aria-pressed={useSearch}
                title={useSearch ? 'Live web search enabled' : 'Enable live web search'}
                className={`relative inline-flex h-8.5 items-center gap-1 rounded-lg border px-2 text-xs font-medium whitespace-nowrap transition-all focus-visible:outline-2 focus-visible:outline-[#76b900] sm:gap-1.5 sm:px-2.5 ${
                  useSearch
                    ? 'border-[#76b900]/55 bg-[#76b900]/15 text-[#437100] dark:text-[#b4f24a]'
                    : 'border-slate-900/10 text-slate-600 hover:text-slate-900 dark:border-white/10 dark:text-[#a3a8ae] dark:hover:text-white'
                }`}
              >
                <span className="relative flex h-3.5 w-3.5 items-center justify-center">
                  {useSearch && (
                    <span
                      aria-hidden="true"
                      className="ovysha-radar-ring pointer-events-none absolute -inset-1 rounded-full border border-transparent border-t-[#76b900] border-r-emerald-400"
                    />
                  )}
                  <Globe className="h-3.5 w-3.5" />
                </span>
                <span className="hidden min-[380px]:inline">{useSearch ? 'Live Search' : 'Search'}</span>
              </button>

              {/* Dedicated EVARADO Codex coding toggle */}
              {onToggleCodex && (
                <button
                  type="button"
                  onClick={onToggleCodex}
                  aria-pressed={codexMode}
                  title={
                    codexMode
                      ? 'EVARADO Codex active (deep verified coding)'
                      : 'Enable EVARADO Codex coding mode'
                  }
                  className={`inline-flex h-8.5 items-center gap-1 rounded-lg border px-2 text-xs font-medium whitespace-nowrap transition-all focus-visible:outline-2 focus-visible:outline-[#76b900] sm:gap-1.5 sm:px-2.5 ${
                    codexMode
                      ? 'border-cyan-500/55 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                      : 'border-slate-900/10 text-slate-600 hover:text-slate-900 dark:border-white/10 dark:text-[#a3a8ae] dark:hover:text-white'
                  }`}
                >
                  <Terminal className="h-3.5 w-3.5" />
                  <span className="hidden min-[380px]:inline">Codex</span>
                </button>
              )}

              {/* Slash Commands quick button */}
              <button
                type="button"
                onClick={() => setCommandsOpen((v) => !v)}
                aria-expanded={commandsOpen}
                title="Commands (/image, /poster, /video-prompt, /7marks, /200words...)"
                className={`inline-flex h-8.5 items-center gap-1 rounded-lg border px-2 text-xs font-semibold whitespace-nowrap transition-all focus-visible:outline-2 focus-visible:outline-[#76b900] ${
                  commandsOpen
                    ? 'border-[#76b900]/60 bg-[#76b900]/15 text-[#437100] dark:text-[#b4f24a]'
                    : 'border-slate-900/10 text-slate-600 hover:text-slate-900 dark:border-white/10 dark:text-[#a3a8ae] dark:hover:text-white'
                }`}
              >
                <span className="font-mono text-[11px] font-bold">/</span>
                <span className="hidden sm:inline">Commands</span>
              </button>

              {/* Hidden file inputs */}
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) onAddFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) onAddFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={docInputRef}
                type="file"
                accept=".pdf,.txt,.md,.csv,.json,application/pdf,text/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) onAddFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            {/* Right tools */}
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => void toggleVoiceInput()}
                disabled={isTranscribing}
                aria-label={isListening ? 'Stop voice input' : isTranscribing ? 'Transcribing audio' : 'Use microphone'}
                title={isListening ? 'Tap to finish speaking' : isTranscribing ? 'Converting voice...' : 'Voice dictation'}
                className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[#1a73e8] disabled:opacity-60 ${
                  isListening
                    ? 'animate-pulse bg-[#fce8e6] text-[#b3261e] dark:bg-[#601410] dark:text-[#f2b8b5]'
                    : 'text-[#444746] hover:bg-black/[0.06] dark:text-[#d4d4d8] dark:hover:bg-white/[0.08]'
                }`}
              >
                {isTranscribing ? (
                  <Loader2 className="h-5 w-5 animate-spin text-[#1a73e8] dark:text-[#f4f4f5]" />
                ) : isListening ? (
                  <MicOff className="h-5 w-5" />
                ) : (
                  <Mic className="h-5 w-5" />
                )}
              </button>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop generating"
                  title="Stop generating"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white transition-transform hover:scale-105 active:scale-95 dark:bg-white dark:text-[#060708]"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : canSend ? (
                <button
                  type="button"
                  onClick={() => {
                    if (authLocked && onRequireAuth) {
                      onRequireAuth();
                      return;
                    }
                    onSend();
                  }}
                  aria-label="Send message"
                  title="Send"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#76b900] text-[#060708] shadow-sm transition-all hover:bg-[#8ad300] active:scale-95"
                >
                  <ArrowUp className="h-4.5 w-4.5 stroke-[2.5]" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (authLocked && onRequireAuth) {
                      onRequireAuth();
                      return;
                    }
                    onOpenLiveVoice();
                  }}
                  aria-label="Start live voice chat"
                  title="Live voice chat"
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#76b900] text-[#060708] transition-all hover:bg-[#8ad300] active:scale-95"
                >
                  <AudioLines className="h-4.5 w-4.5" />
                </button>
              )}
            </div>
          </div>

          {/* Subtle reactive bottom energy whisper while typing */}
          {typePulseKey > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden rounded-[26.5px]"
            >
              <div
                key={typePulseKey}
                className="ovysha-typing-beam absolute bottom-0 left-6 right-6 h-[2px] rounded-full"
              />
            </div>
          )}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-[#8b949e]">
        <span>Double-check important replies.</span>
        {onOpenPolicies && (
          <>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onOpenPolicies}
              className="hover:text-[#5a9400] hover:underline dark:hover:text-[#76b900]"
            >
              Policies &amp; Terms
            </button>
          </>
        )}
      </div>

      <LiveCameraModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => {
          const dt = new DataTransfer();
          dt.items.add(file);
          onAddFiles(dt.files);
          onShowToast?.('Live photo attached!');
        }}
        onFallbackUpload={() => cameraInputRef.current?.click()}
      />
      </div>
    </div>
  );
};
