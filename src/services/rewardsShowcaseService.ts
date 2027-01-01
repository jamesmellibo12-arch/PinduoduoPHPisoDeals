import {
  compressImageFile,
  formatBytes,
  PRODUCT_MAX_DIMENSION,
} from '../lib/imageCompression';
import { getSupabaseClient } from '../lib/supabase/client';
import { type RewardsPromoShowcase, type ServiceResult } from '../types/domain';
import { sanitizeExternalUrl } from '../utils/urlSafety';

export const SHOWCASE_MAX_LEFT_PHOTOS = 5;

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

export async function fetchRewardsPromoShowcase(): Promise<ServiceResult<RewardsPromoShowcase | null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { data, error: dbError } = await supabase
    .from('rewards_promo_showcase')
    .select('id, left_photo_urls, right_photo_url, updated_at')
    .eq('id', 1)
    .maybeSingle();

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
      data: { id: 1, left_photo_urls: [], right_photo_url: null },
    };
  }

  const row = data as Record<string, unknown>;
  return {
    status: 'success',
    data: {
      id: Number(row.id ?? 1) || 1,
      left_photo_urls: sanitizePhotoUrls(row.left_photo_urls),
      right_photo_url: sanitizeExternalUrl(
        typeof row.right_photo_url === 'string' ? row.right_photo_url : null,
      ),
      updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
    },
  };
}

export async function uploadRewardsShowcasePhoto(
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
    fileName = `rewards-showcase/${adminId}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${compressed.fileName}`;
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

export async function adminSaveRewardsPromoShowcase(params: {
  left_photo_urls: string[];
  right_photo_url: string | null;
}): Promise<ServiceResult<RewardsPromoShowcase>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const cleanLeft = sanitizePhotoUrls(params.left_photo_urls);
  const cleanRight = sanitizeExternalUrl(params.right_photo_url);

  const { data, error: dbError } = await supabase
    .from('rewards_promo_showcase')
    .upsert(
      {
        id: 1,
        left_photo_urls: cleanLeft,
        right_photo_url: cleanRight,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    )
    .select('id, left_photo_urls, right_photo_url, updated_at')
    .single();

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
      left_photo_urls: sanitizePhotoUrls(row.left_photo_urls),
      right_photo_url: sanitizeExternalUrl(
        typeof row.right_photo_url === 'string' ? row.right_photo_url : null,
      ),
      updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
    },
  };
}
