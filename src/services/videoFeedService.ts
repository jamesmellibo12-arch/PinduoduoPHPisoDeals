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
  type VideoPostReactionSummary,
  type VideoPostReactor,
  type VideoReactionBoost,
  type VideoReactionType,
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

function isMissingTableError(err: { code?: string | null } | null | undefined): boolean {
  if (!err) return false;
  return err.code === '42P01' || err.code === 'PGRST205';
}

function formatSupabaseError(
  err:
    | { code?: string | null; statusCode?: string | number | null; message?: string | null }
    | null
    | undefined,
  fallback: string,
): string {
  const message = err?.message?.trim() || fallback;
  const rawCode =
    typeof err?.code === 'string' && err.code.trim()
      ? err.code.trim()
      : err?.statusCode !== undefined && err?.statusCode !== null
        ? String(err.statusCode).trim()
        : '';
  return rawCode ? `${rawCode}: ${message}` : message;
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
      return null;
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
      .select('id, watch_reward_points, watch_seconds_required')
      .eq('id', 1)
      .maybeSingle();

    if (error) {
      return {
        status: 'error',
        data: { ...DEFAULT_VIDEO_FEED_SETTINGS },
        message: isMissingTableError(error)
          ? 'Table public.video_feed_settings is not created yet in Supabase.'
          : formatSupabaseError(error, 'Could not load video watch reward settings.'),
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
      },
    };
  } catch (err) {
    return {
      status: 'error',
      data: { ...DEFAULT_VIDEO_FEED_SETTINGS },
      message: err instanceof Error ? err.message : 'Could not load video watch reward settings.',
    };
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
    };

    const { data, error: dbError } = await supabase
      .from('video_feed_settings')
      .upsert(payload)
      .select('id, watch_reward_points, watch_seconds_required')
      .single();

    if (dbError) {
      return {
        status: 'error',
        data: null,
        message: isMissingTableError(dbError)
          ? 'Table public.video_feed_settings is not created yet in Supabase.'
          : formatSupabaseError(dbError, 'Could not save video watch reward settings.'),
      };
    }

    const row = data as Record<string, unknown>;
    return {
      status: 'success',
      data: {
        id: Number(row.id ?? 1),
        watch_reward_points: Number(row.watch_reward_points ?? safePoints),
        watch_seconds_required: Number(row.watch_seconds_required ?? safeSeconds),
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
      .select('id, author_id, caption, post_type, media_urls, created_at')
      .order('created_at', { ascending: false })
      .limit(100);

    if (dbError) {
      return {
        status: 'error',
        data: [],
        message: isMissingTableError(dbError)
          ? 'Table public.video_feed_posts is not created yet in Supabase.'
          : formatSupabaseError(dbError, 'Could not load video feed.'),
      };
    }

    const rowsRaw = (data ?? []) as Record<string, unknown>[];
    const authorIds = Array.from(
      new Set(rowsRaw.map((r) => String(r.author_id ?? '')).filter(Boolean)),
    );

    const profileMap = new Map<
      string,
      {
        name: string;
        phone_number: string | null;
        avatar_url: string | null;
        avatar_preset: string | null;
        updated_at: string | null;
      }
    >();
    if (authorIds.length > 0) {
      try {
        const { data: profData } = await supabase
          .from('profiles')
          .select('id, first_name, last_name, phone_number, avatar_url, avatar_preset, updated_at')
          .in('id', authorIds);
        ((profData ?? []) as Record<string, unknown>[]).forEach((p) => {
          const fullName = [p.first_name, p.last_name]
            .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
            .join(' ')
            .trim();
          profileMap.set(String(p.id), {
            name: fullName || 'Founder',
            phone_number: typeof p.phone_number === 'string' ? p.phone_number : null,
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
      const prof = profileMap.get(authorId);
      const rawType = String(r.post_type ?? '').toLowerCase();
      const rawMediaList = Array.isArray(r.media_urls)
        ? r.media_urls
            .map((u) => sanitizeExternalUrl(typeof u === 'string' ? u : null))
            .filter((u): u is string => Boolean(u))
        : [];
      const postType: VideoFeedPostType =
        rawType === 'photos' || rawType === 'photo'
          ? 'photos'
          : rawType === 'text' || rawType === 'message'
            ? 'text'
            : 'video';

      return {
        id: String(r.id),
        author_id: authorId,
        author_name: prof?.name ?? 'Founder',
        author_phone: prof?.phone_number ?? null,
        author_avatar_url: prof?.avatar_url ?? null,
        author_avatar_preset: prof?.avatar_preset ?? null,
        author_updated_at: prof?.updated_at ?? null,
        post_type: postType,
        caption: typeof r.caption === 'string' ? r.caption : '',
        video_url: postType === 'video' ? (rawMediaList[0] ?? null) : null,
        photo_urls: postType === 'photos' ? rawMediaList.slice(0, MAX_FEED_PHOTOS) : [],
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
      message: formatSupabaseError(
        uploadError as { code?: string; statusCode?: string | number; message?: string },
        'Photo upload failed.',
      ),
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
  options?: { allowOversizedDirect?: boolean },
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
  if (!options?.allowOversizedDirect && file.size > MAX_VIDEO_BYTES) {
    return {
      status: 'error',
      data: null,
      message: `Video is ${formatBytes(file.size)} (max 15 MB). Automatic compression will run first, or paste an https:// MP4 URL.`,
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
      message: formatSupabaseError(
        uploadError as { code?: string; statusCode?: string | number; message?: string },
        'Video upload failed.',
      ),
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
  } else if (params.postType === 'photos') {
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
  } else {
    if (!cleanCaption) {
      return {
        status: 'error',
        data: null,
        message: 'Write a message before publishing your text post.',
      };
    }
  }

  try {
    const mediaUrls =
      params.postType === 'video'
        ? safeVideoUrl
          ? [safeVideoUrl]
          : []
        : params.postType === 'photos'
          ? safePhotoUrls
          : [];

    const { data, error: dbError } = await supabase
      .from('video_feed_posts')
      .insert({
        author_id: params.authorId,
        caption: cleanCaption,
        post_type: params.postType,
        media_urls: mediaUrls,
      })
      .select('id, author_id, caption, post_type, media_urls, created_at')
      .single();

    if (dbError) {
      return {
        status: 'error',
        data: null,
        message: isMissingTableError(dbError)
          ? 'Table public.video_feed_posts is not created yet in Supabase.'
          : formatSupabaseError(dbError, 'Could not publish post.'),
      };
    }

    const row = data as Record<string, unknown>;
    const returnedMedia = Array.isArray(row.media_urls)
      ? row.media_urls
          .map((u) => sanitizeExternalUrl(typeof u === 'string' ? u : null))
          .filter((u): u is string => Boolean(u))
      : mediaUrls;

    return {
      status: 'success',
      data: {
        id: String(row.id),
        author_id: String(row.author_id),
        author_name: params.authorName.trim() || 'Founder',
        author_phone: params.authorPhone ?? null,
        post_type: params.postType,
        caption: typeof row.caption === 'string' ? row.caption : cleanCaption,
        video_url: params.postType === 'video' ? (returnedMedia[0] ?? safeVideoUrl) : null,
        photo_urls:
          params.postType === 'photos' ? returnedMedia.slice(0, MAX_FEED_PHOTOS) : [],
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
        message: isMissingTableError(dbError)
          ? 'Table public.video_feed_posts is not created yet in Supabase.'
          : formatSupabaseError(dbError, 'Could not delete post.'),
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
        message: formatSupabaseError(rpcError, 'Could not claim video watch reward.'),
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

const VALID_REACTION_TYPES = new Set<VideoReactionType>([
  'like',
  'heart',
  'care',
  'wow',
  'sad',
  'angry',
]);

function normalizeReactionType(raw: unknown): VideoReactionType | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase() as VideoReactionType;
  return VALID_REACTION_TYPES.has(cleaned) ? cleaned : null;
}

export async function fetchPostReactions(
  postIds: string[],
  currentUserId: string,
): Promise<Map<string, VideoPostReactionSummary>> {
  const result = new Map<string, VideoPostReactionSummary>();
  const { supabase } = requireClient();
  if (!supabase || postIds.length === 0) return result;

  try {
    const { data, error } = await supabase
      .from('video_post_reactions')
      .select('post_id, user_id, reaction_type')
      .in('post_id', postIds);

    if (error || !Array.isArray(data)) {
      return result;
    }

    for (const rawRow of data as Record<string, unknown>[]) {
      const postId = String(rawRow.post_id ?? '');
      const reaction = normalizeReactionType(rawRow.reaction_type);
      const userId = String(rawRow.user_id ?? '');
      if (!postId || !reaction) continue;

      let summary = result.get(postId);
      if (!summary) {
        summary = { total: 0, counts: {}, myReaction: null };
        result.set(postId, summary);
      }
      summary.total += 1;
      summary.counts[reaction] = (summary.counts[reaction] ?? 0) + 1;
      if (userId === currentUserId) {
        summary.myReaction = reaction;
      }
    }
  } catch {
    // Non-blocking fallback
  }

  return result;
}

export async function setPostReaction(
  postId: string,
  userId: string,
  reactionType: VideoReactionType | null,
): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  try {
    if (reactionType === null) {
      const { error: dbError } = await supabase
        .from('video_post_reactions')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', userId);
      if (dbError) {
        return {
          status: 'error',
          data: null,
          message: isMissingTableError(dbError)
            ? 'Table public.video_post_reactions is not created yet in Supabase.'
            : formatSupabaseError(dbError, 'Could not remove reaction.'),
        };
      }
      return { status: 'success', data: null };
    }

    const { error: dbError } = await supabase.from('video_post_reactions').upsert(
      {
        post_id: postId,
        user_id: userId,
        reaction_type: reactionType,
      },
      { onConflict: 'post_id,user_id' },
    );
    if (dbError) {
      return {
        status: 'error',
        data: null,
        message: isMissingTableError(dbError)
          ? 'Table public.video_post_reactions is not created yet in Supabase.'
          : formatSupabaseError(dbError, 'Could not save reaction.'),
      };
    }
    return { status: 'success', data: null };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not update reaction.',
    };
  }
}

export async function fetchPostReactors(
  postId: string,
): Promise<ServiceResult<VideoPostReactor[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  try {
    const { data, error: rpcError } = await supabase.rpc('get_post_reactors', {
      p_post_id: postId,
    });

    if (rpcError) {
      return {
        status: 'error',
        data: [],
        message: isMissingTableError(rpcError)
          ? 'Table public.video_post_reactions is not created yet in Supabase.'
          : formatSupabaseError(rpcError, 'Could not load reactions.'),
      };
    }

    const rows = Array.isArray(data) ? data : [];
    const reactors: VideoPostReactor[] = [];
    for (const item of rows) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const reaction = normalizeReactionType(r.reaction_type ?? r.reaction);
      if (!reaction) continue;
      const fullName =
        (typeof r.full_name === 'string' && r.full_name.trim()) ||
        (typeof r.display_name === 'string' && r.display_name.trim()) ||
        [r.first_name, r.last_name]
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .join(' ')
          .trim() ||
        'Member';

      reactors.push({
        user_id: String(r.user_id ?? r.id ?? ''),
        full_name: fullName,
        avatar_url:
          typeof r.avatar_url === 'string' && r.avatar_url.trim() ? r.avatar_url.trim() : null,
        avatar_preset:
          typeof r.avatar_preset === 'string' && r.avatar_preset.trim()
            ? r.avatar_preset.trim()
            : null,
        reaction_type: reaction,
        created_at:
          typeof r.created_at === 'string' ? r.created_at : new Date().toISOString(),
      });
    }

    return { status: 'success', data: reactors };
  } catch (err) {
    return {
      status: 'error',
      data: [],
      message: err instanceof Error ? err.message : 'Could not load reactions.',
    };
  }
}

function normalizeBoostValue(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.max(0, Math.floor(n));
}

export function normalizeReactionBoost(raw: unknown): VideoReactionBoost {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const cleaned: VideoReactionBoost = {};
  for (const key of VALID_REACTION_TYPES) {
    const val = normalizeBoostValue(obj[key]);
    if (val > 0) cleaned[key] = val;
  }
  return cleaned;
}

export async function fetchPostReactionBoosts(
  postIds: string[],
): Promise<Map<string, VideoReactionBoost>> {
  const result = new Map<string, VideoReactionBoost>();
  const { supabase } = requireClient();
  if (!supabase || postIds.length === 0) return result;

  try {
    let { data, error } = await supabase
      .from('video_feed_posts')
      .select('id, boost_reactions')
      .in('id', postIds);

    let columnName: 'boost_reactions' | 'reaction_boost' = 'boost_reactions';
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      columnName = 'reaction_boost';
      const retry = await supabase
        .from('video_feed_posts')
        .select('id, reaction_boost')
        .in('id', postIds);
      data = retry.data as typeof data;
      error = retry.error;
    }

    if (error || !Array.isArray(data)) {
      return result;
    }

    for (const row of data as unknown as Record<string, unknown>[]) {
      const id = String(row.id ?? '');
      if (!id) continue;
      result.set(id, normalizeReactionBoost(row[columnName]));
    }
  } catch {
    // Gracefully skip if optional boost column is not migrated yet
  }

  return result;
}

export async function fetchSinglePostReactionBoost(
  postId: string,
): Promise<VideoReactionBoost | null> {
  const { supabase } = requireClient();
  if (!supabase || !postId) return null;

  try {
    let { data, error } = await supabase
      .from('video_feed_posts')
      .select('id, boost_reactions')
      .eq('id', postId)
      .maybeSingle();

    let columnName: 'boost_reactions' | 'reaction_boost' = 'boost_reactions';
    if (error && (error.code === '42703' || error.code === 'PGRST204')) {
      columnName = 'reaction_boost';
      const retry = await supabase
        .from('video_feed_posts')
        .select('id, reaction_boost')
        .eq('id', postId)
        .maybeSingle();
      data = retry.data as typeof data;
      error = retry.error;
    }

    if (error || !data) return null;
    const row = data as unknown as Record<string, unknown>;
    return normalizeReactionBoost(row[columnName]);
  } catch {
    return null;
  }
}

export async function adminSetVideoReactionBoost(
  postId: string,
  boost: VideoReactionBoost,
): Promise<ServiceResult<VideoReactionBoost>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const payload: Record<VideoReactionType, number> = {
    like: normalizeBoostValue(boost.like),
    heart: normalizeBoostValue(boost.heart),
    care: normalizeBoostValue(boost.care),
    wow: normalizeBoostValue(boost.wow),
    sad: normalizeBoostValue(boost.sad),
    angry: normalizeBoostValue(boost.angry),
  };

  try {
    const { error: rpcError } = await supabase.rpc('admin_set_video_reaction_boost', {
      p_post_id: postId,
      p_boost: payload,
    });

    if (rpcError) {
      return {
        status: 'error',
        data: null,
        message: isMissingTableError(rpcError)
          ? 'Table public.video_feed_posts is not created yet in Supabase.'
          : formatSupabaseError(rpcError, 'Could not update reaction boost counts.'),
      };
    }

    // Re-fetch persisted boost_reactions directly from public.video_feed_posts
    const persisted = await fetchSinglePostReactionBoost(postId);
    return {
      status: 'success',
      data: persisted ?? normalizeReactionBoost(payload),
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message:
        err instanceof Error ? err.message : 'Could not update reaction boost counts.',
    };
  }
}
