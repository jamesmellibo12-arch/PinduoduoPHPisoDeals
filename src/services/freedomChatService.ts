import { resolveDisplayNameWithLeadership } from '../config/leadership';
import { getSupabaseClient } from '../lib/supabase/client';
import {
  type FreedomChatMessage,
  type PublicMemberCard,
  type ServiceResult,
} from '../types/domain';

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

  const { data, error: rpcError } = await supabase.rpc('get_freedom_chat_messages', {
    p_limit: limit,
  });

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

  return { status: 'success', data: normalized };
}

export async function sendFreedomChatMessage(params: {
  userId: string;
  message: string;
  isAdminBadge: boolean;
}): Promise<ServiceResult<{ id: string }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const trimmed = params.message.trim();
  if (!trimmed) {
    return { status: 'error', data: null, message: 'Type a message first.' };
  }
  if (trimmed.length > 600) {
    return { status: 'error', data: null, message: 'Messages are limited to 600 characters.' };
  }

  const { data, error: dbError } = await supabase
    .from('freedom_messages')
    .insert({
      user_id: params.userId,
      body: trimmed,
      is_admin_badge: params.isAdminBadge,
    })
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

  return {
    status: 'success',
    data: normalizeMemberCard(row as Record<string, unknown>, userId),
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
