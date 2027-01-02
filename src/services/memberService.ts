import {
  compressImageFile,
  formatBytes,
  MAX_VIDEO_BYTES,
  PRODUCT_MAX_DIMENSION,
} from '../lib/imageCompression';
import { getSupabaseClient } from '../lib/supabase/client';
import {
  type Activity,
  type ActivitySubmission,
  type AppAudioSettings,
  type BannerSlot,
  type CheckInRpcResult,
  type CoinsLedgerRow,
  type DailyCheckInRow,
  type DailyVerse,
  type GiftCodeClaimResult,
  type LeaderboardEntry,
  type MembershipRank,
  type MyLeaderboardRank,
  type NotificationItem,
  type OrderWithItems,
  type PointsLedgerRow,
  type PopupAnnouncement,
  type ProductReview,
  type ProductReviewMediaType,
  type ProductWithDetails,
  type ReferralInvite,
  type ServiceResult,
  type SharePointsRecipient,
  type SharePointsResult,
  type ShippingAddress,
  type StoreMaintenanceSettings,
  type TicketLedgerRow,
  type UserProfile,
} from '../types/domain';
import { DEFAULT_AUDIO_SETTINGS } from '../lib/soundEffects';
import { sanitizeExternalUrl } from '../utils/urlSafety';

function requireClient() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { supabase: null, error: 'Supabase is not configured.' };
  }
  return { supabase, error: null };
}

function formatDbError(error: { code?: string; message?: string }, fallback: string): string {
  if (error.code === '42501') {
    return 'Permission denied by database. Please run the SQL GRANT snippet in Supabase SQL Editor.';
  }
  return error.message || fallback;
}

export function getManilaDateKey(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    // Fallback for restricted WebViews missing Intl timeZone support
    const utcMs = Date.now() + 8 * 60 * 60 * 1000;
    return new Date(utcMs).toISOString().slice(0, 10);
  }
}

export async function fetchBanners(): Promise<ServiceResult<BannerSlot[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const { data, error: dbError } = await supabase
    .from('banners')
    .select('slot_number, title, subtitle, image_url, target_url, is_active, updated_at')
    .eq('is_active', true)
    .order('slot_number', { ascending: true });

  if (dbError) {
    return { status: 'error', data: [], message: formatDbError(dbError, 'Could not load banners.') };
  }
  return { status: 'success', data: (data ?? []) as BannerSlot[] };
}

export async function fetchMembershipRanks(): Promise<ServiceResult<MembershipRank[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const { data, error: dbError } = await supabase
    .from('membership_ranks')
    .select('id, name, min_points, max_points, badge_color, sort_order')
    .order('sort_order', { ascending: true });

  if (dbError) {
    return { status: 'error', data: [], message: formatDbError(dbError, 'Could not load ranks.') };
  }
  return { status: 'success', data: (data ?? []) as MembershipRank[] };
}

export async function fetchTodayCheckIn(userId: string): Promise<ServiceResult<DailyCheckInRow | null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  // Fetch the member's latest check-in to evaluate the 24-hour rolling reset window
  const { data, error: dbError } = await supabase
    .from('daily_check_ins')
    .select('id, user_id, check_in_date, points_awarded, ledger_id, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (dbError) {
    if (
      dbError.code === 'PGRST205' ||
      dbError.code === '42P01' ||
      dbError.code === '42501'
    ) {
      return { status: 'success', data: null };
    }
    return { status: 'error', data: null, message: formatDbError(dbError, 'Could not check status.') };
  }
  return { status: 'success', data: (data ?? null) as DailyCheckInRow | null };
}

export async function performDailyCheckIn(): Promise<ServiceResult<CheckInRpcResult>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { data, error: rpcError } = await supabase.rpc('perform_daily_check_in');
  if (rpcError) {
    return { status: 'error', data: null, message: formatDbError(rpcError, 'Daily check-in failed.') };
  }
  return { status: 'success', data: data as CheckInRpcResult };
}

export async function fetchPointsLedger(userId: string): Promise<ServiceResult<PointsLedgerRow[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const { data, error: dbError } = await supabase
    .from('points_ledger')
    .select(
      'id, user_id, type, amount, prev_balance, new_balance, status, reason, ref_id, admin_id, created_at',
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (dbError) {
    return {
      status: 'error',
      data: [],
      message: formatDbError(dbError, 'Could not load points history.'),
    };
  }
  return { status: 'success', data: (data ?? []) as PointsLedgerRow[] };
}

function normalizeLeaderboardEntry(
  raw: Record<string, unknown>,
  fallbackRank: number,
): LeaderboardEntry {
  const available = Number(raw.available_points ?? raw.lifetime_points ?? 0);
  const lifetime = Number(raw.lifetime_points ?? raw.available_points ?? 0);
  return {
    user_id: typeof raw.user_id === 'string' && raw.user_id.trim() ? raw.user_id.trim() : null,
    rank_position: Number(raw.rank_position ?? fallbackRank) || fallbackRank,
    display_name:
      typeof raw.display_name === 'string' && raw.display_name.trim()
        ? raw.display_name.trim()
        : 'Member',
    rank_name:
      typeof raw.rank_name === 'string' && raw.rank_name.trim() ? raw.rank_name.trim() : 'Bronze',
    badge_color:
      typeof raw.badge_color === 'string' && raw.badge_color.trim()
        ? raw.badge_color.trim()
        : '#B07D56',
    available_points: Number.isFinite(available) ? available : 0,
    lifetime_points: Number.isFinite(lifetime) ? lifetime : 0,
    coins_balance:
      raw.coins_balance !== undefined && raw.coins_balance !== null && Number.isFinite(Number(raw.coins_balance))
        ? Number(raw.coins_balance)
        : undefined,
    ticket_balance:
      raw.ticket_balance !== undefined && raw.ticket_balance !== null && Number.isFinite(Number(raw.ticket_balance))
        ? Number(raw.ticket_balance)
        : undefined,
    avatar_url: typeof raw.avatar_url === 'string' && raw.avatar_url.trim() ? raw.avatar_url.trim() : null,
    avatar_preset:
      typeof raw.avatar_preset === 'string' && raw.avatar_preset.trim()
        ? raw.avatar_preset.trim()
        : null,
    phone_number:
      typeof raw.phone_number === 'string' && raw.phone_number.trim()
        ? raw.phone_number.trim()
        : null,
    birthday:
      typeof raw.birthday === 'string' && raw.birthday.trim()
        ? raw.birthday.trim()
        : null,
    hobbies:
      typeof raw.hobbies === 'string' && raw.hobbies.trim()
        ? raw.hobbies.trim()
        : null,
    updated_at: typeof raw.updated_at === 'string' && raw.updated_at.trim() ? raw.updated_at.trim() : null,
  };
}

function normalizeMyLeaderboardRank(raw: Record<string, unknown>): MyLeaderboardRank {
  const available = Number(raw.available_points ?? raw.lifetime_points ?? 0);
  const lifetime = Number(raw.lifetime_points ?? raw.available_points ?? 0);
  return {
    rank_position: Number(raw.rank_position ?? 0) || 0,
    display_name:
      typeof raw.display_name === 'string' && raw.display_name.trim()
        ? raw.display_name.trim()
        : 'Member',
    rank_name:
      typeof raw.rank_name === 'string' && raw.rank_name.trim() ? raw.rank_name.trim() : 'Bronze',
    badge_color:
      typeof raw.badge_color === 'string' && raw.badge_color.trim()
        ? raw.badge_color.trim()
        : '#B07D56',
    available_points: Number.isFinite(available) ? available : 0,
    lifetime_points: Number.isFinite(lifetime) ? lifetime : 0,
    total_ranked_members: Number(raw.total_ranked_members ?? 0) || 0,
  };
}

export async function fetchLeaderboardTop5(): Promise<ServiceResult<LeaderboardEntry[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const { data, error: rpcError } = await supabase.rpc('get_top_leaderboard');
  if (rpcError) {
    return {
      status: 'error',
      data: [],
      message: formatDbError(rpcError, 'Could not load leaderboard.'),
    };
  }
  const rows = Array.isArray(data) ? data : [];
  const normalized = rows
    .map((row, idx) => normalizeLeaderboardEntry(row as Record<string, unknown>, idx + 1))
    .sort((a, b) => b.available_points - a.available_points)
    .map((entry, idx) => ({ ...entry, rank_position: idx + 1 }));
  return { status: 'success', data: normalized };
}

export async function fetchMyLeaderboardRank(): Promise<ServiceResult<MyLeaderboardRank | null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { data, error: rpcError } = await supabase.rpc('get_my_leaderboard_rank');
  if (rpcError) {
    // Gracefully skip if the extra snippet hasn't been executed yet
    return { status: 'error', data: null, message: rpcError.message };
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== 'object') {
    return { status: 'success', data: null };
  }
  return {
    status: 'success',
    data: normalizeMyLeaderboardRank(row as Record<string, unknown>),
  };
}

export async function fetchProductsWithDetails(): Promise<ServiceResult<ProductWithDetails[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const primaryRes = await supabase
    .from('products')
    .select(
      `
      id, name, slug, description, category, points_price, stock, is_available, is_archived, badge_label, sold_display, star_rating, rating_emoji, created_at, updated_at,
      product_images ( id, product_id, image_url, alt_text, is_primary, sort_order ),
      product_variants ( id, product_id, sku, label, size, color, points_price_override, stock, is_available, is_archived )
    `,
    )
    .eq('is_available', true)
    .eq('is_archived', false)
    .order('created_at', { ascending: false });

  let dbError = primaryRes.error;
  let resolvedProducts = (primaryRes.data ?? []) as ProductWithDetails[];

  if (
    dbError &&
    (dbError.code === 'PGRST204' ||
      dbError.code === '42703' ||
      (dbError.message ?? '').toLowerCase().includes('star_rating') ||
      (dbError.message ?? '').toLowerCase().includes('rating_emoji'))
  ) {
    const fallbackWithMeta = await supabase
      .from('products')
      .select(
        `
        id, name, slug, description, category, points_price, stock, is_available, is_archived, badge_label, sold_display, created_at, updated_at,
        product_images ( id, product_id, image_url, alt_text, is_primary, sort_order ),
        product_variants ( id, product_id, sku, label, size, color, points_price_override, stock, is_available, is_archived )
      `,
      )
      .eq('is_available', true)
      .eq('is_archived', false)
      .order('created_at', { ascending: false });
    resolvedProducts = (fallbackWithMeta.data ?? []) as ProductWithDetails[];
    dbError = fallbackWithMeta.error;
  }

  if (
    dbError &&
    (dbError.code === 'PGRST204' ||
      dbError.code === '42703' ||
      (dbError.message ?? '').toLowerCase().includes('badge_label') ||
      (dbError.message ?? '').toLowerCase().includes('sold_display'))
  ) {
    const fallback = await supabase
      .from('products')
      .select(
        `
        id, name, slug, description, category, points_price, stock, is_available, is_archived, created_at, updated_at,
        product_images ( id, product_id, image_url, alt_text, is_primary, sort_order ),
        product_variants ( id, product_id, sku, label, size, color, points_price_override, stock, is_available, is_archived )
      `,
      )
      .eq('is_available', true)
      .eq('is_archived', false)
      .order('created_at', { ascending: false });
    resolvedProducts = (fallback.data ?? []) as ProductWithDetails[];
    dbError = fallback.error;
  }

  if (dbError) {
    return { status: 'error', data: [], message: formatDbError(dbError, 'Could not load shop items.') };
  }
  return { status: 'success', data: resolvedProducts };
}

export async function redeemReward(params: {
  productId: string;
  variantId: string | null;
  quantity: number;
  shippingAddressId: string;
  memberNote?: string;
  estimatedDelivery?: string;
}): Promise<
  ServiceResult<{
    order_id: string;
    order_number: string;
    total_points: number;
    new_balance: number;
    new_coins_balance?: number;
  }>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { data, error: rpcError } = await supabase.rpc('redeem_reward', {
    p_product_id: params.productId,
    p_variant_id: params.variantId,
    p_quantity: params.quantity,
    p_shipping_address_id: params.shippingAddressId,
    p_member_note: params.memberNote?.trim() || null,
  });

  if (rpcError) {
    return { status: 'error', data: null, message: formatDbError(rpcError, 'Redemption failed.') };
  }

  const rpcResult = data as {
    order_id: string;
    order_number: string;
    total_points: number;
    new_balance: number;
    new_coins_balance?: number;
  };

  if (params.estimatedDelivery?.trim() && rpcResult?.order_id) {
    try {
      await supabase
        .from('orders')
        .update({ estimated_delivery: params.estimatedDelivery.trim() })
        .eq('id', rpcResult.order_id);
    } catch {
      // Ignore if optional estimated_delivery column/policy isn't enabled yet for members
    }
  }

  return {
    status: 'success',
    data: rpcResult,
  };
}

export async function redeemPisoDealCod(params: {
  productId: string;
  variant: string;
  shippingAddress: string;
  courier: string;
}): Promise<
  ServiceResult<{
    order_id?: string;
    order_number: string;
    coins_used?: number;
    new_coins_balance?: number;
  }>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  try {
    const safeVariant = params.variant?.trim() || 'Default';
    const safeCourier = params.courier?.trim() || 'J&T Express';
    const safeAddress = params.shippingAddress?.trim();

    if (!safeAddress) {
      return {
        status: 'error',
        data: null,
        message: 'Complete shipping address is required for Cash on Delivery.',
      };
    }

    const { data, error: rpcError } = await supabase.rpc('redeem_piso_deal_cod', {
      p_product_id: params.productId,
      p_variant: safeVariant,
      p_shipping_address: safeAddress,
      p_courier: safeCourier,
    });

    if (rpcError) {
      return {
        status: 'error',
        data: null,
        message: formatDbError(
          rpcError,
          'Could not complete Piso Deal COD checkout. Please try again.',
        ),
      };
    }

    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
    const orderNumber =
      row && typeof row.order_number === 'string' && row.order_number.trim()
        ? row.order_number.trim()
        : typeof row?.order_id === 'string'
          ? row.order_id
          : 'PENDING';
    const parsedCoins = Number(row?.new_coins_balance ?? row?.coins_balance);
    const parsedUsed = Number(row?.coins_used ?? row?.total_coins ?? 40);

    return {
      status: 'success',
      data: {
        order_id: typeof row?.order_id === 'string' ? row.order_id : undefined,
        order_number: orderNumber,
        coins_used: Number.isFinite(parsedUsed) ? parsedUsed : 40,
        new_coins_balance: Number.isFinite(parsedCoins) ? parsedCoins : undefined,
      },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message:
        err instanceof Error
          ? err.message
          : 'Unexpected error while submitting your Piso Deal COD order.',
    };
  }
}

export async function redeemPromoWithTicket(params: {
  productId: string;
  variant: string;
  shippingAddress: string;
}): Promise<
  ServiceResult<{
    order_id?: string;
    order_number: string;
    tickets_used: number;
    new_ticket_balance?: number;
  }>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  try {
    const safeVariant = params.variant?.trim() || 'Default';
    const safeAddress = params.shippingAddress?.trim();

    if (!safeAddress) {
      return {
        status: 'error',
        data: null,
        message: 'Complete shipping address is required to redeem a Promo item.',
      };
    }

    const { data, error: rpcError } = await supabase.rpc('redeem_promo_with_ticket', {
      p_product_id: params.productId,
      p_variant: safeVariant,
      p_shipping_address: safeAddress,
    });

    if (rpcError) {
      return {
        status: 'error',
        data: null,
        message: formatDbError(
          rpcError,
          'Could not complete Promo ticket redemption. Please try again.',
        ),
      };
    }

    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
    const orderNumber =
      row && typeof row.order_number === 'string' && row.order_number.trim()
        ? row.order_number.trim()
        : typeof row?.order_id === 'string'
          ? row.order_id
          : 'PROMO';
    const parsedTickets = Number(row?.new_ticket_balance ?? row?.ticket_balance);
    const parsedUsed = Number(row?.tickets_used ?? 1);

    return {
      status: 'success',
      data: {
        order_id: typeof row?.order_id === 'string' ? row.order_id : undefined,
        order_number: orderNumber,
        tickets_used: Number.isFinite(parsedUsed) && parsedUsed > 0 ? parsedUsed : 1,
        new_ticket_balance: Number.isFinite(parsedTickets) ? Math.max(0, parsedTickets) : undefined,
      },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message:
        err instanceof Error
          ? err.message
          : 'Unexpected error while submitting your Promo order.',
    };
  }
}

export async function fetchMyOrders(userId: string): Promise<ServiceResult<OrderWithItems[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const primaryOrdersRes = await supabase
    .from('orders')
    .select(
      `
      id, order_number, user_id, shipping_address_id, shipping_snapshot, status, total_points,
      courier, tracking_number, estimated_delivery, status_timeline, tracking_timeline, member_note, admin_note, refund_ledger_id,
      created_at, updated_at, cancelled_at, delivered_at, order_received_at,
      order_items (
        id, order_id, product_id, variant_id, product_name_snapshot, variant_label_snapshot,
        unit_points_price, quantity, subtotal_points, image_url_snapshot, created_at
      )
    `,
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  let dbError = primaryOrdersRes.error;
  let resolvedOrders = (primaryOrdersRes.data ?? []) as OrderWithItems[];

  if (
    dbError &&
    (dbError.code === 'PGRST204' ||
      dbError.code === '42703' ||
      /order_received_at/i.test(dbError.message ?? ''))
  ) {
    const noReceivedRes = await supabase
      .from('orders')
      .select(
        `
        id, order_number, user_id, shipping_address_id, shipping_snapshot, status, total_points,
        courier, tracking_number, estimated_delivery, status_timeline, tracking_timeline, member_note, admin_note, refund_ledger_id,
        created_at, updated_at, cancelled_at, delivered_at,
        order_items (
          id, order_id, product_id, variant_id, product_name_snapshot, variant_label_snapshot,
          unit_points_price, quantity, subtotal_points, image_url_snapshot, created_at
        )
      `,
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    resolvedOrders = (noReceivedRes.data ?? []) as OrderWithItems[];
    dbError = noReceivedRes.error;
  }

  if (
    dbError &&
    (dbError.code === 'PGRST204' ||
      dbError.code === '42703' ||
      /tracking_timeline/i.test(dbError.message ?? ''))
  ) {
    const noTimelineRes = await supabase
      .from('orders')
      .select(
        `
        id, order_number, user_id, shipping_address_id, shipping_snapshot, status, total_points,
        courier, tracking_number, estimated_delivery, status_timeline, member_note, admin_note, refund_ledger_id,
        created_at, updated_at, cancelled_at, delivered_at,
        order_items (
          id, order_id, product_id, variant_id, product_name_snapshot, variant_label_snapshot,
          unit_points_price, quantity, subtotal_points, image_url_snapshot, created_at
        )
      `,
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    resolvedOrders = (noTimelineRes.data ?? []) as OrderWithItems[];
    dbError = noTimelineRes.error;
  }

  if (
    dbError &&
    (dbError.code === 'PGRST204' ||
      dbError.code === '42703' ||
      (dbError.message ?? '').toLowerCase().includes('estimated_delivery'))
  ) {
    const fallbackOrdersRes = await supabase
      .from('orders')
      .select(
        `
        id, order_number, user_id, shipping_address_id, shipping_snapshot, status, total_points,
        courier, tracking_number, status_timeline, member_note, admin_note, refund_ledger_id,
        created_at, updated_at, cancelled_at, delivered_at,
        order_items (
          id, order_id, product_id, variant_id, product_name_snapshot, variant_label_snapshot,
          unit_points_price, quantity, subtotal_points, image_url_snapshot, created_at
        )
      `,
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    resolvedOrders = (fallbackOrdersRes.data ?? []) as OrderWithItems[];
    dbError = fallbackOrdersRes.error;
  }

  if (dbError) {
    return { status: 'error', data: [], message: formatDbError(dbError, 'Could not load orders.') };
  }
  return { status: 'success', data: resolvedOrders };
}

export async function cancelMyOrder(
  orderId: string,
  reason: string,
): Promise<
  ServiceResult<{
    order_number: string;
    refunded_points: number;
    refunded_coins: number;
    currency: 'coins' | 'points';
    new_balance: number;
    new_coins_balance?: number;
  }>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  try {
    const { data, error: rpcError } = await supabase.rpc('cancel_order_with_refund', {
      p_order_id: orderId,
      p_reason: reason.trim() || 'Cancelled by member',
    });

    if (rpcError) {
      return {
        status: 'error',
        data: null,
        message: formatDbError(rpcError, 'Could not cancel this order.'),
      };
    }

    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
    const refundedCoins = Number(row?.refunded_coins ?? 0) || 0;
    const refundedPoints = Number(row?.refunded_points ?? 0) || 0;
    const rawCurrency = typeof row?.currency === 'string' ? row.currency.toLowerCase() : '';
    const currency: 'coins' | 'points' =
      rawCurrency === 'coins' || (refundedCoins > 0 && refundedPoints === 0) ? 'coins' : 'points';

    return {
      status: 'success',
      data: {
        order_number:
          typeof row?.order_number === 'string' && row.order_number.trim()
            ? row.order_number.trim()
            : 'Order',
        refunded_points: refundedPoints,
        refunded_coins: refundedCoins,
        currency,
        new_balance: Number(row?.new_balance ?? 0) || 0,
        new_coins_balance:
          row?.new_coins_balance !== undefined ? Number(row.new_coins_balance) || 0 : undefined,
      },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not cancel this order.',
    };
  }
}

export async function fetchActivitiesAndSubmissions(userId: string): Promise<
  ServiceResult<{
    activities: Activity[];
    submissions: ActivitySubmission[];
  }>
> {
  const { supabase, error } = requireClient();
  if (!supabase) {
    return { status: 'not_configured', data: { activities: [], submissions: [] }, message: error };
  }

  const [actRes, subRes] = await Promise.all([
    supabase
      .from('activities')
      .select(
        'id, title, description, activity_type, reward_points, instructions, quiz_questions, is_active, is_archived, starts_at, ends_at, sample_media_url, sample_media_type, created_at',
      )
      .eq('is_active', true)
      .eq('is_archived', false)
      .order('created_at', { ascending: false }),
    supabase
      .from('activity_submissions')
      .select(
        'id, activity_id, user_id, submission_text, media_url, quiz_answers, status, reward_paid, reward_points_awarded, ledger_id, review_note, submitted_at, reviewed_at',
      )
      .eq('user_id', userId)
      .order('submitted_at', { ascending: false }),
  ]);

  let resolvedActivities = (actRes.data ?? []) as Activity[];
  let activitiesError = actRes.error;
  if (
    activitiesError &&
    (activitiesError.code === 'PGRST204' ||
      activitiesError.code === '42703' ||
      /sample_media_/i.test(activitiesError.message ?? ''))
  ) {
    const fallbackActRes = await supabase
      .from('activities')
      .select(
        'id, title, description, activity_type, reward_points, instructions, quiz_questions, is_active, is_archived, starts_at, ends_at, created_at',
      )
      .eq('is_active', true)
      .eq('is_archived', false)
      .order('created_at', { ascending: false });
    activitiesError = fallbackActRes.error;
    resolvedActivities = (fallbackActRes.data ?? []) as Activity[];
  }

  if (activitiesError) {
    return {
      status: 'error',
      data: { activities: [], submissions: [] },
      message: formatDbError(activitiesError, 'Could not load activities.'),
    };
  }
  if (subRes.error) {
    return {
      status: 'error',
      data: { activities: resolvedActivities, submissions: [] },
      message: formatDbError(subRes.error, 'Could not load submissions.'),
    };
  }

  return {
    status: 'success',
    data: {
      activities: resolvedActivities,
      submissions: (subRes.data ?? []) as ActivitySubmission[],
    },
  };
}

export async function submitActivityEntry(payload: {
  activityId: string;
  userId: string;
  submissionText: string;
  mediaUrl: string;
  quizAnswers: Record<string, string> | null;
}): Promise<ServiceResult<ActivitySubmission>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const rawMedia = payload.mediaUrl.trim();
  const safeMediaUrl = rawMedia ? sanitizeExternalUrl(rawMedia) : null;
  if (rawMedia && !safeMediaUrl) {
    return {
      status: 'error',
      data: null,
      message: 'Media URL must start with https:// or http://.',
    };
  }

  const { data, error: dbError } = await supabase
    .from('activity_submissions')
    .insert({
      activity_id: payload.activityId,
      user_id: payload.userId,
      submission_text: payload.submissionText.trim() || null,
      media_url: safeMediaUrl,
      quiz_answers: payload.quizAnswers,
      status: 'Submitted',
      reward_paid: false,
      reward_points_awarded: 0,
    })
    .select(
      'id, activity_id, user_id, submission_text, media_url, quiz_answers, status, reward_paid, reward_points_awarded, ledger_id, review_note, submitted_at, reviewed_at',
    )
    .single();

  if (dbError) {
    const msg =
      dbError.code === '23505'
        ? 'You have already submitted an entry for this activity.'
        : formatDbError(dbError, 'Could not submit entry.');
    return { status: 'error', data: null, message: msg };
  }

  return { status: 'success', data: data as ActivitySubmission };
}

export async function fetchNotifications(userId: string): Promise<ServiceResult<NotificationItem[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const { data, error: dbError } = await supabase
    .from('notifications')
    .select('id, user_id, title, body, type, ref_id, is_read, read_at, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(40);

  if (dbError) {
    if (
      dbError.code === 'PGRST205' ||
      dbError.code === '42P01' ||
      dbError.code === '42501'
    ) {
      return { status: 'success', data: [] };
    }
    if (dbError.code === '42703' || dbError.code === 'PGRST204') {
      const retry = await supabase
        .from('notifications')
        .select('id, user_id, title, body, type, is_read, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(40);
      if (!retry.error) {
        return { status: 'success', data: (retry.data ?? []) as NotificationItem[] };
      }
    }
    return {
      status: 'error',
      data: [],
      message: formatDbError(dbError, 'Could not load notifications.'),
    };
  }
  return { status: 'success', data: (data ?? []) as NotificationItem[] };
}

export async function markNotificationRead(notificationId: string): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  let { error: dbError } = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', notificationId);

  if (
    dbError &&
    (dbError.code === '42703' ||
      dbError.code === 'PGRST204' ||
      /read_at/i.test(dbError.message ?? ''))
  ) {
    const retry = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId);
    dbError = retry.error;
  }

  if (dbError) {
    return { status: 'error', data: null, message: formatDbError(dbError, 'Could not update notification.') };
  }
  return { status: 'success', data: null };
}

export async function markAllNotificationsRead(userId: string): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  let { error: dbError } = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('is_read', false);

  if (
    dbError &&
    (dbError.code === '42703' ||
      dbError.code === 'PGRST204' ||
      /read_at/i.test(dbError.message ?? ''))
  ) {
    const retry = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false);
    dbError = retry.error;
  }

  if (dbError) {
    return { status: 'error', data: null, message: formatDbError(dbError, 'Could not mark notifications read.') };
  }
  return { status: 'success', data: null };
}

export async function fetchShippingAddresses(userId: string): Promise<ServiceResult<ShippingAddress[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const { data, error: dbError } = await supabase
    .from('shipping_addresses')
    .select(
      'id, user_id, label, recipient_name, phone_number, region, province, city, barangay, street_address, postal_code, is_default, created_at, updated_at',
    )
    .eq('user_id', userId)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });

  if (dbError) {
    return {
      status: 'error',
      data: [],
      message: formatDbError(dbError, 'Could not load shipping addresses.'),
    };
  }
  return { status: 'success', data: (data ?? []) as ShippingAddress[] };
}

export async function saveShippingAddress(
  userId: string,
  address: {
    id?: string;
    label: string;
    recipient_name: string;
    phone_number: string;
    region: string;
    province: string;
    city: string;
    barangay: string;
    street_address: string;
    postal_code: string;
    is_default: boolean;
  },
): Promise<ServiceResult<ShippingAddress>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  if (address.is_default) {
    await supabase
      .from('shipping_addresses')
      .update({ is_default: false })
      .eq('user_id', userId);
  }

  const payload = {
    user_id: userId,
    label: address.label.trim() || 'Home',
    recipient_name: address.recipient_name.trim(),
    phone_number: address.phone_number.trim(),
    region: address.region.trim(),
    province: address.province.trim(),
    city: address.city.trim(),
    barangay: address.barangay.trim(),
    street_address: address.street_address.trim(),
    postal_code: address.postal_code.trim(),
    is_default: address.is_default,
  };

  const query = address.id
    ? supabase
        .from('shipping_addresses')
        .update(payload)
        .eq('id', address.id)
        .eq('user_id', userId)
    : supabase.from('shipping_addresses').insert(payload);

  const { data, error: dbError } = await query
    .select(
      'id, user_id, label, recipient_name, phone_number, region, province, city, barangay, street_address, postal_code, is_default, created_at, updated_at',
    )
    .single();

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message: formatDbError(dbError, 'Could not save shipping address.'),
    };
  }
  return { status: 'success', data: data as ShippingAddress };
}

export async function deleteShippingAddress(addressId: string): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { error: dbError } = await supabase
    .from('shipping_addresses')
    .delete()
    .eq('id', addressId);

  if (dbError) {
    return { status: 'error', data: null, message: formatDbError(dbError, 'Could not delete address.') };
  }
  return { status: 'success', data: null };
}

const PROFILE_FRESH_SELECT =
  '*, coins_balance, available_points, lifetime_points, welcome_voucher_claimed';
const PROFILE_FRESH_LEGACY_SELECT =
  'id, phone_number, first_name, last_name, avatar_url, avatar_preset, bio, favorite_verse, available_points, lifetime_points, redeemed_points, role, status, created_at, updated_at';

function normalizeFreshProfile(raw: unknown): UserProfile {
  const row = raw as UserProfile;
  const coercedCoins = Number(row.coins_balance ?? 0);
  const coercedTickets = Number(row.ticket_balance ?? 0);
  const coercedAvailable = Number(row.available_points ?? 0);
  const coercedLifetime = Number(row.lifetime_points ?? 0);
  const coercedRedeemed = Number(row.redeemed_points ?? 0);
  return {
    ...row,
    available_points: Number.isFinite(coercedAvailable) ? coercedAvailable : 0,
    coins_balance: Number.isFinite(coercedCoins) ? coercedCoins : 0,
    ticket_balance: Number.isFinite(coercedTickets) ? coercedTickets : 0,
    lifetime_points: Number.isFinite(coercedLifetime) ? coercedLifetime : 0,
    redeemed_points: Number.isFinite(coercedRedeemed) ? coercedRedeemed : 0,
    referral_code: row.referral_code ?? null,
    welcome_voucher_claimed: Boolean(row.welcome_voucher_claimed),
  };
}

function formatProfileDbError(
  error: { code?: string; message?: string },
  fallback: string,
): string {
  const code = error.code ? `[${error.code}] ` : '';
  return `${code}${error.message || fallback}`;
}

export async function fetchFreshProfileRow(userId: string): Promise<ServiceResult<UserProfile>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  let { data, error: dbError } = await supabase
    .from('profiles')
    .select(PROFILE_FRESH_SELECT)
    .eq('id', userId)
    .single();

  if (dbError && (dbError.code === '42703' || dbError.message.toLowerCase().includes('column'))) {
    const retry = await supabase
      .from('profiles')
      .select(PROFILE_FRESH_LEGACY_SELECT)
      .eq('id', userId)
      .single();
    data = retry.data;
    dbError = retry.error;
  }

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message: formatProfileDbError(dbError, 'Could not load your latest profile from database.'),
    };
  }
  if (!data) {
    return {
      status: 'error',
      data: null,
      message: '[NO_ROW] Your profile row could not be found in public.profiles.',
    };
  }
  return { status: 'success', data: normalizeFreshProfile(data) };
}

export async function updateOwnProfileAvatar(
  userId: string,
  avatar: { avatar_preset: string | null; avatar_url: string | null },
): Promise<ServiceResult<UserProfile>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  let { data, error: dbError } = await supabase
    .from('profiles')
    .update({
      avatar_preset: avatar.avatar_preset ? avatar.avatar_preset.trim() : null,
      avatar_url: avatar.avatar_url ? avatar.avatar_url.trim() : null,
    })
    .eq('id', userId)
    .select(PROFILE_FRESH_SELECT)
    .single();

  if (dbError && (dbError.code === '42703' || dbError.message.toLowerCase().includes('column'))) {
    const retry = await supabase
      .from('profiles')
      .update({
        avatar_preset: avatar.avatar_preset ? avatar.avatar_preset.trim() : null,
        avatar_url: avatar.avatar_url ? avatar.avatar_url.trim() : null,
      })
      .eq('id', userId)
      .select(PROFILE_FRESH_LEGACY_SELECT)
      .single();
    data = retry.data;
    dbError = retry.error;
  }

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message: formatProfileDbError(dbError, 'Could not save your avatar.'),
    };
  }
  if (!data) {
    return {
      status: 'error',
      data: null,
      message: '[0_ROWS] No profile row was updated. Please check database permissions.',
    };
  }
  return { status: 'success', data: normalizeFreshProfile(data) };
}

export async function updateOwnProfileNames(
  userId: string,
  updates: {
    first_name: string;
    last_name: string;
    avatar_url?: string | null;
    avatar_preset?: string | null;
    bio?: string | null;
    favorite_verse?: string | null;
    birthday?: string | null;
    hobbies?: string | null;
  },
): Promise<ServiceResult<UserProfile>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  // Strictly update ONLY user-editable non-privileged columns allowed by trg_profiles_protect
  const payload: {
    first_name: string;
    last_name: string;
    avatar_url: string | null;
    avatar_preset: string | null;
    bio: string | null;
    favorite_verse: string | null;
    birthday?: string | null;
    hobbies?: string | null;
  } = {
    first_name: updates.first_name.trim(),
    last_name: updates.last_name.trim(),
    avatar_url: updates.avatar_url ? updates.avatar_url.trim() : null,
    avatar_preset: updates.avatar_preset ? updates.avatar_preset.trim() : null,
    bio: updates.bio ? updates.bio.trim() : null,
    favorite_verse: updates.favorite_verse ? updates.favorite_verse.trim() : null,
  };

  if (updates.birthday !== undefined) {
    payload.birthday = updates.birthday ? updates.birthday.trim() : null;
  }
  if (updates.hobbies !== undefined) {
    payload.hobbies = updates.hobbies ? updates.hobbies.trim() : null;
  }

  let { data, error: dbError } = await supabase
    .from('profiles')
    .update(payload)
    .eq('id', userId)
    .select(PROFILE_FRESH_SELECT)
    .single();

  if (dbError && (dbError.code === '42703' || dbError.message.toLowerCase().includes('column'))) {
    const fallbackPayload = { ...payload };
    delete fallbackPayload.birthday;
    delete fallbackPayload.hobbies;
    const retry = await supabase
      .from('profiles')
      .update(fallbackPayload)
      .eq('id', userId)
      .select(PROFILE_FRESH_LEGACY_SELECT)
      .single();
    data = retry.data;
    dbError = retry.error;
  }

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message: formatProfileDbError(dbError, 'Could not update profile.'),
    };
  }
  if (!data) {
    return {
      status: 'error',
      data: null,
      message: '[0_ROWS] No profile row was updated. Please check database permissions.',
    };
  }
  return { status: 'success', data: normalizeFreshProfile(data) };
}

export async function uploadProfileAvatar(
  userId: string,
  file: File,
): Promise<ServiceResult<{ url: string; summary: string }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  if (!file.type.startsWith('image/')) {
    return {
      status: 'error',
      data: null,
      message: 'Please select an image file from your device gallery.',
    };
  }

  let uploadBlob: Blob;
  let mimeType: string;
  let ext: string;
  let summary: string;

  try {
    const compressed = await compressImageFile(file);
    uploadBlob = compressed.blob;
    mimeType = compressed.mimeType;
    ext = mimeType.includes('webp') ? 'webp' : 'jpg';
    summary = `Photo saved (${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)})`;
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not process image.',
    };
  }

  // Unique timestamped path prevents browser/CDN caching from showing an old photo
  const path = `avatars/${userId}/${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from('media')
    .upload(path, uploadBlob, { contentType: mimeType, upsert: false });

  if (uploadError) {
    return {
      status: 'error',
      data: null,
      message: uploadError.message.toLowerCase().includes('bucket')
        ? 'Storage bucket "media" is not created yet in Supabase Storage.'
        : formatProfileDbError(
            uploadError as { code?: string; message?: string },
            'Upload failed.',
          ),
    };
  }

  const { data } = supabase.storage.from('media').getPublicUrl(path);
  return {
    status: 'success',
    data: { url: data.publicUrl, summary },
  };
}

export async function fetchDailyVerse(): Promise<ServiceResult<DailyVerse | null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { data, error: dbError } = await supabase
    .from('daily_verse')
    .select('id, verse_text, reference, reflection, updated_at')
    .eq('id', 1)
    .maybeSingle();

  if (dbError) {
    // Gracefully return null if the table hasn't been created yet
    return { status: 'success', data: null };
  }

  return { status: 'success', data: (data ?? null) as DailyVerse | null };
}

export async function fetchPopupAnnouncement(): Promise<ServiceResult<PopupAnnouncement | null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { data, error: dbError } = await supabase
    .from('popup_announcement')
    .select('id, is_enabled, badge_text, title, message, updated_at')
    .eq('id', 1)
    .maybeSingle();

  if (dbError) {
    // Gracefully return null if the table hasn't been created yet
    return { status: 'success', data: null };
  }

  return { status: 'success', data: (data ?? null) as PopupAnnouncement | null };
}

export async function fetchAppAudioSettings(): Promise<ServiceResult<AppAudioSettings>> {
  const { supabase } = requireClient();
  if (!supabase) {
    return { status: 'success', data: { ...DEFAULT_AUDIO_SETTINGS } };
  }

  const { data, error: dbError } = await supabase
    .from('app_audio_settings')
    .select('id, is_enabled, preset_key, custom_audio_url, volume, updated_at')
    .eq('id', 1)
    .maybeSingle();

  if (dbError || !data) {
    // Gracefully fall back to gentle default soundtrack if table isn't migrated yet
    return { status: 'success', data: { ...DEFAULT_AUDIO_SETTINGS } };
  }

  return { status: 'success', data: data as AppAudioSettings };
}

export async function uploadActivityMedia(
  userId: string,
  file: File,
): Promise<ServiceResult<{ url: string; summary: string; isVideo: boolean }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');

  if (!isImage && !isVideo) {
    return {
      status: 'error',
      data: null,
      message: 'Please choose a photo or video file from your device gallery.',
    };
  }

  let uploadBlob: Blob = file;
  let mimeType = file.type;
  let fileName = '';
  let summary = '';

  if (isImage) {
    try {
      const compressed = await compressImageFile(file);
      uploadBlob = compressed.blob;
      mimeType = compressed.mimeType;
      fileName = compressed.fileName;
      summary = `Photo compressed ${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)}`;
    } catch (err) {
      return {
        status: 'error',
        data: null,
        message: err instanceof Error ? err.message : 'Photo compression failed.',
      };
    }
  } else {
    if (file.size > MAX_VIDEO_BYTES) {
      return {
        status: 'error',
        data: null,
        message: `Video is ${formatBytes(file.size)}, which exceeds the 15 MB limit. Choose a shorter/compressed clip.`,
      };
    }
    const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'mp4';
    fileName = `video_${Date.now()}.${ext}`;
    summary = `Video ready (${formatBytes(file.size)} / 15 MB max)`;
  }

  const path = `activities/${userId}/${fileName}`;
  const { error: uploadError } = await supabase.storage
    .from('media')
    .upload(path, uploadBlob, { contentType: mimeType, upsert: false });

  if (uploadError) {
    return {
      status: 'error',
      data: null,
      message: uploadError.message.toLowerCase().includes('bucket')
        ? 'Storage bucket "media" is not created yet in Supabase Storage.'
        : `Upload failed: ${uploadError.message}`,
    };
  }

  const { data } = supabase.storage.from('media').getPublicUrl(path);
  return {
    status: 'success',
    data: { url: data.publicUrl, summary, isVideo },
  };
}

export async function claimGiftCode(
  rawCode: string,
): Promise<ServiceResult<GiftCodeClaimResult>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const pCode = rawCode.trim().toUpperCase();
  if (!pCode) {
    return {
      status: 'error',
      data: null,
      message: 'Please enter a gift code.',
    };
  }

  const { data, error: rpcError } = await supabase.rpc('claim_gift_code', {
    p_code: pCode,
  });

  if (rpcError) {
    return {
      status: 'error',
      data: null,
      message: rpcError.message || 'Could not claim gift code.',
    };
  }

  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!row || typeof row !== 'object') {
    return {
      status: 'error',
      data: null,
      message: 'Gift code claimed, but server returned an unexpected response.',
    };
  }

  return {
    status: 'success',
    data: {
      code: typeof row.code === 'string' && row.code ? row.code : pCode,
      points_awarded: Number(row.points_awarded ?? 0) || 0,
      prev_balance: Number(row.prev_balance ?? 0) || 0,
      new_balance: Number(row.new_balance ?? 0) || 0,
      claimed_count: Number(row.claimed_count ?? 0) || 0,
      max_claims: Number(row.max_claims ?? 0) || 0,
      ledger_id: typeof row.ledger_id === 'string' ? row.ledger_id : null,
    },
  };
}

export async function registerReferralInvite(
  referralCode: string,
  deviceId?: string | null,
): Promise<ServiceResult<{ invite_id?: string | null; status?: string }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const cleaned = referralCode.trim().toUpperCase();
  if (!cleaned) {
    return { status: 'error', data: null, message: 'Referral code is empty.' };
  }

  const cleanDevice = typeof deviceId === 'string' && deviceId.trim() ? deviceId.trim() : null;

  try {
    let { data, error: rpcError } = await supabase.rpc('register_referral_invite', {
      p_referral_code: cleaned,
      p_device_id: cleanDevice,
    });

    if (
      rpcError &&
      /p_device_id|could not find the function|function .* does not exist/i.test(
        rpcError.message ?? '',
      )
    ) {
      const legacy = await supabase.rpc('register_referral_invite', {
        p_referral_code: cleaned,
      });
      data = legacy.data;
      rpcError = legacy.error;
    }

    if (rpcError) {
      return {
        status: 'error',
        data: null,
        message: formatDbError(rpcError, 'Could not apply referral code.'),
      };
    }

    return {
      status: 'success',
      data: (data ?? { status: 'Under Review' }) as { invite_id?: string | null; status?: string },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not apply referral code.',
    };
  }
}

export async function fetchMyReferralInvites(
  userId: string,
): Promise<ServiceResult<ReferralInvite[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const { data, error: dbError } = await supabase
    .from('referral_invites')
    .select(
      'id, referrer_id, invited_user_id, referral_code, status, bonus_points_awarded, review_note, created_at, reviewed_at',
    )
    .eq('referrer_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (dbError) {
    if (dbError.code === '42703' || dbError.code === 'PGRST204') {
      const retry = await supabase
        .from('referral_invites')
        .select('id, referrer_id, invited_user_id, referral_code, status, bonus_points_awarded, created_at')
        .eq('referrer_id', userId)
        .order('created_at', { ascending: false })
        .limit(50);
      if (!retry.error) {
        return { status: 'success', data: (retry.data ?? []) as ReferralInvite[] };
      }
    }
    if (
      dbError.code === 'PGRST205' ||
      dbError.code === '42P01' ||
      dbError.code === '42501'
    ) {
      return { status: 'success', data: [] };
    }
    return {
      status: 'error',
      data: [],
      message: formatDbError(dbError, 'Could not load referral invites.'),
    };
  }

  return {
    status: 'success',
    data: (data ?? []) as ReferralInvite[],
  };
}

export async function fetchWelcomeVoucherSettings(): Promise<
  ServiceResult<{
    id: number;
    is_enabled: boolean;
    title: string;
    subtitle: string;
    bonus_points: number;
    bonus_coins: number;
    updated_at?: string;
  } | null>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  try {
    const { data, error: dbError } = await supabase
      .from('welcome_voucher_settings')
      .select('id, is_enabled, title, subtitle, bonus_points, bonus_coins, updated_at')
      .eq('id', 1)
      .maybeSingle();

    if (dbError) {
      if (
        dbError.code === 'PGRST205' ||
        dbError.code === '42P01' ||
        dbError.code === '42501'
      ) {
        return { status: 'success', data: null };
      }
      return {
        status: 'error',
        data: null,
        message: formatDbError(dbError, 'Could not load welcome voucher.'),
      };
    }

    if (!data) return { status: 'success', data: null };
    const row = data as Record<string, unknown>;
    return {
      status: 'success',
      data: {
        id: Number(row.id ?? 1),
        is_enabled: Boolean(row.is_enabled),
        title: typeof row.title === 'string' && row.title.trim() ? row.title.trim() : 'Welcome Gift Voucher!',
        subtitle:
          typeof row.subtitle === 'string' && row.subtitle.trim()
            ? row.subtitle.trim()
            : 'Thank you for joining PINDUODUO PH! Claim your one-time starter bonus.',
        bonus_points: Math.max(0, Number(row.bonus_points ?? 0) || 0),
        bonus_coins: Math.max(0, Number(row.bonus_coins ?? 0) || 0),
        updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
      },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not load welcome voucher.',
    };
  }
}

export async function claimWelcomeVoucher(): Promise<
  ServiceResult<{
    points_awarded: number;
    coins_awarded: number;
    new_balance: number;
    new_coins_balance: number;
    already_claimed?: boolean;
  }>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  try {
    const { data, error: rpcError } = await supabase.rpc('claim_welcome_voucher');

    if (rpcError) {
      return {
        status: 'error',
        data: null,
        message: formatDbError(rpcError, 'Could not claim your welcome voucher.'),
      };
    }

    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
    const pointsAwarded = Number(row?.points_awarded ?? row?.bonus_points ?? 0) || 0;
    const coinsAwarded = Number(row?.coins_awarded ?? row?.bonus_coins ?? 0) || 0;
    const newBalance = Number(row?.new_balance ?? row?.new_points_balance ?? row?.available_points ?? 0);
    const newCoinsBalance = Number(row?.new_coins_balance ?? row?.coins_balance ?? 0);

    return {
      status: 'success',
      data: {
        points_awarded: pointsAwarded,
        coins_awarded: coinsAwarded,
        new_balance: Number.isFinite(newBalance) ? newBalance : 0,
        new_coins_balance: Number.isFinite(newCoinsBalance) ? newCoinsBalance : 0,
        already_claimed: Boolean(row?.already_claimed),
      },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not claim your welcome voucher.',
    };
  }
}

export async function syncProfileLastDeviceId(
  userId: string,
  deviceId: string,
): Promise<void> {
  const { supabase } = requireClient();
  if (!supabase || !userId || !deviceId.trim()) return;
  try {
    await supabase
      .from('profiles')
      .update({ last_device_id: deviceId.trim() })
      .eq('id', userId);
  } catch {
    // Non-blocking best-effort sync (e.g. if column or RLS policy not yet added)
  }
}

export async function fetchStoreMaintenanceSettings(): Promise<
  ServiceResult<StoreMaintenanceSettings | null>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  try {
    const { data, error: dbError } = await supabase
      .from('store_maintenance_settings')
      .select('id, is_paused, title, message, updated_at')
      .eq('id', 1)
      .maybeSingle();

    if (dbError) {
      if (
        dbError.code === 'PGRST205' ||
        dbError.code === '42P01' ||
        dbError.code === '42501'
      ) {
        return { status: 'success', data: null };
      }
      return {
        status: 'error',
        data: null,
        message: formatDbError(dbError, 'Could not load store maintenance status.'),
      };
    }

    if (!data) return { status: 'success', data: null };
    const row = data as Record<string, unknown>;
    return {
      status: 'success',
      data: {
        id: Number(row.id ?? 1),
        is_paused: Boolean(row.is_paused),
        title:
          typeof row.title === 'string' && row.title.trim()
            ? row.title.trim()
            : 'Store Temporarily Paused',
        message:
          typeof row.message === 'string' && row.message.trim()
            ? row.message.trim()
            : 'We are currently restocking and upgrading our rewards catalog. Please check back shortly!',
        updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
      },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not load store maintenance status.',
    };
  }
}

export async function fetchCoinsLedger(userId: string): Promise<ServiceResult<CoinsLedgerRow[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  try {
    const { data, error: dbError } = await supabase
      .from('coins_ledger')
      .select('id, user_id, amount, prev_balance, new_balance, reason, type, ref_id, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (dbError) {
      if (dbError.code === '42703' || /column/i.test(dbError.message ?? '')) {
        const retry = await supabase
          .from('coins_ledger')
          .select('id, user_id, amount, prev_balance, new_balance, reason, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(100);
        if (!retry.error) {
          return {
            status: 'success',
            data: ((retry.data ?? []) as Record<string, unknown>[]).map((r) => ({
              id: String(r.id),
              user_id: String(r.user_id),
              amount: Number(r.amount ?? 0) || 0,
              prev_balance: Number(r.prev_balance ?? 0) || 0,
              new_balance: Number(r.new_balance ?? 0) || 0,
              reason: typeof r.reason === 'string' ? r.reason : 'Coins transaction',
              created_at: String(r.created_at),
            })),
          };
        }
      }
      if (
        dbError.code === 'PGRST205' ||
        dbError.code === '42P01' ||
        dbError.code === '42501'
      ) {
        return { status: 'success', data: [] };
      }
      return {
        status: 'error',
        data: [],
        message: formatDbError(dbError, 'Could not load coins history.'),
      };
    }

    const rows: CoinsLedgerRow[] = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      user_id: String(r.user_id),
      amount: Number(r.amount ?? 0) || 0,
      prev_balance: Number(r.prev_balance ?? 0) || 0,
      new_balance: Number(r.new_balance ?? 0) || 0,
      reason: typeof r.reason === 'string' ? r.reason : 'Coins transaction',
      type: typeof r.type === 'string' ? r.type : null,
      ref_id: typeof r.ref_id === 'string' ? r.ref_id : null,
      created_at: String(r.created_at),
    }));
    return { status: 'success', data: rows };
  } catch (err) {
    return {
      status: 'error',
      data: [],
      message: err instanceof Error ? err.message : 'Could not load coins history.',
    };
  }
}

export async function fetchTicketLedger(userId: string): Promise<ServiceResult<TicketLedgerRow[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  try {
    const { data, error: dbError } = await supabase
      .from('ticket_ledger')
      .select('id, user_id, amount, prev_balance, new_balance, reason, type, ref_id, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (dbError) {
      if (
        dbError.code === '42703' ||
        dbError.code === 'PGRST204' ||
        /column/i.test(dbError.message ?? '')
      ) {
        const retry = await supabase
          .from('ticket_ledger')
          .select('id, user_id, amount, prev_balance, new_balance, reason, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(100);
        if (!retry.error) {
          return {
            status: 'success',
            data: ((retry.data ?? []) as Record<string, unknown>[]).map((r) => ({
              id: String(r.id),
              user_id: String(r.user_id),
              amount: Number(r.amount ?? 0) || 0,
              prev_balance: Number(r.prev_balance ?? 0) || 0,
              new_balance: Number(r.new_balance ?? 0) || 0,
              reason: typeof r.reason === 'string' ? r.reason : 'Ticket transaction',
              created_at: String(r.created_at),
            })),
          };
        }
      }
      if (
        dbError.code === 'PGRST205' ||
        dbError.code === '42P01' ||
        dbError.code === '42501'
      ) {
        return { status: 'success', data: [] };
      }
      return {
        status: 'error',
        data: [],
        message: formatDbError(dbError, 'Could not load ticket history.'),
      };
    }

    const rows: TicketLedgerRow[] = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      user_id: String(r.user_id),
      amount: Number(r.amount ?? 0) || 0,
      prev_balance: Number(r.prev_balance ?? 0) || 0,
      new_balance: Number(r.new_balance ?? 0) || 0,
      reason: typeof r.reason === 'string' ? r.reason : 'Ticket transaction',
      type: typeof r.type === 'string' ? r.type : null,
      ref_id: typeof r.ref_id === 'string' ? r.ref_id : null,
      created_at: String(r.created_at),
    }));
    return { status: 'success', data: rows };
  } catch (err) {
    return {
      status: 'error',
      data: [],
      message: err instanceof Error ? err.message : 'Could not load ticket history.',
    };
  }
}

export async function uploadReviewMedia(
  userId: string,
  file: File,
): Promise<
  ServiceResult<{ url: string; mediaType: ProductReviewMediaType; summary: string }>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');

  if (!isImage && !isVideo) {
    return {
      status: 'error',
      data: null,
      message: 'Please select a photo (JPG/PNG/WebP) or short video (MP4/WebM/MOV).',
    };
  }

  let uploadBlob: Blob = file;
  let mimeType = file.type;
  let fileName = '';
  let summary = '';

  if (isImage) {
    try {
      const compressed = await compressImageFile(file, {
        maxDimension: PRODUCT_MAX_DIMENSION,
      });
      uploadBlob = compressed.blob;
      mimeType = compressed.mimeType;
      fileName = compressed.fileName;
      summary = `Photo compressed ${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)} (${compressed.formatLabel})`;
    } catch (err) {
      return {
        status: 'error',
        data: null,
        message: err instanceof Error ? err.message : 'Photo compression failed.',
      };
    }
  } else {
    if (file.size > MAX_VIDEO_BYTES) {
      return {
        status: 'error',
        data: null,
        message: `Video is ${formatBytes(file.size)}, which exceeds the 15 MB limit.`,
      };
    }
    const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'mp4';
    fileName = `review_video_${Date.now()}.${ext}`;
    summary = `Video ready (${formatBytes(file.size)} / 15 MB max)`;
  }

  const path = `reviews/${userId}/${fileName}`;
  const { error: uploadError } = await supabase.storage
    .from('media')
    .upload(path, uploadBlob, { contentType: mimeType, upsert: false });

  if (uploadError) {
    return {
      status: 'error',
      data: null,
      message: uploadError.message.toLowerCase().includes('bucket')
        ? 'Storage bucket "media" is not created yet in Supabase Storage.'
        : `Upload failed: ${uploadError.message}`,
    };
  }

  const { data } = supabase.storage.from('media').getPublicUrl(path);
  return {
    status: 'success',
    data: {
      url: data.publicUrl,
      mediaType: isVideo ? 'video' : 'photo',
      summary,
    },
  };
}

export async function confirmOrderReceivedAndReview(params: {
  orderId: string;
  rating?: number | null;
  comment?: string | null;
  mediaUrl?: string | null;
  mediaType?: ProductReviewMediaType | null;
}): Promise<ServiceResult<{ order_id?: string; review_id?: string | null }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const safeRating =
    typeof params.rating === 'number' && params.rating >= 1 && params.rating <= 5
      ? Math.round(params.rating)
      : null;
  const cleanComment = params.comment?.trim() ? params.comment.trim().slice(0, 600) : null;
  const rawMedia = params.mediaUrl?.trim() ?? '';
  const safeMediaUrl = rawMedia ? sanitizeExternalUrl(rawMedia) : null;
  if (rawMedia && !safeMediaUrl) {
    return {
      status: 'error',
      data: null,
      message: 'Review media URL must start with http:// or https://.',
    };
  }

  try {
    const { data, error: rpcError } = await supabase.rpc('confirm_order_received_and_review', {
      p_order_id: params.orderId,
      p_rating: safeRating,
      p_comment: cleanComment,
      p_media_url: safeMediaUrl,
      p_media_type: safeMediaUrl ? (params.mediaType ?? 'photo') : null,
    });

    if (rpcError) {
      return {
        status: 'error',
        data: null,
        message: formatDbError(rpcError, 'Could not confirm order receipt.'),
      };
    }

    return {
      status: 'success',
      data: (data ?? { order_id: params.orderId }) as { order_id?: string; review_id?: string | null },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not confirm order receipt.',
    };
  }
}

function normalizeReviewRow(
  r: Record<string, unknown>,
  options?: { fallbackReviewerName?: string; forceApproved?: boolean },
): ProductReview {
  const safeSingleUrl = sanitizeExternalUrl(typeof r.media_url === 'string' ? r.media_url : null);
  const rawUrls = Array.isArray(r.media_urls)
    ? r.media_urls
        .filter((u): u is string => typeof u === 'string')
        .map((u) => sanitizeExternalUrl(u))
        .filter((u): u is string => Boolean(u))
    : [];
  const mediaUrls = rawUrls.length > 0 ? rawUrls : safeSingleUrl ? [safeSingleUrl] : [];
  const rawStatus = typeof r.status === 'string' ? r.status : 'Pending';
  const normalizedStatus: ProductReview['status'] = options?.forceApproved
    ? 'Approved'
    : rawStatus === 'Approved' || rawStatus === 'Rejected'
      ? rawStatus
      : 'Pending';

  return {
    id: String(r.id),
    order_id: typeof r.order_id === 'string' ? r.order_id : null,
    product_id: String(r.product_id),
    user_id: String(r.user_id),
    rating: Math.max(1, Math.min(5, Number(r.rating ?? 5) || 5)),
    comment: typeof r.comment === 'string' ? r.comment : '',
    media_url: safeSingleUrl ?? mediaUrls[0] ?? null,
    media_urls: mediaUrls,
    media_type: r.media_type === 'video' || r.media_type === 'photo' ? r.media_type : null,
    store_type: typeof r.store_type === 'string' ? r.store_type : null,
    status: normalizedStatus,
    reviewer_name:
      typeof r.reviewer_name === 'string' && r.reviewer_name.trim()
        ? r.reviewer_name.trim()
        : (options?.fallbackReviewerName ?? 'Verified Buyer'),
    created_at: String(r.created_at),
    reviewed_at: typeof r.reviewed_at === 'string' ? r.reviewed_at : null,
  };
}

export async function submitVerifiedOrderReview(params: {
  orderId: string;
  productId: string | null;
  storeType: 'rewards' | 'promo' | 'pilikart';
  rating: number;
  comment: string;
  mediaUrls: string[];
  mediaType: ProductReviewMediaType | null;
}): Promise<ServiceResult<{ review_id?: string | null }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const safeRating = Math.max(1, Math.min(5, Math.round(params.rating || 5)));
  const cleanComment = params.comment.trim().slice(0, 600);
  const safeMediaUrls = params.mediaUrls
    .map((u) => sanitizeExternalUrl(u.trim()))
    .filter((u): u is string => Boolean(u));
  const safeMediaType =
    safeMediaUrls.length > 0 ? (params.mediaType === 'video' ? 'video' : 'photo') : null;

  const { data, error: rpcError } = await supabase.rpc('submit_verified_order_review', {
    p_comment: cleanComment,
    p_media_type: safeMediaType,
    p_media_urls: safeMediaUrls,
    p_order_id: params.orderId,
    p_product_id: params.productId,
    p_rating: safeRating,
    p_store_type: params.storeType,
  });

  if (rpcError) {
    const isMissingRpc =
      rpcError.code === 'PGRST202' ||
      rpcError.code === '42883' ||
      /could not find the function|function .* does not exist/i.test(rpcError.message ?? '');

    if (isMissingRpc) {
      try {
        const { data: userData } = await supabase.auth.getUser();
        const userId = userData?.user?.id ?? null;
        if (!userId) {
          return {
            status: 'error',
            data: null,
            message: 'Please sign in again before submitting your review.',
          };
        }

        const primaryUrl = safeMediaUrls[0] ?? null;
        const fullRow: Record<string, unknown> = {
          order_id: params.orderId,
          product_id: params.productId,
          user_id: userId,
          rating: safeRating,
          comment: cleanComment,
          media_url: primaryUrl,
          media_urls: safeMediaUrls,
          media_type: safeMediaType,
          store_type: params.storeType,
          status: 'Pending',
        };
        const minimalRow: Record<string, unknown> = {
          order_id: params.orderId,
          product_id: params.productId,
          user_id: userId,
          rating: safeRating,
          comment: cleanComment,
          media_url: primaryUrl,
          media_type: safeMediaType,
          status: 'Pending',
        };

        // Check for existing review row for this order so edits update cleanly even without a unique index
        const existingRes = await supabase
          .from('product_reviews')
          .select('id')
          .eq('order_id', params.orderId)
          .eq('user_id', userId)
          .limit(1)
          .maybeSingle();

        const existingId =
          !existingRes.error && existingRes.data && typeof existingRes.data.id === 'string'
            ? existingRes.data.id
            : null;

        const saveAttempt = async (payload: Record<string, unknown>) => {
          if (existingId) {
            return supabase
              .from('product_reviews')
              .update(payload)
              .eq('id', existingId)
              .select('id')
              .maybeSingle();
          }
          return supabase
            .from('product_reviews')
            .insert(payload)
            .select('id')
            .maybeSingle();
        };

        let fallbackRes = await saveAttempt(fullRow);
        if (
          fallbackRes.error &&
          (fallbackRes.error.code === '42703' ||
            fallbackRes.error.code === 'PGRST204' ||
            /media_urls|store_type/i.test(fallbackRes.error.message ?? ''))
        ) {
          fallbackRes = await saveAttempt(minimalRow);
        }

        if (fallbackRes.error) {
          return {
            status: 'error',
            data: null,
            message: formatDbError(fallbackRes.error, 'Could not submit your review.'),
          };
        }

        const savedId =
          fallbackRes.data && typeof fallbackRes.data.id === 'string'
            ? fallbackRes.data.id
            : existingId;
        return {
          status: 'success',
          data: { review_id: savedId },
        };
      } catch (err) {
        return {
          status: 'error',
          data: null,
          message: err instanceof Error ? err.message : 'Could not submit your review.',
        };
      }
    }

    return {
      status: 'error',
      data: null,
      message: formatDbError(rpcError, 'Could not submit your review.'),
    };
  }

  return {
    status: 'success',
    data: (data ?? {}) as { review_id?: string | null },
  };
}

export async function fetchMySubmittedReviews(
  userId: string,
): Promise<ServiceResult<ProductReview[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  try {
    const { data, error: dbError } = await supabase
      .from('product_reviews')
      .select(
        'id, order_id, product_id, user_id, rating, comment, media_url, media_urls, media_type, store_type, status, reviewer_name, created_at, reviewed_at',
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (dbError) {
      if (
        dbError.code === '42703' ||
        /media_urls|store_type|reviewer_name/i.test(dbError.message ?? '')
      ) {
        const retry = await supabase
          .from('product_reviews')
          .select(
            'id, order_id, product_id, user_id, rating, comment, media_url, media_type, status, created_at, reviewed_at',
          )
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(100);
        if (!retry.error) {
          return {
            status: 'success',
            data: ((retry.data ?? []) as Record<string, unknown>[]).map((r) =>
              normalizeReviewRow(r),
            ),
          };
        }
      }
      if (
        dbError.code === 'PGRST205' ||
        dbError.code === '42P01' ||
        dbError.code === '42501'
      ) {
        return { status: 'success', data: [] };
      }
      return {
        status: 'error',
        data: [],
        message: formatDbError(dbError, 'Could not load your submitted reviews.'),
      };
    }

    return {
      status: 'success',
      data: ((data ?? []) as Record<string, unknown>[]).map((r) => normalizeReviewRow(r)),
    };
  } catch (err) {
    return {
      status: 'error',
      data: [],
      message: err instanceof Error ? err.message : 'Could not load your submitted reviews.',
    };
  }
}

export async function fetchApprovedProductReviews(
  productId: string,
): Promise<ServiceResult<ProductReview[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  try {
    const { data, error: dbError } = await supabase
      .from('product_reviews')
      .select(
        'id, order_id, product_id, user_id, rating, comment, media_url, media_urls, media_type, store_type, status, reviewer_name, created_at, reviewed_at',
      )
      .eq('product_id', productId)
      .eq('status', 'Approved')
      .order('created_at', { ascending: false })
      .limit(50);

    if (dbError) {
      if (
        dbError.code === '42703' ||
        /media_urls|store_type|reviewer_name/i.test(dbError.message ?? '')
      ) {
        const retry = await supabase
          .from('product_reviews')
          .select(
            'id, order_id, product_id, user_id, rating, comment, media_url, media_type, status, created_at, reviewed_at',
          )
          .eq('product_id', productId)
          .eq('status', 'Approved')
          .order('created_at', { ascending: false })
          .limit(50);
        if (!retry.error) {
          return {
            status: 'success',
            data: ((retry.data ?? []) as Record<string, unknown>[]).map((r) =>
              normalizeReviewRow(r, { forceApproved: true }),
            ),
          };
        }
      }
      if (
        dbError.code === 'PGRST205' ||
        dbError.code === '42P01' ||
        dbError.code === '42501'
      ) {
        return { status: 'success', data: [] };
      }
      return {
        status: 'error',
        data: [],
        message: formatDbError(dbError, 'Could not load product reviews.'),
      };
    }

    const rows: ProductReview[] = ((data ?? []) as Record<string, unknown>[]).map((r) =>
      normalizeReviewRow(r, { forceApproved: true }),
    );

    return { status: 'success', data: rows };
  } catch (err) {
    return {
      status: 'error',
      data: [],
      message: err instanceof Error ? err.message : 'Could not load product reviews.',
    };
  }
}

export async function listSharePointsRecipients(): Promise<ServiceResult<SharePointsRecipient[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  try {
    const { data, error: rpcError } = await supabase.rpc('list_share_points_recipients');
    if (rpcError) {
      return {
        status: 'error',
        data: [],
        message: formatDbError(rpcError, 'Could not load member recipients.'),
      };
    }

    const rawRows = Array.isArray(data) ? data : [];
    const recipients: SharePointsRecipient[] = rawRows
      .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object'))
      .map((row) => {
        const id =
          (typeof row.id === 'string' && row.id) ||
          (typeof row.user_id === 'string' && row.user_id) ||
          '';
        const first = typeof row.first_name === 'string' ? row.first_name.trim() : '';
        const last = typeof row.last_name === 'string' ? row.last_name.trim() : '';
        const combinedName = `${first} ${last}`.trim();
        const fullName =
          (typeof row.full_name === 'string' && row.full_name.trim()) ||
          combinedName ||
          (typeof row.display_name === 'string' && row.display_name.trim()) ||
          (typeof row.phone_number === 'string' && row.phone_number.trim()) ||
          'Member';
        const phone =
          (typeof row.phone_number === 'string' && row.phone_number.trim()) ||
          (typeof row.phone === 'string' && row.phone.trim()) ||
          '';
        const avatarUrl =
          typeof row.avatar_url === 'string' && row.avatar_url.trim()
            ? sanitizeExternalUrl(row.avatar_url)
            : null;
        const avatarPreset =
          typeof row.avatar_preset === 'string' && row.avatar_preset.trim()
            ? row.avatar_preset.trim()
            : null;
        return {
          id,
          full_name: fullName,
          phone_number: phone,
          avatar_url: avatarUrl,
          avatar_preset: avatarPreset,
        };
      })
      .filter((r) => Boolean(r.id));

    return { status: 'success', data: recipients };
  } catch (err) {
    return {
      status: 'error',
      data: [],
      message: err instanceof Error ? err.message : 'Could not load member recipients.',
    };
  }
}

export async function sharePointsToFriend(params: {
  recipientId: string;
  recipientName?: string;
  amount: number;
  message?: string;
}): Promise<ServiceResult<SharePointsResult>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const cleanAmount = Math.floor(Number(params.amount));
  const cleanMessage = params.message?.trim() || null;

  if (!params.recipientId) {
    return { status: 'error', data: null, message: 'Please choose a recipient first.' };
  }
  if (!Number.isFinite(cleanAmount) || cleanAmount < 1) {
    return { status: 'error', data: null, message: 'Enter at least 1 point to share.' };
  }

  try {
    const { data, error: rpcError } = await supabase.rpc('share_points_to_friend', {
      p_recipient_id: params.recipientId,
      p_amount: cleanAmount,
      p_message: cleanMessage,
    });

    if (rpcError) {
      return {
        status: 'error',
        data: null,
        message: formatDbError(rpcError, 'Could not share points right now.'),
      };
    }

    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
    const rawBalance =
      row?.sender_new_balance ??
      row?.new_balance ??
      row?.available_points ??
      row?.remaining_points ??
      null;
    const numericBalance =
      rawBalance !== null && rawBalance !== undefined && Number.isFinite(Number(rawBalance))
        ? Math.max(0, Number(rawBalance))
        : null;

    return {
      status: 'success',
      data: {
        sender_new_balance: numericBalance,
        recipient_id:
          (typeof row?.recipient_id === 'string' && row.recipient_id) || params.recipientId,
        recipient_name:
          (typeof row?.recipient_name === 'string' && row.recipient_name.trim()) ||
          params.recipientName ||
          'your friend',
        amount: cleanAmount,
        message: cleanMessage,
      },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not share points right now.',
    };
  }
}

