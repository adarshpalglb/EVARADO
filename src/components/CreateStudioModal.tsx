import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Clock,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Info,
  Loader2,
  Music,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  CREDIT_COSTS,
  LanguageMode,
  MAX_VIDEO_DURATION_SEC,
  PlanTier,
  type SavedCreationPayload,
} from '../lib/types';
import { MediaDraftRecord } from '../lib/cloudSync';
import { CreditSymbol } from './CreditSymbol';
import { SongStudioPanel } from './SongStudioPanel';

type MediaType = 'image' | 'video' | 'song';
type AspectRatio = '1:1' | '16:9' | '9:16' | '4:3';

const STYLES = [
  'Cinematic',
  'Photorealistic',
  'Neon Night',
  'Minimal Poster',
  'Anime',
  '3D Render',
] as const;

const VIDEO_DURATIONS = [5, 10, 15, 30] as const;

const ASPECT_OPTIONS: Array<{ id: AspectRatio; label: string; w: number; h: number }> = [
  { id: '1:1', label: '1:1 Square', w: 720, h: 720 },
  { id: '16:9', label: '16:9 Wide', w: 960, h: 540 },
  { id: '9:16', label: '9:16 Reel', w: 540, h: 960 },
  { id: '4:3', label: '4:3 Classic', w: 800, h: 600 },
];

const PALETTES: Record<string, { bg: [string, string, string]; orb: string[]; accent: string; text: string }> = {
  Cinematic: {
    bg: ['#0b1020', '#162447', '#1f4068'],
    orb: ['rgba(56, 189, 248, 0.35)', 'rgba(244, 114, 182, 0.25)', 'rgba(129, 140, 248, 0.32)'],
    accent: '#38bdf8',
    text: '#f8fafc',
  },
  Photorealistic: {
    bg: ['#18181b', '#27272a', '#3f3f46'],
    orb: ['rgba(251, 191, 36, 0.28)', 'rgba(248, 250, 252, 0.16)', 'rgba(56, 189, 248, 0.22)'],
    accent: '#fbbf24',
    text: '#fafafa',
  },
  'Neon Night': {
    bg: ['#090418', '#1e0b3a', '#0a2540'],
    orb: ['rgba(45, 212, 191, 0.38)', 'rgba(217, 70, 239, 0.34)', 'rgba(99, 102, 241, 0.34)'],
    accent: '#2dd4bf',
    text: '#f5f3ff',
  },
  'Minimal Poster': {
    bg: ['#f5f3ef', '#e7e2d9', '#dcd5c9'],
    orb: ['rgba(26, 115, 232, 0.20)', 'rgba(14, 165, 164, 0.18)', 'rgba(234, 88, 12, 0.16)'],
    accent: '#1a73e8',
    text: '#1f1f1f',
  },
  Anime: {
    bg: ['#1e1b4b', '#4c1d95', '#be185d'],
    orb: ['rgba(253, 224, 71, 0.28)', 'rgba(103, 232, 249, 0.32)', 'rgba(249, 168, 212, 0.32)'],
    accent: '#fde047',
    text: '#ffffff',
  },
  '3D Render': {
    bg: ['#06283d', '#1363df', '#0f172a'],
    orb: ['rgba(71, 181, 255, 0.38)', 'rgba(167, 139, 250, 0.30)', 'rgba(45, 212, 191, 0.32)'],
    accent: '#7dd3fc',
    text: '#f8fafc',
  },
};

function drawScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  style: string,
  headline: string,
  subtitle: string,
  mediaType: MediaType,
  durationSec: number,
  shots: string[]
) {
  const palette = PALETTES[style] || PALETTES.Cinematic;
  const isLight = style === 'Minimal Poster';

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, palette.bg[0]);
  grad.addColorStop(0.55, palette.bg[1]);
  grad.addColorStop(1, palette.bg[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft drifting orbs
  const minDim = Math.min(w, h);
  palette.orb.forEach((color, idx) => {
    const phase = t * (0.65 + idx * 0.25) + idx * 2.1;
    const cx = w * (0.28 + idx * 0.22) + Math.cos(phase) * minDim * 0.09;
    const cy = h * (0.3 + ((idx + 1) % 3) * 0.2) + Math.sin(phase * 0.9) * minDim * 0.09;
    const r = minDim * (0.36 + (idx % 2) * 0.08);
    const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    rg.addColorStop(0, color);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  });

  // Subtle geometric grid lines
  ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  const step = Math.round(minDim / 9);
  for (let x = step; x < w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = step; y < h; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Animated wave ribbon
  ctx.save();
  ctx.beginPath();
  for (let x = 0; x <= w; x += 12) {
    const y =
      h * 0.72 +
      Math.sin((x / w) * Math.PI * 3 + t * 1.8) * (minDim * 0.035) +
      Math.cos((x / w) * Math.PI * 5 - t * 1.1) * (minDim * 0.015);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = palette.accent;
  ctx.globalAlpha = isLight ? 0.35 : 0.45;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  // Floating particles
  for (let i = 0; i < 18; i++) {
    const seed = i * 19.37;
    const px = ((Math.sin(seed) * 0.5 + 0.5) * w + t * (12 + (i % 5) * 6)) % w;
    const py = ((Math.cos(seed * 1.7) * 0.5 + 0.5) * h + Math.sin(t + seed) * 14 + h) % h;
    const pr = 1.5 + (i % 3) * 1.3;
    ctx.fillStyle = isLight ? 'rgba(26,115,232,0.22)' : 'rgba(255,255,255,0.32)';
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Layout padding & active video storyboard timing (no brand/AI watermark stamped)
  const pad = Math.round(minDim * 0.08);
  const cycleSec = mediaType === 'video' ? (t % durationSec) : 0;
  const activeShotIdx =
    mediaType === 'video' && shots.length > 0
      ? Math.min(shots.length - 1, Math.floor((cycleSec / durationSec) * shots.length))
      : -1;
  ctx.globalAlpha = 1;

  // Headline wrapping
  const maxTextWidth = w - pad * 2;
  const titleSize = Math.max(26, Math.round(minDim * 0.088));
  ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = palette.text;

  const words = (headline.trim() || 'Your Vision, Alive').split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxTextWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= 3) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < 3) lines.push(line);

  const lineHeight = titleSize * 1.12;
  const totalTitleH = lines.length * lineHeight;
  const startY = h * 0.48 - totalTitleH / 2 + titleSize * 0.6;

  const slideOffset = mediaType === 'video' ? Math.sin(t * 1.2) * 4 : 0;
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, pad, startY + idx * lineHeight + slideOffset);
  });

  // Subtitle / active storyboard shot
  const activeCaption =
    activeShotIdx >= 0 && shots[activeShotIdx] ? shots[activeShotIdx] : subtitle;
  const subText = (activeCaption.trim() || `${style} aesthetic`).slice(0, 110);
  const subSize = Math.max(13, Math.round(minDim * 0.031));
  ctx.font = `400 ${subSize}px "DM Sans", system-ui, sans-serif`;
  ctx.fillStyle = isLight ? 'rgba(31,31,31,0.72)' : 'rgba(248,250,252,0.76)';

  const subWords = subText.split(/\s+/);
  const subLines: string[] = [];
  let subLine = '';
  for (const word of subWords) {
    const test = subLine ? `${subLine} ${word}` : word;
    if (ctx.measureText(test).width > maxTextWidth && subLine) {
      subLines.push(subLine);
      subLine = word;
      if (subLines.length >= 2) break;
    } else {
      subLine = test;
    }
  }
  if (subLine && subLines.length < 2) subLines.push(subLine);

  const subStartY = startY + totalTitleH + Math.round(minDim * 0.025);
  subLines.forEach((ln, idx) => {
    ctx.fillText(ln, pad, subStartY + idx * (subSize * 1.35));
  });

  // Clean progress bar for video (no corner trademark/brand label)
  if (mediaType === 'video') {
    const trackW = Math.min(180, w * 0.34);
    const fillW = Math.max(8, trackW * ((cycleSec || 0.2) / durationSec));
    ctx.fillStyle = isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.16)';
    ctx.fillRect(pad, h - pad - 4, trackW, 3);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(pad, h - pad - 4, fillW, 3);
  }
}

interface CreateStudioModalProps {
  open: boolean;
  onClose: () => void;
  language: LanguageMode;
  plan?: PlanTier;
  selectedVoiceId?: string;
  initialTab?: MediaType;
  gatewayModel?: string;
  drafts: MediaDraftRecord[];
  isSignedIn: boolean;
  onSaveDraft: (draft: Omit<MediaDraftRecord, 'createdAt'>) => Promise<void>;
  onDeleteDraft: (id: string) => Promise<void>;
  onShowToast: (msg: string) => void;
  onSendPromptToChat?: (prompt: string) => void;
  onStudioAction?: (action: 'studio_prompt' | 'studio_image' | 'studio_video') => void;
  onSaveCreation?: (creation: SavedCreationPayload) => void;
  onRequireAuth?: () => void;
  onLimitReached?: (used?: number) => void;
  onUsageRefresh?: () => void;
}

export const CreateStudioModal: React.FC<CreateStudioModalProps> = ({
  open,
  onClose,
  language,
  plan = 'free',
  selectedVoiceId,
  initialTab,
  gatewayModel,
  drafts,
  isSignedIn,
  onSaveDraft,
  onDeleteDraft,
  onShowToast,
  onSendPromptToChat,
  onStudioAction,
  onSaveCreation,
  onRequireAuth,
  onLimitReached: _onLimitReached,
  onUsageRefresh,
}) => {
  const [mediaType, setMediaType] = useState<MediaType>(initialTab || 'image');
  const [idea, setIdea] = useState('');
  const [headline, setHeadline] = useState('Midnight City Lights');
  const [style, setStyle] = useState<string>('Cinematic');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [durationSec, setDurationSec] = useState<number>(10);
  const [enhancedPrompt, setEnhancedPrompt] = useState('');
  const [shots, setShots] = useState<string[]>([]);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [recordingElapsed, setRecordingElapsed] = useState(0);
  const [videoStatusText, setVideoStatusText] = useState('');
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  const [generatedVideoMime, setGeneratedVideoMime] = useState<string>('video/mp4');
  const [isSaving, setIsSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const aspectSpec = ASPECT_OPTIONS.find((a) => a.id === aspectRatio) || ASPECT_OPTIONS[1];
  const clampedDuration = Math.min(MAX_VIDEO_DURATION_SEC, Math.max(1, durationSec));

  useEffect(() => {
    if (open && initialTab) {
      setMediaType(initialTab);
    }
    if (!open) {
      setGeneratedVideoUrl(null);
      setVideoStatusText('');
    }
  }, [open, initialTab]);

  // Live animated canvas preview
  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = aspectSpec.w;
    canvas.height = aspectSpec.h;

    const start = performance.now();
    const render = (now: number) => {
      const elapsed = (now - start) / 1000;
      const t = mediaType === 'video' ? elapsed : elapsed * 0.25;
      drawScene(
        ctx,
        canvas.width,
        canvas.height,
        t,
        style,
        headline,
        idea || `${style} visual concept`,
        mediaType,
        clampedDuration,
        shots
      );
      rafRef.current = window.requestAnimationFrame(render);
    };
    rafRef.current = window.requestAnimationFrame(render);

    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [open, aspectSpec.w, aspectSpec.h, style, headline, idea, mediaType, clampedDuration, shots]);

  const chargeStudioCredits = useCallback(
    async (type: 'image' | 'video', sec?: number): Promise<boolean> => {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.emailVerified) {
        onShowToast('Please sign in first to export media.');
        onClose();
        onRequireAuth?.();
        return false;
      }

      try {
        const idToken = await currentUser.getIdToken();
        const res = await fetch('/api/media/studio-charge', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            type,
            durationSec: sec ? Math.min(MAX_VIDEO_DURATION_SEC, Math.max(1, sec)) : undefined,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
        };
        if (res.status === 401) {
          onClose();
          onRequireAuth?.();
          return false;
        }
        if (!res.ok) {
          onShowToast(data.error || 'Unable to verify studio session.');
          return false;
        }
        onUsageRefresh?.();
        return true;
      } catch {
        onShowToast('Network error while checking studio status. Please try again.');
        return false;
      }
    },
    [onClose, onRequireAuth, onShowToast, onUsageRefresh]
  );

  const handleEnhance = useCallback(async () => {
    if (!idea.trim()) {
      onShowToast('Pehle apna idea type karein');
      return;
    }
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      onShowToast('Please sign in first to enhance prompts.');
      onClose();
      onRequireAuth?.();
      return;
    }
    setIsEnhancing(true);
    try {
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/media/enhance-prompt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          idea: idea.trim(),
          mediaType,
          style,
          aspectRatio,
          language,
        }),
      });
      const data = await res.json();
      if (res.status === 401) {
        onClose();
        onRequireAuth?.();
        return;
      }
      if (!res.ok) {
        throw new Error(data?.error || 'Could not enhance prompt right now.');
      }
      if (typeof data.enhancedPrompt === 'string') setEnhancedPrompt(data.enhancedPrompt);
      if (typeof data.headline === 'string' && data.headline.trim()) setHeadline(data.headline.trim());
      setShots(Array.isArray(data.shots) ? data.shots : []);
      onStudioAction?.('studio_prompt');
      onShowToast('AI storyboard & prompt ready');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : 'Prompt enhance failed');
    } finally {
      setIsEnhancing(false);
    }
  }, [aspectRatio, idea, language, mediaType, onClose, onRequireAuth, onShowToast, onStudioAction, style]);

  const handleDownloadPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isExportingImage || isExporting) return;

    setIsExportingImage(true);
    try {
      const charged = await chargeStudioCredits('image');
      if (!charged) return;
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `chanakya-${style.toLowerCase().replace(/\s+/g, '-')}-${aspectRatio.replace(':', 'x')}.png`;
      a.click();
      // Compact JPEG preview thumbnail for Recent history
      let thumbUrl: string | undefined;
      try {
        const thumb = document.createElement('canvas');
        const scale = Math.min(1, 560 / Math.max(canvas.width, 1));
        thumb.width = Math.max(1, Math.round(canvas.width * scale));
        thumb.height = Math.max(1, Math.round(canvas.height * scale));
        const tctx = thumb.getContext('2d');
        if (tctx) {
          tctx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
          thumbUrl = thumb.toDataURL('image/jpeg', 0.72);
        }
      } catch {
        thumbUrl = undefined;
      }
      const imgTitle = (headline || idea || `${style} Poster`).trim().slice(0, 80);
      onSaveCreation?.({
        kind: 'image',
        title: imgTitle,
        prompt: (idea || imgTitle).trim(),
        summary: [
          `### Saved Poster: **${imgTitle}**`,
          `- **Style:** ${style}`,
          `- **Aspect Ratio:** ${aspectRatio}`,
          enhancedPrompt ? `\n**Prompt:**\n${enhancedPrompt}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
        imageDataUrl: thumbUrl,
      });
      onStudioAction?.('studio_image');
      onShowToast(`HD PNG downloaded & saved in Recent (${CREDIT_COSTS.image} credits)`);
    } finally {
      setIsExportingImage(false);
    }
  };

  const handleExportVideo = async () => {
    if (isExporting || isExportingImage) return;
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      onShowToast('Please sign in first to create videos.');
      onClose();
      onRequireAuth?.();
      return;
    }

    setIsExporting(true);
    setRecordingElapsed(0);
    setGeneratedVideoUrl(null);
    setVideoStatusText('Generating AI video...');
    let ticker: number | null = null;

    try {
      const videoPrompt = (
        enhancedPrompt ||
        idea ||
        `${style} motion clip showcasing ${headline}`
      ).trim();

      // 1) Try FreeLLMAPI AI Video generation endpoint first
      try {
        const idToken = await currentUser.getIdToken();
        const aiRes = await fetch('/api/media/generate-video', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            prompt: videoPrompt,
            style,
            aspectRatio,
            durationSec: clampedDuration,
            ...(gatewayModel ? { gatewayModel } : {}),
          }),
        });
        if (aiRes.status === 401) {
          onClose();
          onRequireAuth?.();
          return;
        }
        const aiData = (await aiRes.json().catch(() => ({}))) as {
          ok?: boolean;
          videoUrl?: string;
          mimeType?: string;
          fallbackMode?: string;
          message?: string;
        };

        if (aiRes.ok && aiData.ok && aiData.videoUrl) {
          setGeneratedVideoUrl(aiData.videoUrl);
          setGeneratedVideoMime(aiData.mimeType || 'video/mp4');
          setVideoStatusText('');

          const a = document.createElement('a');
          a.href = aiData.videoUrl;
          a.download = `evarado-video-${clampedDuration}s-${aspectRatio.replace(':', 'x')}.mp4`;
          a.click();

          const vidTitle = (headline || idea || `${style} AI Video`).trim().slice(0, 80);
          const shotsText =
            shots.length > 0
              ? `\n\n**Storyboard Shots:**\n${shots.map((s, i) => `${i + 1}. ${s}`).join('\n')}`
              : '';
          onSaveCreation?.({
            kind: 'video',
            title: vidTitle,
            prompt: (idea || vidTitle).trim(),
            summary: [
              `### Saved AI Video: **${vidTitle}**`,
              `- **Duration:** ${clampedDuration}s`,
              `- **Style:** ${style}`,
              `- **Aspect Ratio:** ${aspectRatio}`,
              `- **Video URL:** ${aiData.videoUrl}`,
              enhancedPrompt ? `\n**Enhanced Prompt:**\n${enhancedPrompt}` : '',
              shotsText,
            ]
              .filter(Boolean)
              .join('\n'),
          });
          onStudioAction?.('studio_video');
          onUsageRefresh?.();
          onShowToast('AI video generated & saved in Recent');
          return;
        }
      } catch {
        // Seamless fallback to Studio Canvas video recorder below
      }

      // 2) Seamless Studio Canvas WebM video fallback
      const canvas = canvasRef.current;
      if (!canvas || typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
        onShowToast('Video export is not supported in this browser. Try Chrome or Edge.');
        return;
      }

      setVideoStatusText('Rendering Studio clip...');
      const charged = await chargeStudioCredits('video', clampedDuration);
      if (!charged) return;

      const stream = canvas.captureStream(30);
      const preferredTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
      const mimeType = preferredTypes.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_000_000 })
        : new MediaRecorder(stream);

      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const done = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
      });

      const recStart = Date.now();
      ticker = window.setInterval(() => {
        setRecordingElapsed(Math.min(clampedDuration, Math.ceil((Date.now() - recStart) / 1000)));
      }, 250);

      recorder.start();
      await new Promise((r) => window.setTimeout(r, clampedDuration * 1000));
      recorder.stop();

      const blob = await done;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `evarado-clip-${clampedDuration}s-${aspectRatio.replace(':', 'x')}.webm`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
      const vidTitle = (headline || idea || `${style} Video Clip`).trim().slice(0, 80);
      const shotsText =
        shots.length > 0
          ? `\n\n**Storyboard Shots:**\n${shots.map((s, i) => `${i + 1}. ${s}`).join('\n')}`
          : '';
      onSaveCreation?.({
        kind: 'video',
        title: vidTitle,
        prompt: (idea || vidTitle).trim(),
        summary: [
          `### Saved Video Clip: **${vidTitle}**`,
          `- **Duration:** ${clampedDuration}s`,
          `- **Style:** ${style}`,
          `- **Aspect Ratio:** ${aspectRatio}`,
          enhancedPrompt ? `\n**Enhanced Prompt:**\n${enhancedPrompt}` : '',
          shotsText,
        ]
          .filter(Boolean)
          .join('\n'),
      });
      onStudioAction?.('studio_video');
      onShowToast(`${clampedDuration}-sec clip exported & saved in Recent`);
    } catch {
      onShowToast('Video export failed. Please try again.');
    } finally {
      if (ticker !== null) window.clearInterval(ticker);
      setRecordingElapsed(0);
      setVideoStatusText('');
      setIsExporting(false);
    }
  };

  const handleCopyPrompt = async () => {
    const textToCopy = enhancedPrompt || idea;
    if (!textToCopy.trim()) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      onShowToast('Prompt copied');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onShowToast('Unable to copy');
    }
  };

  const handleSave = async () => {
    if (!idea.trim()) {
      onShowToast('Enter an idea before saving');
      return;
    }
    setIsSaving(true);
    try {
      await onSaveDraft({
        id: `drf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        mediaType: mediaType === 'video' ? 'video' : 'image',
        prompt: idea.trim().slice(0, 1000),
        enhancedPrompt: (enhancedPrompt || idea).trim().slice(0, 3000),
        style,
        aspectRatio,
      });
      onShowToast(isSignedIn ? 'Draft synced to your account' : 'Draft saved locally');
    } finally {
      setIsSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[3px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="EVARADO Create Studio"
      onClick={onClose}
    >
      <div
        className="custom-scrollbar flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10 dark:bg-[#0f0f11] dark:ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#1a73e8]/15 via-[#14b8a6]/20 to-[#7c6cf6]/15 text-[#1a73e8] dark:text-[#f4f4f5]">
              <Wand2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                EVARADO Create Studio
              </h2>
              <p className="text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                Poster PNG ({CREDIT_COSTS.image}), Song ({CREDIT_COSTS.song}) &amp; Video up to {MAX_VIDEO_DURATION_SEC}s ({CREDIT_COSTS.video} credits)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close studio"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#444746] hover:bg-black/[0.06] dark:text-[#d4d4d8] dark:hover:bg-white/[0.08]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="custom-scrollbar flex-1 overflow-y-auto p-5">
          {/* Segmented mode switcher + credit legend */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-full bg-[#f0f4f9] p-1 dark:bg-[#1c1c1f]">
              <button
                type="button"
                onClick={() => setMediaType('image')}
                className={`inline-flex min-h-[38px] items-center gap-2 rounded-full px-4 text-xs font-medium transition-colors ${
                  mediaType === 'image'
                    ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-black dark:text-[#f4f4f5]'
                    : 'text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-[#e3e3e3]'
                }`}
              >
                <ImageIcon className="h-4 w-4" />
                <span>Image / Poster</span>
              </button>
              <button
                type="button"
                onClick={() => setMediaType('video')}
                className={`inline-flex min-h-[38px] items-center gap-2 rounded-full px-4 text-xs font-medium transition-colors ${
                  mediaType === 'video'
                    ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-black dark:text-[#f4f4f5]'
                    : 'text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-[#e3e3e3]'
                }`}
              >
                <Film className="h-4 w-4" />
                <span>Video (Max {MAX_VIDEO_DURATION_SEC}s)</span>
              </button>
              <button
                type="button"
                onClick={() => setMediaType('song')}
                className={`inline-flex min-h-[38px] items-center gap-2 rounded-full px-4 text-xs font-medium transition-colors ${
                  mediaType === 'song'
                    ? 'bg-white text-[#1f1f1f] shadow-sm dark:bg-black dark:text-[#f4f4f5]'
                    : 'text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-[#e3e3e3]'
                }`}
              >
                <Music className="h-4 w-4" />
                <span>Song</span>
              </button>
            </div>

            {plan === 'free' && (
              <div className="inline-flex flex-wrap items-center gap-2.5 rounded-full bg-[#f8fafd] px-3.5 py-1.5 text-[11px] font-medium text-[#444746] ring-1 ring-black/[0.06] dark:bg-[#1c1c1f] dark:text-[#d4d4d8] dark:ring-white/10">
                <span className="inline-flex items-center gap-1">
                  <CreditSymbol size={12} /> Image: <strong>{CREDIT_COSTS.image}</strong>
                </span>
                <span className="opacity-30">·</span>
                <span className="inline-flex items-center gap-1">
                  <CreditSymbol size={12} /> Song: <strong>{CREDIT_COSTS.song}</strong>
                </span>
                <span className="opacity-30">·</span>
                <span className="inline-flex items-center gap-1">
                  <CreditSymbol size={12} /> Video: <strong>{CREDIT_COSTS.video}</strong>
                </span>
              </div>
            )}
          </div>

          {mediaType === 'song' ? (
            <SongStudioPanel
              plan={plan}
              selectedVoiceId={selectedVoiceId}
              onShowToast={onShowToast}
              onCreditsConsumed={() => onUsageRefresh?.()}
              onSaveSong={(song) => {
                onSaveCreation?.({
                  kind: 'song',
                  title: song.title,
                  prompt: song.prompt,
                  summary: [
                    `### Saved Song: **${song.title}**`,
                    `- **Genre:** ${song.genre}`,
                    `- **Language:** ${song.language}`,
                    `- **Mood:** ${song.moodTag}`,
                    `- **Tempo / Key:** ${song.bpm} BPM · ${song.keyRoot} ${song.scale}`,
                    `- **Duration:** ${song.durationSec}s`,
                    song.lyrics ? `\n**Lyrics:**\n\`\`\`\n${song.lyrics}\n\`\`\`` : '',
                  ]
                    .filter(Boolean)
                    .join('\n'),
                });
              }}
              onRequireAuth={onRequireAuth}
              onLimitReached={_onLimitReached}
            />
          ) : (
            <>
          <div className="mb-5 flex items-start gap-2.5 rounded-2xl bg-[#f8fafd] px-4 py-2.5 text-xs text-[#444746] ring-1 ring-black/[0.06] dark:bg-[#1c1c1f]/70 dark:text-[#d4d4d8] dark:ring-white/[0.08]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1a73e8] dark:text-[#f4f4f5]" />
            <span>
              Enhance prompts with AI storyboard shots, generate HD posters, compose songs, or export AI videos &amp; animated clips up to {MAX_VIDEO_DURATION_SEC} seconds — zero credit limits.
            </span>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Left column: Controls & AI Prompt Director */}
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                  Describe your {mediaType} idea
                </label>
                <textarea
                  rows={3}
                  maxLength={800}
                  value={idea}
                  onChange={(e) => setIdea(e.target.value)}
                  placeholder={
                    mediaType === 'image'
                      ? 'e.g. Futuristic Mumbai skyline at sunset with glowing rain reflections'
                      : 'e.g. Slow drone glide over misty Himalayan peaks at sunrise'
                  }
                  className="w-full resize-none rounded-2xl bg-[#f0f4f9] px-4 py-3 text-sm text-[#1f1f1f] placeholder-[#5f6368] outline-none ring-1 ring-transparent focus:bg-white focus:ring-[#1a73e8]/50 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:placeholder-[#9aa0a6] dark:focus:bg-black"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                  On-screen title / headline
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="Title shown on your graphic or video clip"
                  className="min-h-[42px] w-full rounded-xl bg-[#f0f4f9] px-3.5 text-sm text-[#1f1f1f] placeholder-[#5f6368] outline-none focus:bg-white focus:ring-1 focus:ring-[#1a73e8]/50 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:placeholder-[#9aa0a6] dark:focus:bg-black"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                    Visual style
                  </label>
                  <select
                    value={style}
                    onChange={(e) => setStyle(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl bg-[#f0f4f9] px-3 text-sm text-[#1f1f1f] outline-none focus:ring-1 focus:ring-[#1a73e8]/50 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                  >
                    {STYLES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                    Aspect ratio
                  </label>
                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                    className="min-h-[42px] w-full rounded-xl bg-[#f0f4f9] px-3 text-sm text-[#1f1f1f] outline-none focus:ring-1 focus:ring-[#1a73e8]/50 dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                  >
                    {ASPECT_OPTIONS.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {mediaType === 'video' && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-[#1a73e8] dark:text-[#f4f4f5]" />
                      Video length
                    </span>
                    <span className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                      Max {MAX_VIDEO_DURATION_SEC}s allowed
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {VIDEO_DURATIONS.map((sec) => {
                      const active = clampedDuration === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setDurationSec(sec)}
                          className={`min-h-[38px] rounded-xl text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-[#1a73e8] text-white dark:bg-[#f4f4f5] dark:text-black'
                              : 'bg-[#f0f4f9] text-[#444746] hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#d4d4d8]'
                          }`}
                        >
                          {sec}s
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleEnhance()}
                  disabled={isEnhancing}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-tr from-[#1a73e8] to-[#0ea5a4] px-5 text-sm font-medium text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60"
                >
                  {isEnhancing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  <span>{isEnhancing ? 'Enhancing...' : 'AI Enhance Prompt'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={isSaving}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full bg-[#f0f4f9] px-4 text-sm font-medium text-[#1f1f1f] hover:bg-[#e1e6ed] disabled:opacity-60 dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#2e2e32]"
                >
                  <BookmarkPlus className="h-4 w-4" />
                  <span>{isSaving ? 'Saving...' : 'Save draft'}</span>
                </button>
              </div>

              {/* Enhanced prompt result */}
              {enhancedPrompt && (
                <div className="rounded-2xl bg-[#f0f4f9] p-4 dark:bg-black">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#1a73e8] dark:text-[#f4f4f5]">
                      Pro {mediaType} prompt
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCopyPrompt()}
                        className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-[#444746] hover:bg-black/[0.06] dark:text-[#d4d4d8] dark:hover:bg-white/[0.08]"
                      >
                        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copied ? 'Copied' : 'Copy'}</span>
                      </button>
                      {onSendPromptToChat && (
                        <button
                          type="button"
                          onClick={() => {
                            onSendPromptToChat(
                              `Improve and give variations for this ${mediaType} prompt:\n\n${enhancedPrompt}`
                            );
                            onClose();
                          }}
                          className="inline-flex h-8 items-center rounded-full px-2.5 text-xs font-medium text-[#1a73e8] hover:bg-[#1a73e8]/10 dark:text-[#f4f4f5]"
                        >
                          Use in chat
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-[#1f1f1f] dark:text-[#f4f4f5]">
                    {enhancedPrompt}
                  </p>
                  {shots.length > 0 && (
                    <div className="mt-3 border-t border-black/[0.08] pt-3 dark:border-white/[0.08]">
                      <div className="mb-1.5 text-[11px] font-medium text-[#5f6368] dark:text-[#a1a1aa]">
                        3-Shot Storyboard
                      </div>
                      <ol className="space-y-1 text-xs text-[#444746] dark:text-[#d4d4d8]">
                        {shots.map((shot, i) => (
                          <li key={i}>
                            <span className="font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                              Shot {i + 1}:
                            </span>{' '}
                            {shot}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right column: Live Canvas Preview & Download */}
            <div className="flex flex-col">
              <div className="mb-1.5 flex items-center justify-between text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                <span className="font-medium text-[#444746] dark:text-[#d4d4d8]">
                  {mediaType === 'video' && generatedVideoUrl
                    ? 'AI Generated Video Preview'
                    : `Live ${mediaType === 'video' ? `${clampedDuration}s motion clip` : 'poster'} preview`}
                </span>
                <div className="flex items-center gap-2">
                  {generatedVideoUrl && (
                    <button
                      type="button"
                      onClick={() => setGeneratedVideoUrl(null)}
                      className="rounded-full bg-[#f0f4f9] px-2.5 py-0.5 text-[11px] font-medium text-[#1f1f1f] hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]"
                    >
                      Live Canvas
                    </button>
                  )}
                  <span className="tabular-nums">
                    {aspectSpec.w}×{aspectSpec.h}
                  </span>
                </div>
              </div>

              <div className="flex flex-1 items-center justify-center overflow-hidden rounded-2xl bg-[#131314]/90 p-3 ring-1 ring-black/10 dark:ring-white/10">
                {mediaType === 'video' && generatedVideoUrl ? (
                  <video
                    src={generatedVideoUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="max-h-[340px] w-auto max-w-full rounded-xl object-contain shadow-lg"
                  >
                    <source src={generatedVideoUrl} type={generatedVideoMime} />
                  </video>
                ) : (
                  <canvas
                    ref={canvasRef}
                    className="max-h-[340px] w-auto max-w-full rounded-xl object-contain shadow-lg"
                  />
                )}
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {mediaType === 'video' && generatedVideoUrl ? (
                  <a
                    href={generatedVideoUrl}
                    download={`evarado-video-${clampedDuration}s-${aspectRatio.replace(':', 'x')}.mp4`}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-full bg-[#1f1f1f] px-4 text-sm font-medium text-white hover:opacity-90 dark:bg-[#f4f4f5] dark:text-black"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download MP4</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleDownloadPng()}
                    disabled={isExportingImage || isExporting}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-full bg-[#1f1f1f] px-4 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60 dark:bg-[#f4f4f5] dark:text-black"
                  >
                    {isExportingImage ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                    <span>Download PNG</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleExportVideo()}
                  disabled={isExporting || isExportingImage}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-full bg-[#eaf2ff] px-4 text-sm font-medium text-[#1a73e8] hover:bg-[#d3e3fd] disabled:opacity-60 dark:bg-[#27272a] dark:text-[#f4f4f5] dark:hover:bg-[#323236]"
                >
                  {isExporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Film className="h-4 w-4" />
                  )}
                  <span>
                    {isExporting
                      ? recordingElapsed > 0
                        ? `Recording ${recordingElapsed}/${clampedDuration}s...`
                        : videoStatusText || 'Generating Video...'
                      : generatedVideoUrl
                        ? `Regenerate ${clampedDuration}s Video`
                        : `Generate ${clampedDuration}s Video`}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Saved Drafts */}
          {drafts.length > 0 && (
            <div className="mt-6 border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
              <h3 className="mb-3 text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                Saved studio drafts {isSignedIn ? '(synced to cloud)' : '(this device)'}
              </h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {drafts.slice(0, 6).map((d) => (
                  <div
                    key={d.id}
                    className="flex items-start justify-between gap-3 rounded-2xl bg-[#f0f4f9] p-3 dark:bg-[#1c1c1f]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setMediaType(d.mediaType);
                        setIdea(d.prompt);
                        setEnhancedPrompt(d.enhancedPrompt);
                        setStyle(d.style);
                        setAspectRatio(d.aspectRatio);
                        setHeadline(d.prompt.split(/\s+/).slice(0, 5).join(' '));
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#1a73e8] dark:text-[#f4f4f5]">
                        {d.mediaType === 'video' ? (
                          <Film className="h-3 w-3" />
                        ) : (
                          <ImageIcon className="h-3 w-3" />
                        )}
                        <span>
                          {d.style} · {d.aspectRatio}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
                        {d.prompt}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteDraft(d.id)}
                      aria-label="Delete draft"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#5f6368] hover:bg-black/[0.06] hover:text-[#b3261e] dark:text-[#a1a1aa] dark:hover:bg-white/[0.08] dark:hover:text-[#f28b82]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
