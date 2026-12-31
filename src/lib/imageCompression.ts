/**
 * Client-side image compression helper to stay well within
 * Supabase 1 GB free-tier storage and egress limits.
 */
export const MAX_IMAGE_BYTES = 1024 * 1024; // Hard safety ceiling (1 MB)
export const TARGET_IMAGE_BYTES = 180 * 1024; // Target ~60-150 KB, retry at 0.65 if > 180 KB
export const PRODUCT_MAX_DIMENSION = 900;
export const BANNER_MAX_DIMENSION = 1280;
export const MAX_VIDEO_BYTES = 15 * 1024 * 1024; // 15 MB

export interface CompressImageOptions {
  /** Maximum length of the longest side in pixels (no cropping). */
  maxDimension?: number;
  /** Target size in bytes before retrying at fallbackQuality (default 180 KB). */
  targetBytes?: number;
  /** Primary encoder quality (default 0.78). */
  initialQuality?: number;
  /** Secondary retry quality if primary output exceeds targetBytes (default 0.65). */
  fallbackQuality?: number;
  /** Hard maximum bytes ceiling (default 1 MB). */
  maxBytes?: number;
}

export interface CompressedImageResult {
  blob: Blob;
  fileName: string;
  mimeType: string;
  formatLabel: 'WebP' | 'JPEG';
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatCompressionNote(
  originalBytes: number,
  compressedBytes: number,
  formatLabel: 'WebP' | 'JPEG',
): string {
  return `Compressed: ${formatBytes(originalBytes)} → ${formatBytes(compressedBytes)} (${formatLabel})`;
}

export function getVideoLinkWarning(url: string): string | null {
  const trimmed = url.trim().toLowerCase();
  if (!trimmed) return null;
  if (/\.(mp4|mov|webm|avi|mkv)(\?|#|$)/.test(trimmed)) {
    return 'Direct video files can consume high egress/bandwidth. Prefer compressed short clips or external streaming links (YouTube/Vimeo/Google Drive) when possible.';
  }
  return null;
}

export async function compressImageFile(
  file: File,
  options: CompressImageOptions = {},
): Promise<CompressedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Select a valid image file (JPG, PNG, or WebP).');
  }

  const maxDimension = options.maxDimension ?? BANNER_MAX_DIMENSION;
  const targetBytes = options.targetBytes ?? TARGET_IMAGE_BYTES;
  const initialQuality = options.initialQuality ?? 0.78;
  const fallbackQuality = options.fallbackQuality ?? 0.65;
  const maxBytes = options.maxBytes ?? MAX_IMAGE_BYTES;

  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode the selected image.'));
      el.src = imageUrl;
    });

    let targetWidth = img.naturalWidth || img.width;
    let targetHeight = img.naturalHeight || img.height;

    if (targetWidth > maxDimension || targetHeight > maxDimension) {
      const ratio = Math.min(maxDimension / targetWidth, maxDimension / targetHeight);
      targetWidth = Math.max(1, Math.round(targetWidth * ratio));
      targetHeight = Math.max(1, Math.round(targetHeight * ratio));
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas compression is unavailable.');
    }

    const encodeAt = (
      w: number,
      h: number,
      quality: number,
      mime: 'image/webp' | 'image/jpeg',
    ): Promise<Blob | null> => {
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      // Fill white background for JPEG so transparent PNGs never turn black
      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
    };

    const tryFormat = async (
      mime: 'image/webp' | 'image/jpeg',
    ): Promise<{ blob: Blob; width: number; height: number } | null> => {
      const first = await encodeAt(targetWidth, targetHeight, initialQuality, mime);
      // Verify browser actually encoded the requested MIME (older Safari/WebViews silently fall back to PNG for WebP)
      if (!first || first.type !== mime) {
        return null;
      }

      let bestBlob = first;
      let bestW = targetWidth;
      let bestH = targetHeight;

      if (bestBlob.size > targetBytes) {
        const second = await encodeAt(targetWidth, targetHeight, fallbackQuality, mime);
        if (second && second.type === mime && second.size < bestBlob.size) {
          bestBlob = second;
        }
      }

      // Safety fallback only if image is still above the hard maxBytes ceiling
      let w = bestW;
      let h = bestH;
      for (const q of [0.54, 0.45]) {
        if (bestBlob.size <= maxBytes) break;
        w = Math.max(320, Math.round(w * 0.85));
        h = Math.max(240, Math.round(h * 0.85));
        const smaller = await encodeAt(w, h, q, mime);
        if (smaller && smaller.type === mime && smaller.size < bestBlob.size) {
          bestBlob = smaller;
          bestW = w;
          bestH = h;
        }
      }

      return { blob: bestBlob, width: bestW, height: bestH };
    };

    // Always prefer WebP; fall back to JPEG only if WebP encoding isn't supported
    const encoded = (await tryFormat('image/webp')) ?? (await tryFormat('image/jpeg'));

    if (!encoded) {
      throw new Error('Image compression failed. Try another image file.');
    }

    if (encoded.blob.size > maxBytes) {
      throw new Error(
        `Image is still ${formatBytes(encoded.blob.size)} after compression (max ${formatBytes(maxBytes)}). Choose a smaller image.`,
      );
    }

    const isWebp = encoded.blob.type === 'image/webp';
    const ext = isWebp ? 'webp' : 'jpg';
    const formatLabel: 'WebP' | 'JPEG' = isWebp ? 'WebP' : 'JPEG';
    const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'upload';

    return {
      blob: encoded.blob,
      fileName: `${baseName}_${Date.now()}.${ext}`,
      mimeType: encoded.blob.type,
      formatLabel,
      originalBytes: file.size,
      compressedBytes: encoded.blob.size,
      width: encoded.width,
      height: encoded.height,
    };
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}
