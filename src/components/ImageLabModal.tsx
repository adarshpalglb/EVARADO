import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Contrast,
  Crop,
  Download,
  FileDown,
  FlipHorizontal,
  FlipVertical,
  Image as ImageIcon,
  Loader2,
  Minimize2,
  RotateCcw,
  RotateCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  SunMedium,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  ASPECT_PRESETS,
  compressCanvas,
  type CompressionResult,
  DEFAULT_ADJUSTMENTS,
  formatBytes,
  formatExtFromMime,
  IMAGE_PRESETS,
  type ImageAdjustments,
  type ImageAspectPreset,
  type ImageOutputFormat,
  type ImagePresetId,
  loadImageElementFromFile,
  renderProcessedCanvas,
} from '../lib/imageLab';
import type { SavedCreationPayload } from '../lib/types';

interface ImageLabModalProps {
  open: boolean;
  onClose: () => void;
  onShowToast: (msg: string) => void;
  onAttachFile?: (file: File) => void;
  onSaveCreation?: (creation: SavedCreationPayload) => void;
  onOpenStudio?: () => void;
  onOpenNotesPdf?: () => void;
}

type LabTab = 'enhance' | 'compress' | 'resize';

const TARGET_KB_PRESETS = [
  { label: 'Auto', value: 0 },
  { label: '50 KB', value: 50 },
  { label: '100 KB', value: 100 },
  { label: '200 KB', value: 200 },
  { label: '500 KB', value: 500 },
  { label: '1 MB', value: 1024 },
];

const MAX_DIM_OPTIONS = [
  { label: 'Original', value: 0 },
  { label: '1920px', value: 1920 },
  { label: '1280px', value: 1280 },
  { label: '1080px', value: 1080 },
  { label: '800px', value: 800 },
];

export const ImageLabModal: React.FC<ImageLabModalProps> = ({
  open,
  onClose,
  onShowToast,
  onAttachFile,
  onSaveCreation,
  onOpenStudio,
  onOpenNotesPdf,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const compareRef = useRef<HTMLDivElement>(null);
  const sourceImgRef = useRef<HTMLImageElement | null>(null);
  const sourceObjectUrlRef = useRef<string | null>(null);
  const lastSavedKeyRef = useRef<string>('');

  const [tab, setTab] = useState<LabTab>('enhance');
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceDims, setSourceDims] = useState<{ width: number; height: number } | null>(null);
  const [beforeUrl, setBeforeUrl] = useState<string>('');
  const [result, setResult] = useState<CompressionResult | null>(null);
  const [processing, setProcessing] = useState(false);
  const [draggingFile, setDraggingFile] = useState(false);
  const [splitPos, setSplitPos] = useState(50);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);

  // Edit controls
  const [activePreset, setActivePreset] = useState<ImagePresetId>('original');
  const [adjustments, setAdjustments] = useState<ImageAdjustments>({ ...DEFAULT_ADJUSTMENTS });
  const [aspect, setAspect] = useState<ImageAspectPreset>('original');
  const [maxDimension, setMaxDimension] = useState<number>(0);
  const [rotation, setRotation] = useState<number>(0);
  const [flipH, setFlipH] = useState<boolean>(false);
  const [flipV, setFlipV] = useState<boolean>(false);

  // Compression controls
  const [format, setFormat] = useState<ImageOutputFormat>('image/jpeg');
  const [qualityPct, setQualityPct] = useState<number>(82);
  const [targetKb, setTargetKb] = useState<number>(0);
  const [customKbInput, setCustomKbInput] = useState<string>('');

  // Clean up object URL on unmount
  useEffect(() => {
    return () => {
      if (sourceObjectUrlRef.current) {
        URL.revokeObjectURL(sourceObjectUrlRef.current);
      }
    };
  }, []);

  const loadFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) {
        onShowToast('Please select a valid image (JPG, PNG, or WebP).');
        return;
      }
      try {
        const loaded = await loadImageElementFromFile(file);
        if (sourceObjectUrlRef.current) {
          URL.revokeObjectURL(sourceObjectUrlRef.current);
        }
        sourceObjectUrlRef.current = loaded.objectUrl;
        sourceImgRef.current = loaded.img;
        setSourceFile(file);
        setSourceDims({ width: loaded.width, height: loaded.height });
        setBeforeUrl(loaded.objectUrl);
        setActivePreset('original');
        setAdjustments({ ...DEFAULT_ADJUSTMENTS });
        setAspect('original');
        setRotation(0);
        setFlipH(false);
        setFlipV(false);
        setMaxDimension(0);
        setTargetKb(0);
        setCustomKbInput('');
        setQualityPct(82);
        setFormat(file.type === 'image/png' ? 'image/jpeg' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg');
        setSplitPos(50);
      } catch (err) {
        onShowToast(err instanceof Error ? err.message : 'Unable to open image.');
      }
    },
    [onShowToast]
  );

  // Re-render live preview + compression whenever controls change (debounced)
  useEffect(() => {
    const img = sourceImgRef.current;
    if (!open || !img || !sourceFile) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        setProcessing(true);
        try {
          // Render preview + export canvas (cap ultra-huge 8K camera photos smoothly only when maxDimension=0 & >2400px for snappy UI? Wait: keep full res if user exports PNG/compresses, cap at 2600px max only for huge phone shots to avoid tab lag)
          const effectiveMax =
            maxDimension > 0
              ? maxDimension
              : Math.max(img.naturalWidth, img.naturalHeight) > 2600
                ? 2600
                : 0;

          const baseCanvas = renderProcessedCanvas(img, {
            adjustments,
            aspect,
            maxDimension: effectiveMax,
            rotation,
            flipH,
            flipV,
          });
          const rawBeforeCanvas = renderProcessedCanvas(
            img,
            {
              adjustments: DEFAULT_ADJUSTMENTS,
              aspect,
              maxDimension: effectiveMax,
              rotation,
              flipH,
              flipV,
            },
            true
          );

          const compressed = await compressCanvas(baseCanvas, format, qualityPct, targetKb);
          if (cancelled) return;
          setBeforeUrl(rawBeforeCanvas.toDataURL('image/jpeg', 0.85));
          setResult(compressed);
        } catch (err) {
          if (!cancelled) {
            onShowToast(err instanceof Error ? err.message : 'Processing failed.');
          }
        } finally {
          if (!cancelled) setProcessing(false);
        }
      })();
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    open,
    sourceFile,
    adjustments,
    aspect,
    maxDimension,
    rotation,
    flipH,
    flipV,
    format,
    qualityPct,
    targetKb,
    onShowToast,
  ]);

  // Dragging before/after split handle
  const updateSplitFromClientX = useCallback((clientX: number) => {
    const el = compareRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(rect.width, 1)) * 100;
    setSplitPos(Math.max(4, Math.min(96, pct)));
  }, []);

  useEffect(() => {
    if (!isDraggingSplit) return;
    const onMove = (e: PointerEvent) => updateSplitFromClientX(e.clientX);
    const onUp = () => setIsDraggingSplit(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingSplit, updateSplitFromClientX]);

  if (!open) return null;

  const applyPreset = (id: ImagePresetId) => {
    const found = IMAGE_PRESETS.find((p) => p.id === id);
    if (!found) return;
    setActivePreset(id);
    setAdjustments({ ...found.adjustments });
  };

  const updateAdj = <K extends keyof ImageAdjustments>(key: K, value: ImageAdjustments[K]) => {
    setActivePreset('original');
    setAdjustments((prev) => ({ ...prev, [key]: value }));
  };

  const handleResetAll = () => {
    setActivePreset('original');
    setAdjustments({ ...DEFAULT_ADJUSTMENTS });
    setAspect('original');
    setMaxDimension(0);
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setTargetKb(0);
    setCustomKbInput('');
    setQualityPct(82);
  };

  const getOutputFileName = () => {
    const base = (sourceFile?.name || 'image').replace(/\.[^.]+$/, '').slice(0, 48);
    const ext = formatExtFromMime(result?.mimeType || format);
    const tag = activePreset !== 'original' ? activePreset : targetKb > 0 ? `${targetKb}kb` : 'edited';
    return `${base}-${tag}.${ext}`;
  };

  const saveImageToHistory = (silentToast = false) => {
    if (!result || !sourceFile || !onSaveCreation) return;
    const dedupKey = `${sourceFile.name}_${sourceFile.size}_${result.sizeBytes}_${activePreset}_${result.width}x${result.height}_${format}`;
    if (silentToast && lastSavedKeyRef.current === dedupKey) return;
    lastSavedKeyRef.current = dedupKey;
    const presetLabel = IMAGE_PRESETS.find((p) => p.id === activePreset)?.label || 'Custom Edit';
    const title = sourceFile.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Edited Photo';
    const savedPct = Math.round(((sourceFile.size - result.sizeBytes) / Math.max(sourceFile.size, 1)) * 100);
    onSaveCreation({
      kind: 'image',
      title,
      prompt: `Image Lab: ${presetLabel} · ${formatBytes(sourceFile.size)} → ${formatBytes(result.sizeBytes)}`,
      summary: [
        `### Saved Photo: **${title}**`,
        `- **Preset / Edit:** ${presetLabel}`,
        `- **Size:** ${formatBytes(sourceFile.size)} → **${formatBytes(result.sizeBytes)}** (${savedPct > 0 ? `${savedPct}% smaller` : 'optimized'})`,
        `- **Dimensions:** ${result.width} × ${result.height}px (${formatExtFromMime(result.mimeType).toUpperCase()})`,
      ].join('\n'),
      imageDataUrl: result.sizeBytes <= 280_000 ? result.dataUrl : undefined,
    });
    if (!silentToast) onShowToast('Saved in Recent → Media!');
  };

  const handleDownload = () => {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = getOutputFileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2500);
    saveImageToHistory(true);
    onShowToast(`Image downloaded & saved in Recent (${formatBytes(result.sizeBytes)})`);
  };

  const handleAttachToChat = () => {
    if (!result || !onAttachFile) return;
    const file = new File([result.blob], getOutputFileName(), { type: result.mimeType });
    saveImageToHistory(true);
    onAttachFile(file);
    onShowToast(`Attached (${formatBytes(result.sizeBytes)})`);
    onClose();
  };

  const handleSaveToRecent = () => {
    saveImageToHistory(false);
  };

  const savingsPct =
    sourceFile && result
      ? Math.round(((sourceFile.size - result.sizeBytes) / Math.max(sourceFile.size, 1)) * 100)
      : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Image Tools — Compress, Unblur & Fix Lighting"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2.5 backdrop-blur-[3px] sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-black/[0.08] bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#0f0f11]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.08] px-5 py-3.5 sm:px-6 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#1c1c1f] dark:text-[#f4f4f5]">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                Image Lab
              </h2>
              <p className="text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                Compress size (KB/MB), Fix Lighting, Unblur &amp; Clear, Resize — 100% private &amp; instant
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Image Lab"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#444746] hover:bg-[#f0f4f9] dark:text-[#d4d4d8] dark:hover:bg-[#27272a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="custom-scrollbar flex-1 overflow-y-auto p-4 sm:p-6">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void loadFile(f);
              e.target.value = '';
            }}
          />

          {!sourceFile ? (
            <div className="space-y-5">
              {/* Upload Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDraggingFile(true);
                }}
                onDragLeave={() => setDraggingFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDraggingFile(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void loadFile(f);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
                  draggingFile
                    ? 'border-[#1a73e8] bg-[#e8f0fe]/60 dark:border-[#f4f4f5] dark:bg-[#1c1c1f]'
                    : 'border-black/[0.14] bg-[#f8fafd] hover:border-[#1a73e8]/60 hover:bg-[#f0f4f9] dark:border-white/[0.14] dark:bg-[#141416] dark:hover:border-white/[0.3]'
                }`}
              >
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ring-black/[0.06] dark:bg-[#1c1c1f] dark:ring-white/[0.1]">
                  <Upload className="h-6 w-6 text-[#1a73e8] dark:text-[#f4f4f5]" />
                </div>
                <p className="font-display text-base font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                  Photo select karein ya drag &amp; drop karein
                </p>
                <p className="mt-1 max-w-md text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                  Blur photo saaf karein, Fix Lighting lagayein, ya exam/form ke liye size 50 KB / 100 KB / 200 KB me compress karein — photo aapke device se bahar nahi jaati.
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    fileInputRef.current?.click();
                  }}
                  className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#1a73e8] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[#1557b0] dark:bg-[#f4f4f5] dark:text-black dark:hover:bg-white"
                >
                  <ImageIcon className="h-4 w-4" />
                  <span>Choose Photo</span>
                </button>
              </div>

              {/* Feature Cards + Quick Hub */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-black/[0.06] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-[#171719]">
                  <SunMedium className="h-5 w-5 text-[#d97706] dark:text-[#f4f4f5]" />
                  <h3 className="mt-2 text-sm font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    Fix Lighting &amp; Unblur
                  </h3>
                  <p className="mt-1 text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                    Auto exposure, shadow recovery, portrait glow, night rescue &amp; sharp text clarity.
                  </p>
                </div>
                <div className="rounded-2xl border border-black/[0.06] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-[#171719]">
                  <Minimize2 className="h-5 w-5 text-[#1a73e8] dark:text-[#f4f4f5]" />
                  <h3 className="mt-2 text-sm font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    Exact KB Compression
                  </h3>
                  <p className="mt-1 text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                    50 KB, 100 KB, 200 KB, 500 KB ya custom size me JPG / WebP / PNG convert karein.
                  </p>
                </div>
                <div className="rounded-2xl border border-black/[0.06] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-[#171719]">
                  <Crop className="h-5 w-5 text-[#0f9d58] dark:text-[#f4f4f5]" />
                  <h3 className="mt-2 text-sm font-semibold text-[#1f1f1f] dark:text-[#f4f4f5]">
                    Resize &amp; Format Convert
                  </h3>
                  <p className="mt-1 text-xs text-[#5f6368] dark:text-[#a1a1aa]">
                    Passport, 1:1 DP, 4:5 IG, 16:9 YouTube, 9:16 Reel crop, rotate &amp; flip.
                  </p>
                </div>
              </div>

              {(onOpenStudio || onOpenNotesPdf) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-medium text-[#5f6368] dark:text-[#a1a1aa]">
                    More image tools:
                  </span>
                  {onOpenStudio && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenStudio();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#e8f0fe] px-3.5 py-1.5 text-xs font-medium text-[#1a73e8] hover:bg-[#d3e3fd] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>Generate Image / Poster</span>
                    </button>
                  )}
                  {onOpenNotesPdf && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenNotesPdf();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#f0f4f9] px-3.5 py-1.5 text-xs font-medium text-[#1f1f1f] hover:bg-[#e1e6ed] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      <span>Photos → Notes PDF</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left: Live Before / After Comparison Viewer */}
              <div className="space-y-3 lg:col-span-7">
                <div
                  ref={compareRef}
                  onPointerDown={(e) => {
                    setIsDraggingSplit(true);
                    updateSplitFromClientX(e.clientX);
                  }}
                  className="relative flex aspect-[4/3] w-full cursor-ew-resize select-none items-center justify-center overflow-hidden rounded-2xl border border-black/[0.08] bg-[#0a0a0c] dark:border-white/[0.1]"
                >
                  {/* Enhanced / After (full bottom layer) */}
                  {result?.dataUrl && (
                    <img
                      src={result.dataUrl}
                      alt="Enhanced preview"
                      draggable={false}
                      className="h-full w-full object-contain"
                    />
                  )}

                  {/* Original / Before (clipped left layer) */}
                  {beforeUrl && (
                    <div
                      className="pointer-events-none absolute inset-0 overflow-hidden"
                      style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}
                    >
                      <img
                        src={beforeUrl}
                        alt="Original preview"
                        draggable={false}
                        className="h-full w-full object-contain"
                      />
                    </div>
                  )}

                  {/* Split divider handle */}
                  <div
                    className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/90 shadow-[0_0_8px_rgba(0,0,0,0.7)]"
                    style={{ left: `${splitPos}%` }}
                  >
                    <div className="absolute left-1/2 top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[10px] font-bold text-black shadow-lg">
                      ⇆
                    </div>
                  </div>

                  {/* Labels */}
                  <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                    Original
                  </span>
                  <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                    Enhanced
                  </span>

                  {processing && (
                    <div className="pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/75 px-3 py-1 text-[11px] text-white backdrop-blur-xs">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span>Updating...</span>
                    </div>
                  )}
                </div>

                {/* Live File Size Stats */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.06] bg-[#f8fafd] px-4 py-2.5 text-xs dark:border-white/[0.08] dark:bg-[#171719]">
                  <div className="flex flex-wrap items-center gap-2 text-[#1f1f1f] dark:text-[#f4f4f5]">
                    <span className="tabular-nums font-medium">{formatBytes(sourceFile.size)}</span>
                    <span className="text-[#5f6368] dark:text-[#a1a1aa]">→</span>
                    <span className="tabular-nums font-semibold text-[#1a73e8] dark:text-white">
                      {result ? formatBytes(result.sizeBytes) : '...'}
                    </span>
                    {result && savingsPct > 0 && (
                      <span className="rounded-full bg-[#e6f4ea] px-2 py-0.5 text-[11px] font-semibold text-[#137333] dark:bg-[#1f3b28] dark:text-[#81c995]">
                        -{savingsPct}%
                      </span>
                    )}
                    {result && (
                      <span className="tabular-nums text-[#5f6368] dark:text-[#a1a1aa]">
                        · {result.width}×{result.height} · Q{result.usedQuality}%
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-full px-2.5 py-1 text-xs font-medium text-[#444746] hover:bg-black/[0.06] dark:text-[#d4d4d8] dark:hover:bg-white/[0.08]"
                    >
                      Change photo
                    </button>
                    <button
                      type="button"
                      onClick={handleResetAll}
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[#444746] hover:bg-black/[0.06] dark:text-[#d4d4d8] dark:hover:bg-white/[0.08]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                  </div>
                </div>

                {/* Primary Export Bar */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!result || processing}
                    onClick={handleDownload}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#1a73e8] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[#1557b0] disabled:opacity-55 dark:bg-[#f4f4f5] dark:text-black dark:hover:bg-white"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download {formatExtFromMime(result?.mimeType || format).toUpperCase()}</span>
                  </button>
                  {onAttachFile && (
                    <button
                      type="button"
                      disabled={!result || processing}
                      onClick={handleAttachToChat}
                      className="inline-flex items-center justify-center gap-1.5 rounded-full border border-black/[0.12] bg-white px-4 py-2.5 text-sm font-medium text-[#1f1f1f] hover:bg-[#f0f4f9] disabled:opacity-55 dark:border-white/[0.14] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Use in Chat</span>
                    </button>
                  )}
                  {onSaveCreation && (
                    <button
                      type="button"
                      disabled={!result || processing}
                      onClick={handleSaveToRecent}
                      className="inline-flex items-center justify-center gap-1.5 rounded-full border border-black/[0.12] bg-white px-4 py-2.5 text-sm font-medium text-[#1f1f1f] hover:bg-[#f0f4f9] disabled:opacity-55 dark:border-white/[0.14] dark:bg-[#1c1c1f] dark:text-[#f4f4f5] dark:hover:bg-[#27272a]"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>Save</span>
                    </button>
                  )}
                </div>
                {sourceDims && (
                  <p className="text-[11px] text-[#5f6368] dark:text-[#a1a1aa]">
                    Original resolution: {sourceDims.width}×{sourceDims.height}px · Drag slider on image to compare Before / After
                  </p>
                )}
              </div>

              {/* Right: Controls */}
              <div className="space-y-4 lg:col-span-5">
                {/* Mode Tabs */}
                <div className="grid grid-cols-3 gap-1 rounded-2xl bg-[#f0f4f9] p-1 dark:bg-[#171719]">
                  {(
                    [
                      { id: 'enhance', label: 'Lighting & Fix', icon: <SlidersHorizontal className="h-3.5 w-3.5" /> },
                      { id: 'compress', label: 'Compress', icon: <Minimize2 className="h-3.5 w-3.5" /> },
                      { id: 'resize', label: 'Resize', icon: <Crop className="h-3.5 w-3.5" /> },
                    ] as const
                  ).map((t) => {
                    const active = tab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTab(t.id)}
                        className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-white text-[#1f1f1f] shadow-xs dark:bg-[#27272a] dark:text-white'
                            : 'text-[#5f6368] hover:text-[#1f1f1f] dark:text-[#a1a1aa] dark:hover:text-white'
                        }`}
                      >
                        {t.icon}
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Tab: Enhance & Fix Lighting */}
                {tab === 'enhance' && (
                  <div className="space-y-4">
                    <div>
                      <p className="mb-2 text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                        One-tap Presets
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {IMAGE_PRESETS.map((preset) => {
                          const active = activePreset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              title={preset.desc}
                              onClick={() => applyPreset(preset.id)}
                              className={`rounded-xl border px-2 py-2 text-center text-[11px] font-medium transition-colors ${
                                active
                                  ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#041e49] dark:border-[#f4f4f5] dark:bg-[#f4f4f5] dark:text-black'
                                  : 'border-black/[0.06] bg-[#f8fafd] text-[#1f1f1f] hover:bg-[#eef2f8] dark:border-white/[0.08] dark:bg-[#171719] dark:text-[#e4e4e7] dark:hover:bg-[#222225]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-3 rounded-2xl border border-black/[0.06] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-[#171719]">
                      <SliderRow
                        label="Sharpness / Unblur"
                        value={adjustments.sharpness}
                        min={0}
                        max={100}
                        onChange={(v) => updateAdj('sharpness', v)}
                      />
                      <SliderRow
                        label="Exposure / Brightness"
                        value={adjustments.brightness}
                        min={-50}
                        max={50}
                        onChange={(v) => updateAdj('brightness', v)}
                      />
                      <SliderRow
                        label="Shadows (Dark Fix)"
                        value={adjustments.shadows}
                        min={0}
                        max={100}
                        onChange={(v) => updateAdj('shadows', v)}
                      />
                      <SliderRow
                        label="Highlights Recovery"
                        value={adjustments.highlights}
                        min={-100}
                        max={50}
                        onChange={(v) => updateAdj('highlights', v)}
                      />
                      <SliderRow
                        label="Contrast"
                        value={adjustments.contrast}
                        min={-50}
                        max={80}
                        onChange={(v) => updateAdj('contrast', v)}
                      />
                      <SliderRow
                        label="Warmth"
                        value={adjustments.warmth}
                        min={-40}
                        max={40}
                        onChange={(v) => updateAdj('warmth', v)}
                      />
                      <SliderRow
                        label="Saturation"
                        value={adjustments.saturation}
                        min={-100}
                        max={80}
                        onChange={(v) => updateAdj('saturation', v)}
                      />
                      <SliderRow
                        label="Noise Smooth"
                        value={adjustments.denoise}
                        min={0}
                        max={60}
                        onChange={(v) => updateAdj('denoise', v)}
                      />
                      <label className="flex cursor-pointer items-center justify-between pt-1 text-xs font-medium text-[#1f1f1f] dark:text-[#e4e4e7]">
                        <span className="inline-flex items-center gap-1.5">
                          <Contrast className="h-3.5 w-3.5" />
                          Auto White Balance &amp; Exposure
                        </span>
                        <input
                          type="checkbox"
                          checked={adjustments.autoBalance}
                          onChange={(e) => updateAdj('autoBalance', e.target.checked)}
                          className="h-4 w-4 accent-[#1a73e8] dark:accent-[#f4f4f5]"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {/* Tab: Compress Size */}
                {tab === 'compress' && (
                  <div className="space-y-4 rounded-2xl border border-black/[0.06] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-[#171719]">
                    <div>
                      <p className="mb-2 text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                        Output Format
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'image/jpeg', label: 'JPG (Best)' },
                            { id: 'image/webp', label: 'WebP (Smallest)' },
                            { id: 'image/png', label: 'PNG (Lossless)' },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setFormat(f.id)}
                            className={`rounded-xl border px-2 py-2 text-xs font-medium transition-colors ${
                              format === f.id
                                ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#041e49] dark:border-[#f4f4f5] dark:bg-[#f4f4f5] dark:text-black'
                                : 'border-black/[0.06] bg-white text-[#1f1f1f] dark:border-white/[0.08] dark:bg-[#111113] dark:text-[#d4d4d8]'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                        Target File Size (Govt / Exam Forms)
                      </p>
                      <div className="grid grid-cols-3 gap-1.5">
                        {TARGET_KB_PRESETS.map((t) => (
                          <button
                            key={t.label}
                            type="button"
                            onClick={() => {
                              setTargetKb(t.value);
                              setCustomKbInput(t.value > 0 ? String(t.value) : '');
                            }}
                            className={`rounded-xl border px-2 py-1.5 text-xs font-medium transition-colors ${
                              targetKb === t.value
                                ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#041e49] dark:border-[#f4f4f5] dark:bg-[#f4f4f5] dark:text-black'
                                : 'border-black/[0.06] bg-white text-[#1f1f1f] dark:border-white/[0.08] dark:bg-[#111113] dark:text-[#d4d4d8]'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <input
                          type="number"
                          min={10}
                          max={10240}
                          value={customKbInput}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCustomKbInput(val);
                            const n = Number(val);
                            if (Number.isFinite(n) && n >= 10 && n <= 10240) {
                              setTargetKb(Math.round(n));
                            } else if (!val) {
                              setTargetKb(0);
                            }
                          }}
                          placeholder="Custom max KB (e.g. 150)"
                          className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-xs text-[#1f1f1f] outline-none focus:border-[#1a73e8] dark:border-white/[0.1] dark:bg-[#111113] dark:text-[#f4f4f5] dark:focus:border-white/40"
                        />
                        <span className="text-xs font-medium text-[#5f6368] dark:text-[#a1a1aa]">KB</span>
                      </div>
                    </div>

                    {format !== 'image/png' && (
                      <SliderRow
                        label={targetKb > 0 ? 'Max Quality Ceiling' : 'Quality'}
                        value={qualityPct}
                        min={10}
                        max={100}
                        suffix="%"
                        onChange={(v) => setQualityPct(v)}
                      />
                    )}

                    <div>
                      <p className="mb-2 text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                        Max Width / Height
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {MAX_DIM_OPTIONS.map((d) => (
                          <button
                            key={d.label}
                            type="button"
                            onClick={() => setMaxDimension(d.value)}
                            className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                              maxDimension === d.value
                                ? 'bg-[#1f1f1f] text-white dark:bg-[#f4f4f5] dark:text-black'
                                : 'bg-white text-[#444746] ring-1 ring-black/[0.08] dark:bg-[#111113] dark:text-[#d4d4d8] dark:ring-white/[0.1]'
                            }`}
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Tab: Resize & Transform */}
                {tab === 'resize' && (
                  <div className="space-y-4 rounded-2xl border border-black/[0.06] bg-[#f8fafd] p-4 dark:border-white/[0.08] dark:bg-[#171719]">
                    <div>
                      <p className="mb-2 text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                        Crop / Aspect Ratio
                      </p>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {ASPECT_PRESETS.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => setAspect(a.id)}
                            className={`rounded-xl border px-2 py-2 text-xs font-medium transition-colors ${
                              aspect === a.id
                                ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#041e49] dark:border-[#f4f4f5] dark:bg-[#f4f4f5] dark:text-black'
                                : 'border-black/[0.06] bg-white text-[#1f1f1f] dark:border-white/[0.08] dark:bg-[#111113] dark:text-[#d4d4d8]'
                            }`}
                          >
                            {a.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-medium text-[#444746] dark:text-[#d4d4d8]">
                        Rotate &amp; Flip
                      </p>
                      <div className="grid grid-cols-4 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
                          className="flex flex-col items-center gap-1 rounded-xl border border-black/[0.06] bg-white py-2.5 text-[11px] font-medium text-[#1f1f1f] hover:bg-[#f0f4f9] dark:border-white/[0.08] dark:bg-[#111113] dark:text-[#e4e4e7] dark:hover:bg-[#222225]"
                        >
                          <RotateCcw className="h-4 w-4" />
                          <span>Left</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setRotation((r) => (r + 90) % 360)}
                          className="flex flex-col items-center gap-1 rounded-xl border border-black/[0.06] bg-white py-2.5 text-[11px] font-medium text-[#1f1f1f] hover:bg-[#f0f4f9] dark:border-white/[0.08] dark:bg-[#111113] dark:text-[#e4e4e7] dark:hover:bg-[#222225]"
                        >
                          <RotateCw className="h-4 w-4" />
                          <span>Right</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFlipH((v) => !v)}
                          className={`flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[11px] font-medium transition-colors ${
                            flipH
                              ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#041e49] dark:border-[#f4f4f5] dark:bg-[#f4f4f5] dark:text-black'
                              : 'border-black/[0.06] bg-white text-[#1f1f1f] dark:border-white/[0.08] dark:bg-[#111113] dark:text-[#e4e4e7]'
                          }`}
                        >
                          <FlipHorizontal className="h-4 w-4" />
                          <span>Flip H</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFlipV((v) => !v)}
                          className={`flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[11px] font-medium transition-colors ${
                            flipV
                              ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#041e49] dark:border-[#f4f4f5] dark:bg-[#f4f4f5] dark:text-black'
                              : 'border-black/[0.06] bg-white text-[#1f1f1f] dark:border-white/[0.08] dark:bg-[#111113] dark:text-[#e4e4e7]'
                          }`}
                        >
                          <FlipVertical className="h-4 w-4" />
                          <span>Flip V</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  suffix = '',
  onChange,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-xs">
      <span className="text-[#444746] dark:text-[#d4d4d8]">{label}</span>
      <span className="tabular-nums font-medium text-[#1f1f1f] dark:text-[#f4f4f5]">
        {value}
        {suffix}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-black/[0.12] accent-[#1a73e8] dark:bg-white/[0.18] dark:accent-[#f4f4f5]"
    />
  </div>
);
