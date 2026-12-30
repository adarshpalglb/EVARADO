export type ImageOutputFormat = 'image/jpeg' | 'image/webp' | 'image/png';

export type ImageAspectPreset =
  | 'original'
  | '1:1'
  | '4:5'
  | '16:9'
  | '9:16'
  | 'passport';

export type ImagePresetId =
  | 'original'
  | 'fix_lighting'
  | 'unblur'
  | 'auto_enhance'
  | 'portrait_glow'
  | 'clean_doc'
  | 'vivid'
  | 'low_light'
  | 'bw';

export interface ImageAdjustments {
  brightness: number; // -50 to 50
  shadows: number; // 0 to 100 (lifts dark areas)
  highlights: number; // -100 to 50 (negative recovers blown highlights)
  contrast: number; // -50 to 80
  warmth: number; // -40 to 40
  saturation: number; // -100 to 80
  sharpness: number; // 0 to 100 (unsharp mask / deblur strength)
  denoise: number; // 0 to 60 (light smoothing before sharpen)
  autoBalance: boolean; // gray-world white balance + auto exposure
  grayscale: boolean;
}

export const DEFAULT_ADJUSTMENTS: ImageAdjustments = {
  brightness: 0,
  shadows: 0,
  highlights: 0,
  contrast: 0,
  warmth: 0,
  saturation: 0,
  sharpness: 0,
  denoise: 0,
  autoBalance: false,
  grayscale: false,
};

export interface ImagePreset {
  id: ImagePresetId;
  label: string;
  desc: string;
  adjustments: ImageAdjustments;
}

export const IMAGE_PRESETS: ImagePreset[] = [
  {
    id: 'fix_lighting',
    label: 'Fix Lighting',
    desc: 'Auto exposure, white balance & shadow lift',
    adjustments: {
      brightness: 10,
      shadows: 46,
      highlights: -32,
      contrast: 18,
      warmth: 3,
      saturation: 10,
      sharpness: 18,
      denoise: 8,
      autoBalance: true,
      grayscale: false,
    },
  },
  {
    id: 'unblur',
    label: 'Unblur / Clear',
    desc: 'Crisp edge sharpening & text clarity',
    adjustments: {
      brightness: 3,
      shadows: 14,
      highlights: -8,
      contrast: 22,
      warmth: 0,
      saturation: 6,
      sharpness: 76,
      denoise: 12,
      autoBalance: false,
      grayscale: false,
    },
  },
  {
    id: 'auto_enhance',
    label: 'Auto Enhance',
    desc: 'Balanced light, clarity & natural color',
    adjustments: {
      brightness: 6,
      shadows: 28,
      highlights: -20,
      contrast: 16,
      warmth: 2,
      saturation: 18,
      sharpness: 38,
      denoise: 6,
      autoBalance: true,
      grayscale: false,
    },
  },
  {
    id: 'portrait_glow',
    label: 'Portrait Glow',
    desc: 'Warm soft brightness for faces & DPs',
    adjustments: {
      brightness: 12,
      shadows: 36,
      highlights: -18,
      contrast: 8,
      warmth: 12,
      saturation: 12,
      sharpness: 24,
      denoise: 18,
      autoBalance: true,
      grayscale: false,
    },
  },
  {
    id: 'clean_doc',
    label: 'Clean Notes',
    desc: 'Bright white paper & sharp dark text',
    adjustments: {
      brightness: 20,
      shadows: 20,
      highlights: -10,
      contrast: 58,
      warmth: -4,
      saturation: -65,
      sharpness: 72,
      denoise: 10,
      autoBalance: true,
      grayscale: false,
    },
  },
  {
    id: 'low_light',
    label: 'Night Rescue',
    desc: 'Strong shadow recovery & noise smooth',
    adjustments: {
      brightness: 22,
      shadows: 74,
      highlights: -25,
      contrast: 20,
      warmth: 5,
      saturation: 16,
      sharpness: 34,
      denoise: 30,
      autoBalance: true,
      grayscale: false,
    },
  },
  {
    id: 'vivid',
    label: 'Vivid Color',
    desc: 'Punchy colors, depth & crisp detail',
    adjustments: {
      brightness: 4,
      shadows: 18,
      highlights: -16,
      contrast: 26,
      warmth: 4,
      saturation: 42,
      sharpness: 36,
      denoise: 0,
      autoBalance: true,
      grayscale: false,
    },
  },
  {
    id: 'bw',
    label: 'Studio B&W',
    desc: 'Clean high-contrast monochrome',
    adjustments: {
      brightness: 4,
      shadows: 22,
      highlights: -18,
      contrast: 36,
      warmth: 0,
      saturation: -100,
      sharpness: 42,
      denoise: 6,
      autoBalance: true,
      grayscale: true,
    },
  },
  {
    id: 'original',
    label: 'Original',
    desc: 'No edits applied',
    adjustments: { ...DEFAULT_ADJUSTMENTS },
  },
];

export const ASPECT_PRESETS: Array<{
  id: ImageAspectPreset;
  label: string;
  ratio: number | null;
}> = [
  { id: 'original', label: 'Original', ratio: null },
  { id: '1:1', label: '1:1 Square', ratio: 1 },
  { id: '4:5', label: '4:5 IG Post', ratio: 4 / 5 },
  { id: '16:9', label: '16:9 YouTube', ratio: 16 / 9 },
  { id: '9:16', label: '9:16 Story', ratio: 9 / 16 },
  { id: 'passport', label: 'Passport', ratio: 35 / 45 },
];

export interface RenderOptions {
  adjustments: ImageAdjustments;
  aspect: ImageAspectPreset;
  maxDimension: number; // 0 = original
  rotation: number; // 0, 90, 180, 270
  flipH: boolean;
  flipV: boolean;
}

export interface CompressionResult {
  blob: Blob;
  dataUrl: string;
  sizeBytes: number;
  usedQuality: number;
  width: number;
  height: number;
  mimeType: ImageOutputFormat;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function formatExtFromMime(mime: ImageOutputFormat): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

export function loadImageElementFromFile(file: File): Promise<{
  img: HTMLImageElement;
  width: number;
  height: number;
  objectUrl: string;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      resolve({
        img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        objectUrl,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode this image file. Please try JPG, PNG, or WebP.'));
    };
    img.src = objectUrl;
  });
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function isAdjustmentsIdentity(adj: ImageAdjustments): boolean {
  return (
    adj.brightness === 0 &&
    adj.shadows === 0 &&
    adj.highlights === 0 &&
    adj.contrast === 0 &&
    adj.warmth === 0 &&
    adj.saturation === 0 &&
    adj.sharpness === 0 &&
    adj.denoise === 0 &&
    !adj.autoBalance &&
    !adj.grayscale
  );
}

/**
 * Compute gentle auto-exposure + gray-world white balance gains
 * from sampled pixels (fast even for 4K images).
 */
function computeAutoBalanceStats(data: Uint8ClampedArray): {
  rGain: number;
  gGain: number;
  bGain: number;
  exposureBoost: number;
} {
  const len = data.length;
  const step = Math.max(4, Math.floor(len / (4 * 12000)) * 4);
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLum = 0;
  let count = 0;

  for (let i = 0; i < len; i += step) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    // Ignore near-black and near-white pixels for stable white balance
    if (lum > 18 && lum < 238) {
      sumR += r;
      sumG += g;
      sumB += b;
      sumLum += lum;
      count++;
    }
  }

  if (count < 20) {
    return { rGain: 1, gGain: 1, bGain: 1, exposureBoost: 1 };
  }

  const avgR = sumR / count;
  const avgG = sumG / count;
  const avgB = sumB / count;
  const avgGray = (avgR + avgG + avgB) / 3;
  const avgLum = sumLum / count;

  // Dampen white-balance strength so warm/cool scenes stay natural
  const wbStrength = 0.42;
  const rawRG = avgGray / Math.max(avgR, 1);
  const rawGG = avgGray / Math.max(avgG, 1);
  const rawBG = avgGray / Math.max(avgB, 1);

  const clampGain = (g: number) => Math.max(0.82, Math.min(1.22, g));
  const rGain = clampGain(1 + (rawRG - 1) * wbStrength);
  const gGain = clampGain(1 + (rawGG - 1) * wbStrength);
  const bGain = clampGain(1 + (rawBG - 1) * wbStrength);

  // Pull dark underexposed photos toward midtone (~128) gently
  let exposureBoost = 1;
  if (avgLum < 118) {
    exposureBoost = Math.min(1.42, 1 + (118 - avgLum) / 170);
  } else if (avgLum > 172) {
    exposureBoost = Math.max(0.84, 1 - (avgLum - 172) / 260);
  }

  return { rGain, gGain, bGain, exposureBoost };
}

/**
 * Lightweight 3x3 box smoothing used both for low-light denoise and
 * as the base layer for unsharp masking (deblur/clarity).
 */
function buildBlurredBuffer(
  src: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < height; y++) {
    const y0 = y > 0 ? y - 1 : y;
    const y2 = y < height - 1 ? y + 1 : y;
    for (let x = 0; x < width; x++) {
      const x0 = x > 0 ? x - 1 : x;
      const x2 = x < width - 1 ? x + 1 : x;

      const idx = (y * width + x) * 4;
      const iTL = (y0 * width + x0) * 4;
      const iTC = (y0 * width + x) * 4;
      const iTR = (y0 * width + x2) * 4;
      const iML = (y * width + x0) * 4;
      const iMR = (y * width + x2) * 4;
      const iBL = (y2 * width + x0) * 4;
      const iBC = (y2 * width + x) * 4;
      const iBR = (y2 * width + x2) * 4;

      // Weighted 3x3 Gaussian-like kernel (sum = 16)
      for (let c = 0; c < 3; c++) {
        out[idx + c] =
          (src[iTL + c] +
            src[iTC + c] * 2 +
            src[iTR + c] +
            src[iML + c] * 2 +
            src[idx + c] * 4 +
            src[iMR + c] * 2 +
            src[iBL + c] +
            src[iBC + c] * 2 +
            src[iBR + c]) >>
          4;
      }
      out[idx + 3] = src[idx + 3];
    }
  }
  return out;
}

export function applyAdjustmentsToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  adj: ImageAdjustments
): void {
  if (width <= 0 || height <= 0 || isAdjustmentsIdentity(adj)) return;

  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  // Optional pre-smoothing for noisy low-light photos (edge-preserving blend)
  if (adj.denoise > 0) {
    const blur = buildBlurredBuffer(data, width, height);
    const denoiseAmt = adj.denoise / 100;
    for (let i = 0; i < data.length; i += 4) {
      const dr = Math.abs(data[i] - blur[i]);
      const dg = Math.abs(data[i + 1] - blur[i + 1]);
      const db = Math.abs(data[i + 2] - blur[i + 2]);
      const diff = (dr + dg + db) / 3;
      // Preserve sharp edges (>28 diff), smooth flat noisy regions
      const edgeWeight = Math.max(0, 1 - diff / 30);
      const blend = denoiseAmt * edgeWeight;
      data[i] = data[i] + (blur[i] - data[i]) * blend;
      data[i + 1] = data[i + 1] + (blur[i + 1] - data[i + 1]) * blend;
      data[i + 2] = data[i + 2] + (blur[i + 2] - data[i + 2]) * blend;
    }
  }

  const auto = adj.autoBalance
    ? computeAutoBalanceStats(data)
    : { rGain: 1, gGain: 1, bGain: 1, exposureBoost: 1 };

  const brightOffset = (adj.brightness / 100) * 58;
  const shadowLift = adj.shadows / 100;
  const highlightAdj = adj.highlights / 100;
  const contrastFactor = Math.pow((100 + adj.contrast) / 100, 1.35);
  const warmShift = (adj.warmth / 40) * 18;
  const satFactor = Math.max(0, (100 + adj.saturation) / 100);

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i] * auto.rGain * auto.exposureBoost;
    let g = data[i + 1] * auto.gGain * auto.exposureBoost;
    let b = data[i + 2] * auto.bGain * auto.exposureBoost;

    // Luminance in 0..1 for targeted shadow/highlight curves
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (shadowLift > 0) {
      // Smoothly lift shadows without washing out bright highlights
      const shadowMask = Math.pow(Math.max(0, 1 - lum), 1.6);
      const lift = shadowMask * shadowLift * 54;
      r += lift;
      g += lift;
      b += lift;
    }
    if (highlightAdj !== 0) {
      // Compress blown highlights (negative) or boost them (positive)
      const hiMask = Math.pow(Math.max(0, lum), 1.8);
      const shift = hiMask * highlightAdj * 46;
      r += shift;
      g += shift;
      b += shift;
    }

    // Exposure brightness offset + warmth
    r += brightOffset + warmShift;
    g += brightOffset + warmShift * 0.2;
    b += brightOffset - warmShift;

    // Contrast around midpoint (128)
    r = (r - 128) * contrastFactor + 128;
    g = (g - 128) * contrastFactor + 128;
    b = (b - 128) * contrastFactor + 128;

    // Grayscale or Saturation
    if (adj.grayscale) {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray;
      g = gray;
      b = gray;
    } else if (adj.saturation !== 0) {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray + (r - gray) * satFactor;
      g = gray + (g - gray) * satFactor;
      b = gray + (b - gray) * satFactor;
    }

    data[i] = clampByte(r);
    data[i + 1] = clampByte(g);
    data[i + 2] = clampByte(b);
  }

  // Real unsharp mask sharpening (deblur / clarity)
  if (adj.sharpness > 0) {
    const blur = buildBlurredBuffer(data, width, height);
    const amount = (adj.sharpness / 100) * 1.65;
    const threshold = 4; // Avoid boosting flat sensor noise
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const diff = data[i + c] - blur[i + c];
        if (Math.abs(diff) > threshold) {
          data[i + c] = clampByte(data[i + c] + diff * amount);
        }
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

/**
 * Renders the source image into a new canvas applying crop/aspect, resize,
 * rotation, flips, and all pixel-level lighting/unblur enhancements.
 */
export function renderProcessedCanvas(
  img: HTMLImageElement,
  options: RenderOptions,
  skipAdjustments = false
): HTMLCanvasElement {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const normRot = ((options.rotation % 360) + 360) % 360;
  const isQuarter = normRot === 90 || normRot === 270;

  // Step 1: Orientation canvas
  const orientedW = isQuarter ? natH : natW;
  const orientedH = isQuarter ? natW : natH;

  // Step 2: Center cover-crop for requested aspect ratio
  const aspectDef = ASPECT_PRESETS.find((a) => a.id === options.aspect);
  const targetRatio = aspectDef?.ratio ?? null;

  let cropX = 0;
  let cropY = 0;
  let cropW = orientedW;
  let cropH = orientedH;

  if (targetRatio) {
    const srcRatio = orientedW / orientedH;
    if (srcRatio > targetRatio) {
      cropW = Math.round(orientedH * targetRatio);
      cropX = Math.round((orientedW - cropW) / 2);
    } else if (srcRatio < targetRatio) {
      cropH = Math.round(orientedW / targetRatio);
      cropY = Math.round((orientedH - cropH) / 2);
    }
  }

  // Step 3: Scale down to maxDimension if requested
  let outW = cropW;
  let outH = cropH;
  if (options.maxDimension > 0) {
    const largest = Math.max(outW, outH);
    if (largest > options.maxDimension) {
      const s = options.maxDimension / largest;
      outW = Math.max(1, Math.round(outW * s));
      outH = Math.max(1, Math.round(outH * s));
    }
  }

  // Draw oriented image on intermediate canvas only if transformed
  const needOrient = normRot !== 0 || options.flipH || options.flipV;
  const sourceDrawable: HTMLImageElement | HTMLCanvasElement = needOrient
    ? (() => {
        const tmp = document.createElement('canvas');
        tmp.width = orientedW;
        tmp.height = orientedH;
        const tctx = tmp.getContext('2d');
        if (tctx) {
          tctx.translate(orientedW / 2, orientedH / 2);
          tctx.rotate((normRot * Math.PI) / 180);
          tctx.scale(options.flipH ? -1 : 1, options.flipV ? -1 : 1);
          tctx.drawImage(img, -natW / 2, -natH / 2, natW, natH);
        }
        return tmp;
      })()
    : img;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return outCanvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceDrawable, cropX, cropY, cropW, cropH, 0, 0, outW, outH);

  if (!skipAdjustments) {
    applyAdjustmentsToCanvas(ctx, outW, outH, options.adjustments);
  }
  return outCanvas;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: ImageOutputFormat,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Image export failed'));
      },
      mimeType,
      mimeType === 'image/png' ? undefined : Math.max(0.05, Math.min(1, quality))
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read image data'));
    };
    reader.onerror = () => reject(new Error('Failed to read image blob'));
    reader.readAsDataURL(blob);
  });
}

function scaleCanvas(src: HTMLCanvasElement, scale: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(16, Math.round(src.width * scale));
  c.height = Math.max(16, Math.round(src.height * scale));
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, c.width, c.height);
  }
  return c;
}

/**
 * Compresses canvas to the requested format & quality.
 * When `targetKb` > 0, runs binary search over quality (and gentle
 * downscaling if needed) so the final file lands under the exact KB target.
 */
export async function compressCanvas(
  canvas: HTMLCanvasElement,
  mimeType: ImageOutputFormat,
  qualityPct: number,
  targetKb: number
): Promise<CompressionResult> {
  const initialQ = Math.max(0.1, Math.min(1, qualityPct / 100));

  // Direct quality export (no target KB)
  if (targetKb <= 0) {
    const blob = await canvasToBlob(canvas, mimeType, initialQ);
    const dataUrl = await blobToDataUrl(blob);
    return {
      blob,
      dataUrl,
      sizeBytes: blob.size,
      usedQuality: Math.round(initialQ * 100),
      width: canvas.width,
      height: canvas.height,
      mimeType,
    };
  }

  const targetBytes = Math.max(5, targetKb) * 1024;
  // Lossy search requires JPEG or WebP (PNG ignores quality param)
  const searchMime: ImageOutputFormat = mimeType === 'image/png' ? 'image/jpeg' : mimeType;

  let workingCanvas = canvas;
  let bestBlob = await canvasToBlob(workingCanvas, searchMime, initialQ);
  let bestQuality = initialQ;

  if (bestBlob.size <= targetBytes) {
    const dataUrl = await blobToDataUrl(bestBlob);
    return {
      blob: bestBlob,
      dataUrl,
      sizeBytes: bestBlob.size,
      usedQuality: Math.round(bestQuality * 100),
      width: workingCanvas.width,
      height: workingCanvas.height,
      mimeType: searchMime,
    };
  }

  // Up to 4 gentle dimension step-downs if quality alone can't meet tight KB targets (e.g. 50 KB exam forms)
  for (let step = 0; step < 5; step++) {
    let lo = 0.08;
    let hi = initialQ;
    let foundUnder: Blob | null = null;
    let foundQ = lo;

    for (let iter = 0; iter < 6; iter++) {
      const mid = (lo + hi) / 2;
      const candidate = await canvasToBlob(workingCanvas, searchMime, mid);
      if (candidate.size <= targetBytes) {
        foundUnder = candidate;
        foundQ = mid;
        lo = mid; // try higher quality that still fits under limit
      } else {
        hi = mid;
      }
    }

    if (foundUnder) {
      bestBlob = foundUnder;
      bestQuality = foundQ;
      break;
    }

    // Still too big even at q=0.08 — downscale canvas by 0.78x and retry
    const smallest = await canvasToBlob(workingCanvas, searchMime, 0.08);
    bestBlob = smallest;
    bestQuality = 0.08;
    if (Math.max(workingCanvas.width, workingCanvas.height) <= 220) break;
    workingCanvas = scaleCanvas(workingCanvas, 0.78);
  }

  const dataUrl = await blobToDataUrl(bestBlob);
  return {
    blob: bestBlob,
    dataUrl,
    sizeBytes: bestBlob.size,
    usedQuality: Math.round(bestQuality * 100),
    width: workingCanvas.width,
    height: workingCanvas.height,
    mimeType: searchMime,
  };
}
