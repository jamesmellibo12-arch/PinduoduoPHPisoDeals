/**
 * Client-side image compression helper to stay well within
 * Supabase free-tier storage and egress limits (max 1 MB target).
 */
export const MAX_IMAGE_BYTES = 1024 * 1024; // 1 MB
export const MAX_VIDEO_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_DIMENSION = 1280;

export interface CompressedImageResult {
  blob: Blob;
  fileName: string;
  mimeType: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getVideoLinkWarning(url: string): string | null {
  const trimmed = url.trim().toLowerCase();
  if (!trimmed) return null;
  if (/\.(mp4|mov|webm|avi|mkv)(\?|#|$)/.test(trimmed)) {
    return 'Direct video files can consume high egress/bandwidth. Prefer compressed short clips or external streaming links (YouTube/Vimeo/Google Drive) when possible.';
  }
  return null;
}

export async function compressImageFile(file: File): Promise<CompressedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Select a valid image file (JPG, PNG, or WebP).');
  }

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

    if (targetWidth > MAX_DIMENSION || targetHeight > MAX_DIMENSION) {
      const ratio = Math.min(MAX_DIMENSION / targetWidth, MAX_DIMENSION / targetHeight);
      targetWidth = Math.max(1, Math.round(targetWidth * ratio));
      targetHeight = Math.max(1, Math.round(targetHeight * ratio));
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas compression is unavailable.');
    }

    const tryEncode = (w: number, h: number, quality: number, mime: string): Promise<Blob | null> => {
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
    };

    // Try WebP first for smallest size, fallback to JPEG on older WebViews
    const mimeCandidates = ['image/webp', 'image/jpeg'];
    let bestBlob: Blob | null = null;
    let usedMime = 'image/jpeg';
    let finalWidth = targetWidth;
    let finalHeight = targetHeight;

    for (const mime of mimeCandidates) {
      let w = targetWidth;
      let h = targetHeight;
      for (const quality of [0.84, 0.72, 0.6, 0.48]) {
        const blob = await tryEncode(w, h, quality, mime);
        if (!blob) continue;
        bestBlob = blob;
        usedMime = blob.type || mime;
        finalWidth = w;
        finalHeight = h;
        if (blob.size <= MAX_IMAGE_BYTES) {
          break;
        }
        w = Math.max(320, Math.round(w * 0.85));
        h = Math.max(240, Math.round(h * 0.85));
      }
      if (bestBlob && bestBlob.size <= MAX_IMAGE_BYTES) {
        break;
      }
    }

    if (!bestBlob) {
      throw new Error('Image compression failed. Try another image file.');
    }

    if (bestBlob.size > MAX_IMAGE_BYTES) {
      throw new Error(
        `Image is still ${formatBytes(bestBlob.size)} after compression (max 1 MB). Choose a smaller image.`,
      );
    }

    const ext = usedMime.includes('webp') ? 'webp' : 'jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'upload';

    return {
      blob: bestBlob,
      fileName: `${baseName}_${Date.now()}.${ext}`,
      mimeType: usedMime,
      originalBytes: file.size,
      compressedBytes: bestBlob.size,
      width: finalWidth,
      height: finalHeight,
    };
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}
