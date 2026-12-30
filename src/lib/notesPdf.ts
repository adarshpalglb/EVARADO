import { jsPDF } from 'jspdf';

export interface NoteSlideImage {
  id: string;
  label: string;
  dataUrl: string;
}

export interface StudyNoteSection {
  heading: string;
  bullets: string[];
  example?: string;
  keyFormula?: string;
}

export interface StructuredStudyNotes {
  title: string;
  subject: string;
  summary: string;
  sections: StudyNoteSection[];
  differencesTable?: {
    colA?: string;
    colB?: string;
    rows?: string[][];
  };
  examTips: string[];
  flashQuestions: Array<{ q: string; a: string }>;
}

export interface YouTubeNotesResponse {
  ok: boolean;
  sourceType?: 'youtube' | 'topic';
  videoId?: string;
  sourceUrl?: string;
  videoTitle: string;
  authorName?: string;
  transcriptUsed?: boolean;
  images?: Array<{ label: string; dataUrl: string }>;
  notes: StructuredStudyNotes;
}

export interface GeneratedPdfOutput {
  blob: Blob;
  pageCount: number;
  previews: string[];
}

export interface PdfUploadResult {
  downloadUrl: string;
  filename: string;
  expiresInHours: number;
  error?: string;
}

export type PdfThemeId = 'classic' | 'minimal' | 'ink';

const YT_URL_RE =
  /(https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?[^\s]*v=[a-zA-Z0-9_-]{11}[^\s]*|shorts\/[a-zA-Z0-9_-]{11}[^\s]*|live\/[a-zA-Z0-9_-]{11}[^\s]*|embed\/[a-zA-Z0-9_-]{11}[^\s]*)|youtu\.be\/[a-zA-Z0-9_-]{11}[^\s]*))/i;

export function extractYouTubeUrl(text: string): string | null {
  if (!text) return null;
  const match = text.match(YT_URL_RE);
  return match?.[1] ? match[1].replace(/[),.;!?]+$/, '') : null;
}

export function isValidYouTubeUrl(text: string): boolean {
  return Boolean(extractYouTubeUrl(text));
}

export function slugifyFilename(raw: string): string {
  const clean = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  return `${clean || 'chanakya-study-notes'}.pdf`;
}

function cleanPdfText(raw: string): string {
  return String(raw || '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*#{1,6}\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image failed to load'));
    img.src = dataUrl;
  });
}

async function ensureFontsLoaded(): Promise<void> {
  try {
    if (typeof document !== 'undefined' && 'fonts' in document) {
      await Promise.race([
        Promise.allSettled([
          document.fonts.load(`400 24px 'Noto Sans Devanagari'`),
          document.fonts.load(`700 28px 'Noto Sans Devanagari'`),
          document.fonts.load(`400 24px 'DM Sans'`),
          document.fonts.load(`700 28px 'DM Sans'`),
        ]).then(() => document.fonts.ready),
        new Promise<void>((resolve) => window.setTimeout(resolve, 1800)),
      ]);
    }
  } catch {
    // Continue safely with fallback system fonts
  }
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export async function readImageFilesAsSlides(files: FileList | File[]): Promise<NoteSlideImage[]> {
  const arr = Array.from(files)
    .filter((f) => f.type.startsWith('image/'))
    .slice(0, 40);
  const slides: NoteSlideImage[] = [];
  for (let i = 0; i < arr.length; i++) {
    const file = arr[i];
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('File read error'));
        reader.readAsDataURL(file);
      });
      const img = await loadImage(dataUrl);
      const maxW = 1400;
      const scale = img.width > maxW ? maxW / img.width : 1;
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        slides.push({
          id: `slide_${Date.now().toString(36)}_${i}_${Math.random().toString(36).slice(2, 5)}`,
          label: file.name.replace(/\.[^.]+$/, '').slice(0, 32) || `Slide ${i + 1}`,
          dataUrl: c.toDataURL('image/jpeg', 0.84),
        });
      }
    } catch {
      // skip unreadable image
    }
  }
  return slides;
}

/**
 * Extracts unique note/slide frames directly from a local video file or screen recording
 * inside the browser using HTML5 Canvas frame-difference detection.
 */
export async function extractUniqueFramesFromVideoFile(
  file: File,
  opts: { maxSlides?: number; onProgress?: (pct: number, captured: number) => void } = {}
): Promise<NoteSlideImage[]> {
  const maxSlides = opts.maxSlides ?? 24;
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Video load timed out')), 15000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Could not decode this video file'));
      };
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    if (!duration) return [];

    const sampleCount = Math.min(48, Math.max(8, Math.ceil(duration / 3)));
    const step = duration / sampleCount;

    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = 64;
    thumbCanvas.height = 36;
    const tCtx = thumbCanvas.getContext('2d', { willReadFrequently: true });

    const outCanvas = document.createElement('canvas');
    const maxW = 1280;
    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    const scale = vw > maxW ? maxW / vw : 1;
    outCanvas.width = Math.max(1, Math.round(vw * scale));
    outCanvas.height = Math.max(1, Math.round(vh * scale));
    const oCtx = outCanvas.getContext('2d');
    if (!tCtx || !oCtx) return [];

    let prevSig: Uint8Array | null = null;
    const slides: NoteSlideImage[] = [];

    for (let i = 0; i < sampleCount && slides.length < maxSlides; i++) {
      const timeSec = Math.min(duration - 0.1, i * step + 0.25);
      await new Promise<void>((resolve) => {
        const done = () => {
          video.onseeked = null;
          resolve();
        };
        const t = window.setTimeout(done, 2500);
        video.onseeked = () => {
          window.clearTimeout(t);
          done();
        };
        video.currentTime = Math.max(0, timeSec);
      });

      tCtx.drawImage(video, 0, 0, 64, 36);
      const imgData = tCtx.getImageData(0, 0, 64, 36).data;
      const sig = new Uint8Array(64 * 36);
      for (let p = 0; p < 64 * 36; p++) {
        sig[p] = Math.round(
          imgData[p * 4] * 0.299 + imgData[p * 4 + 1] * 0.587 + imgData[p * 4 + 2] * 0.114
        );
      }

      let isNewSlide = !prevSig;
      if (prevSig) {
        let diffSum = 0;
        for (let p = 0; p < sig.length; p++) {
          diffSum += Math.abs(sig[p] - prevSig[p]);
        }
        const avgDiff = diffSum / sig.length;
        isNewSlide = avgDiff > 11.5;
      }

      if (isNewSlide) {
        prevSig = sig;
        oCtx.fillStyle = '#000000';
        oCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
        oCtx.drawImage(video, 0, 0, outCanvas.width, outCanvas.height);
        const mins = Math.floor(timeSec / 60);
        const secs = Math.floor(timeSec % 60);
        slides.push({
          id: `vslide_${Date.now().toString(36)}_${slides.length}`,
          label: `Frame ${slides.length + 1} (${mins}:${secs.toString().padStart(2, '0')})`,
          dataUrl: outCanvas.toDataURL('image/jpeg', 0.82),
        });
      }

      opts.onProgress?.(Math.round(((i + 1) / sampleCount) * 100), slides.length);
    }

    return slides;
  } finally {
    video.src = '';
    URL.revokeObjectURL(objectUrl);
  }
}

// High-DPI A4 Canvas Constants (Unicode/Devanagari-safe rendering!)
const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN_X = 76;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FONT_FAMILY =
  "'DM Sans', 'Noto Sans Devanagari', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";

interface PdfPalette {
  bannerBg: string;
  bannerText: string;
  bannerSub: string;
  accent: string;
  accentSoft: string;
  formulaBg: string;
  formulaText: string;
  tipBg: string;
  tipBorder: string;
  tableHeadBg: string;
}

const PDF_PALETTES: Record<PdfThemeId, PdfPalette> = {
  classic: {
    bannerBg: '#0f172a',
    bannerText: '#ffffff',
    bannerSub: '#cbd5e1',
    accent: '#1d4ed8',
    accentSoft: '#eff6ff',
    formulaBg: '#eff6ff',
    formulaText: '#1e40af',
    tipBg: '#fefce8',
    tipBorder: '#eab308',
    tableHeadBg: '#1e293b',
  },
  minimal: {
    bannerBg: '#18181b',
    bannerText: '#ffffff',
    bannerSub: '#a1a1aa',
    accent: '#18181b',
    accentSoft: '#f4f4f5',
    formulaBg: '#f4f4f5',
    formulaText: '#18181b',
    tipBg: '#f4f4f5',
    tipBorder: '#52525b',
    tableHeadBg: '#18181b',
  },
  ink: {
    bannerBg: '#064e3b',
    bannerText: '#ffffff',
    bannerSub: '#a7f3d0',
    accent: '#047857',
    accentSoft: '#ecfdf5',
    formulaBg: '#ecfdf5',
    formulaText: '#065f46',
    tipBg: '#f0fdf4',
    tipBorder: '#16a34a',
    tableHeadBg: '#065f46',
  },
};

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const safe = cleanPdfText(text);
  if (!safe) return [];
  const words = safe.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const ch of Array.from(word)) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

class A4CanvasBook {
  pages: HTMLCanvasElement[] = [];
  canvas!: HTMLCanvasElement;
  ctx!: CanvasRenderingContext2D;
  y = 0;
  footerLabel = 'EVARADO · Study Notes PDF';
  runningTitle = '';

  constructor(footerLabel?: string, runningTitle?: string) {
    if (footerLabel) this.footerLabel = footerLabel;
    if (runningTitle) this.runningTitle = cleanPdfText(runningTitle).slice(0, 62);
    this.addPage();
  }

  addPage() {
    const c = document.createElement('canvas');
    c.width = PAGE_W;
    c.height = PAGE_H;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    this.pages.push(c);
    this.canvas = c;
    this.ctx = ctx;

    // Subtle running header on continuation pages
    if (this.pages.length > 1 && this.runningTitle) {
      ctx.font = `500 17px ${FONT_FAMILY}`;
      ctx.fillStyle = '#9ca3af';
      ctx.fillText(this.runningTitle, MARGIN_X, 46);
      ctx.strokeStyle = '#f1f5f9';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, 58);
      ctx.lineTo(PAGE_W - MARGIN_X, 58);
      ctx.stroke();
      this.y = 92;
    } else {
      this.y = 76;
    }
  }

  ensureSpace(needed: number) {
    if (this.y + needed > PAGE_H - 96) {
      this.addPage();
    }
  }

  drawTextBlock(
    text: string,
    opts: {
      font: string;
      color: string;
      lineHeight: number;
      x?: number;
      maxWidth?: number;
      spaceAfter?: number;
    }
  ) {
    this.ctx.font = opts.font;
    this.ctx.fillStyle = opts.color;
    const x = opts.x ?? MARGIN_X;
    const maxW = opts.maxWidth ?? CONTENT_W;
    const lines = wrapCanvasText(this.ctx, text, maxW);
    for (const line of lines) {
      this.ensureSpace(opts.lineHeight + 8);
      this.ctx.font = opts.font;
      this.ctx.fillStyle = opts.color;
      this.ctx.fillText(line, x, this.y);
      this.y += opts.lineHeight;
    }
    if (opts.spaceAfter) this.y += opts.spaceAfter;
  }

  toOutput(jpegQuality = 0.82): GeneratedPdfOutput {
    const total = this.pages.length;
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'pt',
      format: 'a4',
      compress: true,
    });
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();
    const previews: string[] = [];

    this.pages.forEach((pageCanvas, idx) => {
      const ctx = pageCanvas.getContext('2d')!;
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, PAGE_H - 68);
      ctx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 68);
      ctx.stroke();

      ctx.font = `500 19px ${FONT_FAMILY}`;
      ctx.fillStyle = '#6b7280';
      ctx.fillText(this.footerLabel, MARGIN_X, PAGE_H - 36);
      const numText = `Page ${idx + 1} of ${total}`;
      const numW = ctx.measureText(numText).width;
      ctx.fillText(numText, PAGE_W - MARGIN_X - numW, PAGE_H - 36);

      if (idx > 0) pdf.addPage();
      const imgData = pageCanvas.toDataURL('image/jpeg', jpegQuality);
      pdf.addImage(imgData, 'JPEG', 0, 0, pw, ph, undefined, 'FAST');

      // Generate lightweight preview thumbnail for up to 12 pages
      if (idx < 12) {
        const thumb = document.createElement('canvas');
        const tw = 420;
        const th = Math.round((PAGE_H / PAGE_W) * tw);
        thumb.width = tw;
        thumb.height = th;
        const tctx = thumb.getContext('2d');
        if (tctx) {
          tctx.fillStyle = '#ffffff';
          tctx.fillRect(0, 0, tw, th);
          tctx.drawImage(pageCanvas, 0, 0, tw, th);
          previews.push(thumb.toDataURL('image/jpeg', 0.72));
        }
      }
    });

    return {
      blob: pdf.output('blob'),
      pageCount: total,
      previews,
    };
  }
}

export async function buildStudyNotesPdf(params: {
  notes: StructuredStudyNotes;
  slides: NoteSlideImage[];
  sourceUrl?: string;
  authorName?: string;
  theme?: PdfThemeId;
}): Promise<GeneratedPdfOutput> {
  await ensureFontsLoaded();

  const { notes, slides, sourceUrl, authorName, theme = 'classic' } = params;
  const palette = PDF_PALETTES[theme] || PDF_PALETTES.classic;
  const safeTitle = cleanPdfText(notes.title || 'Study Notes') || 'Study Notes';
  const safeSubject = cleanPdfText(notes.subject || 'GENERAL').toUpperCase().slice(0, 40);
  const book = new A4CanvasBook('EVARADO · Exam Study Notes', safeTitle);
  const ctx = () => book.ctx;

  // Dynamic cover banner height based on title wrapping
  ctx().font = `700 40px ${FONT_FAMILY}`;
  const titleLines = wrapCanvasText(ctx(), safeTitle, CONTENT_W - 76).slice(0, 3);
  const bannerH = 128 + titleLines.length * 48 + 38;

  ctx().fillStyle = palette.bannerBg;
  roundRectPath(ctx(), MARGIN_X, book.y, CONTENT_W, bannerH, 22);
  ctx().fill();

  // Subtle accent bar at top left of banner
  ctx().fillStyle = palette.accent === '#18181b' ? '#a1a1aa' : '#60a5fa';
  roundRectPath(ctx(), MARGIN_X + 36, book.y + 28, 48, 5, 3);
  ctx().fill();

  ctx().font = `600 19px ${FONT_FAMILY}`;
  ctx().fillStyle = palette.bannerSub;
  ctx().fillText(`CHANAKYA AI STUDY NOTES  •  ${safeSubject}`, MARGIN_X + 36, book.y + 62);

  ctx().font = `700 40px ${FONT_FAMILY}`;
  ctx().fillStyle = palette.bannerText;
  titleLines.forEach((line, i) => {
    ctx().fillText(line, MARGIN_X + 36, book.y + 118 + i * 48);
  });

  ctx().font = `400 20px ${FONT_FAMILY}`;
  ctx().fillStyle = palette.bannerSub;
  const metaParts = [
    authorName ? `Source: ${cleanPdfText(authorName).slice(0, 36)}` : '',
    `Date: ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`,
    `${(notes.sections || []).length} Sections`,
    slides.length > 0 ? `${slides.length} Slides` : '',
  ].filter(Boolean);
  ctx().fillText(metaParts.join('  ·  '), MARGIN_X + 36, book.y + bannerH - 28);

  book.y += bannerH + 28;

  if (sourceUrl) {
    book.drawTextBlock(`Reference: ${sourceUrl}`, {
      font: `500 18px ${FONT_FAMILY}`,
      color: '#4b5563',
      lineHeight: 26,
      spaceAfter: 16,
    });
  }

  // Overview Summary Box
  if (notes.summary?.trim()) {
    ctx().font = `400 23px ${FONT_FAMILY}`;
    const sumLines = wrapCanvasText(ctx(), notes.summary, CONTENT_W - 60);
    const boxH = 74 + sumLines.length * 35;
    book.ensureSpace(boxH + 20);
    ctx().fillStyle = palette.accentSoft;
    roundRectPath(ctx(), MARGIN_X, book.y, CONTENT_W, boxH, 16);
    ctx().fill();
    ctx().fillStyle = palette.accent;
    roundRectPath(ctx(), MARGIN_X, book.y + 16, 6, boxH - 32, 3);
    ctx().fill();

    ctx().font = `700 21px ${FONT_FAMILY}`;
    ctx().fillStyle = palette.accent;
    ctx().fillText('Quick Overview', MARGIN_X + 30, book.y + 42);
    ctx().font = `400 23px ${FONT_FAMILY}`;
    ctx().fillStyle = '#1f2937';
    sumLines.forEach((line, idx) => {
      ctx().fillText(line, MARGIN_X + 30, book.y + 82 + idx * 35);
    });
    book.y += boxH + 34;
  }

  // Captured Lecture Slides / Uploaded Images
  if (slides.length > 0) {
    book.ensureSpace(90);
    book.drawTextBlock(`Key Slides & Visual Frames (${slides.length})`, {
      font: `700 27px ${FONT_FAMILY}`,
      color: '#09090b',
      lineHeight: 36,
      spaceAfter: 14,
    });

    for (let i = 0; i < slides.length; i += 2) {
      const pair = slides.slice(i, i + 2);
      const colGap = 24;
      const cellW = pair.length === 1 ? Math.min(CONTENT_W, 820) : (CONTENT_W - colGap) / 2;
      const cellH = Math.round(cellW * 0.5625);
      book.ensureSpace(cellH + 62);

      for (let j = 0; j < pair.length; j++) {
        const s = pair[j];
        const drawX =
          pair.length === 1
            ? MARGIN_X + (CONTENT_W - cellW) / 2
            : MARGIN_X + j * (cellW + colGap);
        try {
          const img = await loadImage(s.dataUrl);
          ctx().fillStyle = '#f4f4f5';
          roundRectPath(ctx(), drawX, book.y, cellW, cellH, 12);
          ctx().fill();

          const ratio = Math.min(cellW / img.width, cellH / img.height);
          const rw = img.width * ratio;
          const rh = img.height * ratio;
          ctx().save();
          roundRectPath(ctx(), drawX, book.y, cellW, cellH, 12);
          ctx().clip();
          ctx().drawImage(img, drawX + (cellW - rw) / 2, book.y + (cellH - rh) / 2, rw, rh);
          ctx().restore();

          ctx().strokeStyle = '#d4d4d8';
          ctx().lineWidth = 1.5;
          roundRectPath(ctx(), drawX, book.y, cellW, cellH, 12);
          ctx().stroke();

          ctx().font = `600 17px ${FONT_FAMILY}`;
          ctx().fillStyle = '#52525b';
          ctx().fillText(
            `#${i + j + 1} · ${cleanPdfText(s.label).slice(0, 34)}`,
            drawX + 6,
            book.y + cellH + 25
          );
        } catch {
          // ignore broken image
        }
      }
      book.y += cellH + 54;
    }
    book.y += 10;
  }

  // Structured Notes Sections
  for (let idx = 0; idx < (notes.sections || []).length; idx++) {
    const sec = notes.sections[idx];
    const headingFont = `700 28px ${FONT_FAMILY}`;
    ctx().font = headingFont;
    const headingLines = wrapCanvasText(ctx(), `${idx + 1}. ${sec.heading}`, CONTENT_W - 24);
    const headingH = headingLines.length * 38;

    // Keep heading with at least first line of content (prevents orphan accent bar & orphan headings)
    book.ensureSpace(headingH + 72);

    // Draw heading accent bar cleanly at the exact final page y
    ctx().fillStyle = palette.accent;
    roundRectPath(ctx(), MARGIN_X, book.y - 24, 8, Math.max(32, headingH - 4), 4);
    ctx().fill();

    ctx().font = headingFont;
    ctx().fillStyle = '#09090b';
    headingLines.forEach((line) => {
      ctx().fillText(line, MARGIN_X + 22, book.y);
      book.y += 38;
    });
    book.y += 10;

    for (const bullet of sec.bullets || []) {
      const cleanBullet = cleanPdfText(bullet);
      if (!cleanBullet) continue;
      ctx().font = `400 23px ${FONT_FAMILY}`;
      const bLines = wrapCanvasText(ctx(), cleanBullet, CONTENT_W - 44);
      if (bLines.length === 0) continue;

      // Ensure first line + bullet dot never split across pages
      book.ensureSpace(44);
      ctx().font = `700 23px ${FONT_FAMILY}`;
      ctx().fillStyle = palette.accent;
      ctx().fillText('•', MARGIN_X + 18, book.y);

      bLines.forEach((line) => {
        book.ensureSpace(38);
        ctx().font = `400 23px ${FONT_FAMILY}`;
        ctx().fillStyle = '#27272a';
        ctx().fillText(line, MARGIN_X + 42, book.y);
        book.y += 34;
      });
      book.y += 7;
    }

    if (sec.keyFormula?.trim()) {
      ctx().font = `600 21px ${FONT_FAMILY}`;
      const fLines = wrapCanvasText(ctx(), `Key Formula / Rule: ${sec.keyFormula}`, CONTENT_W - 50);
      const fh = 26 + fLines.length * 32;
      book.ensureSpace(fh + 18);
      ctx().fillStyle = palette.formulaBg;
      roundRectPath(ctx(), MARGIN_X + 16, book.y, CONTENT_W - 16, fh, 12);
      ctx().fill();
      ctx().fillStyle = palette.formulaText;
      fLines.forEach((line, li) => {
        ctx().fillText(line, MARGIN_X + 34, book.y + 34 + li * 32);
      });
      book.y += fh + 14;
    }

    if (sec.example?.trim()) {
      book.drawTextBlock(`Example: ${sec.example}`, {
        font: `italic 21px ${FONT_FAMILY}`,
        color: '#3f3f46',
        lineHeight: 31,
        x: MARGIN_X + 24,
        maxWidth: CONTENT_W - 24,
        spaceAfter: 10,
      });
    }

    book.y += 20;
  }

  // Optional 2-Column Comparison Table
  const tableRows = (notes.differencesTable?.rows || []).filter(
    (r) => Array.isArray(r) && r.length >= 2 && (r[0]?.trim() || r[1]?.trim())
  );
  if (tableRows.length > 0 && notes.differencesTable?.colA && notes.differencesTable?.colB) {
    book.ensureSpace(160);
    book.drawTextBlock(
      `Comparison: ${cleanPdfText(notes.differencesTable.colA)} vs ${cleanPdfText(notes.differencesTable.colB)}`,
      {
        font: `700 27px ${FONT_FAMILY}`,
        color: '#09090b',
        lineHeight: 36,
        spaceAfter: 12,
      }
    );

    const halfW = CONTENT_W / 2;
    const drawTableHeader = () => {
      ctx().font = `700 21px ${FONT_FAMILY}`;
      const hA = wrapCanvasText(ctx(), notes.differencesTable!.colA!, halfW - 32).slice(0, 2);
      const hB = wrapCanvasText(ctx(), notes.differencesTable!.colB!, halfW - 32).slice(0, 2);
      const headerH = Math.max(hA.length, hB.length) * 28 + 24;

      ctx().fillStyle = palette.tableHeadBg;
      ctx().fillRect(MARGIN_X, book.y, CONTENT_W, headerH);
      ctx().strokeStyle = 'rgba(255,255,255,0.22)';
      ctx().lineWidth = 1.5;
      ctx().beginPath();
      ctx().moveTo(MARGIN_X + halfW, book.y);
      ctx().lineTo(MARGIN_X + halfW, book.y + headerH);
      ctx().stroke();

      ctx().font = `700 21px ${FONT_FAMILY}`;
      ctx().fillStyle = '#ffffff';
      hA.forEach((l, li) => ctx().fillText(l, MARGIN_X + 16, book.y + 30 + li * 28));
      hB.forEach((l, li) => ctx().fillText(l, MARGIN_X + halfW + 16, book.y + 30 + li * 28));
      book.y += headerH;
    };

    drawTableHeader();
    tableRows.forEach((row, rIdx) => {
      ctx().font = `400 20px ${FONT_FAMILY}`;
      const leftLines = wrapCanvasText(ctx(), `${rIdx + 1}. ${row[0]}`, halfW - 32);
      const rightLines = wrapCanvasText(ctx(), `${rIdx + 1}. ${row[1]}`, halfW - 32);
      const rowH = Math.max(leftLines.length, rightLines.length) * 29 + 22;
      if (book.y + rowH > PAGE_H - 96) {
        book.addPage();
        drawTableHeader();
      }
      ctx().fillStyle = rIdx % 2 === 0 ? '#ffffff' : '#f8fafc';
      ctx().fillRect(MARGIN_X, book.y, CONTENT_W, rowH);
      ctx().strokeStyle = '#d4d4d8';
      ctx().lineWidth = 1.5;
      ctx().strokeRect(MARGIN_X, book.y, CONTENT_W, rowH);
      ctx().beginPath();
      ctx().moveTo(MARGIN_X + halfW, book.y);
      ctx().lineTo(MARGIN_X + halfW, book.y + rowH);
      ctx().stroke();

      ctx().font = `400 20px ${FONT_FAMILY}`;
      ctx().fillStyle = '#18181b';
      leftLines.forEach((l, li) => ctx().fillText(l, MARGIN_X + 16, book.y + 29 + li * 29));
      rightLines.forEach((l, li) => ctx().fillText(l, MARGIN_X + halfW + 16, book.y + 29 + li * 29));
      book.y += rowH;
    });
    book.y += 30;
  }

  // Exam Tips Box
  const tips = (notes.examTips || []).map(cleanPdfText).filter(Boolean);
  if (tips.length > 0) {
    ctx().font = `500 21px ${FONT_FAMILY}`;
    let totalTipsH = 62;
    const wrappedTips = tips.map((tip) => {
      const lines = wrapCanvasText(ctx(), `• ${tip}`, CONTENT_W - 54);
      totalTipsH += lines.length * 30 + 8;
      return lines;
    });
    book.ensureSpace(Math.min(totalTipsH + 16, 260));
    if (book.y + totalTipsH <= PAGE_H - 96) {
      ctx().fillStyle = palette.tipBg;
      roundRectPath(ctx(), MARGIN_X, book.y, CONTENT_W, totalTipsH, 16);
      ctx().fill();
      ctx().fillStyle = palette.tipBorder;
      roundRectPath(ctx(), MARGIN_X, book.y + 14, 6, totalTipsH - 28, 3);
      ctx().fill();

      ctx().font = `700 24px ${FONT_FAMILY}`;
      ctx().fillStyle = '#09090b';
      ctx().fillText('Exam Revision Tips', MARGIN_X + 26, book.y + 40);
      let ty = book.y + 76;
      ctx().font = `500 21px ${FONT_FAMILY}`;
      ctx().fillStyle = '#27272a';
      wrappedTips.forEach((lines) => {
        lines.forEach((l) => {
          ctx().fillText(l, MARGIN_X + 26, ty);
          ty += 30;
        });
        ty += 8;
      });
      book.y += totalTipsH + 28;
    } else {
      book.drawTextBlock('Exam Revision Tips', {
        font: `700 26px ${FONT_FAMILY}`,
        color: '#09090b',
        lineHeight: 35,
        spaceAfter: 10,
      });
      tips.forEach((tip) => {
        book.drawTextBlock(`★  ${tip}`, {
          font: `500 21px ${FONT_FAMILY}`,
          color: '#27272a',
          lineHeight: 31,
          x: MARGIN_X + 16,
          maxWidth: CONTENT_W - 16,
          spaceAfter: 6,
        });
      });
      book.y += 22;
    }
  }

  // Quick Q&A Flashcards
  const qs = (notes.flashQuestions || []).filter((qa) => qa?.q?.trim() && qa?.a?.trim());
  if (qs.length > 0) {
    book.ensureSpace(120);
    book.drawTextBlock('Quick Revision Q&A', {
      font: `700 26px ${FONT_FAMILY}`,
      color: '#09090b',
      lineHeight: 35,
      spaceAfter: 12,
    });
    qs.forEach((qa, qi) => {
      ctx().font = `700 21px ${FONT_FAMILY}`;
      const qLines = wrapCanvasText(ctx(), `Q${qi + 1}: ${qa.q}`, CONTENT_W - 36);
      ctx().font = `400 21px ${FONT_FAMILY}`;
      const aLines = wrapCanvasText(ctx(), `Ans: ${qa.a}`, CONTENT_W - 36);
      const cardH = qLines.length * 30 + aLines.length * 29 + 34;

      if (cardH < PAGE_H - 220) {
        book.ensureSpace(cardH + 14);
        ctx().fillStyle = '#f8fafc';
        roundRectPath(ctx(), MARGIN_X, book.y, CONTENT_W, cardH, 12);
        ctx().fill();
        ctx().strokeStyle = '#e2e8f0';
        ctx().lineWidth = 1.5;
        roundRectPath(ctx(), MARGIN_X, book.y, CONTENT_W, cardH, 12);
        ctx().stroke();

        let cy = book.y + 30;
        ctx().font = `700 21px ${FONT_FAMILY}`;
        ctx().fillStyle = '#0f172a';
        qLines.forEach((l) => {
          ctx().fillText(l, MARGIN_X + 18, cy);
          cy += 30;
        });
        cy += 4;
        ctx().font = `400 21px ${FONT_FAMILY}`;
        ctx().fillStyle = '#334155';
        aLines.forEach((l) => {
          ctx().fillText(l, MARGIN_X + 18, cy);
          cy += 29;
        });
        book.y += cardH + 14;
      } else {
        book.drawTextBlock(`Q${qi + 1}: ${qa.q}`, {
          font: `700 21px ${FONT_FAMILY}`,
          color: '#09090b',
          lineHeight: 30,
          spaceAfter: 2,
        });
        book.drawTextBlock(`Ans: ${qa.a}`, {
          font: `400 21px ${FONT_FAMILY}`,
          color: '#3f3f46',
          lineHeight: 29,
          x: MARGIN_X + 18,
          maxWidth: CONTENT_W - 18,
          spaceAfter: 12,
        });
      }
    });
  }

  return book.toOutput(0.82);
}

export async function buildStudyNotesPdfBlob(params: {
  notes: StructuredStudyNotes;
  slides: NoteSlideImage[];
  sourceUrl?: string;
  authorName?: string;
  theme?: PdfThemeId;
}): Promise<Blob> {
  const out = await buildStudyNotesPdf(params);
  return out.blob;
}

/**
 * Renders slides/images into a crisp, Unicode/Hindi-safe A4 PDF with cover header,
 * clean frames, and either 1 or 2 slides per page.
 */
export async function buildSlidesOnlyPdf(
  title: string,
  slides: NoteSlideImage[],
  opts: { perPage?: 1 | 2; theme?: PdfThemeId } = {}
): Promise<GeneratedPdfOutput> {
  await ensureFontsLoaded();

  const perPage = opts.perPage === 2 ? 2 : 1;
  const theme = opts.theme || 'classic';
  const palette = PDF_PALETTES[theme] || PDF_PALETTES.classic;
  const safeTitle = cleanPdfText(title || 'EVARADO Study Slides') || 'EVARADO Study Slides';
  const book = new A4CanvasBook('EVARADO · Lecture Slides PDF', safeTitle);
  const ctx = () => book.ctx;

  // Header on page 1
  ctx().fillStyle = palette.bannerBg;
  roundRectPath(ctx(), MARGIN_X, book.y, CONTENT_W, 132, 20);
  ctx().fill();
  ctx().font = `600 18px ${FONT_FAMILY}`;
  ctx().fillStyle = palette.bannerSub;
  ctx().fillText(`CHANAKYA AI  •  SLIDES PDF (${slides.length} IMAGES)`, MARGIN_X + 32, book.y + 42);
  ctx().font = `700 34px ${FONT_FAMILY}`;
  ctx().fillStyle = palette.bannerText;
  const tLine = wrapCanvasText(ctx(), safeTitle, CONTENT_W - 64)[0] || safeTitle;
  ctx().fillText(tLine, MARGIN_X + 32, book.y + 92);
  book.y += 164;

  for (let i = 0; i < slides.length; i += perPage) {
    const group = slides.slice(i, i + perPage);
    if (i > 0) {
      book.addPage();
    }

    const availH = PAGE_H - 110 - book.y;
    const gap = 36;
    const slotH = perPage === 2 ? (availH - gap) / 2 : availH;

    for (let j = 0; j < group.length; j++) {
      const slide = group[j];
      const topY = book.y + j * (slotH + gap);
      const labelH = 38;
      const frameY = topY + labelH;
      const frameH = Math.max(180, slotH - labelH - 12);

      // Slide title bar
      ctx().font = `600 21px ${FONT_FAMILY}`;
      ctx().fillStyle = '#18181b';
      ctx().fillText(
        `Slide ${i + j + 1} · ${cleanPdfText(slide.label).slice(0, 56)}`,
        MARGIN_X,
        topY + 24
      );

      try {
        const img = await loadImage(slide.dataUrl);
        ctx().fillStyle = '#f8fafc';
        roundRectPath(ctx(), MARGIN_X, frameY, CONTENT_W, frameH, 14);
        ctx().fill();

        const pad = 16;
        const maxW = CONTENT_W - pad * 2;
        const maxH = frameH - pad * 2;
        const ratio = Math.min(maxW / img.width, maxH / img.height);
        const rw = img.width * ratio;
        const rh = img.height * ratio;
        const dx = MARGIN_X + (CONTENT_W - rw) / 2;
        const dy = frameY + (frameH - rh) / 2;

        ctx().drawImage(img, dx, dy, rw, rh);
        ctx().strokeStyle = '#d4d4d8';
        ctx().lineWidth = 1.5;
        roundRectPath(ctx(), MARGIN_X, frameY, CONTENT_W, frameH, 14);
        ctx().stroke();
      } catch {
        ctx().fillStyle = '#fee2e2';
        roundRectPath(ctx(), MARGIN_X, frameY, CONTENT_W, 120, 14);
        ctx().fill();
        ctx().font = `500 20px ${FONT_FAMILY}`;
        ctx().fillStyle = '#991b1b';
        ctx().fillText('Could not render this image slide.', MARGIN_X + 24, frameY + 66);
      }
    }
  }

  return book.toOutput(0.82);
}

export async function buildSlidesOnlyPdfBlob(
  title: string,
  slides: NoteSlideImage[],
  opts: { perPage?: 1 | 2; theme?: PdfThemeId } = {}
): Promise<Blob> {
  const out = await buildSlidesOnlyPdf(title, slides, opts);
  return out.blob;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not encode PDF'));
    reader.readAsDataURL(blob);
  });
}

export function triggerPdfDownload(blob: Blob, filename: string, fallbackUrl?: string | null): void {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 6000);
  } catch {
    if (fallbackUrl) {
      window.location.href = fallbackUrl;
    }
  }
}

export async function sharePdfFile(
  blob: Blob,
  filename: string,
  title: string
): Promise<'shared' | 'unsupported' | 'cancelled'> {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      return 'unsupported';
    }
    const file = new File([blob], filename, { type: 'application/pdf' });
    if (navigator.canShare && !navigator.canShare({ files: [file] })) {
      return 'unsupported';
    }
    await navigator.share({
      title,
      text: `${title} — PDF created with EVARADO`,
      files: [file],
    });
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return 'cancelled';
    return 'unsupported';
  }
}

export async function uploadPdfForShareLink(
  blob: Blob,
  filename: string,
  authHeaders: Record<string, string>
): Promise<PdfUploadResult> {
  if (blob.size > 8 * 1024 * 1024) {
    return {
      downloadUrl: '',
      filename,
      expiresInHours: 0,
      error: 'PDF is larger than 8 MB — download it directly on your device.',
    };
  }
  try {
    const pdfBase64 = await blobToBase64(blob);
    const res = await fetch('/api/notes-pdf/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({ filename, pdfBase64 }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      downloadUrl?: string;
      filename?: string;
      expiresInHours?: number;
      error?: string;
    };
    if (!res.ok || !data.downloadUrl) {
      return {
        downloadUrl: '',
        filename,
        expiresInHours: 0,
        error: data.error || 'Share link could not be generated right now.',
      };
    }
    return {
      downloadUrl: data.downloadUrl,
      filename: data.filename || filename,
      expiresInHours: data.expiresInHours || 2,
    };
  } catch {
    return {
      downloadUrl: '',
      filename,
      expiresInHours: 0,
      error: 'Network issue while uploading PDF share link.',
    };
  }
}
