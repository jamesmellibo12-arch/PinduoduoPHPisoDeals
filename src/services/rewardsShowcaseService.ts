import {
  compressImageFile,
  formatBytes,
  PRODUCT_MAX_DIMENSION,
} from '../lib/imageCompression';
import { getSupabaseClient } from '../lib/supabase/client';
import {
  type PilikartPromoShowcase,
  type RewardsPromoShowcase,
  type ServiceResult,
} from '../types/domain';
import { sanitizeExternalUrl } from '../utils/urlSafety';

export const SHOWCASE_MAX_LEFT_PHOTOS = 5;
export const SHOWCASE_MAX_VIDEO_BYTES = 15 * 1024 * 1024; // 15 MB

function requireClient() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { supabase: null, error: 'Supabase is not configured.' };
  }
  return { supabase, error: null };
}

function isMissingTableError(error: { code?: string } | null): boolean {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205';
}

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === '42703' || Boolean(error.message?.toLowerCase().includes('column'));
}

function formatDbError(
  error: { code?: string; message?: string },
  fallback: string,
): string {
  const code = error.code ? `${error.code}: ` : '';
  return `${code}${error.message || fallback}`;
}

function sanitizePhotoUrls(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => sanitizeExternalUrl(typeof entry === 'string' ? entry : null))
    .filter((url): url is string => Boolean(url))
    .slice(0, SHOWCASE_MAX_LEFT_PHOTOS);
}

export function validateShowcaseHttpsVideoUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

async function uploadShowcasePhoto(
  folder: string,
  adminId: string,
  file: File,
): Promise<ServiceResult<{ url: string; summary: string }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  if (!file.type.startsWith('image/')) {
    return {
      status: 'error',
      data: null,
      message: 'Please select a valid image file (JPG, PNG, or WebP).',
    };
  }

  let uploadBlob: Blob;
  let mimeType: string;
  let fileName: string;
  let summary: string;

  try {
    const compressed = await compressImageFile(file, {
      maxDimension: PRODUCT_MAX_DIMENSION,
    });
    uploadBlob = compressed.blob;
    mimeType = compressed.mimeType;
    fileName = `${folder}/${adminId}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${compressed.fileName}`;
    summary = `Compressed ${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)} (${compressed.formatLabel}, ≤900px)`;
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not compress image.',
    };
  }

  const { error: uploadError } = await supabase.storage
    .from('media')
    .upload(fileName, uploadBlob, {
      contentType: mimeType,
      upsert: false,
      cacheControl: '31536000',
    });

  if (uploadError) {
    const code = (uploadError as { code?: string }).code;
    return {
      status: 'error',
      data: null,
      message: `${code ? `${code}: ` : ''}${uploadError.message || 'Could not upload showcase photo.'}`,
    };
  }

  const { data: pubData } = supabase.storage.from('media').getPublicUrl(fileName);
  const safeUrl = sanitizeExternalUrl(pubData?.publicUrl ?? null);
  if (!safeUrl) {
    return {
      status: 'error',
      data: null,
      message: 'Upload succeeded, but public URL could not be resolved.',
    };
  }

  return {
    status: 'success',
    data: { url: safeUrl, summary },
  };
}

async function uploadShowcaseVideo(
  folder: string,
  adminId: string,
  file: File,
): Promise<ServiceResult<{ url: string; summary: string }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  if (!file.type.startsWith('video/')) {
    return {
      status: 'error',
      data: null,
      message: 'Please select a valid video file (MP4, WebM, or MOV).',
    };
  }

  if (file.size > SHOWCASE_MAX_VIDEO_BYTES) {
    return {
      status: 'error',
      data: null,
      message: `Video is ${formatBytes(file.size)} (max 15 MB). Upload a shorter clip or paste an https:// video URL.`,
    };
  }

  const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'mp4';
  const fileName = `${folder}/${adminId}/video-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('media')
    .upload(fileName, file, {
      contentType: file.type,
      upsert: false,
      cacheControl: '31536000',
    });

  if (uploadError) {
    const code = (uploadError as { code?: string }).code;
    return {
      status: 'error',
      data: null,
      message: `${code ? `${code}: ` : ''}${uploadError.message || 'Could not upload showcase video.'}`,
    };
  }

  const { data: pubData } = supabase.storage.from('media').getPublicUrl(fileName);
  const safeUrl = sanitizeExternalUrl(pubData?.publicUrl ?? null);
  if (!safeUrl) {
    return {
      status: 'error',
      data: null,
      message: 'Video upload succeeded, but public URL could not be resolved.',
    };
  }

  return {
    status: 'success',
    data: {
      url: safeUrl,
      summary: `Video uploaded (${formatBytes(file.size)} / 15 MB max)`,
    },
  };
}

export async function fetchRewardsPromoShowcase(): Promise<
  ServiceResult<RewardsPromoShowcase | null>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  let { data, error: dbError } = await supabase
    .from('rewards_promo_showcase')
    .select('id, left_video_url, left_photo_urls, right_photo_url, updated_at')
    .eq('id', 1)
    .maybeSingle();

  if (isMissingColumnError(dbError)) {
    const fallback = await supabase
      .from('rewards_promo_showcase')
      .select('id, left_photo_urls, right_photo_url, updated_at')
      .eq('id', 1)
      .maybeSingle();
    data = fallback.data as typeof data;
    dbError = fallback.error;
  }

  if (dbError) {
    if (isMissingTableError(dbError)) {
      return {
        status: 'error',
        data: null,
        message: 'Table public.rewards_promo_showcase is not created yet in Supabase.',
      };
    }
    return {
      status: 'error',
      data: null,
      message: formatDbError(dbError, 'Could not load promo showcase.'),
    };
  }

  if (!data || typeof data !== 'object') {
    return {
      status: 'success',
      data: { id: 1, left_video_url: null, left_photo_urls: [], right_photo_url: null },
    };
  }

  const row = data as Record<string, unknown>;
  return {
    status: 'success',
    data: {
      id: Number(row.id ?? 1) || 1,
      left_video_url: sanitizeExternalUrl(
        typeof row.left_video_url === 'string' ? row.left_video_url : null,
      ),
      left_photo_urls: sanitizePhotoUrls(row.left_photo_urls),
      right_photo_url: sanitizeExternalUrl(
        typeof row.right_photo_url === 'string' ? row.right_photo_url : null,
      ),
      updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
    },
  };
}

export function uploadRewardsShowcasePhoto(adminId: string, file: File) {
  return uploadShowcasePhoto('rewards-showcase', adminId, file);
}

export function uploadRewardsShowcaseVideo(adminId: string, file: File) {
  return uploadShowcaseVideo('rewards-showcase', adminId, file);
}

export async function adminSaveRewardsPromoShowcase(params: {
  left_video_url?: string | null;
  left_photo_urls?: string[];
  right_photo_url: string | null;
}): Promise<ServiceResult<RewardsPromoShowcase>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const cleanVideo = sanitizeExternalUrl(params.left_video_url ?? null);
  const cleanLeft = sanitizePhotoUrls(params.left_photo_urls ?? []);
  const cleanRight = sanitizeExternalUrl(params.right_photo_url);

  const payloadWithVideo = {
    id: 1,
    left_video_url: cleanVideo,
    left_photo_urls: cleanLeft,
    right_photo_url: cleanRight,
    updated_at: new Date().toISOString(),
  };

  let { data, error: dbError } = await supabase
    .from('rewards_promo_showcase')
    .upsert(payloadWithVideo, { onConflict: 'id' })
    .select('id, left_video_url, left_photo_urls, right_photo_url, updated_at')
    .single();

  if (isMissingColumnError(dbError)) {
    return {
      status: 'error',
      data: null,
      message:
        'Column left_video_url is missing on public.rewards_promo_showcase. Add left_video_url text in Supabase SQL Editor and retry.',
    };
  }

  if (dbError) {
    if (isMissingTableError(dbError)) {
      return {
        status: 'error',
        data: null,
        message: 'Table public.rewards_promo_showcase is not created yet in Supabase.',
      };
    }
    return {
      status: 'error',
      data: null,
      message: formatDbError(dbError, 'Could not save promo showcase.'),
    };
  }

  const row = (data ?? {}) as Record<string, unknown>;
  return {
    status: 'success',
    data: {
      id: Number(row.id ?? 1) || 1,
      left_video_url: sanitizeExternalUrl(
        typeof row.left_video_url === 'string' ? row.left_video_url : null,
      ),
      left_photo_urls: sanitizePhotoUrls(row.left_photo_urls),
      right_photo_url: sanitizeExternalUrl(
        typeof row.right_photo_url === 'string' ? row.right_photo_url : null,
      ),
      updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
    },
  };
}

export async function fetchPilikartPromoShowcase(): Promise<
  ServiceResult<PilikartPromoShowcase | null>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { data, error: dbError } = await supabase
    .from('pilikart_promo_showcase')
    .select('id, left_video_url, right_photo_url, updated_at')
    .eq('id', 1)
    .maybeSingle();

  if (dbError) {
    if (isMissingTableError(dbError)) {
      return {
        status: 'error',
        data: null,
        message: 'Table public.pilikart_promo_showcase is not created yet in Supabase.',
      };
    }
    return {
      status: 'error',
      data: null,
      message: formatDbError(dbError, 'Could not load Pilikart promo showcase.'),
    };
  }

  if (!data || typeof data !== 'object') {
    return {
      status: 'success',
      data: { id: 1, left_video_url: null, right_photo_url: null },
    };
  }

  const row = data as Record<string, unknown>;
  return {
    status: 'success',
    data: {
      id: Number(row.id ?? 1) || 1,
      left_video_url: sanitizeExternalUrl(
        typeof row.left_video_url === 'string' ? row.left_video_url : null,
      ),
      right_photo_url: sanitizeExternalUrl(
        typeof row.right_photo_url === 'string' ? row.right_photo_url : null,
      ),
      updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
    },
  };
}

export function uploadPilikartShowcasePhoto(adminId: string, file: File) {
  return uploadShowcasePhoto('pilikart-showcase', adminId, file);
}

export function uploadPilikartShowcaseVideo(adminId: string, file: File) {
  return uploadShowcaseVideo('pilikart-showcase', adminId, file);
}

export async function adminSavePilikartPromoShowcase(params: {
  left_video_url: string | null;
  right_photo_url: string | null;
}): Promise<ServiceResult<PilikartPromoShowcase>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const cleanVideo = sanitizeExternalUrl(params.left_video_url);
  const cleanRight = sanitizeExternalUrl(params.right_photo_url);

  const { data, error: dbError } = await supabase
    .from('pilikart_promo_showcase')
    .upsert(
      {
        id: 1,
        left_video_url: cleanVideo,
        right_photo_url: cleanRight,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    )
    .select('id, left_video_url, right_photo_url, updated_at')
    .single();

  if (dbError) {
    if (isMissingTableError(dbError)) {
      return {
        status: 'error',
        data: null,
        message: 'Table public.pilikart_promo_showcase is not created yet in Supabase.',
      };
    }
    return {
      status: 'error',
      data: null,
      message: formatDbError(dbError, 'Could not save Pilikart promo showcase.'),
    };
  }

  const row = (data ?? {}) as Record<string, unknown>;
  return {
    status: 'success',
    data: {
      id: Number(row.id ?? 1) || 1,
      left_video_url: sanitizeExternalUrl(
        typeof row.left_video_url === 'string' ? row.left_video_url : null,
      ),
      right_photo_url: sanitizeExternalUrl(
        typeof row.right_photo_url === 'string' ? row.right_photo_url : null,
      ),
      updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
    },
  };
}
