import { resolveDisplayNameWithLeadership } from '../config/leadership';
import {
  compressImageFile,
  formatBytes,
  PRODUCT_MAX_DIMENSION,
} from '../lib/imageCompression';
import { getSupabaseClient } from '../lib/supabase/client';
import {
  type FreedomChatMessage,
  type FreedomMessageReactionSummary,
  type PublicMemberCard,
  type ServiceResult,
  type VideoReactionBoost,
  type VideoReactionType,
} from '../types/domain';
import { sanitizeExternalUrl } from '../utils/urlSafety';

function requireClient() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { supabase: null, error: 'Supabase is not configured.' };
  }
  return { supabase, error: null };
}

function isMissingTableError(error: { code?: string } | null): boolean {
  if (!error) return false;
  return error.code === 'PGRST205' || error.code === '42P01';
}

function formatSupabaseError(
  error: { code?: string; message?: string; details?: string | null; hint?: string | null },
  fallback: string,
): string {
  const code = error.code ? `[${error.code}] ` : '';
  const message = error.message || fallback;
  return `${code}${message}`;
}

const BOOST_KEYS: VideoReactionType[] = ['like', 'heart', 'care', 'wow', 'sad', 'angry'];

function createEmptyBoost(): Record<VideoReactionType, number> {
  return { like: 0, heart: 0, care: 0, wow: 0, sad: 0, angry: 0 };
}

function normalizeBoostValue(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

export function normalizeFreedomBoost(raw: unknown): Record<VideoReactionType, number> {
  const result = createEmptyBoost();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  const obj = raw as Record<string, unknown>;
  for (const key of BOOST_KEYS) {
    result[key] = normalizeBoostValue(obj[key]);
  }
  return result;
}

function normalizeMessage(raw: Record<string, unknown>): FreedomChatMessage {
  const fullNameCandidate =
    (typeof raw.full_name === 'string' && raw.full_name.trim()) ||
    (typeof raw.display_name === 'string' && raw.display_name.trim()) ||
    (typeof raw.sender_name === 'string' && raw.sender_name.trim()) ||
    [raw.first_name, raw.last_name].filter((v) => typeof v === 'string' && v.trim()).join(' ').trim() ||
    'Member';

  const messageText =
    (typeof raw.body === 'string' && raw.body) ||
    (typeof raw.message === 'string' && raw.message) ||
    (typeof raw.content === 'string' && raw.content) ||
    '';

  const phoneNumber =
    typeof raw.phone_number === 'string' && raw.phone_number.trim()
      ? raw.phone_number.trim()
      : null;

  return {
    id: String(raw.id ?? ''),
    user_id: String(raw.user_id ?? raw.sender_id ?? ''),
    message: messageText,
    is_admin_badge: Boolean(raw.is_admin_badge),
    is_pinned: Boolean(raw.is_pinned),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    full_name: resolveDisplayNameWithLeadership({
      phoneNumber,
      rawName: fullNameCandidate,
    }),
    avatar_url: typeof raw.avatar_url === 'string' && raw.avatar_url.trim() ? raw.avatar_url.trim() : null,
    avatar_preset:
      typeof raw.avatar_preset === 'string' && raw.avatar_preset.trim()
        ? raw.avatar_preset.trim()
        : null,
    avatar_updated_at:
      typeof raw.avatar_updated_at === 'string' && raw.avatar_updated_at.trim()
        ? raw.avatar_updated_at.trim()
        : typeof raw.profile_updated_at === 'string' && raw.profile_updated_at.trim()
          ? raw.profile_updated_at.trim()
          : typeof raw.updated_at === 'string' && raw.updated_at.trim()
            ? raw.updated_at.trim()
            : null,
    rank_name:
      typeof raw.rank_name === 'string' && raw.rank_name.trim() ? raw.rank_name.trim() : 'Bronze',
    badge_color:
      typeof raw.badge_color === 'string' && raw.badge_color.trim()
        ? raw.badge_color.trim()
        : '#B07D56',
    phone_number: phoneNumber,
    image_url: sanitizeExternalUrl(typeof raw.image_url === 'string' ? raw.image_url : null),
    boost_reactions: normalizeFreedomBoost(raw.boost_reactions),
  };
}

function normalizeMemberCard(raw: Record<string, unknown>, fallbackUserId: string): PublicMemberCard {
  const fullName =
    (typeof raw.full_name === 'string' && raw.full_name.trim()) ||
    (typeof raw.display_name === 'string' && raw.display_name.trim()) ||
    [raw.first_name, raw.last_name].filter((v) => typeof v === 'string' && v.trim()).join(' ').trim() ||
    'Member';

  const rankValue = raw.leaderboard_position ?? raw.leaderboard_rank ?? raw.rank_position;
  const parsedRank =
    typeof rankValue === 'number' && Number.isFinite(rankValue) && rankValue > 0
      ? rankValue
      : typeof rankValue === 'string' && Number(rankValue) > 0
        ? Number(rankValue)
        : null;

  const phoneNumber =
    typeof raw.phone_number === 'string' && raw.phone_number.trim()
      ? raw.phone_number.trim()
      : null;

  return {
    user_id: String(raw.user_id ?? raw.id ?? fallbackUserId),
    full_name: resolveDisplayNameWithLeadership({
      phoneNumber,
      rawName: fullName,
    }),
    avatar_url: typeof raw.avatar_url === 'string' && raw.avatar_url.trim() ? raw.avatar_url.trim() : null,
    avatar_preset:
      typeof raw.avatar_preset === 'string' && raw.avatar_preset.trim()
        ? raw.avatar_preset.trim()
        : null,
    rank_name:
      typeof raw.rank_name === 'string' && raw.rank_name.trim() ? raw.rank_name.trim() : 'Bronze',
    badge_color:
      typeof raw.badge_color === 'string' && raw.badge_color.trim()
        ? raw.badge_color.trim()
        : '#B07D56',
    leaderboard_rank: parsedRank,
    available_points: Number(raw.available_points ?? 0) || 0,
    lifetime_points: Number(raw.lifetime_points ?? 0) || 0,
    coins_balance:
      raw.coins_balance !== undefined && raw.coins_balance !== null && Number.isFinite(Number(raw.coins_balance))
        ? Number(raw.coins_balance)
        : null,
    ticket_balance:
      raw.ticket_balance !== undefined && raw.ticket_balance !== null && Number.isFinite(Number(raw.ticket_balance))
        ? Number(raw.ticket_balance)
        : null,
    bio: typeof raw.bio === 'string' && raw.bio.trim() ? raw.bio.trim() : null,
    favorite_verse:
      typeof raw.favorite_verse === 'string' && raw.favorite_verse.trim()
        ? raw.favorite_verse.trim()
        : null,
    updated_at:
      typeof raw.updated_at === 'string' && raw.updated_at.trim()
        ? raw.updated_at.trim()
        : null,
    is_admin: raw.role === 'admin' || Boolean(raw.is_admin),
    phone_number: phoneNumber,
    birthday:
      typeof raw.birthday === 'string' && raw.birthday.trim()
        ? raw.birthday.trim()
        : null,
    hobbies:
      typeof raw.hobbies === 'string' && raw.hobbies.trim()
        ? raw.hobbies.trim()
        : null,
  };
}

export function formatChatTimestamp(iso: string): string {
  try {
    const date = new Date(iso);
    const sameDay =
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(date) ===
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());

    if (sameDay) {
      return new Intl.DateTimeFormat('en-PH', {
        timeZone: 'Asia/Manila',
        hour: 'numeric',
        minute: '2-digit',
      }).format(date);
    }

    return new Intl.DateTimeFormat('en-PH', {
      timeZone: 'Asia/Manila',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
}

export async function fetchFreedomChatMessages(
  limit = 60,
): Promise<ServiceResult<FreedomChatMessage[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  let { data, error: rpcError } = await supabase.rpc('get_freedom_chat_messages', {
    p_limit: limit,
  });

  if (rpcError) {
    const isMissingRpc =
      rpcError.code === 'PGRST202' ||
      rpcError.code === '42883' ||
      /could not find the function|function .* does not exist/i.test(rpcError.message ?? '');

    if (isMissingRpc) {
      let directRes = await supabase
        .from('freedom_messages')
        .select('id, user_id, body, image_url, is_admin_badge, is_pinned, boost_reactions, created_at')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (
        directRes.error &&
        (directRes.error.code === '42703' || directRes.error.code === 'PGRST204')
      ) {
        directRes = (await supabase
          .from('freedom_messages')
          .select('id, user_id, body, is_admin_badge, is_pinned, created_at')
          .order('created_at', { ascending: false })
          .limit(limit)) as typeof directRes;
      }

      if (!directRes.error) {
        data = directRes.data;
        rpcError = null;
      } else if (isMissingTableError(directRes.error)) {
        return { status: 'success', data: [] };
      } else {
        return {
          status: 'error',
          data: [],
          message: formatSupabaseError(directRes.error, 'Could not load Freedom Chat messages.'),
        };
      }
    }
  }

  if (rpcError) {
    if (isMissingTableError(rpcError)) {
      return {
        status: 'error',
        data: [],
        message:
          'Freedom Chat table is not created yet. Run the Freedom Chat SQL snippet in Supabase.',
      };
    }
    return {
      status: 'error',
      data: [],
      message: formatSupabaseError(rpcError, 'Could not load Freedom Chat messages.'),
    };
  }

  const rows = Array.isArray(data) ? data : [];
  const normalized = rows
    .map((r) => normalizeMessage(r as Record<string, unknown>))
    .filter((m) => m.id.length > 0)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  // Hydrate image_url and boost_reactions if the RPC doesn't yet select them directly
  const allIds = normalized.map((m) => m.id);
  if (allIds.length > 0) {
    try {
      const { data: extraRows, error: extraErr } = await supabase
        .from('freedom_messages')
        .select('id, image_url, boost_reactions')
        .in('id', allIds);

      if (!extraErr && Array.isArray(extraRows)) {
        const extraMap = new Map<string, Record<string, unknown>>();
        for (const r of extraRows as Record<string, unknown>[]) {
          const id = String(r.id ?? '');
          if (id) extraMap.set(id, r);
        }
        for (const msg of normalized) {
          const row = extraMap.get(msg.id);
          if (!row) continue;
          if (!msg.image_url) {
            const safeUrl = sanitizeExternalUrl(typeof row.image_url === 'string' ? row.image_url : null);
            if (safeUrl) msg.image_url = safeUrl;
          }
          if (row.boost_reactions !== undefined) {
            msg.boost_reactions = normalizeFreedomBoost(row.boost_reactions);
          }
        }
      } else if (extraErr && (extraErr.code === '42703' || extraErr.code === 'PGRST204')) {
        // Retry hydrating image_url only if boost_reactions column isn't migrated yet
        const missingImageCheck = normalized.filter((m) => !m.image_url).map((m) => m.id);
        if (missingImageCheck.length > 0) {
          const { data: imgRows, error: imgErr } = await supabase
            .from('freedom_messages')
            .select('id, image_url')
            .in('id', missingImageCheck);
          if (!imgErr && Array.isArray(imgRows)) {
            const imgMap = new Map<string, string>();
            for (const r of imgRows as Record<string, unknown>[]) {
              const id = String(r.id ?? '');
              const safeUrl = sanitizeExternalUrl(typeof r.image_url === 'string' ? r.image_url : null);
              if (id && safeUrl) imgMap.set(id, safeUrl);
            }
            for (const msg of normalized) {
              const hydrated = imgMap.get(msg.id);
              if (hydrated) msg.image_url = hydrated;
            }
          }
        }
      }
    } catch {
      // Optional column fallback; boost_reactions already defaulted to zeros
    }
  }

  return { status: 'success', data: normalized };
}

export async function uploadFreedomChatPhoto(
  userId: string,
  file: File,
): Promise<ServiceResult<{ url: string; summary: string }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  if (!file.type.startsWith('image/')) {
    return {
      status: 'error',
      data: null,
      message: 'Please select a valid photo (JPG, PNG, or WebP).',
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
    fileName = compressed.fileName;
    summary = `${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)} (${compressed.formatLabel}, ≤900px)`;
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Photo compression failed.',
    };
  }

  const path = `chat/${userId}/${fileName}`;
  const { error: uploadError } = await supabase.storage
    .from('media')
    .upload(path, uploadBlob, { contentType: mimeType, upsert: false });

  if (uploadError) {
    const raw = uploadError as { code?: string; statusCode?: string | number; message?: string };
    const code = raw.code || raw.statusCode;
    return {
      status: 'error',
      data: null,
      message: code ? `${code}: ${uploadError.message}` : `Photo upload failed: ${uploadError.message}`,
    };
  }

  const { data } = supabase.storage.from('media').getPublicUrl(path);
  return {
    status: 'success',
    data: { url: data.publicUrl, summary },
  };
}

export async function sendFreedomChatMessage(params: {
  userId: string;
  message: string;
  isAdminBadge: boolean;
  imageUrl?: string | null;
}): Promise<ServiceResult<{ id: string }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const trimmed = params.message.trim();
  const safeImageUrl = params.imageUrl ? sanitizeExternalUrl(params.imageUrl) : null;

  if (!trimmed && !safeImageUrl) {
    return { status: 'error', data: null, message: 'Type a message or attach a photo first.' };
  }
  if (trimmed.length > 600) {
    return { status: 'error', data: null, message: 'Messages are limited to 600 characters.' };
  }

  const insertPayload: Record<string, unknown> = {
    user_id: params.userId,
    body: trimmed,
    is_admin_badge: params.isAdminBadge,
  };
  if (safeImageUrl) {
    insertPayload.image_url = safeImageUrl;
  }

  const { data, error: dbError } = await supabase
    .from('freedom_messages')
    .insert(insertPayload)
    .select('id')
    .single();

  if (dbError) {
    if (isMissingTableError(dbError)) {
      return {
        status: 'error',
        data: null,
        message:
          'Freedom Chat table is not created yet. Run the Freedom Chat SQL snippet in Supabase.',
      };
    }
    return {
      status: 'error',
      data: null,
      message: formatSupabaseError(dbError, 'Could not send your message.'),
    };
  }

  return { status: 'success', data: { id: String((data as { id: string }).id) } };
}

const VALID_CHAT_REACTIONS = new Set<VideoReactionType>([
  'like',
  'heart',
  'care',
  'wow',
  'sad',
  'angry',
]);

function normalizeChatReaction(raw: unknown): VideoReactionType | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase() as VideoReactionType;
  return VALID_CHAT_REACTIONS.has(cleaned) ? cleaned : null;
}

export async function fetchFreedomMessageReactions(
  messageIds: string[],
  currentUserId: string,
): Promise<Map<string, FreedomMessageReactionSummary>> {
  const map = new Map<string, FreedomMessageReactionSummary>();
  const { supabase } = requireClient();
  if (!supabase || messageIds.length === 0) return map;

  try {
    const { data, error } = await supabase
      .from('freedom_message_reactions')
      .select('message_id, user_id, reaction_type')
      .in('message_id', messageIds);

    if (error || !Array.isArray(data)) return map;

    for (const raw of data as Record<string, unknown>[]) {
      const msgId = String(raw.message_id ?? '');
      const userId = String(raw.user_id ?? '');
      const reaction = normalizeChatReaction(raw.reaction_type);
      if (!msgId || !reaction) continue;

      let summary = map.get(msgId);
      if (!summary) {
        summary = { total: 0, counts: {}, myReaction: null };
        map.set(msgId, summary);
      }
      summary.total += 1;
      summary.counts[reaction] = (summary.counts[reaction] ?? 0) + 1;
      if (userId === currentUserId) {
        summary.myReaction = reaction;
      }
    }
  } catch {
    // Non-blocking if table isn't migrated yet
  }

  return map;
}

export async function setFreedomMessageReaction(
  messageId: string,
  userId: string,
  reactionType: VideoReactionType | null,
): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  try {
    if (reactionType === null) {
      const { error: dbError } = await supabase
        .from('freedom_message_reactions')
        .delete()
        .eq('message_id', messageId)
        .eq('user_id', userId);
      if (dbError) {
        return {
          status: 'error',
          data: null,
          message: isMissingTableError(dbError)
            ? 'Table public.freedom_message_reactions is not created yet in Supabase.'
            : formatSupabaseError(dbError, 'Could not remove reaction.'),
        };
      }
      return { status: 'success', data: null };
    }

    const { error: dbError } = await supabase.from('freedom_message_reactions').upsert(
      {
        message_id: messageId,
        user_id: userId,
        reaction_type: reactionType,
      },
      { onConflict: 'message_id,user_id' },
    );

    if (dbError) {
      return {
        status: 'error',
        data: null,
        message: isMissingTableError(dbError)
          ? 'Table public.freedom_message_reactions is not created yet in Supabase.'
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

export async function fetchSingleFreedomReactionBoost(
  messageId: string,
): Promise<VideoReactionBoost | null> {
  const { supabase } = requireClient();
  if (!supabase || !messageId) return null;
  try {
    const { data, error } = await supabase
      .from('freedom_messages')
      .select('id, boost_reactions')
      .eq('id', messageId)
      .maybeSingle();
    if (error || !data) return null;
    const row = data as Record<string, unknown>;
    return normalizeFreedomBoost(row.boost_reactions);
  } catch {
    return null;
  }
}

export async function adminSetFreedomReactionBoost(
  messageId: string,
  boost: VideoReactionBoost,
): Promise<ServiceResult<VideoReactionBoost>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const payload = normalizeFreedomBoost(boost);

  try {
    const { error: rpcError } = await supabase.rpc('admin_set_freedom_reaction_boost', {
      p_message_id: messageId,
      p_boost: payload,
    });

    if (rpcError) {
      return {
        status: 'error',
        data: null,
        message: isMissingTableError(rpcError)
          ? 'Table public.freedom_messages is not created yet in Supabase.'
          : formatSupabaseError(rpcError, 'Could not update reaction boost counts.'),
      };
    }

    const persisted = await fetchSingleFreedomReactionBoost(messageId);
    return {
      status: 'success',
      data: persisted ?? payload,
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

export async function togglePinFreedomMessage(
  messageId: string,
  nextPinned: boolean,
): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { error: dbError } = await supabase
    .from('freedom_messages')
    .update({ is_pinned: nextPinned })
    .eq('id', messageId);

  if (dbError) {
    if (isMissingTableError(dbError)) {
      return {
        status: 'error',
        data: null,
        message:
          'Freedom Chat table is not created yet. Run the Freedom Chat SQL snippet in Supabase.',
      };
    }
    return {
      status: 'error',
      data: null,
      message: formatSupabaseError(dbError, 'Could not update pinned status.'),
    };
  }
  return { status: 'success', data: null };
}

export async function deleteFreedomMessage(messageId: string): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { error: dbError } = await supabase
    .from('freedom_messages')
    .delete()
    .eq('id', messageId);

  if (dbError) {
    if (isMissingTableError(dbError)) {
      return {
        status: 'error',
        data: null,
        message:
          'Freedom Chat table is not created yet. Run the Freedom Chat SQL snippet in Supabase.',
      };
    }
    return {
      status: 'error',
      data: null,
      message: formatSupabaseError(dbError, 'Could not delete message.'),
    };
  }
  return { status: 'success', data: null };
}

export async function fetchPublicMemberCard(
  userId: string,
): Promise<ServiceResult<PublicMemberCard>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { data, error: rpcError } = await supabase.rpc('get_public_member_card', {
    p_user_id: userId,
  });

  if (rpcError) {
    return {
      status: 'error',
      data: null,
      message: formatSupabaseError(rpcError, 'Could not load member profile card.'),
    };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== 'object') {
    return { status: 'error', data: null, message: 'Member profile card not found.' };
  }

  const card = normalizeMemberCard(row as Record<string, unknown>, userId);

  if (card.birthday === null || card.hobbies === null || card.ticket_balance === null) {
    try {
      const { data: extraRow, error: extraErr } = await supabase
        .from('profiles')
        .select('ticket_balance, birthday, hobbies')
        .eq('id', userId)
        .maybeSingle();
      if (!extraErr && extraRow && typeof extraRow === 'object') {
        const rec = extraRow as Record<string, unknown>;
        if (
          card.ticket_balance === null &&
          rec.ticket_balance !== undefined &&
          rec.ticket_balance !== null &&
          Number.isFinite(Number(rec.ticket_balance))
        ) {
          card.ticket_balance = Number(rec.ticket_balance);
        }
        if (card.birthday === null && typeof rec.birthday === 'string' && rec.birthday.trim()) {
          card.birthday = rec.birthday.trim();
        }
        if (card.hobbies === null && typeof rec.hobbies === 'string' && rec.hobbies.trim()) {
          card.hobbies = rec.hobbies.trim();
        }
      }
    } catch {
      // Optional columns fallback if migration hasn't run yet
    }
  }

  return {
    status: 'success',
    data: card,
  };
}

/**
 * Subscribe to Supabase Realtime updates on BOTH public.freedom_messages (all events)
 * and public.profiles (UPDATE) so avatar, name, rank, and points changes sync live.
 * Always pair with a 5-second fallback poll in restricted WebViews.
 */
export function subscribeToFreedomChat(
  onMessagesChange: () => void,
  onProfileUpdate?: (updatedUserId: string) => void,
  onReactionsChange?: () => void,
): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`freedom-chat-live-${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'freedom_messages',
      },
      () => {
        onMessagesChange();
      },
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'freedom_message_reactions',
      },
      () => {
        if (onReactionsChange) {
          onReactionsChange();
        } else {
          onMessagesChange();
        }
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
      },
      (payload) => {
        const updatedId = (payload.new as { id?: unknown } | null)?.id;
        if (typeof updatedId === 'string' && onProfileUpdate) {
          onProfileUpdate(updatedId);
        }
        onMessagesChange();
      },
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

/**
 * Subscribe to live updates for a single profile row (used by MemberCardModal while open).
 */
export function subscribeToProfileUpdates(
  userId: string,
  onUpdate: () => void,
): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`profile-card-${userId}-${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
        filter: `id=eq.${userId}`,
      },
      () => {
        onUpdate();
      },
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

/**
 * Subscribe to any change on public.profiles so leaderboards, balances, and
 * open profile cards re-sync immediately after manual edits or redemptions.
 */
export function subscribeToAllProfileUpdates(
  onUpdate: (updatedUserId: string | null) => void,
  channelKey = 'profiles-live',
): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`${channelKey}-${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'profiles',
      },
      (payload) => {
        const nextId = (payload.new as { id?: unknown } | null)?.id;
        const oldId = (payload.old as { id?: unknown } | null)?.id;
        const resolved =
          typeof nextId === 'string'
            ? nextId
            : typeof oldId === 'string'
              ? oldId
              : null;
        onUpdate(resolved);
      },
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
