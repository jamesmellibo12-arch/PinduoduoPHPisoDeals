export type UserRole = 'member' | 'admin';

export type AccountStatus = 'active' | 'suspended';

export type AppRoute = '/login' | '/register' | '/member' | '/admin';

export type ServiceStatus = 'not_configured' | 'error' | 'success';

export interface ServiceResult<T> {
  status: ServiceStatus;
  data: T | null;
  message?: string;
}

/**
 * Mirrors `public.profiles` in Supabase.
 * Role assignment is strictly server-controlled and never inferred from a phone number.
 */
export interface UserProfile {
  id: string;
  phone_number: string | null;
  first_name: string;
  last_name: string;
  role: UserRole;
  status: AccountStatus;
  available_points: number;
  coins_balance?: number;
  ticket_balance?: number;
  referral_code?: string | null;
  welcome_voucher_claimed?: boolean;
  lifetime_points: number;
  redeemed_points: number;
  avatar_url: string | null;
  avatar_preset?: string | null;
  bio?: string | null;
  favorite_verse?: string | null;
  birthday?: string | null;
  hobbies?: string | null;
  last_device_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MembershipRank {
  id: number;
  name: string;
  min_points: number;
  max_points: number | null;
  badge_color: string;
  sort_order: number;
}

export type PointsLedgerType =
  | 'check_in'
  | 'activity_reward'
  | 'redemption'
  | 'order_refund'
  | 'admin_adjustment'
  | 'bonus'
  | 'correction';

export type PointsLedgerStatus = 'completed' | 'pending' | 'reversed';

export interface PointsLedgerRow {
  id: string;
  user_id: string;
  type: PointsLedgerType;
  amount: number;
  prev_balance: number;
  new_balance: number;
  status: PointsLedgerStatus;
  reason: string;
  ref_id: string | null;
  admin_id: string | null;
  created_at: string;
}

export interface DailyCheckInRow {
  id: string;
  user_id: string;
  check_in_date: string;
  points_awarded: number;
  ledger_id: string | null;
  created_at: string;
}

export interface CheckInRpcResult {
  check_in_id: string;
  check_in_date: string;
  points_awarded: number;
  prev_balance: number;
  new_balance: number;
  ledger_id: string;
}

export type ProductCategory = 'piso_deal' | 'freebie' | 'reward';

/**
 * Matches any legacy or new Promo/Piso Deal category value without deleting or hiding items.
 */
export function isPromoCategory(category: unknown): boolean {
  if (typeof category !== 'string') return false;
  const normalized = category.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return normalized === 'piso_deal' || normalized === 'piso_deals' || normalized === 'promo';
}

// Legacy aliases retained for existing AdminDashboard until Batch B
export type DealCategory = 'piso_deal' | 'freebie';
export type RedemptionStatus = 'pending' | 'approved' | 'declined' | 'fulfilled';

export const PRODUCT_BADGE_PRESETS = [
  'Best Seller',
  'Hot Sell',
  'Promo',
  'Flash Freebie',
  'New Arrival',
  'Limited Stock',
  'Top Rated',
  'VIP Pick',
] as const;

export const MAX_PRODUCT_IMAGES = 5;

export const PRODUCT_RATING_EMOJIS = ['😍', '🔥', '⭐', '👍', '💖', '👑', '✨'] as const;

export const DEFAULT_COURIER = 'J&T Express';
export const COURIER_OPTIONS = ['J&T Express', 'Flash Express'] as const;
export type CourierOption = (typeof COURIER_OPTIONS)[number];
export const PISO_DEAL_COINS_COST = 40;
export const PROMO_TICKET_COST = 1;
export const PROMO_PESO_PRICE = 45;
export const DEFAULT_ESTIMATED_DELIVERY = 'Estimated 30 days';

export interface Product {
  id: string;
  name: string;
  slug: string | null;
  description: string;
  category: ProductCategory;
  points_price: number;
  stock: number;
  is_available: boolean;
  is_archived: boolean;
  badge_label?: string | null;
  sold_display?: string | null;
  star_rating?: number | null;
  rating_emoji?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductImage {
  id: string;
  product_id: string;
  image_url: string;
  alt_text: string;
  is_primary: boolean;
  sort_order: number;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  sku: string | null;
  label: string;
  size: string | null;
  color: string | null;
  points_price_override: number | null;
  stock: number;
  is_available: boolean;
  is_archived: boolean;
}

export interface ProductWithDetails extends Product {
  product_images: ProductImage[];
  product_variants: ProductVariant[];
}

export interface ShippingAddress {
  id: string;
  user_id: string;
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
  created_at: string;
  updated_at: string;
}

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Packed'
  | 'Shipped'
  | 'In Transit'
  | 'Arrived at Destination Country'
  | 'Arrived at Local Sorting Facility'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled';

export const ORDER_TIMELINE_STEPS: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Packed',
  'Shipped',
  'In Transit',
  'Arrived at Destination Country',
  'Arrived at Local Sorting Facility',
  'Out for Delivery',
  'Delivered',
];

export interface OrderTimelineEntry {
  status: string;
  note?: string;
  timestamp: string;
  actor_id?: string;
}

export interface TrackingCheckpoint {
  id?: string;
  status: string;
  location?: string;
  note?: string;
  timestamp: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name_snapshot: string;
  variant_label_snapshot: string | null;
  unit_points_price: number;
  quantity: number;
  subtotal_points: number;
  image_url_snapshot: string | null;
  created_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  user_id: string;
  shipping_address_id: string | null;
  shipping_snapshot: {
    label?: string;
    recipient_name?: string;
    phone_number?: string;
    region?: string;
    province?: string;
    city?: string;
    barangay?: string;
    street_address?: string;
    postal_code?: string;
  };
  status: OrderStatus;
  total_points: number;
  courier: string | null;
  tracking_number: string | null;
  estimated_delivery?: string | null;
  status_timeline: OrderTimelineEntry[];
  tracking_timeline?: TrackingCheckpoint[] | null;
  member_note: string | null;
  admin_note: string | null;
  refund_ledger_id: string | null;
  created_at: string;
  updated_at: string;
  cancelled_at: string | null;
  delivered_at: string | null;
  order_received_at?: string | null;
}

export interface OrderWithItems extends Order {
  order_items: OrderItem[];
}

export type ActivityType = 'quiz' | 'photo' | 'video';

export type SubmissionStatus = 'Submitted' | 'Under Review' | 'Approved' | 'Rejected';

export interface QuizQuestion {
  id?: string;
  question: string;
  options?: string[];
}

export interface Activity {
  id: string;
  title: string;
  description: string;
  activity_type: ActivityType;
  reward_points: number;
  instructions: string;
  quiz_questions: QuizQuestion[] | null;
  is_active: boolean;
  is_archived: boolean;
  starts_at: string | null;
  ends_at: string | null;
  sample_media_url?: string | null;
  sample_media_type?: 'image' | 'video' | null;
  created_at: string;
}

export interface ActivitySubmission {
  id: string;
  activity_id: string;
  user_id: string;
  submission_text: string | null;
  media_url: string | null;
  quiz_answers: Record<string, string> | null;
  status: SubmissionStatus;
  reward_paid: boolean;
  reward_points_awarded: number;
  ledger_id: string | null;
  review_note: string | null;
  submitted_at: string;
  reviewed_at: string | null;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  body: string;
  type: string;
  ref_id: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface BannerSlot {
  slot_number: number;
  title: string;
  subtitle: string;
  image_url: string | null;
  target_url: string | null;
  is_active: boolean;
  updated_at: string;
}

export interface DailyVerse {
  id: number;
  verse_text: string;
  reference: string;
  reflection: string;
  updated_at?: string;
}

export interface LeaderboardEntry {
  user_id?: string | null;
  rank_position: number;
  display_name: string;
  rank_name: string;
  badge_color: string;
  available_points: number;
  lifetime_points: number;
  coins_balance?: number;
  ticket_balance?: number;
  avatar_url?: string | null;
  avatar_preset?: string | null;
  phone_number?: string | null;
  birthday?: string | null;
  hobbies?: string | null;
  updated_at?: string | null;
}

export interface MyLeaderboardRank {
  rank_position: number;
  display_name: string;
  rank_name: string;
  badge_color: string;
  available_points: number;
  lifetime_points: number;
  total_ranked_members: number;
}

export interface LoginPayload {
  identifier: string;
  password: string;
}

export interface RegisterMemberPayload {
  firstName: string;
  lastName: string;
  phoneNumber: string;
  password: string;
  acceptedTerms: boolean;
  referralCode?: string;
}

export interface FreedomChatMessage {
  id: string;
  user_id: string;
  message: string;
  is_admin_badge: boolean;
  is_pinned: boolean;
  created_at: string;
  full_name: string;
  avatar_url: string | null;
  avatar_preset: string | null;
  avatar_updated_at?: string | null;
  rank_name: string;
  badge_color: string;
  phone_number?: string | null;
  image_url?: string | null;
  boost_reactions?: VideoReactionBoost;
}

export interface FreedomMessageReactionSummary {
  total: number;
  counts: Partial<Record<VideoReactionType, number>>;
  myReaction: VideoReactionType | null;
}

export interface PublicMemberCard {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  avatar_preset: string | null;
  rank_name: string;
  badge_color: string;
  leaderboard_rank: number | null;
  available_points: number;
  lifetime_points: number;
  coins_balance?: number | null;
  ticket_balance?: number | null;
  bio: string | null;
  favorite_verse: string | null;
  birthday?: string | null;
  hobbies?: string | null;
  updated_at?: string | null;
  is_admin?: boolean;
  phone_number?: string | null;
}

export const MAX_ACTIVE_GIFT_CODES = 6;

export interface GiftCode {
  id: string;
  code: string;
  points_reward: number;
  max_claims: number;
  claimed_count: number;
  is_active: boolean;
  expires_at?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface GiftCodeClaimResult {
  code: string;
  points_awarded: number;
  prev_balance: number;
  new_balance: number;
  claimed_count: number;
  max_claims: number;
  ledger_id: string | null;
}

export interface PopupAnnouncement {
  id: number;
  is_enabled: boolean;
  badge_text: string;
  title: string;
  message: string;
  updated_at?: string;
}

export type AudioPresetKey =
  | 'warm_chime'
  | 'soft_piano'
  | 'joyful_harp'
  | 'peaceful_pad';

export interface AppAudioSettings {
  id: number;
  is_enabled: boolean;
  preset_key: AudioPresetKey;
  custom_audio_url: string | null;
  volume: number;
  updated_at?: string;
}

export type WalletCurrency = 'points' | 'coins';

export type ReferralInviteStatus = 'Under Review' | 'Approved' | 'Rejected';

export interface ReferralInvite {
  id: string;
  referrer_id: string;
  invited_user_id: string;
  referral_code: string;
  status: ReferralInviteStatus;
  bonus_points_awarded: number;
  review_note?: string | null;
  created_at: string;
  reviewed_at?: string | null;
  invited_name?: string | null;
  invited_phone?: string | null;
}

export interface AdminReferralInviteRow extends ReferralInvite {
  referrer_name: string;
  referrer_phone: string | null;
  invited_name: string;
  invited_phone: string | null;
  same_device_flag?: boolean;
  no_activity_flag?: boolean;
  invited_device_id?: string | null;
  referrer_device_id?: string | null;
}

export interface WelcomeVoucherSettings {
  id: number;
  is_enabled: boolean;
  title: string;
  subtitle: string;
  bonus_points: number;
  bonus_coins: number;
  updated_at?: string;
}

export interface WelcomeVoucherClaimResult {
  points_awarded: number;
  coins_awarded: number;
  new_balance: number;
  new_coins_balance: number;
  already_claimed?: boolean;
}

export interface StoreMaintenanceSettings {
  id: number;
  is_paused: boolean;
  title: string;
  message: string;
  updated_at?: string;
}

export interface CoinsLedgerRow {
  id: string;
  user_id: string;
  amount: number;
  prev_balance: number;
  new_balance: number;
  reason: string;
  type?: string | null;
  ref_id?: string | null;
  created_at: string;
}

export interface TicketLedgerRow {
  id: string;
  user_id: string;
  amount: number;
  prev_balance: number;
  new_balance: number;
  reason: string;
  type?: string | null;
  ref_id?: string | null;
  created_at: string;
}

export type ProductReviewStatus = 'Pending' | 'Approved' | 'Rejected';
export type ProductReviewMediaType = 'photo' | 'video';

export interface ProductReview {
  id: string;
  order_id: string | null;
  product_id: string;
  user_id: string;
  rating: number;
  comment: string;
  media_url: string | null;
  media_urls?: string[];
  media_type: ProductReviewMediaType | null;
  store_type?: string | null;
  status: ProductReviewStatus;
  reviewer_name?: string;
  product_name?: string;
  created_at: string;
  reviewed_at?: string | null;
}

export type VideoFeedPostType = 'video' | 'photos' | 'text';

export const MAX_FEED_PHOTOS = 5;
export const DEFAULT_WATCH_REWARD_POINTS = 3;
export const DEFAULT_WATCH_SECONDS_REQUIRED = 30;

export type VideoReactionType = 'like' | 'heart' | 'care' | 'wow' | 'sad' | 'angry';

export interface VideoReactionMeta {
  type: VideoReactionType;
  emoji: string;
  label: string;
  color: string;
}

export const VIDEO_REACTIONS: VideoReactionMeta[] = [
  { type: 'like', emoji: '👍', label: 'Like', color: '#3B82F6' },
  { type: 'heart', emoji: '❤️', label: 'Heart', color: '#F43F5E' },
  { type: 'care', emoji: '🤗', label: 'Care', color: '#F59E0B' },
  { type: 'wow', emoji: '😮', label: 'Wow', color: '#EAB308' },
  { type: 'sad', emoji: '😢', label: 'Sad', color: '#38BDF8' },
  { type: 'angry', emoji: '😡', label: 'Angry', color: '#EF4444' },
];

export type VideoReactionBoost = Partial<Record<VideoReactionType, number>>;

export interface VideoPostReactionSummary {
  total: number;
  counts: Partial<Record<VideoReactionType, number>>;
  myReaction: VideoReactionType | null;
}

export interface VideoPostReactor {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  avatar_preset: string | null;
  reaction_type: VideoReactionType;
  created_at: string;
}

export interface VideoFeedSettings {
  id: number;
  watch_reward_points: number;
  watch_seconds_required: number;
  updated_at?: string;
}

export interface VideoFeedPost {
  id: string;
  author_id: string;
  author_name: string;
  author_phone: string | null;
  author_avatar_url?: string | null;
  author_avatar_preset?: string | null;
  author_updated_at?: string | null;
  post_type: VideoFeedPostType;
  caption: string;
  video_url: string | null;
  photo_urls: string[];
  boost_reactions?: VideoReactionBoost;
  created_at: string;
}

export interface RewardsPromoShowcase {
  id: number;
  left_video_url?: string | null;
  left_photo_urls: string[];
  right_photo_url: string | null;
  updated_at?: string;
}

export interface PilikartPromoShowcase {
  id: number;
  left_video_url: string | null;
  right_photo_url: string | null;
  updated_at?: string;
}

export interface VideoWatchClaimResult {
  post_id: string;
  points_awarded: number;
  new_balance: number;
  already_claimed?: boolean;
}

export const PILIKART_LOCATIONS = ['Piligayon', 'Kibaga', 'Balubal'] as const;
export type PilikartLocation = (typeof PILIKART_LOCATIONS)[number];

export const PILIKART_PAYMENT_METHODS = ['GCash', 'Cash on Delivery'] as const;
export type PilikartPaymentMethod = (typeof PILIKART_PAYMENT_METHODS)[number];

export const PILIKART_ORDER_STATUSES = [
  'Payment Pending',
  'Pending',
  'Processing',
  'On the Way',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
] as const;
export type PilikartOrderStatus = (typeof PILIKART_ORDER_STATUSES)[number];

export const PILIKART_GCASH_NUMBER = '09618768471';
export const PILIKART_GCASH_ACCOUNT_LABEL = '09618768471 - JM';
export const PILIKART_CART_STORAGE_KEY = 'pdd_pilikart_cart';

export interface PilikartCartItem {
  key: string;
  product_id: string;
  name: string;
  price_php: number;
  stock: number;
  quantity: number;
  color: string | null;
  size: string | null;
  image_url: string | null;
  selected: boolean;
}

export interface PilikartOrderCartItem {
  product_id: string;
  name: string;
  price_php: number;
  quantity: number;
  color: string | null;
  size: string | null;
  image_url: string | null;
}

export const PILIKART_BADGE_TAGS = ['Best Seller', 'VIP Pick', 'Hot Sell'] as const;
export type PilikartBadgeTag = (typeof PILIKART_BADGE_TAGS)[number];

export interface PilikartProduct {
  id: string;
  name: string;
  description: string;
  price_php: number;
  original_price_php?: number | null;
  badge_label?: string | null;
  stock: number;
  rating: number;
  sold_count: number;
  photo_urls: string[];
  colors: string[];
  sizes: string[];
  is_active: boolean;
  created_at: string;
  updated_at?: string;
}

export interface PilikartOrder {
  id: string;
  order_number?: string | null;
  user_id: string;
  product_id: string | null;
  product_name: string;
  product_image?: string | null;
  unit_price_php: number;
  quantity: number;
  total_php: number;
  color: string | null;
  size: string | null;
  cart_items?: PilikartOrderCartItem[] | null;
  location: PilikartLocation | string;
  recipient_name: string;
  phone_number: string;
  street_address: string;
  payment_method: PilikartPaymentMethod | string;
  status: PilikartOrderStatus | string;
  gcash_proof_url?: string | null;
  cancel_reason?: string | null;
  cancelled_at?: string | null;
  note?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface SharePointsRecipient {
  id: string;
  full_name: string;
  phone_number: string;
  avatar_url?: string | null;
  avatar_preset?: string | null;
}

export interface SharePointsResult {
  sender_new_balance: number | null;
  recipient_id: string;
  recipient_name: string;
  amount: number;
  message: string | null;
}

