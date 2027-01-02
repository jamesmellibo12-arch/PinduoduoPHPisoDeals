import {
  compressImageFile,
  formatBytes,
  MAX_VIDEO_BYTES,
  PRODUCT_MAX_DIMENSION,
} from '../lib/imageCompression';
import { getSupabaseClient } from '../lib/supabase/client';
import {
  type AccountStatus,
  type Activity,
  type ActivitySubmission,
  type ActivityType,
  type AdminReferralInviteRow,
  type AppAudioSettings,
  type AudioPresetKey,
  type BannerSlot,
  type DailyVerse,
  type GiftCode,
  type MembershipRank,
  type OrderStatus,
  type OrderWithItems,
  type PointsLedgerRow,
  type PointsLedgerType,
  type PopupAnnouncement,
  type ProductCategory,
  type ProductReview,
  type ProductReviewStatus,
  DEFAULT_ESTIMATED_DELIVERY,
  MAX_ACTIVE_GIFT_CODES,
  MAX_PRODUCT_IMAGES,
  type ProductWithDetails,
  type QuizQuestion,
  type ServiceResult,
  type ShippingAddress,
  type StoreMaintenanceSettings,
  type SubmissionStatus,
  type TrackingCheckpoint,
  type UserProfile,
  type WalletCurrency,
  type WelcomeVoucherSettings,
} from '../types/domain';
import { sanitizeExternalUrl } from '../utils/urlSafety';

export interface AdminLogRow {
  id: string;
  admin_id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AdminSubmissionWithMeta extends ActivitySubmission {
  activity_title?: string;
  activity_reward?: number;
  member_name?: string;
  member_phone?: string | null;
}

export interface AdminOverviewStats {
  totalMembers: number;
  activeMembers: number;
  suspendedMembers: number;
  totalAvailablePoints: number;
  totalLifetimePoints: number;
  totalRedeemedPoints: number;
  totalProducts: number;
  lowStockProducts: number;
  outOfStockProducts: number;
  totalOrders: number;
  pendingOrders: number;
  pendingSubmissions: number;
  activeGiftCodes: number;
}

export interface AdminDashboardBundle {
  stats: AdminOverviewStats;
  profiles: UserProfile[];
  ranks: MembershipRank[];
  products: ProductWithDetails[];
  orders: OrderWithItems[];
  activities: Activity[];
  submissions: AdminSubmissionWithMeta[];
  banners: BannerSlot[];
  giftCodes: GiftCode[];
  auditLogs: AdminLogRow[];
  warnings: string[];
}

export const LOW_STOCK_THRESHOLD = 5;

function requireClient() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { supabase: null, error: 'Supabase is not configured.' };
  }
  return { supabase, error: null };
}

function formatDbError(error: { code?: string; message?: string }, fallback: string): string {
  if (error.code === '42501') {
    return 'Database permission denied. Confirm you are signed in as a verified Admin and that table GRANTs are applied.';
  }
  return error.message || fallback;
}

function isMissingProductMetaColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === 'PGRST204' || error.code === '42703') return true;
  const msg = (error.message ?? '').toLowerCase();
  return msg.includes('badge_label') || msg.includes('sold_display');
}

function isMissingProductRatingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message ?? '').toLowerCase();
  return msg.includes('star_rating') || msg.includes('rating_emoji');
}

function isMissingOrderEstimateColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message ?? '').toLowerCase();
  return msg.includes('estimated_delivery');
}

function isMissingOrderTrackingTimelineColumnError(
  error: { code?: string; message?: string } | null,
): boolean {
  if (!error) return false;
  const msg = (error.message ?? '').toLowerCase();
  return msg.includes('tracking_timeline');
}

function normalizeStarRating(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.round(value * 2) / 2;
  if (rounded < 1 || rounded > 5) return null;
  return rounded;
}

async function tryWriteAuditLog(params: {
  adminId: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
}): Promise<string | null> {
  const { supabase } = requireClient();
  if (!supabase) return null;

  const { error } = await supabase.from('admin_logs').insert({
    admin_id: params.adminId,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId,
    details: params.details,
  });

  if (error) {
    return error.code === '42501'
      ? 'Action saved, but audit log insert needs the optional admin_logs INSERT policy.'
      : null;
  }
  return null;
}

export function getEffectiveProductStock(product: ProductWithDetails): number {
  const activeVariants = (product.product_variants ?? []).filter((v) => !v.is_archived);
  if (activeVariants.length > 0) {
    return activeVariants.reduce((sum, v) => sum + v.stock, 0);
  }
  return product.stock;
}

export function getMemberRankName(lifetimePoints: number, ranks: MembershipRank[]): string {
  const matched = [...ranks]
    .sort((a, b) => b.min_points - a.min_points)
    .find((r) => lifetimePoints >= r.min_points);
  return matched?.name ?? 'Bronze';
}

export async function fetchAdminDashboardBundle(): Promise<ServiceResult<AdminDashboardBundle>> {
  const { supabase, error } = requireClient();
  if (!supabase) {
    return { status: 'not_configured', data: null, message: error };
  }

  const warnings: string[] = [];

  const [
    profilesRes,
    ranksRes,
    productsRes,
    ordersRes,
    activitiesRes,
    submissionsRes,
    bannersRes,
    giftCodesRes,
    logsRes,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select(
        'id, phone_number, first_name, last_name, role, status, available_points, coins_balance, ticket_balance, referral_code, lifetime_points, redeemed_points, avatar_url, avatar_preset, bio, favorite_verse, created_at, updated_at',
      )
      .order('created_at', { ascending: false }),
    supabase
      .from('membership_ranks')
      .select('id, name, min_points, max_points, badge_color, sort_order')
      .order('sort_order', { ascending: true }),
    supabase
      .from('products')
      .select(
        `
        id, name, slug, description, category, points_price, stock, is_available, is_archived, badge_label, sold_display, star_rating, rating_emoji, created_at, updated_at,
        product_images ( id, product_id, image_url, alt_text, is_primary, sort_order ),
        product_variants ( id, product_id, sku, label, size, color, points_price_override, stock, is_available, is_archived )
      `,
      )
      .order('created_at', { ascending: false }),
    supabase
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
      .order('created_at', { ascending: false }),
    supabase
      .from('activities')
      .select(
        'id, title, description, activity_type, reward_points, instructions, quiz_questions, is_active, is_archived, starts_at, ends_at, sample_media_url, sample_media_type, created_at',
      )
      .order('created_at', { ascending: false }),
    supabase
      .from('activity_submissions')
      .select(
        'id, activity_id, user_id, submission_text, media_url, quiz_answers, status, reward_paid, reward_points_awarded, ledger_id, review_note, submitted_at, reviewed_at',
      )
      .order('submitted_at', { ascending: false }),
    supabase
      .from('banners')
      .select('slot_number, title, subtitle, image_url, target_url, is_active, updated_at')
      .order('slot_number', { ascending: true }),
    supabase
      .from('gift_codes')
      .select(
        'id, code, points_reward, max_claims, claimed_count, is_active, expires_at, created_by, created_at, updated_at',
      )
      .order('created_at', { ascending: false }),
    supabase
      .from('admin_logs')
      .select('id, admin_id, action, entity_type, entity_id, details, created_at')
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  let resolvedProfiles = (profilesRes.data ?? []) as UserProfile[];
  if (
    profilesRes.error &&
    (profilesRes.error.code === 'PGRST204' ||
      profilesRes.error.code === '42703' ||
      /avatar_preset|favorite_verse|\bbio\b|coins_balance|ticket_balance|referral_code/i.test(
        profilesRes.error.message ?? '',
      ))
  ) {
    const fallbackProfiles = await supabase
      .from('profiles')
      .select(
        'id, phone_number, first_name, last_name, role, status, available_points, lifetime_points, redeemed_points, avatar_url, created_at, updated_at',
      )
      .order('created_at', { ascending: false });
    if (!fallbackProfiles.error) {
      resolvedProfiles = (fallbackProfiles.data ?? []).map((p) => ({
        ...(p as UserProfile),
        coins_balance: 0,
        ticket_balance: 0,
        referral_code: null,
      }));
    }
  } else if (profilesRes.error) {
    warnings.push(`Profiles: ${formatDbError(profilesRes.error, 'Load failed')}`);
  }
  if (ranksRes.error) warnings.push(`Ranks: ${formatDbError(ranksRes.error, 'Load failed')}`);
  let resolvedProducts = (productsRes.data ?? []) as ProductWithDetails[];
  if (productsRes.error && isMissingProductRatingColumnError(productsRes.error)) {
    const fallbackWithMeta = await supabase
      .from('products')
      .select(
        `
        id, name, slug, description, category, points_price, stock, is_available, is_archived, badge_label, sold_display, created_at, updated_at,
        product_images ( id, product_id, image_url, alt_text, is_primary, sort_order ),
        product_variants ( id, product_id, sku, label, size, color, points_price_override, stock, is_available, is_archived )
      `,
      )
      .order('created_at', { ascending: false });
    if (!fallbackWithMeta.error) {
      resolvedProducts = (fallbackWithMeta.data ?? []) as ProductWithDetails[];
      warnings.push(
        'Optional product columns "star_rating" and "rating_emoji" are not yet added in Supabase. Run the ALTER TABLE snippet in schema.sql to enable star ratings & emojis.',
      );
    } else if (isMissingProductMetaColumnError(fallbackWithMeta.error)) {
      const baseFallback = await supabase
        .from('products')
        .select(
          `
          id, name, slug, description, category, points_price, stock, is_available, is_archived, created_at, updated_at,
          product_images ( id, product_id, image_url, alt_text, is_primary, sort_order ),
          product_variants ( id, product_id, sku, label, size, color, points_price_override, stock, is_available, is_archived )
        `,
        )
        .order('created_at', { ascending: false });
      if (baseFallback.error) {
        warnings.push(`Products: ${formatDbError(baseFallback.error, 'Load failed')}`);
      } else {
        resolvedProducts = (baseFallback.data ?? []) as ProductWithDetails[];
        warnings.push(
          'Optional product columns "badge_label", "sold_display", "star_rating", and "rating_emoji" are not yet added in Supabase.',
        );
      }
    } else {
      warnings.push(`Products: ${formatDbError(fallbackWithMeta.error, 'Load failed')}`);
    }
  } else if (productsRes.error && isMissingProductMetaColumnError(productsRes.error)) {
    const fallbackRes = await supabase
      .from('products')
      .select(
        `
        id, name, slug, description, category, points_price, stock, is_available, is_archived, created_at, updated_at,
        product_images ( id, product_id, image_url, alt_text, is_primary, sort_order ),
        product_variants ( id, product_id, sku, label, size, color, points_price_override, stock, is_available, is_archived )
      `,
      )
      .order('created_at', { ascending: false });
    if (fallbackRes.error) {
      warnings.push(`Products: ${formatDbError(fallbackRes.error, 'Load failed')}`);
    } else {
      resolvedProducts = (fallbackRes.data ?? []) as ProductWithDetails[];
      warnings.push(
        'Optional product columns "badge_label" and "sold_display" are not yet added in Supabase. Run the 2-line ALTER TABLE snippet to enable merchandising badges & custom sold labels.',
      );
    }
  } else if (productsRes.error) {
    warnings.push(`Products: ${formatDbError(productsRes.error, 'Load failed')}`);
  }

  let resolvedOrders = (ordersRes.data ?? []) as OrderWithItems[];
  if (
    ordersRes.error &&
    (ordersRes.error.code === 'PGRST204' ||
      ordersRes.error.code === '42703' ||
      isMissingOrderEstimateColumnError(ordersRes.error) ||
      isMissingOrderTrackingTimelineColumnError(ordersRes.error))
  ) {
    const noTimelineOrdersRes = await supabase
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
      .order('created_at', { ascending: false });
    if (!noTimelineOrdersRes.error) {
      resolvedOrders = (noTimelineOrdersRes.data ?? []) as OrderWithItems[];
      warnings.push(
        'Optional order column "tracking_timeline" is not yet added in Supabase. Run the ALTER TABLE snippet in src/lib/supabase/schema.sql to enable custom tracking checkpoints.',
      );
    } else if (
      noTimelineOrdersRes.error.code === 'PGRST204' ||
      noTimelineOrdersRes.error.code === '42703' ||
      isMissingOrderEstimateColumnError(noTimelineOrdersRes.error)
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
        .order('created_at', { ascending: false });
      if (fallbackOrdersRes.error) {
        warnings.push(`Orders: ${formatDbError(fallbackOrdersRes.error, 'Load failed')}`);
      } else {
        resolvedOrders = (fallbackOrdersRes.data ?? []) as OrderWithItems[];
        warnings.push(
          'Optional order columns "estimated_delivery" and "tracking_timeline" are not yet added in Supabase. Run the ALTER TABLE snippets in schema.sql.',
        );
      }
    } else {
      warnings.push(`Orders: ${formatDbError(noTimelineOrdersRes.error, 'Load failed')}`);
    }
  } else if (ordersRes.error) {
    warnings.push(`Orders: ${formatDbError(ordersRes.error, 'Load failed')}`);
  }
  let resolvedActivities = (activitiesRes.data ?? []) as Activity[];
  if (
    activitiesRes.error &&
    (activitiesRes.error.code === 'PGRST204' ||
      activitiesRes.error.code === '42703' ||
      /sample_media_/i.test(activitiesRes.error.message ?? ''))
  ) {
    const fallbackActivitiesRes = await supabase
      .from('activities')
      .select(
        'id, title, description, activity_type, reward_points, instructions, quiz_questions, is_active, is_archived, starts_at, ends_at, created_at',
      )
      .order('created_at', { ascending: false });
    if (fallbackActivitiesRes.error) {
      warnings.push(`Activities: ${formatDbError(fallbackActivitiesRes.error, 'Load failed')}`);
    } else {
      resolvedActivities = (fallbackActivitiesRes.data ?? []) as Activity[];
      warnings.push(
        'Optional activity columns "sample_media_url" and "sample_media_type" are not yet added in Supabase.',
      );
    }
  } else if (activitiesRes.error) {
    warnings.push(`Activities: ${formatDbError(activitiesRes.error, 'Load failed')}`);
  }
  if (submissionsRes.error) warnings.push(`Submissions: ${formatDbError(submissionsRes.error, 'Load failed')}`);
  if (bannersRes.error) warnings.push(`Banners: ${formatDbError(bannersRes.error, 'Load failed')}`);
  let resolvedGiftCodes = (giftCodesRes.data ?? []) as GiftCode[];
  if (giftCodesRes.error) {
    if (giftCodesRes.error.code === 'PGRST205' || giftCodesRes.error.code === '42P01') {
      warnings.push(
        'Table public.gift_codes is not created yet. Run the Gift Codes SQL migration in src/lib/supabase/schema.sql.',
      );
    } else if (
      giftCodesRes.error.code === '42703' ||
      /expires_at/i.test(giftCodesRes.error.message ?? '')
    ) {
      const legacyGiftRes = await supabase
        .from('gift_codes')
        .select(
          'id, code, points_reward, max_claims, claimed_count, is_active, created_by, created_at, updated_at',
        )
        .order('created_at', { ascending: false });
      if (!legacyGiftRes.error) {
        resolvedGiftCodes = (legacyGiftRes.data ?? []) as GiftCode[];
      } else {
        warnings.push(`Gift Codes: ${formatDbError(legacyGiftRes.error, 'Load failed')}`);
      }
    } else {
      warnings.push(`Gift Codes: ${formatDbError(giftCodesRes.error, 'Load failed')}`);
    }
  }
  if (logsRes.error) warnings.push(`Audit Logs: ${formatDbError(logsRes.error, 'Load failed')}`);

  const profiles = resolvedProfiles;
  const ranks = (ranksRes.data ?? []) as MembershipRank[];
  const products = resolvedProducts;
  const orders = resolvedOrders;
  const activities = resolvedActivities;
  const rawSubs = (submissionsRes.data ?? []) as ActivitySubmission[];
  const banners = (bannersRes.data ?? []) as BannerSlot[];
  const giftCodes = resolvedGiftCodes;
  const auditLogs = (logsRes.data ?? []) as AdminLogRow[];

  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const activityMap = new Map(activities.map((a) => [a.id, a]));

  const submissions: AdminSubmissionWithMeta[] = rawSubs.map((sub) => {
    const member = profileMap.get(sub.user_id);
    const act = activityMap.get(sub.activity_id);
    return {
      ...sub,
      activity_title: act?.title ?? 'Activity',
      activity_reward: act?.reward_points ?? 0,
      member_name: member
        ? [member.first_name, member.last_name].filter(Boolean).join(' ').trim() || 'Member'
        : 'Unknown member',
      member_phone: member?.phone_number ?? null,
    };
  });

  const nonArchivedProducts = products.filter((p) => !p.is_archived);
  const memberOnly = profiles.filter((p) => p.role === 'member');

  const stats: AdminOverviewStats = {
    totalMembers: memberOnly.length,
    activeMembers: memberOnly.filter((p) => p.status === 'active').length,
    suspendedMembers: memberOnly.filter((p) => p.status === 'suspended').length,
    totalAvailablePoints: memberOnly.reduce((sum, p) => sum + p.available_points, 0),
    totalLifetimePoints: memberOnly.reduce((sum, p) => sum + p.lifetime_points, 0),
    totalRedeemedPoints: memberOnly.reduce((sum, p) => sum + p.redeemed_points, 0),
    totalProducts: nonArchivedProducts.length,
    lowStockProducts: nonArchivedProducts.filter((p) => {
      const stock = getEffectiveProductStock(p);
      return stock > 0 && stock <= LOW_STOCK_THRESHOLD;
    }).length,
    outOfStockProducts: nonArchivedProducts.filter((p) => getEffectiveProductStock(p) === 0).length,
    totalOrders: orders.length,
    pendingOrders: orders.filter((o) => o.status === 'Pending').length,
    pendingSubmissions: submissions.filter(
      (s) => s.status === 'Submitted' || s.status === 'Under Review',
    ).length,
    activeGiftCodes: giftCodes.filter((g) => g.is_active).length,
  };

  return {
    status: 'success',
    data: {
      stats,
      profiles,
      ranks,
      products,
      orders,
      activities,
      submissions,
      banners,
      giftCodes,
      auditLogs,
      warnings,
    },
  };
}

export async function fetchMemberDetailBundle(userId: string): Promise<
  ServiceResult<{
    addresses: ShippingAddress[];
    ledger: PointsLedgerRow[];
    orders: OrderWithItems[];
  }>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const [addrRes, ledgerRes, ordersRes] = await Promise.all([
    supabase
      .from('shipping_addresses')
      .select(
        'id, user_id, label, recipient_name, phone_number, region, province, city, barangay, street_address, postal_code, is_default, created_at, updated_at',
      )
      .eq('user_id', userId)
      .order('is_default', { ascending: false }),
    supabase
      .from('points_ledger')
      .select(
        'id, user_id, type, amount, prev_balance, new_balance, status, reason, ref_id, admin_id, created_at',
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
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
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  let resolvedOrders = (ordersRes.data ?? []) as OrderWithItems[];
  let ordersError = ordersRes.error;
  if (
    ordersError &&
    (ordersError.code === 'PGRST204' ||
      ordersError.code === '42703' ||
      isMissingOrderTrackingTimelineColumnError(ordersError))
  ) {
    const noTimelineOrdersRes = await supabase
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
      .order('created_at', { ascending: false })
      .limit(20);
    resolvedOrders = (noTimelineOrdersRes.data ?? []) as OrderWithItems[];
    ordersError = noTimelineOrdersRes.error;
  }
  if (
    ordersError &&
    (ordersError.code === 'PGRST204' ||
      ordersError.code === '42703' ||
      isMissingOrderEstimateColumnError(ordersError))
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
      .order('created_at', { ascending: false })
      .limit(20);
    resolvedOrders = (fallbackOrdersRes.data ?? []) as OrderWithItems[];
    ordersError = fallbackOrdersRes.error;
  }

  if (addrRes.error || ledgerRes.error || ordersError) {
    const first = addrRes.error ?? ledgerRes.error ?? ordersError;
    return {
      status: 'error',
      data: null,
      message: formatDbError(first ?? {}, 'Could not load member details.'),
    };
  }

  return {
    status: 'success',
    data: {
      addresses: (addrRes.data ?? []) as ShippingAddress[],
      ledger: (ledgerRes.data ?? []) as PointsLedgerRow[],
      orders: resolvedOrders,
    },
  };
}

export async function adminAdjustMemberPoints(params: {
  userId: string;
  amount: number;
  reason: string;
  type: PointsLedgerType;
  refId?: string;
  affectLifetime: boolean;
}): Promise<ServiceResult<{ new_balance: number; ledger_id: string }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { data, error: rpcError } = await supabase.rpc('admin_adjust_points', {
    p_user_id: params.userId,
    p_amount: params.amount,
    p_reason: params.reason.trim(),
    p_type: params.type,
    p_ref_id: params.refId?.trim() || null,
    p_affect_lifetime: params.affectLifetime,
  });

  if (rpcError) {
    return {
      status: 'error',
      data: null,
      message: formatDbError(rpcError, 'Points adjustment failed.'),
    };
  }

  return { status: 'success', data: data as { new_balance: number; ledger_id: string } };
}

export async function adminSetMemberStatus(params: {
  adminId: string;
  userId: string;
  status: AccountStatus;
  reason: string;
}): Promise<ServiceResult<{ warning: string | null }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { error: dbError } = await supabase
    .from('profiles')
    .update({ status: params.status })
    .eq('id', params.userId);

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message: formatDbError(dbError, 'Could not update member status.'),
    };
  }

  const warning = await tryWriteAuditLog({
    adminId: params.adminId,
    action: params.status === 'suspended' ? 'suspend_member' : 'reactivate_member',
    entityType: 'profiles',
    entityId: params.userId,
    details: { status: params.status, reason: params.reason },
  });

  return { status: 'success', data: { warning } };
}

export async function uploadCompressedMediaImage(
  folder: 'products' | 'banners',
  fileName: string,
  blob: Blob,
  mimeType: string,
): Promise<ServiceResult<string>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const path = `${folder}/${fileName}`;
  const { error: uploadError } = await supabase.storage
    .from('media')
    .upload(path, blob, { contentType: mimeType, upsert: false });

  if (uploadError) {
    return {
      status: 'error',
      data: null,
      message: uploadError.message.toLowerCase().includes('bucket')
        ? 'Create a public Supabase Storage bucket named "media" (or paste an HTTPS image URL directly).'
        : `Upload failed: ${uploadError.message}`,
    };
  }

  const { data } = supabase.storage.from('media').getPublicUrl(path);
  return { status: 'success', data: data.publicUrl };
}

export interface ProductVariantInput {
  id?: string;
  label: string;
  size: string;
  color: string;
  sku: string;
  points_price_override: string;
  stock: string;
  is_available: boolean;
}

export interface ProductImageInput {
  url: string;
  is_primary: boolean;
}

export interface SaveProductInput {
  adminId: string;
  id?: string;
  name: string;
  description: string;
  category: ProductCategory;
  points_price: number;
  stock: number;
  is_available: boolean;
  badge_label: string;
  sold_display: string;
  star_rating?: number | null;
  rating_emoji?: string | null;
  images: ProductImageInput[];
  variants: ProductVariantInput[];
}

export async function adminSaveProduct(
  input: SaveProductInput,
): Promise<ServiceResult<{ id: string; warning: string | null }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const normalizedRating = normalizeStarRating(input.star_rating);
  const normalizedEmoji = normalizedRating !== null ? input.rating_emoji?.trim() || null : null;

  const basePayload = {
    name: input.name.trim(),
    description: input.description.trim(),
    category: input.category,
    points_price: input.points_price,
    stock: input.stock,
    is_available: input.is_available,
  };

  const metaPayload = {
    ...basePayload,
    badge_label: input.badge_label.trim() || null,
    sold_display: input.sold_display.trim() || null,
  };

  const fullPayload = {
    ...metaPayload,
    star_rating: normalizedRating,
    rating_emoji: normalizedEmoji,
  };

  let schemaWarning: string | null = null;
  let productId = input.id;
  if (productId) {
    let { error: upErr } = await supabase
      .from('products')
      .update(fullPayload)
      .eq('id', productId);
    if (upErr && isMissingProductRatingColumnError(upErr)) {
      const retryMeta = await supabase.from('products').update(metaPayload).eq('id', productId);
      upErr = retryMeta.error;
      schemaWarning =
        'Product saved without star rating/emoji because public.products is missing star_rating or rating_emoji columns. Run the ALTER TABLE snippet in schema.sql.';
      if (upErr && isMissingProductMetaColumnError(upErr)) {
        const retryBase = await supabase.from('products').update(basePayload).eq('id', productId);
        upErr = retryBase.error;
        schemaWarning =
          'Product saved without badge/sold label/rating because public.products is missing optional columns. Run the ALTER TABLE snippet in schema.sql.';
      }
    } else if (upErr && isMissingProductMetaColumnError(upErr)) {
      const retry = await supabase.from('products').update(basePayload).eq('id', productId);
      upErr = retry.error;
      schemaWarning =
        'Product saved without badge/sold label because public.products is missing badge_label or sold_display columns. Run the 2-line SQL snippet in Supabase.';
    }
    if (upErr) {
      return { status: 'error', data: null, message: formatDbError(upErr, 'Failed to update product.') };
    }
  } else {
    const slug = `${input.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}-${Date.now().toString(36)}`;
    let { data, error: insErr } = await supabase
      .from('products')
      .insert({ ...fullPayload, slug, is_archived: false, created_by: input.adminId })
      .select('id')
      .single();
    if (insErr && isMissingProductRatingColumnError(insErr)) {
      const retryMeta = await supabase
        .from('products')
        .insert({ ...metaPayload, slug, is_archived: false, created_by: input.adminId })
        .select('id')
        .single();
      data = retryMeta.data;
      insErr = retryMeta.error;
      schemaWarning =
        'Product saved without star rating/emoji because public.products is missing star_rating or rating_emoji columns. Run the ALTER TABLE snippet in schema.sql.';
      if (insErr && isMissingProductMetaColumnError(insErr)) {
        const retryBase = await supabase
          .from('products')
          .insert({ ...basePayload, slug, is_archived: false, created_by: input.adminId })
          .select('id')
          .single();
        data = retryBase.data;
        insErr = retryBase.error;
        schemaWarning =
          'Product saved without badge/sold label/rating because public.products is missing optional columns. Run the ALTER TABLE snippet in schema.sql.';
      }
    } else if (insErr && isMissingProductMetaColumnError(insErr)) {
      const retry = await supabase
        .from('products')
        .insert({ ...basePayload, slug, is_archived: false, created_by: input.adminId })
        .select('id')
        .single();
      data = retry.data;
      insErr = retry.error;
      schemaWarning =
        'Product saved without badge/sold label because public.products is missing badge_label or sold_display columns. Run the 2-line SQL snippet in Supabase.';
    }
    if (insErr || !data) {
      return { status: 'error', data: null, message: formatDbError(insErr ?? {}, 'Failed to create product.') };
    }
    productId = (data as { id: string }).id;
  }

  // Sync up to 5 images cleanly with explicit cover (is_primary) and 1-based sort_order (1..5)
  const cleanImages = input.images
    .map((img) => ({ url: img.url.trim(), is_primary: Boolean(img.is_primary) }))
    .filter((img) => img.url.length > 0)
    .slice(0, MAX_PRODUCT_IMAGES);

  const primaryIndex = Math.max(
    0,
    cleanImages.findIndex((img) => img.is_primary),
  );

  const { error: delImgErr } = await supabase
    .from('product_images')
    .delete()
    .eq('product_id', productId);
  if (delImgErr) {
    return {
      status: 'error',
      data: null,
      message: formatDbError(delImgErr, 'Could not update product photos.'),
    };
  }

  if (cleanImages.length > 0) {
    const { error: insImgErr } = await supabase.from('product_images').insert(
      cleanImages.map((img, idx) => ({
        product_id: productId,
        image_url: img.url,
        alt_text: input.name.trim(),
        is_primary: idx === primaryIndex,
        sort_order: idx + 1,
      })),
    );
    if (insImgErr) {
      return {
        status: 'error',
        data: null,
        message: formatDbError(insImgErr, 'Could not save product photos.'),
      };
    }
  }

  // Sync variants
  const cleanVariants = input.variants.filter((v) => v.label.trim());
  const existingIds = cleanVariants.map((v) => v.id).filter(Boolean) as string[];
  if (input.id) {
    const { data: currentVars } = await supabase
      .from('product_variants')
      .select('id')
      .eq('product_id', productId);
    const toArchive = (currentVars ?? [])
      .map((r) => (r as { id: string }).id)
      .filter((id) => !existingIds.includes(id));
    if (toArchive.length > 0) {
      await supabase
        .from('product_variants')
        .update({ is_archived: true, is_available: false })
        .in('id', toArchive);
    }
  }

  for (const v of cleanVariants) {
    const overrideRaw = v.points_price_override.trim();
    const overrideVal = overrideRaw === '' ? null : Math.max(0, Math.round(Number(overrideRaw)));
    const payload = {
      product_id: productId,
      label: v.label.trim(),
      size: v.size.trim() || null,
      color: v.color.trim() || null,
      sku: v.sku.trim() || null,
      points_price_override: overrideVal,
      stock: Math.max(0, Math.round(Number(v.stock) || 0)),
      is_available: v.is_available,
      is_archived: false,
    };
    if (v.id) {
      await supabase.from('product_variants').update(payload).eq('id', v.id);
    } else {
      await supabase.from('product_variants').insert(payload);
    }
  }

  const auditWarning = await tryWriteAuditLog({
    adminId: input.adminId,
    action: input.id ? 'update_product' : 'create_product',
    entityType: 'products',
    entityId: productId,
    details: {
      name: input.name,
      category: input.category,
      points_price: input.points_price,
      badge_label: input.badge_label.trim() || null,
      sold_display: input.sold_display.trim() || null,
      star_rating: normalizedRating,
      rating_emoji: normalizedEmoji,
      image_count: cleanImages.length,
    },
  });

  const combinedWarning = [schemaWarning, auditWarning].filter(Boolean).join(' ') || null;
  return { status: 'success', data: { id: productId, warning: combinedWarning } };
}

export async function adminToggleProductArchive(params: {
  adminId: string;
  productId: string;
  archive: boolean;
}): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { error: dbError } = await supabase
    .from('products')
    .update({ is_archived: params.archive, is_available: !params.archive })
    .eq('id', params.productId);

  if (dbError) {
    return { status: 'error', data: null, message: formatDbError(dbError, 'Could not update product.') };
  }

  await tryWriteAuditLog({
    adminId: params.adminId,
    action: params.archive ? 'archive_product' : 'restore_product',
    entityType: 'products',
    entityId: params.productId,
    details: { is_archived: params.archive },
  });

  return { status: 'success', data: null };
}

async function ensureMarketplaceDeliveryAlert(params: {
  supabase: NonNullable<ReturnType<typeof getSupabaseClient>>;
  orderId: string;
  status: OrderStatus;
  courier: string | null;
  note: string | null;
}) {
  const isMissingCol = (err: { code?: string; message?: string } | null): boolean =>
    Boolean(
      err &&
        (err.code === '42703' ||
          err.code === 'PGRST204' ||
          /column .* does not exist/i.test(err.message ?? '')),
    );

  try {
    let { data: orderRow, error: orderReadErr } = await params.supabase
      .from('orders')
      .select('id, user_id, order_number, courier, admin_note, note, shipping_snapshot')
      .eq('id', params.orderId)
      .maybeSingle();

    if (orderReadErr && isMissingCol(orderReadErr)) {
      const retryWithAdminNote = await params.supabase
        .from('orders')
        .select('id, user_id, order_number, courier, admin_note, shipping_snapshot')
        .eq('id', params.orderId)
        .maybeSingle();
      orderRow = retryWithAdminNote.data as typeof orderRow;
      orderReadErr = retryWithAdminNote.error;
    }

    if (orderReadErr && isMissingCol(orderReadErr)) {
      const retryBase = await params.supabase
        .from('orders')
        .select('id, user_id, order_number, courier, shipping_snapshot')
        .eq('id', params.orderId)
        .maybeSingle();
      orderRow = retryBase.data as typeof orderRow;
      orderReadErr = retryBase.error;
    }

    if (orderReadErr) {
      console.warn('Could not read marketplace order for delivery_alert:', orderReadErr);
      return;
    }

    const userId = typeof orderRow?.user_id === 'string' ? orderRow.user_id : null;
    if (!userId) return;

    const cutoffIso = new Date(Date.now() - 15_000).toISOString();
    let hasRefIdColumn = true;
    let { data: recentAlerts, error: dedupErr } = await params.supabase
      .from('notifications')
      .select('id, body')
      .eq('user_id', userId)
      .eq('type', 'delivery_alert')
      .eq('ref_id', params.orderId)
      .eq('is_read', false)
      .gte('created_at', cutoffIso)
      .limit(5);

    if (dedupErr && isMissingCol(dedupErr)) {
      hasRefIdColumn = false;
      const fallbackDedup = await params.supabase
        .from('notifications')
        .select('id, body')
        .eq('user_id', userId)
        .eq('type', 'delivery_alert')
        .eq('is_read', false)
        .gte('created_at', cutoffIso)
        .limit(10);
      recentAlerts = fallbackDedup.data;
      dedupErr = fallbackDedup.error;
    }

    if (dedupErr) {
      console.warn('Could not check recent marketplace delivery_alert rows:', dedupErr);
    }

    const alreadySent = (recentAlerts ?? []).some((row) => {
      if (typeof row.body !== 'string') return false;
      try {
        const parsed = JSON.parse(row.body) as { status?: string; order_id?: string };
        if (parsed.status !== params.status) return false;
        if (!hasRefIdColumn && parsed.order_id && parsed.order_id !== params.orderId) return false;
        return true;
      } catch {
        return false;
      }
    });

    if (alreadySent) return;

    let productTitle =
      typeof orderRow?.order_number === 'string' && orderRow.order_number.trim()
        ? `Order ${orderRow.order_number.trim()}`
        : 'Marketplace Order';
    let productPhoto: string | null = null;

    const { data: itemRow, error: itemReadErr } = await params.supabase
      .from('order_items')
      .select('product_name_snapshot, image_url_snapshot')
      .eq('order_id', params.orderId)
      .limit(1)
      .maybeSingle();

    if (itemReadErr) {
      console.warn('Could not read order_items snapshot for delivery_alert:', itemReadErr);
    } else if (itemRow) {
      if (
        typeof itemRow.product_name_snapshot === 'string' &&
        itemRow.product_name_snapshot.trim()
      ) {
        productTitle = itemRow.product_name_snapshot.trim();
      }
      productPhoto = sanitizeExternalUrl(
        typeof itemRow.image_url_snapshot === 'string' ? itemRow.image_url_snapshot : null,
      );
    }

    const lowerStatus = String(params.status ?? '').trim().toLowerCase();
    const isAlarm =
      lowerStatus === 'on the way' ||
      lowerStatus === 'out for delivery' ||
      lowerStatus === 'delivered';
    const orderNumber =
      typeof orderRow?.order_number === 'string' && orderRow.order_number.trim()
        ? orderRow.order_number.trim()
        : params.orderId.slice(0, 8).toUpperCase();
    const courierLabel =
      params.courier ||
      (typeof orderRow?.courier === 'string' && orderRow.courier.trim()
        ? orderRow.courier.trim()
        : null) ||
      'J&T / Flash Express';
    const snapshot =
      orderRow?.shipping_snapshot &&
      typeof orderRow.shipping_snapshot === 'object' &&
      !Array.isArray(orderRow.shipping_snapshot)
        ? (orderRow.shipping_snapshot as Record<string, unknown>)
        : null;
    const rawAdminNote =
      orderRow && 'admin_note' in orderRow && typeof orderRow.admin_note === 'string'
        ? orderRow.admin_note.trim()
        : '';
    const rawNote =
      orderRow && 'note' in orderRow && typeof orderRow.note === 'string'
        ? orderRow.note.trim()
        : '';
    const sellerNote =
      params.note ||
      (typeof snapshot?.seller_note === 'string' && snapshot.seller_note.trim()
        ? snapshot.seller_note.trim()
        : null) ||
      rawAdminNote ||
      rawNote ||
      null;

    const title =
      params.status === 'Out for Delivery'
        ? `Out for Delivery: ${productTitle}`
        : params.status === 'Delivered'
          ? `Order Delivered: ${productTitle}`
          : `Order Update (${params.status}): ${orderNumber}`;

    const insertPayload: Record<string, unknown> = {
      user_id: userId,
      type: 'delivery_alert',
      title,
      body: JSON.stringify({
        order_id: params.orderId,
        status: params.status,
        is_alarm: isAlarm,
        product_title: productTitle,
        product_photo: productPhoto,
        courier: courierLabel,
        seller_note: sellerNote,
        source_table: 'orders',
      }),
      is_read: false,
    };
    if (hasRefIdColumn) {
      insertPayload.ref_id = params.orderId;
    }

    let { error: notifyInsertErr } = await params.supabase
      .from('notifications')
      .insert(insertPayload);

    if (notifyInsertErr && isMissingCol(notifyInsertErr) && 'ref_id' in insertPayload) {
      delete insertPayload.ref_id;
      const retryInsert = await params.supabase.from('notifications').insert(insertPayload);
      notifyInsertErr = retryInsert.error;
    }

    if (notifyInsertErr) {
      console.warn('Could not insert marketplace delivery_alert notification:', notifyInsertErr);
    }
  } catch (notifyErr) {
    console.warn('Could not insert marketplace delivery_alert notification:', notifyErr);
  }
}

export async function adminDeleteCancelledOrder(
  orderId: string,
  sourceTable: 'orders' | 'pilikart_orders',
): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { error: rpcError } = await supabase.rpc('admin_delete_cancelled_order', {
    p_order_id: orderId,
    p_source_table: sourceTable,
  });

  if (rpcError) {
    const isMissingRpc =
      rpcError.code === 'PGRST202' ||
      rpcError.code === '42883' ||
      /could not find the function|function .* does not exist/i.test(rpcError.message ?? '');

    if (isMissingRpc) {
      if (sourceTable === 'pilikart_orders') {
        const { data: deletedRows, error: pkDelErr } = await supabase
          .from('pilikart_orders')
          .delete()
          .eq('id', orderId)
          .eq('status', 'Cancelled')
          .select('id');

        if (pkDelErr) {
          return {
            status: 'error',
            data: null,
            message: formatDbError(pkDelErr, 'Could not delete cancelled Pilikart order.'),
          };
        }
        if (!deletedRows || deletedRows.length === 0) {
          return {
            status: 'error',
            data: null,
            message:
              'Cancelled order could not be deleted (not Cancelled or blocked by RLS policy).',
          };
        }
        return { status: 'success', data: null };
      }

      // Marketplace order fallback: confirm status is Cancelled before removing order_items then orders
      const { data: ordRow, error: checkErr } = await supabase
        .from('orders')
        .select('id, status')
        .eq('id', orderId)
        .maybeSingle();

      if (checkErr) {
        return {
          status: 'error',
          data: null,
          message: formatDbError(checkErr, 'Could not verify cancelled order before deleting.'),
        };
      }
      if (!ordRow || String(ordRow.status ?? '').toLowerCase() !== 'cancelled') {
        return {
          status: 'error',
          data: null,
          message: 'Only Cancelled orders can be deleted.',
        };
      }

      const { error: itemsDelErr } = await supabase
        .from('order_items')
        .delete()
        .eq('order_id', orderId);
      if (itemsDelErr) {
        console.warn('Could not delete order_items before cancelled order removal:', itemsDelErr);
      }

      const { data: deletedOrderRows, error: ordDelErr } = await supabase
        .from('orders')
        .delete()
        .eq('id', orderId)
        .eq('status', 'Cancelled')
        .select('id');

      if (ordDelErr) {
        return {
          status: 'error',
          data: null,
          message: formatDbError(ordDelErr, 'Could not delete cancelled order.'),
        };
      }
      if (!deletedOrderRows || deletedOrderRows.length === 0) {
        return {
          status: 'error',
          data: null,
          message:
            'Cancelled order could not be deleted (blocked by RLS policy or order not Cancelled).',
        };
      }
      return { status: 'success', data: null };
    }

    return {
      status: 'error',
      data: null,
      message: formatDbError(rpcError, 'Could not delete cancelled order.'),
    };
  }

  return { status: 'success', data: null };
}

export async function adminUpdateOrderStatus(params: {
  orderId: string;
  status: OrderStatus;
  courier?: string;
  trackingNumber?: string;
  estimatedDelivery?: string;
  trackingTimeline?: TrackingCheckpoint[];
  note?: string;
}): Promise<ServiceResult<{ order_number: string; status: OrderStatus; warning?: string | null }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const cleanNote = params.note?.trim() || '';
  const cleanCourier = params.courier?.trim() || null;
  const cleanTracking = params.trackingNumber?.trim() || null;
  const warnings: string[] = [];

  // Read existing shipping_snapshot & status_timeline so we merge seller_note safely
  let existingSnapshotRaw: unknown = null;
  let existingStatusTimelineRaw: unknown = null;
  const { data: initialRead, error: readError } = await supabase
    .from('orders')
    .select('shipping_snapshot, status_timeline')
    .eq('id', params.orderId)
    .maybeSingle();

  if (readError) {
    const isMissingReadCol =
      readError.code === '42703' ||
      readError.code === 'PGRST204' ||
      /column .* does not exist/i.test(readError.message ?? '');
    if (isMissingReadCol) {
      const retryRead = await supabase
        .from('orders')
        .select('shipping_snapshot')
        .eq('id', params.orderId)
        .maybeSingle();
      if (retryRead.error) {
        console.warn('Could not read shipping_snapshot before order update:', retryRead.error);
      } else if (retryRead.data && typeof retryRead.data === 'object') {
        existingSnapshotRaw = (retryRead.data as Record<string, unknown>).shipping_snapshot;
      }
    } else {
      console.warn('Could not read order before updating (proceeding with update):', readError);
    }
  } else if (initialRead && typeof initialRead === 'object') {
    const rec = initialRead as Record<string, unknown>;
    existingSnapshotRaw = rec.shipping_snapshot;
    existingStatusTimelineRaw = rec.status_timeline;
  }

  const existingSnapshot =
    existingSnapshotRaw &&
    typeof existingSnapshotRaw === 'object' &&
    !Array.isArray(existingSnapshotRaw)
      ? (existingSnapshotRaw as Record<string, unknown>)
      : null;

  const existingStatusTimeline = Array.isArray(existingStatusTimelineRaw)
    ? (existingStatusTimelineRaw as Array<Record<string, unknown>>)
    : [];

  const nextStatusTimeline = [
    ...existingStatusTimeline,
    {
      status: params.status,
      note: cleanNote || `Status updated to ${params.status}.`,
      timestamp: new Date().toISOString(),
    },
  ];

  const directPayload: Record<string, unknown> = {
    status: params.status,
    courier: cleanCourier,
    tracking_number: cleanTracking,
    updated_at: new Date().toISOString(),
    status_timeline: nextStatusTimeline,
  };

  if (cleanNote) {
    directPayload.admin_note = cleanNote;
    directPayload.shipping_snapshot = {
      ...(existingSnapshot ?? {}),
      seller_note: cleanNote,
    };
  }

  if (typeof params.estimatedDelivery === 'string') {
    directPayload.estimated_delivery =
      params.estimatedDelivery.trim() || DEFAULT_ESTIMATED_DELIVERY;
  }

  if (Array.isArray(params.trackingTimeline)) {
    const sanitizedTimeline: TrackingCheckpoint[] = params.trackingTimeline
      .filter((cp) => cp.status.trim().length > 0)
      .map((cp) => ({
        id: cp.id || `cp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        status: cp.status.trim(),
        location: cp.location?.trim() || '',
        note: cp.note?.trim() || '',
        timestamp: cp.timestamp || new Date().toISOString(),
      }));
    directPayload.tracking_timeline = sanitizedTimeline;
  }

  // Route all Admin order status updates through seller_force_update_order first so
  // RLS edge cases never silently drop updates. Fall back to direct .update(...) only
  // if the RPC is not yet deployed (PGRST202 / 42883).
  const isMissingForceRpc = (err: { code?: string | null; message?: string | null } | null) => {
    if (!err) return false;
    const code = (err.code ?? '').toUpperCase();
    const msg = err.message ?? '';
    return (
      code === 'PGRST202' ||
      code === '42883' ||
      /could not find the function.*seller_force_update_order/i.test(msg) ||
      /function .*seller_force_update_order.* does not exist/i.test(msg)
    );
  };

  const extractForceUpdatedRows = (payload: unknown): number | null => {
    const row = Array.isArray(payload) ? payload[0] : payload;
    if (typeof row === 'number' && Number.isFinite(row)) return row;
    if (row && typeof row === 'object') {
      const rec = row as Record<string, unknown>;
      if (typeof rec.updated_rows === 'number' && Number.isFinite(rec.updated_rows)) {
        return rec.updated_rows;
      }
      if (typeof rec.updated_rows === 'string' && /^\d+$/.test(rec.updated_rows.trim())) {
        return Number(rec.updated_rows.trim());
      }
    }
    return null;
  };

  const { data: forceData, error: forceError } = await supabase.rpc(
    'seller_force_update_order',
    {
      p_source_table: 'orders',
      p_order_id: params.orderId,
      p_status: params.status,
      p_courier: cleanCourier,
      p_tracking_number: cleanTracking,
      p_note: cleanNote || null,
    },
  );

  if (!forceError) {
    const forceRows = extractForceUpdatedRows(forceData);
    if (forceRows === 0) {
      return {
        status: 'error',
        data: null,
        message:
          'Order update failed (updated_rows = 0). No matching row was updated in public.orders.',
      };
    }

    const forceObj = (Array.isArray(forceData) ? forceData[0] : forceData) as
      | Record<string, unknown>
      | null;

    // Best-effort sync of optional UI fields (estimated_delivery, tracking_timeline,
    // status_timeline, shipping_snapshot.seller_note) without failing the committed update.
    const metaPayload: Record<string, unknown> = {
      status_timeline: nextStatusTimeline,
    };
    if (cleanNote) {
      metaPayload.admin_note = cleanNote;
      metaPayload.shipping_snapshot = {
        ...(existingSnapshot ?? {}),
        seller_note: cleanNote,
      };
    }
    if (typeof params.estimatedDelivery === 'string') {
      metaPayload.estimated_delivery =
        params.estimatedDelivery.trim() || DEFAULT_ESTIMATED_DELIVERY;
    }
    if (Array.isArray(params.trackingTimeline)) {
      metaPayload.tracking_timeline = params.trackingTimeline
        .filter((cp) => cp.status.trim().length > 0)
        .map((cp) => ({
          id: cp.id || `cp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          status: cp.status.trim(),
          location: cp.location?.trim() || '',
          note: cp.note?.trim() || '',
          timestamp: cp.timestamp || new Date().toISOString(),
        }));
    }
    if (Object.keys(metaPayload).length > 0) {
      const optionalMetaCols = [
        'estimated_delivery',
        'tracking_timeline',
        'admin_note',
        'status_timeline',
      ] as const;
      let metaToWrite: Record<string, unknown> = { ...metaPayload };
      let { error: metaErr } = await supabase
        .from('orders')
        .update(metaToWrite)
        .eq('id', params.orderId);

      for (let attempt = 0; attempt < optionalMetaCols.length && metaErr; attempt += 1) {
        const missing =
          metaErr.code === 'PGRST204' ||
          metaErr.code === '42703' ||
          isMissingOrderEstimateColumnError(metaErr) ||
          isMissingOrderTrackingTimelineColumnError(metaErr) ||
          /column .* does not exist/i.test(metaErr.message ?? '');
        if (!missing) break;

        const msg = metaErr.message ?? '';
        let dropped = false;
        if ('estimated_delivery' in metaToWrite && isMissingOrderEstimateColumnError(metaErr)) {
          delete metaToWrite.estimated_delivery;
          dropped = true;
        }
        if ('tracking_timeline' in metaToWrite && isMissingOrderTrackingTimelineColumnError(metaErr)) {
          delete metaToWrite.tracking_timeline;
          dropped = true;
        }
        if ('admin_note' in metaToWrite && /\badmin_note\b/i.test(msg)) {
          delete metaToWrite.admin_note;
          dropped = true;
        }
        if ('status_timeline' in metaToWrite && /\bstatus_timeline\b/i.test(msg)) {
          delete metaToWrite.status_timeline;
          dropped = true;
        }
        if (!dropped) {
          const nextCol = optionalMetaCols.find((col) => col in metaToWrite);
          if (!nextCol) break;
          delete metaToWrite[nextCol];
        }
        if (Object.keys(metaToWrite).length === 0) {
          metaErr = null;
          break;
        }
        const retryMeta = await supabase
          .from('orders')
          .update(metaToWrite)
          .eq('id', params.orderId);
        metaErr = retryMeta.error;
      }

      if (metaErr) {
        console.warn('Optional order metadata sync warning:', metaErr);
      }
    }

    await ensureMarketplaceDeliveryAlert({
      supabase,
      orderId: params.orderId,
      status: params.status,
      courier: cleanCourier,
      note: cleanNote || null,
    });

    return {
      status: 'success',
      data: {
        order_number:
          typeof forceObj?.order_number === 'string' && forceObj.order_number.trim()
            ? forceObj.order_number
            : '',
        status: params.status,
        warning: null,
      },
    };
  }

  const rpcFailureNote = !isMissingForceRpc(forceError)
    ? formatDbError(forceError, 'seller_force_update_order failed.')
    : null;

  // Fallback when seller_force_update_order is not deployed (PGRST202 / 42883) or errors:
  // attempt direct .update(...).eq('id', orderId).select('id, order_number, status') before failing.
  // If cancelling an order, save optional seller note/courier first and invoke the
  // refund-safe RPC so Points/Tickets refunds are guaranteed server-side.
  if (params.status === 'Cancelled') {
    if (cleanNote) {
      const { error: noteErr } = await supabase
        .from('orders')
        .update({
          admin_note: cleanNote,
          shipping_snapshot: {
            ...(existingSnapshot ?? {}),
            seller_note: cleanNote,
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', params.orderId);
      if (noteErr) {
        return {
          status: 'error',
          data: null,
          message: formatDbError(noteErr, 'Could not save cancellation note.'),
        };
      }
    }

    const { data: rpcCancelData, error: rpcCancelError } = await supabase.rpc(
      'admin_update_order_status',
      {
        p_order_id: params.orderId,
        p_new_status: params.status,
        p_courier: cleanCourier,
        p_tracking_number: cleanTracking,
        p_note: cleanNote || null,
      },
    );
    if (rpcCancelError) {
      return {
        status: 'error',
        data: null,
        message: formatDbError(rpcCancelError, 'Order cancellation failed.'),
      };
    }
    const cancelRes = rpcCancelData as { order_number: string; status: OrderStatus };
    await ensureMarketplaceDeliveryAlert({
      supabase,
      orderId: params.orderId,
      status: params.status,
      courier: cleanCourier,
      note: cleanNote || null,
    });
    return {
      status: 'success',
      data: {
        ...cancelRes,
        warning: null,
      },
    };
  }

  // Explicit direct update on public.orders so DB triggers read shipping_snapshot.seller_note
  // and admin_note atomically with the new status; never swallow RLS/DB errors.
  let { data: updatedRow, error: directError } = await supabase
    .from('orders')
    .update(directPayload)
    .eq('id', params.orderId)
    .select('id, order_number, status')
    .maybeSingle();

  // If optional columns (estimated_delivery, tracking_timeline, admin_note, status_timeline) are missing, strip individually and retry
  const optionalOrderCols = [
    'estimated_delivery',
    'tracking_timeline',
    'admin_note',
    'status_timeline',
  ] as const;
  let fallbackPayload: Record<string, unknown> = { ...directPayload };

  for (let attempt = 0; attempt < optionalOrderCols.length && directError; attempt += 1) {
    const isMissingCol =
      directError.code === 'PGRST204' ||
      directError.code === '42703' ||
      isMissingOrderEstimateColumnError(directError) ||
      isMissingOrderTrackingTimelineColumnError(directError) ||
      /column .* does not exist/i.test(directError.message ?? '');
    if (!isMissingCol) break;

    const msg = directError.message ?? '';
    let droppedAny = false;

    if (
      'estimated_delivery' in fallbackPayload &&
      isMissingOrderEstimateColumnError(directError)
    ) {
      delete fallbackPayload.estimated_delivery;
      warnings.push(
        'public.orders.estimated_delivery is not added in Supabase yet (run ALTER TABLE in schema.sql).',
      );
      droppedAny = true;
    }
    if (
      'tracking_timeline' in fallbackPayload &&
      isMissingOrderTrackingTimelineColumnError(directError)
    ) {
      delete fallbackPayload.tracking_timeline;
      warnings.push(
        'public.orders.tracking_timeline is not added in Supabase yet (run ALTER TABLE in src/lib/supabase/schema.sql).',
      );
      droppedAny = true;
    }
    if ('admin_note' in fallbackPayload && /\badmin_note\b/i.test(msg)) {
      delete fallbackPayload.admin_note;
      warnings.push('public.orders.admin_note is not added in Supabase yet.');
      droppedAny = true;
    }
    if ('status_timeline' in fallbackPayload && /\bstatus_timeline\b/i.test(msg)) {
      delete fallbackPayload.status_timeline;
      warnings.push('public.orders.status_timeline is not added in Supabase yet.');
      droppedAny = true;
    }

    // Generic 42703 without matching column name: drop next remaining optional column
    if (!droppedAny) {
      const nextCol = optionalOrderCols.find((col) => col in fallbackPayload);
      if (!nextCol) break;
      delete fallbackPayload[nextCol];
      warnings.push(`Optional column "${nextCol}" is not added in public.orders yet.`);
    }

    const retry = await supabase
      .from('orders')
      .update(fallbackPayload)
      .eq('id', params.orderId)
      .select('id, order_number, status')
      .maybeSingle();
    updatedRow = retry.data;
    directError = retry.error;
  }

  if (directError) {
    const directMsg = formatDbError(directError, 'Order update failed.');
    return {
      status: 'error',
      data: null,
      message: rpcFailureNote ? `${rpcFailureNote} Fallback error: ${directMsg}` : directMsg,
    };
  }

  if (!updatedRow) {
    // Zero rows updated usually indicates an RLS restriction or missing order row.
    const { data: rpcData, error: rpcError } = await supabase.rpc('admin_update_order_status', {
      p_order_id: params.orderId,
      p_new_status: params.status,
      p_courier: cleanCourier,
      p_tracking_number: cleanTracking,
      p_note: cleanNote || null,
    });
    if (rpcError) {
      return {
        status: 'error',
        data: null,
        message: formatDbError(
          rpcError,
          'Order update was blocked (0 rows updated — check admin RLS policy on public.orders).',
        ),
      };
    }
    const fallbackRpcData = rpcData as { order_number: string; status: OrderStatus };
    await ensureMarketplaceDeliveryAlert({
      supabase,
      orderId: params.orderId,
      status: params.status,
      courier: cleanCourier,
      note: cleanNote || null,
    });
    return {
      status: 'success',
      data: {
        ...fallbackRpcData,
        warning:
          warnings.length > 0 ? `Order status saved, with notice: ${warnings.join(' ')}` : null,
      },
    };
  }

  await ensureMarketplaceDeliveryAlert({
    supabase,
    orderId: params.orderId,
    status: updatedRow.status as OrderStatus,
    courier: cleanCourier,
    note: cleanNote || null,
  });

  return {
    status: 'success',
    data: {
      order_number: String(updatedRow.order_number ?? ''),
      status: updatedRow.status as OrderStatus,
      warning:
        warnings.length > 0 ? `Order status saved, with notice: ${warnings.join(' ')}` : null,
    },
  };
}

export async function adminCancelAndRefundOrder(
  orderId: string,
  reason: string,
): Promise<
  ServiceResult<{
    order_number: string;
    refunded_points: number;
    refunded_coins: number;
    currency: 'coins' | 'points';
  }>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  try {
    const { data, error: rpcError } = await supabase.rpc('cancel_order_with_refund', {
      p_order_id: orderId,
      p_reason: reason.trim() || 'Cancelled by Seller',
    });

    if (rpcError) {
      return { status: 'error', data: null, message: formatDbError(rpcError, 'Refund failed.') };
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
      },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Refund failed.',
    };
  }
}

export async function uploadActivitySampleMedia(
  adminId: string,
  file: File,
): Promise<ServiceResult<{ url: string; mediaType: 'image' | 'video'; summary: string }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');

  if (!isImage && !isVideo) {
    return {
      status: 'error',
      data: null,
      message: 'Please select a valid photo (JPG, PNG, WebP) or video (MP4, WebM, MOV).',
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
      summary = `Sample photo compressed ${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)} (${compressed.formatLabel}, ≤900px)`;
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
        message: `Video is ${formatBytes(file.size)}, which exceeds the 15 MB limit. Choose a shorter clip or paste an https:// video URL.`,
      };
    }
    const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'mp4';
    fileName = `sample_video_${Date.now()}.${ext}`;
    summary = `Sample video ready (${formatBytes(file.size)} / 15 MB max)`;
  }

  const path = `activities/samples/${adminId}/${fileName}`;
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
      mediaType: isVideo ? 'video' : 'image',
      summary,
    },
  };
}

export async function adminSaveActivity(params: {
  adminId: string;
  id?: string;
  title: string;
  description: string;
  activity_type: ActivityType;
  reward_points: number;
  instructions: string;
  quiz_questions: QuizQuestion[] | null;
  is_active: boolean;
  sample_media_url?: string | null;
  sample_media_type?: 'image' | 'video' | null;
}): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const cleanSampleUrl = params.sample_media_url
    ? sanitizeExternalUrl(params.sample_media_url)
    : null;
  const cleanSampleType: 'image' | 'video' | null =
    cleanSampleUrl && (params.sample_media_type === 'image' || params.sample_media_type === 'video')
      ? params.sample_media_type
      : null;

  const payload = {
    title: params.title.trim(),
    description: params.description.trim(),
    activity_type: params.activity_type,
    reward_points: params.reward_points,
    instructions: params.instructions.trim(),
    quiz_questions: params.activity_type === 'quiz' ? params.quiz_questions : null,
    is_active: params.is_active,
    sample_media_url: cleanSampleUrl,
    sample_media_type: cleanSampleType,
  };

  const query = params.id
    ? supabase.from('activities').update(payload).eq('id', params.id)
    : supabase.from('activities').insert({ ...payload, is_archived: false, created_by: params.adminId });

  const { error: dbError } = await query;
  if (dbError) {
    return { status: 'error', data: null, message: formatDbError(dbError, 'Could not save activity.') };
  }

  await tryWriteAuditLog({
    adminId: params.adminId,
    action: params.id ? 'update_activity' : 'create_activity',
    entityType: 'activities',
    entityId: params.id ?? null,
    details: {
      title: params.title,
      reward_points: params.reward_points,
      has_sample_media: Boolean(cleanSampleUrl),
    },
  });

  return { status: 'success', data: null };
}

export async function adminDeleteActivity(params: {
  adminId: string;
  activityId: string;
  title?: string;
}): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { error: dbError } = await supabase
    .from('activities')
    .delete()
    .eq('id', params.activityId);

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message: formatDbError(dbError, 'Could not delete activity.'),
    };
  }

  await tryWriteAuditLog({
    adminId: params.adminId,
    action: 'delete_activity',
    entityType: 'activities',
    entityId: params.activityId,
    details: { title: params.title ?? null },
  });

  return { status: 'success', data: null };
}

export async function adminReviewSubmission(params: {
  submissionId: string;
  decision: SubmissionStatus;
  reviewNote: string;
  customPoints?: number | null;
}): Promise<ServiceResult<{ status: string; reward_paid: boolean; reward_points_awarded?: number }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const normalizedCustomPoints =
    params.decision === 'Approved' && typeof params.customPoints === 'number' && params.customPoints > 0
      ? Math.round(params.customPoints)
      : null;

  const { data, error: rpcError } = await supabase.rpc('admin_review_activity_submission', {
    p_submission_id: params.submissionId,
    p_decision: params.decision,
    p_review_note: params.reviewNote.trim() || null,
    p_custom_points: normalizedCustomPoints,
  });

  if (rpcError) {
    return { status: 'error', data: null, message: formatDbError(rpcError, 'Review failed.') };
  }

  return {
    status: 'success',
    data: data as { status: string; reward_paid: boolean; reward_points_awarded?: number },
  };
}

export async function adminSaveBannerSlot(params: {
  adminId: string;
  slot_number: number;
  title: string;
  subtitle: string;
  image_url: string;
  target_url: string;
  is_active: boolean;
}): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const rawImage = params.image_url.trim();
  const safeImageUrl = rawImage ? sanitizeExternalUrl(rawImage) : null;
  if (rawImage && !safeImageUrl) {
    return { status: 'error', data: null, message: 'Banner image URL must start with https:// or http://.' };
  }

  const rawTarget = params.target_url.trim();
  const safeTargetUrl = rawTarget ? sanitizeExternalUrl(rawTarget) : null;
  if (rawTarget && !safeTargetUrl) {
    return { status: 'error', data: null, message: 'Target link URL must start with https:// or http://.' };
  }

  const { error: dbError } = await supabase
    .from('banners')
    .upsert({
      slot_number: params.slot_number,
      title: params.title.trim(),
      subtitle: params.subtitle.trim(),
      image_url: safeImageUrl,
      target_url: safeTargetUrl,
      is_active: params.is_active,
      updated_by: params.adminId,
    });

  if (dbError) {
    return { status: 'error', data: null, message: formatDbError(dbError, 'Could not save banner slot.') };
  }

  await tryWriteAuditLog({
    adminId: params.adminId,
    action: 'update_banner',
    entityType: 'banners',
    entityId: String(params.slot_number),
    details: { title: params.title, is_active: params.is_active },
  });

  return { status: 'success', data: null };
}

export async function adminSaveMembershipRanks(
  adminId: string,
  ranks: MembershipRank[],
): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  // Strict non-overlapping ascending validation
  const sorted = [...ranks].sort((a, b) => a.sort_order - b.sort_order);
  for (let i = 0; i < sorted.length; i += 1) {
    const r = sorted[i];
    if (r.min_points < 0) {
      return { status: 'error', data: null, message: `${r.name}: minimum points cannot be negative.` };
    }
    if (r.max_points !== null && r.max_points < r.min_points) {
      return { status: 'error', data: null, message: `${r.name}: max points must be >= min points.` };
    }
    if (i > 0) {
      const prev = sorted[i - 1];
      if (prev.max_points === null) {
        return {
          status: 'error',
          data: null,
          message: `Only the final rank can have an open-ended maximum (fix ${prev.name}).`,
        };
      }
      if (r.min_points <= prev.max_points) {
        return {
          status: 'error',
          data: null,
          message: `${r.name} overlaps with ${prev.name} (${r.min_points} must be > ${prev.max_points}).`,
        };
      }
    }
  }

  for (const r of sorted) {
    const { error: upErr } = await supabase
      .from('membership_ranks')
      .update({
        name: r.name.trim(),
        min_points: r.min_points,
        max_points: r.max_points,
        badge_color: r.badge_color,
      })
      .eq('id', r.id);
    if (upErr) {
      return { status: 'error', data: null, message: formatDbError(upErr, `Failed updating ${r.name}.`) };
    }
  }

  await tryWriteAuditLog({
    adminId,
    action: 'update_membership_ranks',
    entityType: 'membership_ranks',
    entityId: null,
    details: { tiers: sorted.map((s) => ({ name: s.name, min: s.min_points, max: s.max_points })) },
  });

  return { status: 'success', data: null };
}

export async function adminSendNotifications(params: {
  adminId: string;
  recipientIds: string[];
  title: string;
  body: string;
  type?: string;
  refId?: string | null;
}): Promise<ServiceResult<{ count: number }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const uniqueIds = Array.from(new Set(params.recipientIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { status: 'error', data: null, message: 'No matching recipients selected.' };
  }

  const trimmedTitle = params.title.trim();
  const trimmedBody = params.body.trim();
  if (!trimmedTitle || !trimmedBody) {
    return {
      status: 'error',
      data: null,
      message: 'Please enter both a notification title and message body.',
    };
  }

  const rows = uniqueIds.map((userId) => ({
    user_id: userId,
    title: trimmedTitle,
    body: trimmedBody,
    type: params.type?.trim() || 'announcement',
    ref_id: params.refId ?? null,
    is_read: false,
  }));

  try {
    const { error: dbError } = await supabase.from('notifications').insert(rows);
    if (dbError) {
      const errorParts = [
        dbError.code ? `[${dbError.code}]` : '',
        dbError.message || 'Could not send notifications.',
        dbError.details ? `Details: ${dbError.details}` : '',
        dbError.hint ? `Hint: ${dbError.hint}` : '',
      ].filter(Boolean);
      return {
        status: 'error',
        data: null,
        message: errorParts.join(' '),
      };
    }
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Unexpected error while sending notifications.',
    };
  }

  await tryWriteAuditLog({
    adminId: params.adminId,
    action: 'send_announcement',
    entityType: 'notifications',
    entityId: null,
    details: { recipient_count: uniqueIds.length, title: trimmedTitle },
  });

  return { status: 'success', data: { count: uniqueIds.length } };
}

export async function fetchDailyVerseAdmin(): Promise<ServiceResult<DailyVerse | null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { data, error: dbError } = await supabase
    .from('daily_verse')
    .select('id, verse_text, reference, reflection, updated_at')
    .eq('id', 1)
    .maybeSingle();

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message:
        dbError.code === 'PGRST205' || dbError.code === '42P01'
          ? 'Table public.daily_verse does not exist yet. Run the tiny daily_verse SQL snippet in Supabase.'
          : formatDbError(dbError, 'Could not load Daily Verse.'),
    };
  }

  return { status: 'success', data: (data ?? null) as DailyVerse | null };
}

export async function adminSaveDailyVerse(params: {
  adminId: string;
  verse_text: string;
  reference: string;
  reflection: string;
}): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { error: dbError } = await supabase.from('daily_verse').upsert({
    id: 1,
    verse_text: params.verse_text.trim(),
    reference: params.reference.trim(),
    reflection: params.reflection.trim(),
    updated_by: params.adminId,
    updated_at: new Date().toISOString(),
  });

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message: formatDbError(dbError, 'Could not save Daily Verse.'),
    };
  }

  await tryWriteAuditLog({
    adminId: params.adminId,
    action: 'update_daily_verse',
    entityType: 'daily_verse',
    entityId: '1',
    details: { reference: params.reference.trim(), has_text: Boolean(params.verse_text.trim()) },
  });

  return { status: 'success', data: null };
}

function normalizeGiftCodeInput(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function formatGiftCodeError(
  error: { code?: string; message?: string },
  fallback: string,
): string {
  if (error.code === '23505') {
    return 'That gift code already exists. Please choose a different code.';
  }
  if (error.code === 'PGRST205' || error.code === '42P01') {
    return 'Table public.gift_codes is not created yet. Run the Gift Codes SQL migration in Supabase SQL Editor.';
  }
  return formatDbError(error, fallback);
}

export async function adminCreateGiftCode(params: {
  adminId: string;
  code: string;
  points_reward: number;
  max_claims: number;
  is_active: boolean;
  expires_at?: string | null;
  currentActiveCount: number;
}): Promise<ServiceResult<GiftCode>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const code = normalizeGiftCodeInput(params.code);
  if (code.length < 3 || code.length > 32) {
    return {
      status: 'error',
      data: null,
      message: 'Gift code must be between 3 and 32 characters.',
    };
  }
  if (!/^[A-Z0-9_-]+$/.test(code)) {
    return {
      status: 'error',
      data: null,
      message: 'Use only letters, numbers, hyphens (-), or underscores (_).',
    };
  }
  if (!Number.isInteger(params.points_reward) || params.points_reward <= 0) {
    return {
      status: 'error',
      data: null,
      message: 'Points reward must be a whole number greater than 0.',
    };
  }
  if (!Number.isInteger(params.max_claims) || params.max_claims <= 0) {
    return {
      status: 'error',
      data: null,
      message: 'Max claims must be a whole number greater than 0.',
    };
  }
  if (params.is_active && params.currentActiveCount >= MAX_ACTIVE_GIFT_CODES) {
    return {
      status: 'error',
      data: null,
      message: `Maximum of ${MAX_ACTIVE_GIFT_CODES} active gift codes reached. Pause or delete an active code first.`,
    };
  }

  const basePayload = {
    code,
    points_reward: params.points_reward,
    max_claims: params.max_claims,
    claimed_count: 0,
    is_active: params.is_active,
    created_by: params.adminId,
  };

  let { data, error: dbError } = await supabase
    .from('gift_codes')
    .insert({ ...basePayload, expires_at: params.expires_at ?? null })
    .select(
      'id, code, points_reward, max_claims, claimed_count, is_active, expires_at, created_by, created_at, updated_at',
    )
    .single();

  if (dbError && (dbError.code === '42703' || /expires_at/i.test(dbError.message ?? ''))) {
    const retry = await supabase
      .from('gift_codes')
      .insert(basePayload)
      .select(
        'id, code, points_reward, max_claims, claimed_count, is_active, created_by, created_at, updated_at',
      )
      .single();
    data = retry.data ? { ...retry.data, expires_at: null } : null;
    dbError = retry.error;
  }

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message: formatGiftCodeError(dbError, 'Could not create gift code.'),
    };
  }

  const created = data as GiftCode;
  await tryWriteAuditLog({
    adminId: params.adminId,
    action: 'create_gift_code',
    entityType: 'gift_codes',
    entityId: created.id,
    details: {
      code: created.code,
      points_reward: created.points_reward,
      max_claims: created.max_claims,
      is_active: created.is_active,
      expires_at: created.expires_at ?? null,
    },
  });

  return { status: 'success', data: created };
}

export async function adminUpdateGiftCode(params: {
  adminId: string;
  id: string;
  code: string;
  points_reward: number;
  max_claims: number;
  claimed_count: number;
  is_active: boolean;
  was_active: boolean;
  expires_at?: string | null;
  currentActiveCount: number;
}): Promise<ServiceResult<GiftCode>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const code = normalizeGiftCodeInput(params.code);
  if (code.length < 3 || code.length > 32) {
    return {
      status: 'error',
      data: null,
      message: 'Gift code must be between 3 and 32 characters.',
    };
  }
  if (!/^[A-Z0-9_-]+$/.test(code)) {
    return {
      status: 'error',
      data: null,
      message: 'Use only letters, numbers, hyphens (-), or underscores (_).',
    };
  }
  if (!Number.isInteger(params.points_reward) || params.points_reward <= 0) {
    return {
      status: 'error',
      data: null,
      message: 'Points reward must be a whole number greater than 0.',
    };
  }
  if (!Number.isInteger(params.max_claims) || params.max_claims <= 0) {
    return {
      status: 'error',
      data: null,
      message: 'Max claims must be a whole number greater than 0.',
    };
  }
  if (params.max_claims < params.claimed_count) {
    return {
      status: 'error',
      data: null,
      message: `Max claims cannot be lower than the current ${params.claimed_count} claimed.`,
    };
  }
  if (params.is_active && !params.was_active && params.currentActiveCount >= MAX_ACTIVE_GIFT_CODES) {
    return {
      status: 'error',
      data: null,
      message: `Maximum of ${MAX_ACTIVE_GIFT_CODES} active gift codes reached. Pause or delete an active code first.`,
    };
  }

  const basePayload = {
    code,
    points_reward: params.points_reward,
    max_claims: params.max_claims,
    is_active: params.is_active,
    updated_at: new Date().toISOString(),
  };

  let { data, error: dbError } = await supabase
    .from('gift_codes')
    .update({ ...basePayload, expires_at: params.expires_at ?? null })
    .eq('id', params.id)
    .select(
      'id, code, points_reward, max_claims, claimed_count, is_active, expires_at, created_by, created_at, updated_at',
    )
    .single();

  if (dbError && (dbError.code === '42703' || /expires_at/i.test(dbError.message ?? ''))) {
    const retry = await supabase
      .from('gift_codes')
      .update(basePayload)
      .eq('id', params.id)
      .select(
        'id, code, points_reward, max_claims, claimed_count, is_active, created_by, created_at, updated_at',
      )
      .single();
    data = retry.data ? { ...retry.data, expires_at: null } : null;
    dbError = retry.error;
  }

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message: formatGiftCodeError(dbError, 'Could not update gift code.'),
    };
  }

  const updated = data as GiftCode;
  await tryWriteAuditLog({
    adminId: params.adminId,
    action: 'update_gift_code',
    entityType: 'gift_codes',
    entityId: updated.id,
    details: {
      code: updated.code,
      points_reward: updated.points_reward,
      max_claims: updated.max_claims,
      is_active: updated.is_active,
      expires_at: updated.expires_at ?? null,
    },
  });

  return { status: 'success', data: updated };
}

export async function adminToggleGiftCodeActive(params: {
  adminId: string;
  giftCode: GiftCode;
  nextActive: boolean;
  currentActiveCount: number;
}): Promise<ServiceResult<GiftCode>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  if (params.nextActive && !params.giftCode.is_active && params.currentActiveCount >= MAX_ACTIVE_GIFT_CODES) {
    return {
      status: 'error',
      data: null,
      message: `Maximum of ${MAX_ACTIVE_GIFT_CODES} active gift codes reached. Pause or delete an active code first.`,
    };
  }

  let { data, error: dbError } = await supabase
    .from('gift_codes')
    .update({
      is_active: params.nextActive,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.giftCode.id)
    .select(
      'id, code, points_reward, max_claims, claimed_count, is_active, expires_at, created_by, created_at, updated_at',
    )
    .single();

  if (dbError && (dbError.code === '42703' || /expires_at/i.test(dbError.message ?? ''))) {
    const retry = await supabase
      .from('gift_codes')
      .update({
        is_active: params.nextActive,
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.giftCode.id)
      .select(
        'id, code, points_reward, max_claims, claimed_count, is_active, created_by, created_at, updated_at',
      )
      .single();
    data = retry.data ? { ...retry.data, expires_at: null } : null;
    dbError = retry.error;
  }

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message: formatGiftCodeError(dbError, 'Could not update gift code status.'),
    };
  }

  const updated = data as GiftCode;
  await tryWriteAuditLog({
    adminId: params.adminId,
    action: params.nextActive ? 'activate_gift_code' : 'pause_gift_code',
    entityType: 'gift_codes',
    entityId: updated.id,
    details: { code: updated.code, is_active: updated.is_active },
  });

  return { status: 'success', data: updated };
}

export async function adminDeleteGiftCode(params: {
  adminId: string;
  id: string;
  code: string;
}): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { error: dbError } = await supabase.from('gift_codes').delete().eq('id', params.id);
  if (dbError) {
    return {
      status: 'error',
      data: null,
      message: formatGiftCodeError(dbError, 'Could not delete gift code.'),
    };
  }

  await tryWriteAuditLog({
    adminId: params.adminId,
    action: 'delete_gift_code',
    entityType: 'gift_codes',
    entityId: params.id,
    details: { code: params.code },
  });

  return { status: 'success', data: null };
}

export async function fetchPopupAnnouncementAdmin(): Promise<
  ServiceResult<PopupAnnouncement | null>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { data, error: dbError } = await supabase
    .from('popup_announcement')
    .select('id, is_enabled, badge_text, title, message, updated_at')
    .eq('id', 1)
    .maybeSingle();

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message:
        dbError.code === 'PGRST205' || dbError.code === '42P01'
          ? 'Table public.popup_announcement does not exist yet. Run the Pop-Up Announcement SQL migration in src/lib/supabase/schema.sql.'
          : formatDbError(dbError, 'Could not load pop-up announcement.'),
    };
  }

  return { status: 'success', data: (data ?? null) as PopupAnnouncement | null };
}

export async function adminSavePopupAnnouncement(params: {
  adminId: string;
  is_enabled: boolean;
  badge_text: string;
  title: string;
  message: string;
}): Promise<ServiceResult<PopupAnnouncement>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const nowIso = new Date().toISOString();
  const payload = {
    id: 1,
    is_enabled: params.is_enabled,
    badge_text: params.badge_text.trim(),
    title: params.title.trim(),
    message: params.message.trim(),
    updated_by: params.adminId,
    updated_at: nowIso,
  };

  const { data, error: dbError } = await supabase
    .from('popup_announcement')
    .upsert(payload)
    .select('id, is_enabled, badge_text, title, message, updated_at')
    .single();

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message:
        dbError.code === 'PGRST205' || dbError.code === '42P01'
          ? 'Table public.popup_announcement does not exist yet. Run the Pop-Up Announcement SQL migration in src/lib/supabase/schema.sql.'
          : formatDbError(dbError, 'Could not save pop-up announcement.'),
    };
  }

  await tryWriteAuditLog({
    adminId: params.adminId,
    action: 'update_popup_announcement',
    entityType: 'popup_announcement',
    entityId: '1',
    details: {
      is_enabled: payload.is_enabled,
      badge_text: payload.badge_text,
      title: payload.title,
      has_message: Boolean(payload.message),
    },
  });

  return { status: 'success', data: data as PopupAnnouncement };
}

export async function fetchAppAudioSettingsAdmin(): Promise<
  ServiceResult<AppAudioSettings | null>
> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const { data, error: dbError } = await supabase
    .from('app_audio_settings')
    .select('id, is_enabled, preset_key, custom_audio_url, volume, updated_at')
    .eq('id', 1)
    .maybeSingle();

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message:
        dbError.code === 'PGRST205' || dbError.code === '42P01'
          ? 'Table public.app_audio_settings does not exist yet. Run the Background Music SQL migration in src/lib/supabase/schema.sql.'
          : formatDbError(dbError, 'Could not load background music settings.'),
    };
  }

  return { status: 'success', data: (data ?? null) as AppAudioSettings | null };
}

export async function adminSaveAppAudioSettings(params: {
  adminId: string;
  is_enabled: boolean;
  preset_key: AudioPresetKey;
  custom_audio_url: string | null;
  volume: number;
}): Promise<ServiceResult<AppAudioSettings>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const safeVolume = Math.max(0, Math.min(100, Math.round(params.volume)));
  const rawAudioUrl = params.custom_audio_url?.trim() || '';
  const cleanedUrl = rawAudioUrl ? sanitizeExternalUrl(rawAudioUrl, { httpsOnly: true }) : null;
  if (rawAudioUrl && !cleanedUrl) {
    return {
      status: 'error',
      data: null,
      message: 'Custom audio URL must be a valid https:// URL.',
    };
  }

  const payload = {
    id: 1,
    is_enabled: params.is_enabled,
    preset_key: params.preset_key,
    custom_audio_url: cleanedUrl,
    volume: safeVolume,
    updated_by: params.adminId,
    updated_at: new Date().toISOString(),
  };

  const { data, error: dbError } = await supabase
    .from('app_audio_settings')
    .upsert(payload)
    .select('id, is_enabled, preset_key, custom_audio_url, volume, updated_at')
    .single();

  if (dbError) {
    return {
      status: 'error',
      data: null,
      message:
        dbError.code === 'PGRST205' || dbError.code === '42P01'
          ? 'Table public.app_audio_settings does not exist yet. Run the Background Music SQL migration in src/lib/supabase/schema.sql.'
          : formatDbError(dbError, 'Could not save background music settings.'),
    };
  }

  await tryWriteAuditLog({
    adminId: params.adminId,
    action: 'update_audio_settings',
    entityType: 'app_audio_settings',
    entityId: '1',
    details: {
      is_enabled: payload.is_enabled,
      preset_key: payload.preset_key,
      has_custom_url: Boolean(payload.custom_audio_url),
      volume: payload.volume,
    },
  });

  return { status: 'success', data: data as AppAudioSettings };
}

export async function adminAdjustMemberWallet(params: {
  memberId: string;
  currency: WalletCurrency;
  amount: number;
  note?: string;
}): Promise<ServiceResult<{ new_balance: number; currency: WalletCurrency }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const rounded = Math.round(params.amount);
  if (!Number.isFinite(rounded) || rounded === 0) {
    return { status: 'error', data: null, message: 'Enter a non-zero whole number amount.' };
  }

  const { data, error: rpcError } = await supabase.rpc('admin_adjust_member_wallet', {
    p_member_id: params.memberId,
    p_currency: params.currency,
    p_amount: rounded,
    p_note: params.note?.trim() || null,
  });

  if (rpcError) {
    return {
      status: 'error',
      data: null,
      message: formatDbError(rpcError, `Could not adjust member ${params.currency}.`),
    };
  }

  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  const newBalance = Number(row?.new_balance ?? row?.balance ?? 0);
  return {
    status: 'success',
    data: {
      new_balance: Number.isFinite(newBalance) ? newBalance : 0,
      currency: params.currency,
    },
  };
}

export async function fetchAdminReferralInvites(
  profiles: UserProfile[] = [],
): Promise<ServiceResult<AdminReferralInviteRow[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const byId = new Map(profiles.map((p) => [p.id, p]));

  try {
    const rpcRes = await supabase.rpc('admin_list_referral_invites_with_flags');
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      const flaggedRows: AdminReferralInviteRow[] = rpcRes.data.map((raw) => {
        const r = raw as Record<string, unknown>;
        const referrer = byId.get(String(r.referrer_id ?? ''));
        const invited = byId.get(String(r.invited_user_id ?? ''));
        return {
          id: String(r.id),
          referrer_id: String(r.referrer_id ?? ''),
          invited_user_id: String(r.invited_user_id ?? ''),
          referral_code: String(r.referral_code ?? ''),
          status: (r.status as AdminReferralInviteRow['status']) ?? 'Under Review',
          bonus_points_awarded: Number(r.bonus_points_awarded ?? 0) || 0,
          review_note: typeof r.review_note === 'string' ? r.review_note : null,
          created_at: String(r.created_at),
          reviewed_at: typeof r.reviewed_at === 'string' ? r.reviewed_at : null,
          referrer_name:
            typeof r.referrer_name === 'string' && r.referrer_name.trim()
              ? r.referrer_name.trim()
              : [referrer?.first_name, referrer?.last_name].filter(Boolean).join(' ').trim() ||
                'Member',
          referrer_phone:
            typeof r.referrer_phone === 'string' ? r.referrer_phone : (referrer?.phone_number ?? null),
          invited_name:
            typeof r.invited_name === 'string' && r.invited_name.trim()
              ? r.invited_name.trim()
              : [invited?.first_name, invited?.last_name].filter(Boolean).join(' ').trim() ||
                'New Member',
          invited_phone:
            typeof r.invited_phone === 'string' ? r.invited_phone : (invited?.phone_number ?? null),
          same_device_flag: Boolean(r.same_device_flag),
          no_activity_flag: Boolean(r.no_activity_flag),
          invited_device_id:
            typeof r.invited_device_id === 'string' ? r.invited_device_id : null,
          referrer_device_id:
            typeof r.referrer_device_id === 'string' ? r.referrer_device_id : null,
        };
      });
      return { status: 'success', data: flaggedRows };
    }
  } catch {
    // Fall back to direct referral_invites table query below
  }

  const { data, error: dbError } = await supabase
    .from('referral_invites')
    .select(
      'id, referrer_id, invited_user_id, referral_code, status, bonus_points_awarded, review_note, created_at, reviewed_at',
    )
    .order('created_at', { ascending: false })
    .limit(200);

  if (dbError) {
    if (dbError.code === 'PGRST205' || dbError.code === '42P01') {
      return { status: 'success', data: [] };
    }
    return {
      status: 'error',
      data: [],
      message: formatDbError(dbError, 'Could not load referral invites.'),
    };
  }

  const rows: AdminReferralInviteRow[] = (data ?? []).map((raw) => {
    const r = raw as Record<string, unknown>;
    const referrer = byId.get(String(r.referrer_id ?? ''));
    const invited = byId.get(String(r.invited_user_id ?? ''));
    const refDev = referrer?.last_device_id?.trim() || null;
    const invDev = invited?.last_device_id?.trim() || null;
    const sameDevice = Boolean(refDev && invDev && refDev === invDev);
    const noActivity = Boolean(invited && Number(invited.lifetime_points ?? 0) <= 0);
    return {
      id: String(r.id),
      referrer_id: String(r.referrer_id),
      invited_user_id: String(r.invited_user_id),
      referral_code: String(r.referral_code ?? ''),
      status: (r.status as AdminReferralInviteRow['status']) ?? 'Under Review',
      bonus_points_awarded: Number(r.bonus_points_awarded ?? 0) || 0,
      review_note: typeof r.review_note === 'string' ? r.review_note : null,
      created_at: String(r.created_at),
      reviewed_at: typeof r.reviewed_at === 'string' ? r.reviewed_at : null,
      referrer_name:
        [referrer?.first_name, referrer?.last_name].filter(Boolean).join(' ').trim() || 'Member',
      referrer_phone: referrer?.phone_number ?? null,
      invited_name:
        [invited?.first_name, invited?.last_name].filter(Boolean).join(' ').trim() || 'New Member',
      invited_phone: invited?.phone_number ?? null,
      same_device_flag: sameDevice,
      no_activity_flag: noActivity,
      invited_device_id: invDev,
      referrer_device_id: refDev,
    };
  });

  return { status: 'success', data: rows };
}

export async function adminReviewReferralInvite(params: {
  inviteId: string;
  decision: 'approve' | 'reject';
  bonusPoints: number;
}): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const safeBonus = Math.max(0, Math.round(params.bonusPoints));
  const { error: rpcError } = await supabase.rpc('admin_review_referral_invite', {
    p_invite_id: params.inviteId,
    p_decision: params.decision,
    p_bonus_points: safeBonus,
  });

  if (rpcError) {
    return {
      status: 'error',
      data: null,
      message: formatDbError(rpcError, 'Could not review referral invite.'),
    };
  }

  return { status: 'success', data: null };
}

export async function fetchWelcomeVoucherSettingsAdmin(): Promise<
  ServiceResult<WelcomeVoucherSettings | null>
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
      return {
        status: 'error',
        data: null,
        message:
          dbError.code === 'PGRST205' || dbError.code === '42P01'
            ? 'Table public.welcome_voucher_settings does not exist yet in Supabase.'
            : formatDbError(dbError, 'Could not load welcome voucher settings.'),
      };
    }

    return { status: 'success', data: (data ?? null) as WelcomeVoucherSettings | null };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not load welcome voucher settings.',
    };
  }
}

export async function adminSaveWelcomeVoucherSettings(params: {
  adminId: string;
  is_enabled: boolean;
  title: string;
  subtitle: string;
  bonus_points: number;
  bonus_coins: number;
}): Promise<ServiceResult<WelcomeVoucherSettings>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const safePoints = Math.max(0, Math.round(Number(params.bonus_points) || 0));
  const safeCoins = Math.max(0, Math.round(Number(params.bonus_coins) || 0));
  const cleanTitle = params.title.trim() || 'Welcome Gift Voucher!';
  const cleanSubtitle =
    params.subtitle.trim() ||
    'Thank you for joining PINDUODUO PH! Claim your one-time starter bonus.';

  try {
    const payload = {
      id: 1,
      is_enabled: params.is_enabled,
      title: cleanTitle,
      subtitle: cleanSubtitle,
      bonus_points: safePoints,
      bonus_coins: safeCoins,
      updated_by: params.adminId,
      updated_at: new Date().toISOString(),
    };

    const { data, error: dbError } = await supabase
      .from('welcome_voucher_settings')
      .upsert(payload)
      .select('id, is_enabled, title, subtitle, bonus_points, bonus_coins, updated_at')
      .single();

    if (dbError) {
      return {
        status: 'error',
        data: null,
        message:
          dbError.code === 'PGRST205' || dbError.code === '42P01'
            ? 'Table public.welcome_voucher_settings does not exist yet in Supabase.'
            : formatDbError(dbError, 'Could not save welcome voucher settings.'),
      };
    }

    await tryWriteAuditLog({
      adminId: params.adminId,
      action: 'update_welcome_voucher',
      entityType: 'welcome_voucher_settings',
      entityId: '1',
      details: {
        is_enabled: payload.is_enabled,
        title: payload.title,
        bonus_points: payload.bonus_points,
        bonus_coins: payload.bonus_coins,
      },
    });

    return { status: 'success', data: data as WelcomeVoucherSettings };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not save welcome voucher settings.',
    };
  }
}

export async function fetchStoreMaintenanceAdmin(): Promise<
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
      return {
        status: 'error',
        data: null,
        message:
          dbError.code === 'PGRST205' || dbError.code === '42P01'
            ? 'Table public.store_maintenance_settings does not exist yet in Supabase.'
            : formatDbError(dbError, 'Could not load maintenance settings.'),
      };
    }

    return { status: 'success', data: (data ?? null) as StoreMaintenanceSettings | null };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not load maintenance settings.',
    };
  }
}

export async function adminSaveStoreMaintenance(params: {
  adminId: string;
  is_paused: boolean;
  title: string;
  message: string;
}): Promise<ServiceResult<StoreMaintenanceSettings>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const cleanTitle = params.title.trim() || 'Store Temporarily Paused';
  const cleanMessage =
    params.message.trim() ||
    'We are currently restocking and preparing fresh rewards. Please check back shortly!';

  try {
    const payload = {
      id: 1,
      is_paused: params.is_paused,
      title: cleanTitle,
      message: cleanMessage,
      updated_by: params.adminId,
      updated_at: new Date().toISOString(),
    };

    const { data, error: dbError } = await supabase
      .from('store_maintenance_settings')
      .upsert(payload)
      .select('id, is_paused, title, message, updated_at')
      .single();

    if (dbError) {
      return {
        status: 'error',
        data: null,
        message:
          dbError.code === 'PGRST205' || dbError.code === '42P01'
            ? 'Table public.store_maintenance_settings does not exist yet in Supabase.'
            : formatDbError(dbError, 'Could not save maintenance settings.'),
      };
    }

    await tryWriteAuditLog({
      adminId: params.adminId,
      action: params.is_paused ? 'pause_store' : 'resume_store',
      entityType: 'store_maintenance_settings',
      entityId: '1',
      details: { is_paused: payload.is_paused, title: payload.title },
    });

    return { status: 'success', data: data as StoreMaintenanceSettings };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not save maintenance settings.',
    };
  }
}

export async function fetchAdminProductReviews(
  profiles: UserProfile[] = [],
  products: ProductWithDetails[] = [],
): Promise<ServiceResult<ProductReview[]>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: [], message: error };

  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const productById = new Map(products.map((p) => [p.id, p]));

  try {
    const reviewSelectCandidates = [
      'id, order_id, product_id, user_id, rating, comment, media_url, media_urls, media_type, store_type, status, reviewer_name, created_at, reviewed_at',
      'id, order_id, product_id, user_id, rating, comment, media_url, media_type, status, reviewer_name, created_at, reviewed_at',
      'id, order_id, product_id, user_id, rating, comment, media_url, media_type, status, created_at, reviewed_at',
    ];

    let data: unknown[] | null = null;
    let dbError: { code?: string; message?: string } | null = null;

    for (const selectStr of reviewSelectCandidates) {
      const res = await supabase
        .from('product_reviews')
        .select(selectStr)
        .order('created_at', { ascending: false })
        .limit(200);
      data = (res.data as unknown[] | null) ?? null;
      dbError = res.error;
      if (
        !dbError ||
        !(
          dbError.code === '42703' ||
          dbError.code === 'PGRST204' ||
          /media_urls|store_type|reviewer_name/i.test(dbError.message ?? '')
        )
      ) {
        break;
      }
    }

    if (dbError) {
      if (dbError.code === 'PGRST205' || dbError.code === '42P01') {
        return {
          status: 'error',
          data: [],
          message: 'Table public.product_reviews does not exist yet in Supabase.',
        };
      }
      return {
        status: 'error',
        data: [],
        message: formatDbError(dbError, 'Could not load buyer reviews.'),
      };
    }

    const rows: ProductReview[] = ((data ?? []) as Record<string, unknown>[]).map((r) => {
      const userId = String(r.user_id ?? '');
      const productId = String(r.product_id ?? '');
      const profile = profileById.get(userId);
      const product = productById.get(productId);
      const fallbackName =
        [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim() ||
        'Verified Buyer';
      const safeSingleUrl = sanitizeExternalUrl(
        typeof r.media_url === 'string' ? r.media_url : null,
      );
      const rawUrls = Array.isArray(r.media_urls)
        ? r.media_urls
            .filter((u): u is string => typeof u === 'string')
            .map((u) => sanitizeExternalUrl(u))
            .filter((u): u is string => Boolean(u))
        : [];
      const mediaUrls = rawUrls.length > 0 ? rawUrls : safeSingleUrl ? [safeSingleUrl] : [];
      return {
        id: String(r.id),
        order_id: typeof r.order_id === 'string' ? r.order_id : null,
        product_id: productId,
        user_id: userId,
        rating: Math.max(1, Math.min(5, Number(r.rating ?? 5) || 5)),
        comment: typeof r.comment === 'string' ? r.comment : '',
        media_url: safeSingleUrl ?? mediaUrls[0] ?? null,
        media_urls: mediaUrls,
        media_type: r.media_type === 'video' || r.media_type === 'photo' ? r.media_type : null,
        store_type: typeof r.store_type === 'string' ? r.store_type : null,
        status: (r.status as ProductReviewStatus) ?? 'Pending',
        reviewer_name:
          typeof r.reviewer_name === 'string' && r.reviewer_name.trim()
            ? r.reviewer_name.trim()
            : fallbackName,
        product_name: product?.name ?? 'Reward Item',
        created_at: String(r.created_at),
        reviewed_at: typeof r.reviewed_at === 'string' ? r.reviewed_at : null,
      };
    });

    return { status: 'success', data: rows };
  } catch (err) {
    return {
      status: 'error',
      data: [],
      message: err instanceof Error ? err.message : 'Could not load buyer reviews.',
    };
  }
}

export async function adminModerateProductReview(params: {
  adminId: string;
  reviewId: string;
  decision: 'Approved' | 'Rejected';
}): Promise<ServiceResult<null>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  try {
    const { error: dbError } = await supabase
      .from('product_reviews')
      .update({
        status: params.decision,
        reviewed_at: new Date().toISOString(),
        reviewed_by: params.adminId,
      })
      .eq('id', params.reviewId);

    if (dbError) {
      const retry =
        dbError.code === '42703' || /reviewed_by/i.test(dbError.message ?? '')
          ? await supabase
              .from('product_reviews')
              .update({
                status: params.decision,
                reviewed_at: new Date().toISOString(),
              })
              .eq('id', params.reviewId)
          : { error: dbError };

      if (retry.error) {
        return {
          status: 'error',
          data: null,
          message: formatDbError(retry.error, 'Could not update buyer review status.'),
        };
      }
    }

    await tryWriteAuditLog({
      adminId: params.adminId,
      action: params.decision === 'Approved' ? 'approve_review' : 'reject_review',
      entityType: 'product_reviews',
      entityId: params.reviewId,
      details: { status: params.decision },
    });

    return { status: 'success', data: null };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not update buyer review status.',
    };
  }
}

export async function adminSendMemberTickets(params: {
  memberId: string;
  amount: number;
  note?: string;
}): Promise<ServiceResult<{ new_ticket_balance: number }>> {
  const { supabase, error } = requireClient();
  if (!supabase) return { status: 'not_configured', data: null, message: error };

  const safeAmount = Math.round(Number(params.amount));
  if (!Number.isFinite(safeAmount) || safeAmount === 0) {
    return {
      status: 'error',
      data: null,
      message: 'Enter a valid non-zero whole number of Tickets.',
    };
  }

  try {
    const { data, error: rpcError } = await supabase.rpc('admin_send_member_tickets', {
      p_member_id: params.memberId,
      p_amount: safeAmount,
      p_note: params.note?.trim() || null,
    });

    if (rpcError) {
      return {
        status: 'error',
        data: null,
        message: formatDbError(rpcError, 'Could not send Tickets to this member.'),
      };
    }

    const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
    const rawBalance = Number(
      row?.new_ticket_balance ?? row?.ticket_balance ?? row?.new_balance ?? data,
    );
    return {
      status: 'success',
      data: {
        new_ticket_balance: Number.isFinite(rawBalance) ? Math.max(0, rawBalance) : 0,
      },
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      message: err instanceof Error ? err.message : 'Could not send Tickets.',
    };
  }
}

