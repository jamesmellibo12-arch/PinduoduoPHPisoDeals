import {
  compressImageFile,
  formatBytes,
  MAX_VIDEO_BYTES,
  PRODUCT_MAX_DIMENSION,
} from '../lib/imageCompression';
import { getSupabaseClient } from '../lib/supabase/client';
import {
  DEFAULT_WATCH_REWARD_POINTS,
  DEFAULT_WATCH_SECONDS_REQUIRED,
  MAX_FEED_PHOTOS,
  type ServiceResult,
  type VideoFeedPost,
  type VideoFeedPostType,
  type VideoFeedSettings,
  type VideoWatchClaimResult,
} from '../types/domain';
import { sanitizeExternalUrl } from '../utils/urlSafety';

export const DEFAULT_VIDEO_FEED_SETTINGS: VideoFeedSettings = {
  id: 1,
  watch_reward_points: DEFAULT_WATCH_REWARD_POINTS,
  watch_seconds_required: DEFAULT_WATCH_SECONDS_REQUIRED,
};

function requireClient() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      supabase: null,
      error: 'Supabase is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
    };
  }
  return { supabase, error: null };
}

function isMissingSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    err.code === '42703' ||
    err.code === '42883' ||
    err.code === 'PGRST202' ||
    /does not exist|could not find the function|schema cache/i.test(err.message ?? '')
  );
}

/**
 * Checks server-side `public.is_feed_publisher()`.
 * Returns `null` if the RPC has not been installed in Supabase yet so the caller
 * can fall back to strict phone verification while respecting explicit `false`.
 */
export async function checkServerIsFeedPublisher(): Promise<boolean | null> {
  const { supabase } = requireClient();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc('is_feed_publisher');
    if (error) {
      return isMissingSchemaError(error) ? null : null;
    }
    return Boolean(data);
  } catch {
    return null;
  }
}

export async function fetchVideoFeedSettings(): Promise<ServiceResult<VideoFeedSettings>> {
  const { supabase } = requireClient();
  if (!supabase) return { status: 'success', data: { ...DEFAULT_VIDEO_FEED_SETTINGS } };

  try {
    const { data, error } = await supabase
      .from('video_feed_settings')
      .select('id, watch_reward_points, watch_seconds_required, updated_at')
      .eq('id', 1)
      .maybeSingle();

    if (error) {
      if (isMissingSchemaError(error) || error.code === '42501') {
        return { status: 'success', data: { ...DEFAULT_VIDEO_FEED_SETTINGS } };
      }
      return {
        status: 'error',
        data: { ...DEFAULT_VIDEO_FEED_SETTINGS },
        message: error.message || 'Could not load video watch reward settings.',
      };
    }

    if (!data) {
      return { status: 'success', data: { ...DEFAULT_VIDEO_FEED_SETTINGS } };
    }

    const row = data as Record<string, unknown>;
    const pts = Math.max(0, Math.round(Number(row.watch_reward_points ?? DEFAULT_WATCH_REWARD_POINTS)));
    const secs = Math.max(
      10,
      Math.round(Number(row.watch_seconds_required ?? DEFAULT_WATCH_SECONDS_REQUIRED)),
    );
    return {
      status: 'success',
      data: {
        id: Number(row.id ?? 1),
        watch_reward_points: Number.isFinite(pts) ? pts : DEFAULT_WATCH_REWARD_POINTS,
        watch_seconds_required: Number.isFinite(secs) ? secs : DEFAULT_WATCH_SECONDS_REQUIRED,
        updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
      },
    };
  } catch {
    return { status: 'success', data: { ...DEFAULT_VIDEO_FEED_SETTINGS } };
  }
}

export async function saveVideoFeedSettings(params: {
  userId: string;
  watch_reward_points: number;
  watch_seconds_required?: number;
}): Promise<ServiceResult<VideoFeedSettings>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const safePoints = Math.max(0, Math.min(500, Math.round(Number(params.watch_reward_points) || 0)));
  const safeSeconds = Math.max(
    10,
    Math.min(600, Math.round(Number(params.watch_seconds_required ?? DEFAULT_WATCH_SECONDS_REQUIRED))),
  );

  try {
    const payload = {
      id: 1,
      watch_reward_points: safePoints,
      watch_seconds_required: safeSeconds,
      updated_by: params.userId,
      updated_at: new Date().toISOString(),
    };

    const { data, error: dbError } = await supabase
      .from('video_feed_settings')
      .upsert(payload)
      .select('id, watch_reward_points, watch_seconds_required, updated_at')
      .single();

    if (dbError) {
      return {
        status: 'error',
        data: null,
        message: isMissingSchemaError(dbError)
          ? 'Table public.video_feed_settings is not created yet in Supabase.'
          : dbError.message || 'Could not save video watch reward settings.',
      };
    }

    const row = data as Record<string, unknown>;
    return {
      status: 'success',
      data: {
        id: Number(row.id ?? 1),
        watch_reward_points: Number(row.watch_reward_points ?? safePoints),
        watch_seconds_required: Number(row.watch_seconds_required ?? safeSeconds),
        updated_at: typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString(),
      },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not save video watch reward settings.',
    };
  }
}

export async function fetchVideoFeedPosts(): Promise<ServiceResult<VideoFeedPost[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  try {
    const { data, error: dbError } = await supabase
      .from('video_feed_posts')
      .select(
        'id, author_id, author_name, author_phone, post_type, caption, video_url, photo_urls, created_at',
      )
      .order('created_at', { ascending: false })
      .limit(100);

    if (dbError) {
      if (isMissingSchemaError(dbError) || dbError.code === '42501') {
        return { status: 'success', data: [] };
      }
      return {
        status: 'error',
        data: [],
        message: dbError.message || 'Could not load video feed.',
      };
    }

    const rowsRaw = (data ?? []) as Record<string, unknown>[];
    const authorIds = Array.from(
      new Set(rowsRaw.map((r) => String(r.author_id ?? '')).filter(Boolean)),
    );

    const avatarMap = new Map<
      string,
      { avatar_url: string | null; avatar_preset: string | null; updated_at: string | null }
    >();
    if (authorIds.length > 0) {
      try {
        const { data: profData } = await supabase
          .from('profiles')
          .select('id, avatar_url, avatar_preset, updated_at')
          .in('id', authorIds);
        ((profData ?? []) as Record<string, unknown>[]).forEach((p) => {
          avatarMap.set(String(p.id), {
            avatar_url: typeof p.avatar_url === 'string' ? p.avatar_url : null,
            avatar_preset: typeof p.avatar_preset === 'string' ? p.avatar_preset : null,
            updated_at: typeof p.updated_at === 'string' ? p.updated_at : null,
          });
        });
      } catch {
        // Non-blocking enrichment
      }
    }

    const posts: VideoFeedPost[] = rowsRaw.map((r) => {
      const authorId = String(r.author_id ?? '');
      const prof = avatarMap.get(authorId);
      const rawType = String(r.post_type ?? '').toLowerCase();
      const rawVideo = sanitizeExternalUrl(typeof r.video_url === 'string' ? r.video_url : null);
      const rawPhotos = Array.isArray(r.photo_urls)
        ? r.photo_urls
            .map((u) => sanitizeExternalUrl(typeof u === 'string' ? u : null))
            .filter((u): u is string => Boolean(u))
            .slice(0, MAX_FEED_PHOTOS)
        : [];
      const postType: VideoFeedPostType =
        rawType === 'photos' || (!rawVideo && rawPhotos.length > 0) ? 'photos' : 'video';

      return {
        id: String(r.id),
        author_id: authorId,
        author_name: typeof r.author_name === 'string' ? r.author_name : 'Founder',
        author_phone: typeof r.author_phone === 'string' ? r.author_phone : null,
        author_avatar_url: prof?.avatar_url ?? null,
        author_avatar_preset: prof?.avatar_preset ?? null,
        author_updated_at: prof?.updated_at ?? null,
        post_type: postType,
        caption: typeof r.caption === 'string' ? r.caption : '',
        video_url: postType === 'video' ? rawVideo : null,
        photo_urls: postType === 'photos' ? rawPhotos : [],
        created_at: String(r.created_at),
      };
    });

    return { status: 'success', data: posts };
  } catch (err) {
    return {
      status: 'error',
      data: [],
      message: err instanceof Error ? err.message : 'Could not load video feed.',
    };
  }
}

export async function fetchMyVideoWatchClaims(userId: string): Promise<Set<string>> {
  const { supabase } = requireClient();
  if (!supabase || !userId) return new Set();

  try {
    const { data, error } = await supabase
      .from('video_watch_claims')
      .select('post_id')
      .eq('user_id', userId);
    if (error || !Array.isArray(data)) return new Set();
    return new Set(data.map((row) => String((row as { post_id: unknown }).post_id ?? '')).filter(Boolean));
  } catch {
    return new Set();
  }
}

export async function uploadFeedPhoto(
  userId: string,
  file: File,
): Promise<ServiceResult<{ url: string; summary: string }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  if (!file.type.startsWith('image/')) {
    return { status: 'error', data: null, message: 'Select a valid photo (JPG, PNG, or WebP).' };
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
    fileName = compressed.fileName;
    summary = `${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)} (${compressed.formatLabel})`;
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Photo compression failed.',
    };
  }

  const path = `feed/${userId}/photos/${fileName}`;
  const { error: uploadError } = await supabase.storage
    .from('media')
    .upload(path, uploadBlob, { contentType: mimeType, upsert: false });

  if (uploadError) {
    return {
      status: 'error',
      data: null,
      message: uploadError.message.toLowerCase().includes('bucket')
        ? 'Storage bucket "media" is not created yet in Supabase Storage.'
        : `Photo upload failed: ${uploadError.message}`,
    };
  }

  const { data } = supabase.storage.from('media').getPublicUrl(path);
  return {
    status: 'success',
    data: { url: data.publicUrl, summary },
  };
}

export async function uploadFeedVideo(
  userId: string,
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
  if (file.size > MAX_VIDEO_BYTES) {
    return {
      status: 'error',
      data: null,
      message: `Video is ${formatBytes(file.size)} (max 15 MB). Upload a shorter clip or paste an https:// video URL.`,
    };
  }

  const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'mp4';
  const fileName = `video_${Date.now()}.${ext}`;
  const path = `feed/${userId}/videos/${fileName}`;

  const { error: uploadError } = await supabase.storage
    .from('media')
    .upload(path, file, { contentType: file.type, upsert: false });

  if (uploadError) {
    return {
      status: 'error',
      data: null,
      message: uploadError.message.toLowerCase().includes('bucket')
        ? 'Storage bucket "media" is not created yet in Supabase Storage.'
        : `Video upload failed: ${uploadError.message}`,
    };
  }

  const { data } = supabase.storage.from('media').getPublicUrl(path);
  return {
    status: 'success',
    data: {
      url: data.publicUrl,
      summary: `Video uploaded (${formatBytes(file.size)} / 15 MB max)`,
    },
  };
}

export async function createVideoFeedPost(params: {
  authorId: string;
  authorName: string;
  authorPhone: string | null;
  postType: VideoFeedPostType;
  caption: string;
  videoUrl?: string | null;
  photoUrls?: string[];
}): Promise<ServiceResult<VideoFeedPost>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const cleanCaption = params.caption.trim().slice(0, 1500);
  let safeVideoUrl: string | null = null;
  let safePhotoUrls: string[] = [];

  if (params.postType === 'video') {
    safeVideoUrl = sanitizeExternalUrl(params.videoUrl, { httpsOnly: true });
    if (!safeVideoUrl) {
      return {
        status: 'error',
        data: null,
        message: 'Upload a video or paste a valid https:// video URL before posting.',
      };
    }
  } else {
    safePhotoUrls = (params.photoUrls ?? [])
      .map((u) => sanitizeExternalUrl(u, { httpsOnly: true }))
      .filter((u): u is string => Boolean(u))
      .slice(0, MAX_FEED_PHOTOS);
    if (safePhotoUrls.length === 0) {
      return {
        status: 'error',
        data: null,
        message: 'Upload at least 1 photo (max 5) before posting.',
      };
    }
  }

  try {
    const { data, error: dbError } = await supabase
      .from('video_feed_posts')
      .insert({
        author_id: params.authorId,
        author_name: params.authorName.trim() || 'Founder',
        author_phone: params.authorPhone ?? null,
        post_type: params.postType,
        caption: cleanCaption,
        video_url: safeVideoUrl,
        photo_urls: safePhotoUrls,
      })
      .select(
        'id, author_id, author_name, author_phone, post_type, caption, video_url, photo_urls, created_at',
      )
      .single();

    if (dbError) {
      return {
        status: 'error',
        data: null,
        message: isMissingSchemaError(dbError)
          ? 'Table public.video_feed_posts is not created yet in Supabase.'
          : dbError.message || 'Could not publish post.',
      };
    }

    const row = data as Record<string, unknown>;
    return {
      status: 'success',
      data: {
        id: String(row.id),
        author_id: String(row.author_id),
        author_name: String(row.author_name ?? params.authorName),
        author_phone: typeof row.author_phone === 'string' ? row.author_phone : params.authorPhone,
        post_type: params.postType,
        caption: typeof row.caption === 'string' ? row.caption : cleanCaption,
        video_url: safeVideoUrl,
        photo_urls: safePhotoUrls,
        created_at: String(row.created_at),
      },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not publish post.',
    };
  }
}

export async function deleteVideoFeedPost(postId: string): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  try {
    const { error: dbError } = await supabase
      .from('video_feed_posts')
      .delete()
      .eq('id', postId);

    if (dbError) {
      return {
        status: 'error',
        data: null,
        message: dbError.message || 'Could not delete post.',
      };
    }
    return { status: 'success', data: null };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not delete post.',
    };
  }
}

export async function claimVideoWatchReward(
  postId: string,
): Promise<ServiceResult<VideoWatchClaimResult>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  try {
    const { data, error: rpcError } = await supabase.rpc('claim_video_watch_reward', {
      p_post_id: postId,
    });

    if (rpcError) {
      return {
        status: 'error',
        data: null,
        message: rpcError.message || 'Could not claim video watch reward.',
      };
    }

    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
    const pointsAwarded = Number(row?.points_awarded ?? row?.reward_points ?? 0) || 0;
    const newBalance = Number(row?.new_balance ?? row?.available_points ?? 0);

    return {
      status: 'success',
      data: {
        post_id: postId,
        points_awarded: pointsAwarded,
        new_balance: Number.isFinite(newBalance) ? newBalance : 0,
        already_claimed: Boolean(row?.already_claimed),
      },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not claim video watch reward.',
    };
  }
}
