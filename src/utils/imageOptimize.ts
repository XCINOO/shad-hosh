/**
 * Client-side image optimization for messaging uploads (Phase 3C).
 *
 * Rules:
 * - Resize only when the image EXCEEDS the maximum dimension (never upscale).
 * - Convert to WebP at quality 80 when the browser supports it, else JPEG.
 * - Aspect ratio is preserved; a small thumbnail is generated alongside.
 * - Educational content (screenshots, scans, diagrams, formulas, handwriting,
 *   small text) must NOT be silently degraded — callers decide via
 *   `preferOriginal` and this module also exposes `looksEducational()` as a
 *   conservative hint the UI can surface to the user.
 */

export interface OptimizedImage {
  blob: Blob;
  /** Filename extension matching the produced MIME type. */
  extension: 'webp' | 'jpg';
  mimeType: string;
  width: number;
  height: number;
  /** True when the image was resized or re-encoded (i.e. bytes changed). */
  transformed: boolean;
  thumbnail?: Blob;
}

const MAX_DIMENSION = 2048;
const THUMB_DIMENSION = 320;
const QUALITY = 0.8;

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('تصویر قابل خواندن نیست.'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('تبدیل تصویر ناموفق بود.'))),
      type,
      quality,
    );
  });
}

function supportWebp(): boolean {
  try {
    const c = document.createElement('canvas');
    return c.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    return false;
  }
}

const WEBP_OK = typeof document !== 'undefined' ? supportWebp() : false;

/**
 * Conservative heuristic for content where lossy compression may hurt
 * readability (screenshots, scans, homework photos, diagrams). The UI shows
 * an "upload original" affordance when this returns true; it never blocks.
 */
export function looksEducational(file: File): boolean {
  const name = file.name.toLowerCase();
  return /(screen|اسکرین|scan|اسکن|document|سند|homework|تمرین|diagram|نمودار|formula|فرمول|handwrit|دست.?نویس|exam|آزمون|quiz|کوییز)/.test(
    name,
  );
}

/**
 * Optimizes an image for upload. Returns null when optimization is not
 * applicable (non-image, decode failure, or unsupported environment) so the
 * caller can fall back to the original file.
 */
export async function optimizeImage(file: File): Promise<OptimizedImage | null> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') return null;
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') return null;
  try {
    const img = await loadImage(file);
    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) return null;

    const scale = Math.min(1, MAX_DIMENSION / Math.max(w, h));
    const outW = Math.max(1, Math.round(w * scale));
    const outH = Math.max(1, Math.round(h * scale));
    const resized = scale < 1;

    const targetType = WEBP_OK ? 'image/webp' : 'image/jpeg';
    const ext = WEBP_OK ? 'webp' : 'jpg';

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, outW, outH);
    const blob = await canvasToBlob(canvas, targetType, QUALITY);

    // Thumbnail — only when the source is large enough to be worth it.
    let thumbnail: Blob | undefined;
    if (Math.max(w, h) > THUMB_DIMENSION) {
      const tScale = THUMB_DIMENSION / Math.max(w, h);
      const tCanvas = document.createElement('canvas');
      tCanvas.width = Math.max(1, Math.round(w * tScale));
      tCanvas.height = Math.max(1, Math.round(h * tScale));
      const tCtx = tCanvas.getContext('2d');
      if (tCtx) {
        tCtx.drawImage(img, 0, 0, tCanvas.width, tCanvas.height);
        thumbnail = await canvasToBlob(tCanvas, targetType, QUALITY).catch(() => undefined);
      }
    }

    // If nothing changed meaningfully and the original is already small,
    // report transformed=false so the caller may prefer the original bytes.
    return {
      blob,
      extension: ext,
      mimeType: targetType,
      width: outW,
      height: outH,
      transformed: resized || blob.size < file.size * 0.98,
      thumbnail,
    };
  } catch {
    return null; // any decode/encode failure → caller uploads the original
  }
}
