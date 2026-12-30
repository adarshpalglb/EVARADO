import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  Globe,
  Image as ImageIcon,
  Maximize2,
  Pencil,
  RotateCcw,
  Share2,
  Square,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  X,
} from 'lucide-react';
import { ChatMessage } from '../lib/types';
import {
  extractWebProjectFromMessage,
  ProjectFile,
  stripWebDocCodeBlockForChat,
} from '../lib/projectFiles';
import { LuminaStar } from './LuminaStar';
import { MarkdownRenderer } from './MarkdownRenderer';
import { WebStudioPanel } from './WebStudioPanel';
import { extractYouTubeUrl } from '../lib/notesPdf';

interface MessageItemProps {
  message: ChatMessage;
  isStreaming?: boolean;
  isSearching?: boolean;
  isSpeaking?: boolean;
  onCopy: (text: string) => void;
  onSpeak: (id: string, text: string) => void;
  onFeedback: (id: string, value: 'up' | 'down') => void;
  onRegenerate?: () => void;
  onEditMessage?: (message: ChatMessage, newText: string) => void;
  onShare: (text: string) => void;
  onFollowup?: (question: string) => void;
  onTransform?: (text: string, mode: string) => Promise<string | null>;
  onIterateWebsite?: (instruction: string, currentHtml: string, title: string) => void;
  onOpenBuilderWithSite?: (title: string, html: string) => void;
  onConvertYouTubeToPdf?: (url: string) => void;
  onShowToast?: (msg: string) => void;
}

const TRANSFORM_CHIPS: Array<{ id: string; label: string }> = [
  { id: 'easier', label: 'Aur easy' },
  { id: 'basic', label: 'Bilkul basic' },
  { id: 'example', label: 'Example do' },
  { id: 'bullets', label: 'Bullets' },
  { id: 'hinglish', label: 'Hinglish' },
  { id: 'formal', label: 'Formal' },
];

const STREAM_PHASES_SEARCH = [
  'Cross-checking multiple sources...',
  'Verifying latest facts...',
  'Writing verified reply...',
];

const STREAM_PHASES_THINKING = [
  'Verifying logic & details...',
  'Checking edge cases...',
  'Writing clear reply...',
];

const STREAM_PHASES_FAST = [
  'Checking...',
  'Writing reply...',
];

const IMAGE_GEN_PHASES = [
  'Creating image...',
  'Shaping composition...',
  'Painting lighting & colors...',
  'Refining fine details...',
  'Finishing touches...',
];

function getAspectClass(ratio?: string): string {
  switch (ratio) {
    case '16:9':
      return 'aspect-video max-w-xl';
    case '9:16':
      return 'aspect-[9/16] max-w-[290px]';
    case '4:3':
      return 'aspect-[4/3] max-w-lg';
    default:
      return 'aspect-square max-w-[380px]';
  }
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  isStreaming = false,
  isSearching = false,
  isSpeaking = false,
  onCopy,
  onSpeak,
  onFeedback,
  onRegenerate,
  onEditMessage,
  onShare,
  onFollowup,
  onTransform,
  onIterateWebsite,
  onOpenBuilderWithSite,
  onConvertYouTubeToPdf,
  onShowToast,
}) => {
  const [copied, setCopied] = useState(false);
  const [showThought, setShowThought] = useState(false);
  const [phaseIndex, setPhaseIndex] = useState(0);
  const [activeTransform, setActiveTransform] = useState<string | null>(null);
  const [transformLoading, setTransformLoading] = useState<string | null>(null);
  const [transformedText, setTransformedText] = useState<string | null>(null);
  const [studioViewMode, setStudioViewMode] = useState<'preview' | 'split' | 'code'>('preview');
  const [studioViewport, setStudioViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [editedFiles, setEditedFiles] = useState<ProjectFile[] | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [imgGenProgress, setImgGenProgress] = useState(8);
  const [imgGenPhase, setImgGenPhase] = useState(0);
  const [revealActive, setRevealActive] = useState(Boolean(message.justGenerated));
  const [imgLoadError, setImgLoadError] = useState(false);
  const [isEditingUserMsg, setIsEditingUserMsg] = useState(false);
  const [editDraft, setEditDraft] = useState('');
  const [userCopied, setUserCopied] = useState(false);

  const webProject = useMemo(() => {
    if (message.role !== 'assistant' || message.generatedImage || message.isError) return null;
    if (isStreaming && !/<\/html>/i.test(message.text)) return null;
    return extractWebProjectFromMessage(message.text);
  }, [message.role, message.generatedImage, message.isError, message.text, isStreaming]);

  const isStreamingWebDoc = useMemo(() => {
    if (!isStreaming || message.role !== 'assistant' || webProject) return false;
    return /(<!doctype\s+html|<html[\s>])/i.test(message.text);
  }, [isStreaming, message.role, message.text, webProject]);

  const displayProse = useMemo(() => {
    if (webProject) return stripWebDocCodeBlockForChat(message.text);
    if (isStreamingWebDoc) {
      const idx = message.text.search(/```(?:html|htm|xml)?\s*\r?\n\s*(?:<!doctype|<html)|<!doctype\s+html/i);
      return idx > 0 ? message.text.slice(0, idx).trim() : '';
    }
    return message.text;
  }, [webProject, isStreamingWebDoc, message.text]);

  useEffect(() => {
    setEditedFiles(null);
  }, [webProject?.entryHtml]);

  const phases = isSearching
    ? STREAM_PHASES_SEARCH
    : message.modelTier === 'thinking'
      ? STREAM_PHASES_THINKING
      : STREAM_PHASES_FAST;

  useEffect(() => {
    if (!isStreaming || message.text) {
      setPhaseIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setPhaseIndex((i) => (i + 1) % phases.length);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [isStreaming, message.text, phases.length]);

  useEffect(() => {
    if (!isStreaming || !message.isGeneratingImage || message.generatedImage) {
      setImgGenProgress(8);
      setImgGenPhase(0);
      return;
    }
    const started = Date.now();
    const progTimer = window.setInterval(() => {
      const elapsedSec = (Date.now() - started) / 1000;
      const eased = Math.min(94, Math.round(8 + 86 * (1 - Math.exp(-elapsedSec / 6.5))));
      setImgGenProgress(eased);
      setImgGenPhase(Math.min(IMAGE_GEN_PHASES.length - 1, Math.floor(elapsedSec / 2.2)));
    }, 180);
    return () => window.clearInterval(progTimer);
  }, [isStreaming, message.isGeneratingImage, message.generatedImage]);

  useEffect(() => {
    setImgLoadError(false);
  }, [message.generatedImage?.url, message.generatedImage?.dataUrl]);

  useEffect(() => {
    if (!message.generatedImage || !message.justGenerated) return;
    setRevealActive(true);
    const doneTimer = window.setTimeout(() => setRevealActive(false), 1450);
    return () => window.clearTimeout(doneTimer);
  }, [message.generatedImage, message.justGenerated]);

  const handleCopy = () => {
    onCopy(message.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadSvg = () => {
    if (!message.generatedImage?.svg) return;
    const blob = new Blob([message.generatedImage.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${message.generatedImage.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'evarado-art'}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPng = async () => {
    const imgMeta = message.generatedImage;
    if (!imgMeta) return;
    const slug = imgMeta.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'evarado-art';
    const src = imgMeta.url || imgMeta.dataUrl;

    // Direct raster HD download when no SVG vector source is present
    if (!imgMeta.svg || imgMeta.provider === 'hd-photo') {
      try {
        const res = await fetch(src);
        if (!res.ok) throw new Error('Download failed');
        const blob = await res.blob();
        const ext = blob.type.includes('png') ? 'png' : blob.type.includes('svg') ? 'svg' : 'jpg';
        const objectUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objectUrl;
        a.download = `${slug}-hd.${ext}`;
        a.click();
        URL.revokeObjectURL(objectUrl);
        onShowToast?.('HD image downloaded!');
      } catch {
        const a = document.createElement('a');
        a.href = src;
        a.download = `${slug}-hd.jpg`;
        a.click();
      }
      return;
    }

    const svgText = imgMeta.svg;
    const vbMatch = svgText.match(/viewBox\s*=\s*["']\s*0\s+0\s+(\d+)\s+(\d+)\s*["']/i);
    const baseW = vbMatch ? Math.max(400, Number(vbMatch[1]) || 1024) : 1024;
    const baseH = vbMatch ? Math.max(400, Number(vbMatch[2]) || 768) : 768;
    const scale = Math.min(2, 2048 / Math.max(baseW, baseH));
    const targetW = Math.round(baseW * scale);
    const targetH = Math.round(baseH * scale);

    const img = new window.Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, targetW, targetH);
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${slug}-hd.png`;
        a.click();
        URL.revokeObjectURL(url);
      }, 'image/png');
    };
    img.src = imgMeta.dataUrl;
  };

  if (message.role === 'user') {
    const cleanEditableText = (() => {
      const iterMatch = message.text.match(
        /^Update the website "([^"]+)"[\s\S]*?\n\nRequested update:\n([\s\S]*?)\n\nOutput the complete updated HTML/
      );
      return iterMatch ? iterMatch[2].trim() : message.text;
    })();

    const startEdit = () => {
      setEditDraft(cleanEditableText);
      setIsEditingUserMsg(true);
    };

    const submitEdit = () => {
      const next = editDraft.trim();
      if (!next) return;
      setIsEditingUserMsg(false);
      if (next === cleanEditableText) return;
      onEditMessage?.(message, next);
    };

    return (
      <div className="group animate-ovysha-rise flex flex-col items-end gap-1.5">
        {message.attachments && message.attachments.length > 0 && (
          <div className="flex max-w-[85%] flex-wrap justify-end gap-2 sm:max-w-[72%]">
            {message.attachments.map((att) =>
              att.previewUrl && att.mimeType.startsWith('image/') ? (
                <img
                  key={att.id}
                  src={att.previewUrl}
                  alt={att.name}
                  referrerPolicy="no-referrer"
                  className="max-h-52 max-w-full rounded-2xl object-cover ring-1 ring-black/10 dark:ring-white/10"
                />
              ) : (
                <div
                  key={att.id}
                  className="flex items-center gap-2 rounded-2xl bg-[#f0f4f9] px-3.5 py-2 text-xs text-[#1f1f1f] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                >
                  <FileText className="h-4 w-4 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]" />
                  <span className="max-w-[200px] truncate font-medium">{att.name}</span>
                </div>
              )
            )}
          </div>
        )}

        {isEditingUserMsg ? (
          <div className="w-full max-w-[92%] rounded-2xl border border-[#76b900]/55 bg-white p-3 shadow-lg dark:bg-[#0e1410] sm:max-w-[82%]">
            <textarea
              value={editDraft}
              onChange={(e) => setEditDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setIsEditingUserMsg(false);
                } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  submitEdit();
                }
              }}
              rows={Math.min(8, Math.max(2, editDraft.split('\n').length))}
              autoFocus
              aria-label="Edit your message"
              className="custom-scrollbar w-full resize-none bg-transparent text-[0.98rem] leading-relaxed text-slate-900 outline-none placeholder:text-slate-400 dark:text-[#f3f6f4]"
            />
            <div className="mt-2.5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditingUserMsg(false)}
                className="rounded-lg border border-slate-900/12 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/15 dark:text-[#d1d5db] dark:hover:bg-white/[0.08]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!editDraft.trim()}
                onClick={submitEdit}
                className="rounded-lg bg-[#76b900] px-3.5 py-1.5 text-xs font-bold text-[#060708] transition-colors hover:bg-[#8ad300] disabled:opacity-50"
              >
                Save &amp; Send
              </button>
            </div>
          </div>
        ) : (
          message.text && (
            <div className="max-w-[85%] whitespace-pre-wrap rounded-[22px] rounded-tr-md border border-emerald-700/15 bg-emerald-50/95 px-4 py-2.5 text-[0.98rem] leading-[1.52] text-slate-900 shadow-xs dark:border-[#76b900]/28 dark:bg-[#0e2214] dark:text-[#f3f6f4] sm:max-w-[74%]">
              {cleanEditableText}
            </div>
          )
        )}

        {!isEditingUserMsg && message.text && (
          <div className="flex items-center gap-1 pr-1 opacity-80 transition-opacity sm:opacity-65 sm:group-hover:opacity-100">
            <button
              type="button"
              onClick={() => {
                onCopy(cleanEditableText);
                setUserCopied(true);
                window.setTimeout(() => setUserCopied(false), 1600);
              }}
              aria-label="Copy message"
              title="Copy"
              className="flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-black/[0.06] hover:text-slate-900 dark:text-[#9ca3af] dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              {userCopied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-[#76b900]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
            {onEditMessage && (
              <button
                type="button"
                onClick={startEdit}
                aria-label="Edit message"
                title="Edit message"
                className="flex h-7 items-center gap-1 rounded-full px-2 text-[11px] font-medium text-slate-500 transition-colors hover:bg-black/[0.06] hover:text-slate-900 dark:text-[#9ca3af] dark:hover:bg-white/[0.08] dark:hover:text-white"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit</span>
              </button>
            )}
          </div>
        )}

        {message.text && onConvertYouTubeToPdf && (() => {
          const ytUrl = extractYouTubeUrl(message.text);
          if (!ytUrl) return null;
          return (
            <button
              type="button"
              onClick={() => onConvertYouTubeToPdf(ytUrl)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#76b900]/40 bg-[#76b900]/10 px-3 py-1.5 text-xs font-semibold text-[#437100] transition-colors hover:bg-[#76b900]/20 dark:text-[#b4f24a]"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span>Convert to Notes PDF</span>
            </button>
          );
        })()}
      </div>
    );
  }

  return (
    <div className="animate-evarado-edge-in w-full">
      <div className="min-w-0 w-full space-y-2.5">
        {/* Compact inline emblem shown only while actively streaming / thinking */}
        {isStreaming && (
          <div className="flex items-center gap-2 pb-0.5">
            <LuminaStar size={18} thinking />
            <span className="text-[11px] font-semibold tracking-wide text-emerald-700 dark:text-[#a8ee3b]">
              EVARADO
            </span>
          </div>
        )}
        {/* Optional collapsible reasoning summary */}
        {message.thought && (
          <div>
            <button
              type="button"
              onClick={() => setShowThought((v) => !v)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-medium text-[#444746] transition-colors hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#222225]"
            >
              {showThought ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <span>{isStreaming && !message.text ? 'Thinking...' : 'Show thinking'}</span>
            </button>

            {showThought && (
              <div className="mt-1.5 rounded-2xl bg-[#f8fafd] px-4 py-3 text-xs leading-relaxed text-[#444746] dark:bg-[#0f0f11] dark:text-[#d4d4d8]">
                <div className="whitespace-pre-wrap">{message.thought}</div>
              </div>
            )}
          </div>
        )}

        {/* Response content */}
        {message.isError ? (
          <div className="rounded-2xl border border-[#f2b8b5] bg-[#fce8e6]/60 px-4 py-3 text-sm text-[#8c1d18] dark:border-[#601410] dark:bg-[#3c2322] dark:text-[#f2b8b5]">
            {message.text}
          </div>
        ) : message.generatedImage ? (
          <div className="space-y-3">
            {message.text && <MarkdownRenderer content={message.text} />}
            <div className="max-w-xl overflow-hidden rounded-2xl border border-slate-900/10 bg-white shadow-md dark:border-white/[0.1] dark:bg-[#0e1114]">
              <div className="group relative overflow-hidden bg-[#060708]">
                {imgLoadError ? (
                  <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 px-6 py-8 text-center">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] text-[#9ca3af]">
                      <ImageIcon className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-white">
                        Old image preview unavailable
                      </p>
                      <p className="text-[11px] text-[#9ca3af]">
                        Generate a fresh clean watermark-free copy anytime.
                      </p>
                    </div>
                    {onRegenerate && (
                      <button
                        type="button"
                        onClick={onRegenerate}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#76b900] px-3 py-1.5 text-xs font-bold text-[#060708] transition-colors hover:bg-[#8ad300]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Regenerate Clean Image</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <img
                      src={message.generatedImage.url || message.generatedImage.dataUrl}
                      alt={message.generatedImage.title}
                      onClick={() => setLightboxOpen(true)}
                      onError={() => setImgLoadError(true)}
                      className={`max-h-[480px] w-full cursor-zoom-in object-contain transition-transform duration-300 group-hover:scale-[1.015] ${
                        revealActive ? 'img-gen-reveal' : ''
                      }`}
                    />
                    {revealActive && (
                      <div
                        aria-hidden="true"
                        className="img-gen-curtain pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-[#76b900]/18 to-[#060708]/88 backdrop-blur-xl"
                      >
                        <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#a8ee3b] to-transparent shadow-[0_0_20px_rgba(118,185,0,0.9)]" />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setLightboxOpen(true)}
                      aria-label="View full size image"
                      title="Full screen"
                      className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/55 text-white opacity-90 backdrop-blur-md transition-all hover:bg-black/80"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500 dark:text-[#9ca3af]">
                  <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[#5a9400] dark:text-[#76b900]" />
                  <span className="truncate font-semibold text-slate-900 dark:text-white">
                    {message.generatedImage.title}
                  </span>
                  <span className="rounded border border-[#76b900]/35 bg-[#76b900]/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#437100] dark:text-[#a8ee3b]">
                    {message.generatedImage.provider === 'hd-photo' ? 'HD Photo' : 'HD Vector'}
                    {message.generatedImage.ratio ? ` · ${message.generatedImage.ratio}` : ''}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleDownloadPng()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#76b900] px-3 py-1.5 text-xs font-bold text-[#060708] transition-colors hover:bg-[#8ad300]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download HD</span>
                  </button>
                  {message.generatedImage.svg && (
                    <button
                      type="button"
                      onClick={handleDownloadSvg}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-900/12 bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-200 dark:border-white/12 dark:bg-white/[0.06] dark:text-[#f3f4f6] dark:hover:bg-white/[0.12]"
                    >
                      <Download className="h-3 w-3" />
                      <span>SVG</span>
                    </button>
                  )}
                  {onRegenerate && (
                    <button
                      type="button"
                      onClick={onRegenerate}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-900/12 bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-200 dark:border-white/12 dark:bg-white/[0.06] dark:text-[#f3f4f6] dark:hover:bg-white/[0.12]"
                      title="Regenerate image"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              </div>
              {onFollowup && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-900/[0.06] px-3.5 py-2 dark:border-white/[0.06]">
                  {[
                    { label: 'More vibrant', prompt: 'Is image ke colors aur bright & vibrant banao' },
                    { label: 'Cinematic dark', prompt: 'Is image ko cinematic dark moody lighting aur glow me redesign karo' },
                    { label: 'Poster style', prompt: 'Ise bold eye-catching poster style me banao' },
                    { label: 'Minimal logo', prompt: 'Ise clean minimal modern logo style me redesign karo' },
                    { label: '16:9 Wide', prompt: 'Is image ko 16:9 wide cinematic ratio me dubara banao' },
                    { label: '9:16 Reel', prompt: 'Is image ko 9:16 vertical reel poster ratio me dubara banao' },
                  ].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => onFollowup(chip.prompt)}
                      className="rounded-md border border-slate-900/10 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-[#76b900]/55 hover:bg-[#76b900]/12 hover:text-[#3d6600] dark:border-white/10 dark:bg-white/[0.04] dark:text-[#d1d5db] dark:hover:border-[#76b900]/55 dark:hover:bg-[#76b900]/15 dark:hover:text-[#b4f24a]"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {lightboxOpen && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label={message.generatedImage.title}
                onClick={() => setLightboxOpen(false)}
                className="fixed inset-0 z-[90] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
              >
                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  aria-label="Close full image preview"
                  className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white hover:bg-black/90"
                >
                  <X className="h-5 w-5" />
                </button>
                <img
                  src={message.generatedImage.url || message.generatedImage.dataUrl}
                  alt={message.generatedImage.title}
                  onClick={(e) => e.stopPropagation()}
                  className="max-h-[88vh] max-w-[94vw] rounded-xl object-contain shadow-2xl"
                />
              </div>
            )}
          </div>
        ) : webProject ? (
          <div className="space-y-3">
            {displayProse && <MarkdownRenderer content={displayProse} />}
            <WebStudioPanel
              title={webProject.title}
              files={editedFiles || webProject.files}
              onFilesChange={setEditedFiles}
              entryHtml={webProject.entryHtml}
              mode="inline"
              viewMode={studioViewMode}
              onViewModeChange={setStudioViewMode}
              viewport={studioViewport}
              onViewportChange={setStudioViewport}
              isIterating={isStreaming}
              onIterate={
                onIterateWebsite
                  ? (instruction, currentHtml) =>
                      onIterateWebsite(instruction, currentHtml, webProject.title)
                  : undefined
              }
              onExpand={
                onOpenBuilderWithSite
                  ? (siteTitle, siteHtml) => onOpenBuilderWithSite(siteTitle, siteHtml)
                  : undefined
              }
              onShowToast={onShowToast}
            />
          </div>
        ) : isStreamingWebDoc ? (
          <div className="space-y-3">
            {displayProse && <MarkdownRenderer content={displayProse} />}
            <div className="flex items-center gap-3 rounded-2xl border border-black/[0.08] bg-[#f8fafd] px-4 py-3.5 dark:border-white/[0.1] dark:bg-[#0f0f11]">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]">
                <Code2 className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                  Building live website preview...
                </p>
                <p className="mt-0.5 tabular-nums text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                  Writing HTML, CSS &amp; interactive JS · {(message.text.length / 1000).toFixed(1)} KB
                </p>
              </div>
            </div>
          </div>
        ) : message.text ? (
          <div className={`relative space-y-2 ${isStreaming ? 'evarado-stream-prose' : ''}`}>
            {isStreaming && <span aria-hidden="true" className="evarado-stream-edge" />}
            {isStreaming && isSearching && (!message.sources || message.sources.length === 0) && (
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-600/25 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-[#76b900]/35 dark:bg-[#76b900]/12 dark:text-[#a8ee3b]">
                <span className="relative flex h-4 w-4 items-center justify-center">
                  <span className="ovysha-radar-ring border-emerald-600/60 dark:border-[#76b900]/75" aria-hidden="true" />
                  <Globe className="h-3.5 w-3.5 text-emerald-700 dark:text-[#76b900]" />
                </span>
                <span>searching your result</span>
              </div>
            )}
            <MarkdownRenderer content={message.text} />
            {isStreaming && <span aria-hidden="true" className="ovysha-comet-caret" />}
          </div>
        ) : isStreaming && message.isGeneratingImage ? (
          <div className="space-y-2.5 py-0.5">
            <div className="flex items-center gap-2 text-sm font-medium">
              <span key={imgGenPhase} className="ovysha-shimmer-text animate-ovysha-rise">
                {IMAGE_GEN_PHASES[imgGenPhase]}
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-[#9ca3af]">
                {imgGenProgress}%
              </span>
            </div>
            <div
              className={`relative w-full overflow-hidden rounded-2xl border border-slate-900/10 bg-[#eef2f6] shadow-lg dark:border-white/[0.1] dark:bg-[#0b0e12] ${getAspectClass(
                message.imageRatioHint
              )}`}
            >
              {/* Drifting ChatGPT-style diffused color mesh */}
              <div
                aria-hidden="true"
                className="img-gen-blob-a pointer-events-none absolute -left-10 -top-10 h-[72%] w-[72%] rounded-full bg-gradient-to-br from-[#76b900]/55 via-emerald-400/45 to-teal-400/40 blur-[54px]"
              />
              <div
                aria-hidden="true"
                className="img-gen-blob-b pointer-events-none absolute -right-12 top-6 h-[68%] w-[68%] rounded-full bg-gradient-to-bl from-amber-400/45 via-rose-400/35 to-fuchsia-500/35 blur-[58px]"
              />
              <div
                aria-hidden="true"
                className="img-gen-blob-c pointer-events-none absolute -bottom-12 left-1/4 h-[65%] w-[72%] rounded-full bg-gradient-to-tr from-sky-500/45 via-indigo-400/40 to-[#76b900]/45 blur-[56px]"
              />

              {/* Soft frosted diffusion glass veil */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-white/30 backdrop-blur-2xl dark:bg-black/28"
              />

              {/* Diagonal shimmer wave */}
              <div
                aria-hidden="true"
                className="img-gen-sweep pointer-events-none absolute inset-y-0 left-0 w-[52%] bg-gradient-to-r from-transparent via-white/38 to-transparent dark:via-white/18"
              />

              {/* Gentle developing scanline band */}
              <div
                aria-hidden="true"
                className="img-gen-scan pointer-events-none absolute inset-x-0 top-0 h-[18%] bg-gradient-to-b from-transparent via-[#76b900]/20 to-transparent"
              >
                <div className="absolute inset-x-0 bottom-0 h-[1.5px] bg-gradient-to-r from-transparent via-white/75 to-transparent dark:via-[#b4f24a]/75" />
              </div>

              {/* Center subtle status badge */}
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-4 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/45 bg-white/50 text-[#365314] shadow-lg backdrop-blur-md dark:border-white/15 dark:bg-black/45 dark:text-[#b4f24a]">
                  <ImageIcon className="h-5 w-5 animate-pulse" />
                </div>
                <div className="rounded-full border border-white/45 bg-white/45 px-3 py-1 text-[11px] font-semibold tracking-wide text-slate-800 backdrop-blur-md dark:border-white/12 dark:bg-black/40 dark:text-[#e5e7eb]">
                  {message.imageRatioHint ? `${message.imageRatioHint} · ` : ''}
                  {IMAGE_GEN_PHASES[imgGenPhase]}
                </div>
              </div>

              {/* Sleek bottom progress hairline */}
              <div className="absolute inset-x-0 bottom-0 h-[3px] bg-black/10 dark:bg-white/10">
                <div
                  className="h-full bg-gradient-to-r from-[#76b900] via-emerald-400 to-teal-300 transition-all duration-300 ease-out"
                  style={{ width: `${imgGenProgress}%` }}
                />
              </div>
            </div>
          </div>
        ) : isStreaming && isSearching ? (
          <div className="space-y-3 py-1">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-emerald-600/25 bg-emerald-50/90 px-3.5 py-1.5 text-sm font-semibold text-emerald-800 shadow-xs dark:border-[#76b900]/35 dark:bg-[#76b900]/12 dark:text-[#a8ee3b]">
              <span className="relative flex h-5 w-5 items-center justify-center">
                <span className="ovysha-radar-ring border-emerald-600/65 dark:border-[#76b900]/80" aria-hidden="true" />
                <Globe className="h-4 w-4 text-emerald-700 dark:text-[#76b900]" />
              </span>
              <span>searching your result</span>
            </div>
            <div className="max-w-md space-y-2">
              <div className="ovysha-skeleton-bar h-3 w-[92%] rounded-full" />
              <div className="ovysha-skeleton-bar h-3 w-[78%] rounded-full" style={{ animationDelay: '0.18s' }} />
              <div className="ovysha-skeleton-bar h-3 w-[56%] rounded-full" style={{ animationDelay: '0.36s' }} />
            </div>
          </div>
        ) : isStreaming ? (
          <div className="space-y-3 py-1">
            <div className="flex items-center gap-2 text-sm font-medium">
              <span key={phaseIndex} className="ovysha-shimmer-text animate-ovysha-rise">
                {phases[phaseIndex]}
              </span>
            </div>
            <div className="max-w-md space-y-2">
              <div className="ovysha-skeleton-bar h-3 w-[92%] rounded-full" />
              <div className="ovysha-skeleton-bar h-3 w-[78%] rounded-full" style={{ animationDelay: '0.18s' }} />
              <div className="ovysha-skeleton-bar h-3 w-[56%] rounded-full" style={{ animationDelay: '0.36s' }} />
            </div>
          </div>
        ) : null}

        {/* Grounded Web Search sources */}
        {message.sources && message.sources.length > 0 && (
          <div className="pt-1.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
              <Globe className="h-3.5 w-3.5" />
              <span>Sources</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {message.sources.map((src, idx) => (
                <a
                  key={`${src.url}-${idx}`}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-[260px] items-center gap-1.5 rounded-xl bg-[#f0f4f9] px-3 py-1.5 text-xs text-[#1f1f1f] transition-colors hover:bg-[#dfe6f0] dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                >
                  <span className="truncate font-medium">{src.title || getHostname(src.url)}</span>
                  <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Action toolbar */}
        {!isStreaming && message.text && !message.isError && (
          <div className="-ml-2 flex flex-wrap items-center gap-0.5 pt-0.5 text-[#444746] dark:text-[#d4d4d8]">
            <button
              type="button"
              onClick={() => onFeedback(message.id, 'up')}
              aria-label="Good response"
              title="Good response"
              className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-[#f0f4f9] dark:hover:bg-[#222225] ${
                message.feedback === 'up' ? 'text-[#1a73e8] dark:text-[#f4f4f5]' : ''
              }`}
            >
              <ThumbsUp className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onFeedback(message.id, 'down')}
              aria-label="Bad response"
              title="Bad response"
              className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-[#f0f4f9] dark:hover:bg-[#222225] ${
                message.feedback === 'down' ? 'text-[#b3261e] dark:text-[#f28b82]' : ''
              }`}
            >
              <ThumbsDown className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onSpeak(message.id, message.text)}
              aria-label={isSpeaking ? 'Stop reading aloud' : 'Read aloud'}
              title={isSpeaking ? 'Stop' : 'Read aloud'}
              className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-[#f0f4f9] dark:hover:bg-[#222225] ${
                isSpeaking ? 'text-[#1a73e8] dark:text-[#f4f4f5]' : ''
              }`}
            >
              {isSpeaking ? <Square className="h-3.5 w-3.5 fill-current" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy response"
              title="Copy"
              className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-[#f0f4f9] dark:hover:bg-[#222225]"
            >
              {copied ? (
                <Check className="h-4 w-4 text-[#188038] dark:text-[#81c995]" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </button>

            {onRegenerate && (
              <button
                type="button"
                onClick={onRegenerate}
                aria-label="Regenerate response"
                title="Regenerate"
                className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-[#f0f4f9] dark:hover:bg-[#222225]"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onShare(message.text)}
              aria-label="Share response"
              title="Share"
              className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-[#f0f4f9] dark:hover:bg-[#222225]"
            >
              <Share2 className="h-4 w-4" />
            </button>

            {onTransform && !message.generatedImage && message.text.length >= 60 && (
              <div className="ml-2 flex flex-wrap items-center gap-1 border-l border-black/[0.08] pl-2.5 dark:border-white/[0.1]">
                {TRANSFORM_CHIPS.map((chip) => {
                  const selected = activeTransform === chip.id;
                  const busy = transformLoading === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      disabled={Boolean(transformLoading)}
                      onClick={async () => {
                        if (selected && transformedText && !busy) {
                          setActiveTransform(null);
                          setTransformedText(null);
                          return;
                        }
                        setActiveTransform(chip.id);
                        setTransformLoading(chip.id);
                        const result = await onTransform(message.text, chip.id);
                        setTransformLoading(null);
                        if (result) setTransformedText(result);
                        else setActiveTransform(null);
                      }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        selected
                          ? 'bg-[#d3e3fd] text-[#041e49] dark:bg-[#27272a] dark:text-[#f4f4f5]'
                          : 'bg-[#f0f4f9] text-[#444746] hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#d4d4d8] dark:hover:bg-[#2c2c30]'
                      }`}
                    >
                      {busy ? '...' : chip.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Transformed preview card */}
        {transformedText && activeTransform && (
          <div className="rounded-2xl border border-[#1a73e8]/20 bg-[#f4f8ff] p-3.5 text-sm dark:border-white/[0.24]/25 dark:bg-[#162231]">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold tracking-wide text-[#1a73e8] uppercase dark:text-[#f4f4f5]">
                {TRANSFORM_CHIPS.find((c) => c.id === activeTransform)?.label} version
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onCopy(transformedText)}
                  className="text-[11px] font-medium text-[#1a73e8] hover:underline dark:text-[#f4f4f5]"
                >
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTransform(null);
                    setTransformedText(null);
                  }}
                  className="text-[11px] text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-[#e3e3e3]"
                >
                  Hide
                </button>
              </div>
            </div>
            <MarkdownRenderer content={transformedText} />
          </div>
        )}

        {/* Smart next-step follow-up suggestions */}
        {!isStreaming &&
          !message.isError &&
          onFollowup &&
          message.followups &&
          message.followups.length > 0 && (
            <div className="pt-2">
              <div className="mb-1.5 text-[11.5px] font-medium text-[#5f6368] dark:text-[#a1a1aa]">
                Suggested follow-ups
              </div>
              <div className="flex flex-col items-start gap-1.5">
                {message.followups.slice(0, 3).map((q, idx) => (
                  <button
                    key={`${q}-${idx}`}
                    type="button"
                    onClick={() => onFollowup(q)}
                    className="group inline-flex min-h-[38px] max-w-full items-center gap-2 rounded-2xl border border-black/[0.07] bg-[#f8fafd] px-3.5 py-2 text-left text-xs font-medium text-[#1f1f1f] transition-colors hover:border-[#1a73e8]/35 hover:bg-[#eef4fd] dark:border-white/[0.08] dark:bg-[#0f0f11] dark:text-[#f4f4f5] dark:hover:border-white/[0.32]/35 dark:hover:bg-[#262b33]"
                  >
                    <span className="truncate">{q}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#5f6368] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#1a73e8] dark:text-[#a1a1aa] dark:group-hover:text-white" />
                  </button>
                ))}
              </div>
            </div>
          )}
      </div>
    </div>
  );
};
