import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Image as ImageIcon,
  MapPin,
  Package,
  RotateCcw,
  ShoppingBag,
  Star,
  Store,
  Ticket,
  Truck,
  Video,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { CopyButton } from '../CopyButton';
import { EmptyState } from '../EmptyState';
import { JntExpressBadge } from '../JntExpressBadge';
import { PilikartExpressBadge } from '../PilikartExpressBadge';
import { StatusNotice } from '../StatusNotice';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import {
  cancelMyOrder,
  confirmOrderReceivedAndReview,
  uploadReviewMedia,
} from '../../services/memberService';
import { sanitizeExternalUrl } from '../../utils/urlSafety';
import {
  getCategoryFulfillmentMeta,
  PROMO_COURIER_ASSIGNED_LABEL,
  PROMO_ESTIMATED_DELIVERY,
  PROMO_ORIGIN,
  PROMO_PRICE_LABEL,
  REWARD_ESTIMATED_DELIVERY,
  REWARD_ORIGIN,
} from '../../config/categoryMeta';
import {
  DEFAULT_COURIER,
  DEFAULT_ESTIMATED_DELIVERY,
  isPromoCategory,
  type OrderStatus,
  type OrderWithItems,
  type PilikartOrder,
  type ProductReviewMediaType,
  type ProductWithDetails,
  type TrackingCheckpoint,
} from '../../types/domain';

type OrderTabKey = 'processing' | 'shipped' | 'delivered' | 'cancelled';
type SellerLabel = 'Pinduoduo Store' | 'Lazada Piligayon' | 'Pilikart Store';

type UnifiedOrderEntry =
  | {
      kind: 'marketplace';
      id: string;
      createdAt: string;
      tab: OrderTabKey;
      seller: 'Pinduoduo Store' | 'Lazada Piligayon';
      order: OrderWithItems;
    }
  | {
      kind: 'pilikart';
      id: string;
      createdAt: string;
      tab: OrderTabKey;
      seller: 'Pilikart Store';
      order: PilikartOrder;
    };

interface OrdersViewProps {
  userId?: string;
  orders: OrderWithItems[];
  pilikartOrders?: PilikartOrder[];
  products?: ProductWithDetails[];
  loading: boolean;
  onOrderChanged: () => Promise<void>;
  onBrowseRewards?: () => void;
  onReorderPilikart?: (order: PilikartOrder) => void;
  onOverlayChange?: (open: boolean) => void;
}

const PROCESSING_STATUSES = new Set<string>([
  'payment pending',
  'pending',
  'placed',
  'confirmed',
  'processing',
  'packed',
]);

const SHIPPED_STATUSES = new Set<string>([
  'shipped',
  'in transit',
  'arrived at destination country',
  'arrived at local sorting facility',
  'out for delivery',
]);

function getUnifiedOrderTab(status: string): OrderTabKey {
  const normalized = (status || '').trim().toLowerCase();
  if (normalized === 'cancelled' || normalized === 'canceled') return 'cancelled';
  if (normalized === 'delivered' || normalized === 'completed') return 'delivered';
  if (SHIPPED_STATUSES.has(normalized)) return 'shipped';
  if (PROCESSING_STATUSES.has(normalized)) return 'processing';
  return 'processing';
}

function canMemberCancelOrder(status: string): boolean {
  const normalized = status.trim().toLowerCase();
  return normalized === 'pending' || normalized === 'placed';
}

const ORDER_TABS: Array<{
  id: OrderTabKey;
  label: string;
  icon: typeof Clock;
}> = [
  { id: 'processing', label: 'Processing', icon: Clock },
  { id: 'shipped', label: 'Shipped', icon: Truck },
  { id: 'delivered', label: 'Delivered', icon: CheckCircle2 },
  { id: 'cancelled', label: 'Cancelled', icon: XCircle },
];

function formatDateTime(iso: string): string {
  try {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toLocaleString('en-PH', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatPeso(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return `₱${safe.toLocaleString('en-PH', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function resolveTrackingCheckpoints(order: OrderWithItems): TrackingCheckpoint[] {
  const custom = Array.isArray(order.tracking_timeline)
    ? order.tracking_timeline.filter((cp) => cp && typeof cp.status === 'string' && cp.status.trim())
    : [];

  if (custom.length > 0) {
    return custom;
  }

  const fallback = Array.isArray(order.status_timeline)
    ? order.status_timeline.filter((e) => e && typeof e.status === 'string' && e.status.trim())
    : [];

  if (fallback.length > 0) {
    return [...fallback]
      .map((entry, idx) => ({
        id: `legacy-${idx}`,
        status: entry.status,
        note: entry.note ?? '',
        location: '',
        timestamp: entry.timestamp,
      }))
      .sort((a, b) => {
        const ta = new Date(a.timestamp).getTime();
        const tb = new Date(b.timestamp).getTime();
        if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
        return tb - ta;
      });
  }

  return [
    {
      id: 'created',
      status: order.status,
      location: '',
      note:
        order.status === 'Cancelled'
          ? 'This order was cancelled and refunded.'
          : 'Order received and being prepared for fulfillment.',
      timestamp: order.updated_at || order.created_at,
    },
  ];
}

function renderSellerBadge(seller: SellerLabel) {
  if (seller === 'Pilikart Store') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#A8DDC6] bg-[#EAF7F1] px-2 py-0.5 text-[10px] font-bold text-[#0F7B55] whitespace-nowrap">
        <Store className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Pilikart Store</span>
      </span>
    );
  }
  if (seller === 'Lazada Piligayon') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#BFD7F5] bg-[#E8F1FF] px-2 py-0.5 text-[10px] font-bold text-[#0057C2] whitespace-nowrap">
        <Ticket className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Lazada Piligayon</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#F2CFD4] bg-[#FDF2F3] px-2 py-0.5 text-[10px] font-bold text-[#B8142C] whitespace-nowrap">
      <ShoppingBag className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>Pinduoduo Store</span>
    </span>
  );
}

function renderStatusPill(status: string) {
  const normalized = (status || '').trim().toLowerCase();
  if (normalized === 'cancelled' || normalized === 'canceled') {
    return (
      <span className="inline-flex items-center rounded-full bg-[#FDF2F3] px-2.5 py-0.5 text-[11px] font-bold text-[#B8142C] whitespace-nowrap">
        {status}
      </span>
    );
  }
  if (normalized === 'delivered' || normalized === 'completed') {
    return (
      <span className="inline-flex items-center rounded-full bg-[#EAF7F1] px-2.5 py-0.5 text-[11px] font-bold text-[#1F7A5A] whitespace-nowrap">
        {status}
      </span>
    );
  }
  if (normalized === 'payment pending') {
    return (
      <span className="inline-flex items-center rounded-full border border-[#BFD7F5] bg-[#E8F1FF] px-2.5 py-0.5 text-[11px] font-bold text-[#0057C2] whitespace-nowrap">
        {status}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-[#E8DAC0] bg-[#FAF5EA] px-2.5 py-0.5 text-[11px] font-bold text-[#8A6520] whitespace-nowrap">
      {status}
    </span>
  );
}

export function OrdersView({
  userId,
  orders,
  pilikartOrders = [],
  products = [],
  loading,
  onOrderChanged,
  onBrowseRewards,
  onReorderPilikart,
  onOverlayChange,
}: OrdersViewProps) {
  const [activeTab, setActiveTab] = useState<OrderTabKey>('processing');
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);
  const [trackingPilikartId, setTrackingPilikartId] = useState<string | null>(null);
  const [zoomedProofUrl, setZoomedProofUrl] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<OrderWithItems | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<OrderWithItems | null>(null);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewMediaUrl, setReviewMediaUrl] = useState('');
  const [reviewMediaType, setReviewMediaType] = useState<ProductReviewMediaType>('photo');
  const [reviewUploadSummary, setReviewUploadSummary] = useState<string | null>(null);
  const [uploadingReviewMedia, setUploadingReviewMedia] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [failedThumbnails, setFailedThumbnails] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );

  const productById = useMemo(() => {
    const map = new Map<string, ProductWithDetails>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const isOrderPromo = (order: OrderWithItems): boolean => {
    const items = order.order_items ?? [];
    if (items.length === 0) return false;
    return items.some((item) => {
      const matched = item.product_id ? productById.get(item.product_id) : undefined;
      return isPromoCategory(matched?.category);
    });
  };

  const getOrderSeller = (order: OrderWithItems): 'Pinduoduo Store' | 'Lazada Piligayon' =>
    isOrderPromo(order) ? 'Lazada Piligayon' : 'Pinduoduo Store';

  const getOrderFulfillmentMeta = (order: OrderWithItems) => {
    const firstProductId = order.order_items?.[0]?.product_id;
    const matched = firstProductId ? productById.get(firstProductId) : undefined;
    return getCategoryFulfillmentMeta(matched?.category);
  };

  const unifiedOrders = useMemo<UnifiedOrderEntry[]>(() => {
    const mappedMarketplace: UnifiedOrderEntry[] = orders.map((order) => ({
      kind: 'marketplace',
      id: `mkt-${order.id}`,
      createdAt: order.created_at,
      tab: getUnifiedOrderTab(order.status),
      seller: isOrderPromo(order) ? 'Lazada Piligayon' : 'Pinduoduo Store',
      order,
    }));

    const mappedPilikart: UnifiedOrderEntry[] = pilikartOrders.map((order) => ({
      kind: 'pilikart',
      id: `pk-${order.id}`,
      createdAt: order.created_at,
      tab: getUnifiedOrderTab(order.status),
      seller: 'Pilikart Store',
      order,
    }));

    return [...mappedMarketplace, ...mappedPilikart].sort((a, b) => {
      const ta = new Date(a.createdAt).getTime();
      const tb = new Date(b.createdAt).getTime();
      if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
      return tb - ta;
    });
  }, [orders, pilikartOrders, productById]);

  const trackingOrder = useMemo(
    () => (trackingOrderId ? orders.find((o) => o.id === trackingOrderId) ?? null : null),
    [orders, trackingOrderId],
  );

  const trackingPilikartOrder = useMemo(
    () =>
      trackingPilikartId
        ? pilikartOrders.find((o) => o.id === trackingPilikartId) ?? null
        : null,
    [pilikartOrders, trackingPilikartId],
  );

  useEffect(() => {
    onOverlayChange?.(
      Boolean(trackingOrder) ||
        Boolean(trackingPilikartOrder) ||
        Boolean(cancelTarget) ||
        Boolean(reviewTarget) ||
        Boolean(zoomedProofUrl),
    );
    return () => {
      onOverlayChange?.(false);
    };
  }, [cancelTarget, onOverlayChange, reviewTarget, trackingOrder, trackingPilikartOrder, zoomedProofUrl]);

  useBackNavigation(Boolean(zoomedProofUrl), () => setZoomedProofUrl(null));
  useBackNavigation(Boolean(cancelTarget) && !cancelling, () => setCancelTarget(null));
  useBackNavigation(Boolean(reviewTarget) && !submittingReview, () => setReviewTarget(null));
  useBackNavigation(
    Boolean(trackingOrder) && !cancelTarget && !reviewTarget && !zoomedProofUrl,
    () => setTrackingOrderId(null),
  );
  useBackNavigation(
    Boolean(trackingPilikartOrder) && !zoomedProofUrl,
    () => setTrackingPilikartId(null),
  );

  const openReviewSheet = (order: OrderWithItems) => {
    setReviewTarget(order);
    setReviewRating(5);
    setReviewComment('');
    setReviewMediaUrl('');
    setReviewMediaType('photo');
    setReviewUploadSummary(null);
    setReviewError(null);
  };

  const handleReviewFileChange = async (file: File | undefined) => {
    if (!file) return;
    if (!userId) {
      setReviewError('Please sign in again before uploading media.');
      return;
    }
    setUploadingReviewMedia(true);
    setReviewError(null);
    setReviewUploadSummary(null);
    try {
      const res = await uploadReviewMedia(userId, file);
      if (res.status !== 'success' || !res.data) {
        setReviewError(res.message ?? 'Could not upload photo or video.');
        return;
      }
      setReviewMediaUrl(res.data.url);
      setReviewMediaType(res.data.mediaType);
      setReviewUploadSummary(res.data.summary);
    } finally {
      setUploadingReviewMedia(false);
    }
  };

  const handleSubmitOrderReceived = async (includeReview: boolean) => {
    if (!reviewTarget || submittingReview) return;
    setReviewError(null);

    const rawUrl = reviewMediaUrl.trim();
    if (includeReview && rawUrl && !sanitizeExternalUrl(rawUrl)) {
      setReviewError('Media URL must start with http:// or https://.');
      return;
    }

    setSubmittingReview(true);
    try {
      const res = await confirmOrderReceivedAndReview({
        orderId: reviewTarget.id,
        rating: includeReview ? reviewRating : null,
        comment: includeReview ? reviewComment.trim() || null : null,
        mediaUrl: includeReview && rawUrl ? rawUrl : null,
        mediaType: includeReview && rawUrl ? reviewMediaType : null,
      });
      if (res.status !== 'success') {
        setReviewError(res.message ?? 'Could not confirm order receipt.');
        return;
      }
      const orderNum = reviewTarget.order_number;
      setReviewTarget(null);
      setTrackingOrderId(null);
      setFeedback({
        tone: 'neutral',
        message: includeReview
          ? `Order ${orderNum} marked received! Thank you — your review is submitted for Seller approval.`
          : `Order ${orderNum} marked as received. Thank you for shopping with us!`,
      });
      await onOrderChanged();
    } finally {
      setSubmittingReview(false);
    }
  };

  const tabCounts = useMemo(() => {
    const counts: Record<OrderTabKey, number> = {
      processing: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0,
    };
    unifiedOrders.forEach((entry) => {
      counts[entry.tab] += 1;
    });
    return counts;
  }, [unifiedOrders]);

  const filteredEntries = useMemo(
    () => unifiedOrders.filter((entry) => entry.tab === activeTab),
    [activeTab, unifiedOrders],
  );

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setFeedback(null);
    try {
      const result = await cancelMyOrder(cancelTarget.id, cancelReason);
      if (result.status !== 'success' || !result.data) {
        setFeedback({
          tone: 'warning',
          message: result.message ?? 'Could not cancel this order.',
        });
        return;
      }

      const refundSummary = isOrderPromo(cancelTarget)
        ? 'Your Promo Ticket has been refunded.'
        : result.data.currency === 'coins' && result.data.refunded_coins > 0
          ? `+${result.data.refunded_coins.toLocaleString()} ${result.data.refunded_coins === 1 ? 'Ticket' : 'Tickets'} refunded.`
          : `+${result.data.refunded_points.toLocaleString()} pts refunded.`;
      setFeedback({
        tone: 'neutral',
        message: `Order ${result.data.order_number} cancelled. ${refundSummary}`,
      });
      setCancelTarget(null);
      setTrackingOrderId(null);
      setCancelReason('');
      setActiveTab('cancelled');
      await onOrderChanged();
    } catch (err) {
      setFeedback({
        tone: 'warning',
        message: err instanceof Error ? err.message : 'Could not cancel this order.',
      });
    } finally {
      setCancelling(false);
    }
  };

  const renderTrackingCourierBadge = (courierName: string) => {
    const lower = courierName.toLowerCase();
    if (lower.includes('flash')) {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-[#F5D66B] bg-[#FFF4C2] px-2 py-0.5 text-[10px] font-extrabold text-[#7A5400]">
          <Truck className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>FLASH EXPRESS</span>
        </span>
      );
    }
    return <JntExpressBadge compact />;
  };

  return (
    <div className="space-y-3.5">
      {/* Unified 4-Icon Horizontal Order Status Tabs */}
      <div
        role="tablist"
        aria-label="Filter orders by fulfillment status"
        className="grid grid-cols-4 gap-1 rounded-2xl border border-[#E9D3A1] bg-white p-1.5 card-featured-gold"
      >
        {ORDER_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const count = tabCounts[tab.id];
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`press-tactile relative flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-center transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#FDF2F3] text-[#B8142C] ring-1 ring-[#B8142C]/25'
                  : 'text-[#6D6360] hover:bg-[#FAF6F0] hover:text-[#1A1615]'
              }`}
            >
              <div className="relative">
                <Icon
                  className="h-5 w-5"
                  strokeWidth={isActive ? 2.25 : 1.75}
                  aria-hidden="true"
                />
                {count > 0 ? (
                  <span
                    className={`absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums leading-none ${
                      isActive ? 'bg-[#B8142C] text-white' : 'bg-[#E9DFD5] text-[#5E4E33]'
                    }`}
                  >
                    {count > 99 ? '99+' : count}
                  </span>
                ) : null}
              </div>
              <span
                className={`text-[10px] leading-tight truncate max-w-full ${
                  isActive ? 'font-bold' : 'font-medium'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-44 animate-pulse rounded-2xl border border-[#E9D3A1]/60 bg-white/80 card-elevated"
            />
          ))}
        </div>
      ) : unifiedOrders.length === 0 ? (
        <div className="animate-fade-up rounded-2xl border border-[#E9D3A1] bg-white card-featured-gold">
          <EmptyState
            icon={<Package className="h-5 w-5" aria-hidden="true" />}
            title="No orders yet"
            description="When you redeem Rewards, claim ₱45 Promo items, or order from Pilikart Store, your orders will appear here."
            action={
              onBrowseRewards ? (
                <button
                  type="button"
                  onClick={onBrowseRewards}
                  className="btn-shimmer-gold press-tactile inline-flex min-h-[44px] items-center justify-center rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-6 text-[14px] font-semibold text-white shadow-[0_8px_20px_-8px_rgba(153,15,35,0.55)] hover:brightness-105 cursor-pointer"
                >
                  <span>Browse Rewards Shop</span>
                </button>
              ) : undefined
            }
          />
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-[#E9D3A1] bg-white card-elevated">
          <EmptyState
            icon={<Package className="h-5 w-5" aria-hidden="true" />}
            title={`No ${activeTab} orders`}
            description="Orders automatically move into the matching tab as soon as the Seller updates their status."
            compact
          />
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredEntries.map((entry) => {
            if (entry.kind === 'pilikart') {
              const pk = entry.order;
              const orderCode = pk.order_number || `PK-${pk.id.slice(0, 6).toUpperCase()}`;
              const thumb = pk.product_image ?? null;
              const broken = !thumb || failedThumbnails[thumb];
              const isCancelled = getUnifiedOrderTab(pk.status) === 'cancelled';
              const canReorder =
                Boolean(onReorderPilikart) &&
                (entry.tab === 'delivered' || entry.tab === 'cancelled');

              return (
                <article
                  key={entry.id}
                  onClick={() => setTrackingPilikartId(pk.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setTrackingPilikartId(pk.id);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={`View Pilikart Store order ${orderCode}`}
                  className="group overflow-hidden rounded-2xl border border-[#CBE6DA] bg-white text-left transition-all hover:border-[#0F7B55] cursor-pointer card-elevated focus:outline-none focus:ring-2 focus:ring-[#0F7B55]/35"
                >
                  {/* Header with Pilikart Store Seller Badge */}
                  <div className="flex flex-col gap-2 border-b border-[#E5F2EC] bg-[#F7FCFA] px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {renderSellerBadge('Pilikart Store')}
                      {renderStatusPill(pk.status)}
                    </div>
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6D6360]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono font-bold text-[#1A1615] truncate">
                          {orderCode}
                        </span>
                        <CopyButton value={orderCode} label="Copy" />
                      </div>
                      <span className="tabular-nums">{formatDateTime(pk.created_at)}</span>
                    </div>
                  </div>

                  {/* Product Row */}
                  <div className="flex items-center gap-3 px-4 py-3 text-[13px]">
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#E1ECE6] bg-[#F5F1EE]">
                      {!broken && thumb ? (
                        <img
                          src={thumb}
                          alt={pk.product_name}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedThumbnails((prev) => ({ ...prev, [thumb]: true }))
                          }
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#8CA89C]">
                          <Store className="h-6 w-6" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[#1A1615] line-clamp-2 leading-snug">
                        {pk.product_name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#6D6360]">
                        {[pk.color, pk.size, `Qty ${pk.quantity}`].filter(Boolean).join(' · ')}
                      </p>
                      <p className="mt-0.5 text-[11px] font-medium text-[#0F7B55]">
                        Brgy. {pk.location} · {pk.payment_method}
                      </p>
                    </div>
                    <span className="font-display text-[15px] font-extrabold text-[#B8142C] tabular-nums shrink-0">
                      {formatPeso(pk.total_php)}
                    </span>
                  </div>

                  {/* Footer */}
                  <div className="border-t border-[#E8F1EC] bg-[#FAFCFB] px-4 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex flex-wrap items-center gap-2">
                      <PilikartExpressBadge compact />
                      {isCancelled && pk.cancel_reason ? (
                        <span className="text-[11px] font-semibold text-[#B8142C] truncate">
                          {pk.cancel_reason}
                        </span>
                      ) : pk.gcash_proof_url ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#BFD7F5] bg-[#E8F1FF] px-2 py-0.5 text-[10px] font-semibold text-[#0057C2]">
                          <ImageIcon className="h-3 w-3" aria-hidden="true" />
                          <span>Receipt attached</span>
                        </span>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {canReorder && onReorderPilikart ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onReorderPilikart(pk);
                          }}
                          className="press-tactile inline-flex min-h-[30px] items-center gap-1 rounded-full border border-[#D4AF37] bg-[#FFF8E6] px-2.5 text-[11px] font-extrabold text-[#7A0918] hover:bg-[#FFF0CC] cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>Reorder</span>
                        </button>
                      ) : null}
                      <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-bold text-[#0F7B55]">
                        <span>Details</span>
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </div>
                  </div>
                </article>
              );
            }

            // Marketplace order (Pinduoduo Store or Lazada Piligayon)
            const order = entry.order;
            const isPromo = entry.seller === 'Lazada Piligayon';
            const isCancelled = order.status === 'Cancelled';
            const latestCheckpoint = resolveTrackingCheckpoints(order)[0];

            return (
              <article
                key={entry.id}
                onClick={() => setTrackingOrderId(order.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setTrackingOrderId(order.id);
                  }
                }}
                role="button"
                tabIndex={0}
                aria-label={`Track parcel ${order.order_number}`}
                className="group overflow-hidden rounded-2xl border border-[#E9D3A1] bg-white text-left transition-all hover:border-[#C59B42] cursor-pointer card-featured-gold focus:outline-none focus:ring-2 focus:ring-[#B8142C]/35"
              >
                {/* Parcel Header with Exact Seller Badge */}
                <div className="flex flex-col gap-2 border-b border-[#EFE6DC] bg-[#FFFDF9] px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {renderSellerBadge(entry.seller)}
                    {renderStatusPill(order.status)}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      className="flex flex-wrap items-center gap-1.5 text-[12px] text-[#7A6F6B] min-w-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="font-mono font-bold text-[#1A1615] truncate">
                        {order.order_number}
                      </span>
                      <CopyButton value={order.order_number} label="Copy" />
                    </div>
                    <p className="text-[11px] text-[#827874] tabular-nums">
                      {formatDateTime(order.created_at)}
                    </p>
                  </div>
                </div>

                {/* Parcel Items */}
                <div className="divide-y divide-[#F4F0ED] px-4">
                  {(order.order_items ?? []).map((item) => {
                    const thumb = item.image_url_snapshot;
                    const broken = !thumb || failedThumbnails[thumb];
                    return (
                      <div key={item.id} className="flex items-center gap-3 py-3 text-[13px]">
                        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#ECE4DC] bg-[#F5F1EE]">
                          {!broken && thumb ? (
                            <img
                              src={thumb}
                              alt={item.product_name_snapshot}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedThumbnails((prev) => ({ ...prev, [thumb]: true }))
                              }
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                              <ShoppingBag className="h-6 w-6" aria-hidden="true" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#1A1615] line-clamp-2 leading-snug">
                            {item.product_name_snapshot}
                          </p>
                          <p className="mt-0.5 text-[12px] text-[#7A6F6B]">
                            {item.variant_label_snapshot ? `${item.variant_label_snapshot} · ` : ''}
                            Qty {item.quantity}
                          </p>
                        </div>
                        {isPromo ? (
                          <div className="shrink-0 text-right">
                            <span className="block font-display text-[14px] font-extrabold text-[#B8142C] tabular-nums">
                              {PROMO_PRICE_LABEL}
                            </span>
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#0057C2]">
                              <Ticket className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>1 Ticket</span>
                            </span>
                          </div>
                        ) : (
                          <span className="font-bold text-[#1A1615] tabular-nums shrink-0">
                            {item.subtotal_points.toLocaleString()} pts
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Live Checkpoint Preview & Track Parcel CTA */}
                <div className="border-t border-[#F0EBE8] bg-[#FFFBF4] px-4 py-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2 text-[12px]">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            isCancelled
                              ? 'bg-[#B8142C]'
                              : order.status === 'Delivered'
                                ? 'bg-[#1F7A5A]'
                                : 'bg-[#B8142C]'
                          }`}
                          aria-hidden="true"
                        />
                        <p
                          className={`font-semibold truncate ${
                            order.status === 'Delivered' ? 'text-[#1F7A5A]' : 'text-[#8F0E21]'
                          }`}
                        >
                          {latestCheckpoint.status}
                        </p>
                      </div>
                      {latestCheckpoint.location || latestCheckpoint.note ? (
                        <p className="mt-0.5 pl-3.5 text-[11px] text-[#6D6360] line-clamp-1">
                          {[latestCheckpoint.location, latestCheckpoint.note]
                            .filter(Boolean)
                            .join(' — ')}
                        </p>
                      ) : null}
                    </div>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[#A99E9A] mt-0.5 group-hover:text-[#B8142C] transition-colors"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#EFE6DC]">
                    {isPromo ? (
                      <div className="flex items-center gap-1.5">
                        <span className="font-display text-[15px] font-extrabold text-[#B8142C] tabular-nums">
                          {PROMO_PRICE_LABEL} Promo
                        </span>
                        <span className="rounded-full bg-[#EAF7F1] px-2 py-0.5 text-[10px] font-bold text-[#0F7B55]">
                          Free Delivery
                        </span>
                      </div>
                    ) : (
                      <span className="font-display text-[15px] font-extrabold text-[#B8142C] tabular-nums">
                        {order.total_points.toLocaleString()} pts
                      </span>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      {order.status === 'Delivered' && !order.order_received_at ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openReviewSheet(order);
                          }}
                          className="press-tactile inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-3 text-[12px] font-bold text-white shadow-sm hover:brightness-105 cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Order Received</span>
                        </button>
                      ) : order.status === 'Delivered' && order.order_received_at ? (
                        <span className="inline-flex min-h-[32px] items-center gap-1 rounded-xl bg-[#EAF7F1] px-2.5 text-[11px] font-bold text-[#0F7B55]">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Received</span>
                        </span>
                      ) : null}
                      {canMemberCancelOrder(order.status) ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCancelReason('');
                            setCancelTarget(order);
                          }}
                          className="press-tactile inline-flex min-h-[36px] items-center rounded-xl border border-[#F2CFD4] bg-[#FDF2F3] px-3 text-[12px] font-bold text-[#B8142C] hover:bg-[#FADFE3] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Cancel Order
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setTrackingOrderId(order.id);
                        }}
                        className="press-tactile inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#E8DAC0] bg-white px-3 text-[12px] font-bold text-[#7A0918] hover:border-[#B8142C] hover:bg-[#FDF2F3] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Track Parcel</span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full-Screen Marketplace Order Detail View (Distinct layouts for Pinduoduo Store vs Lazada Piligayon) */}
      {trackingOrder ? (() => {
        const isPromo = isOrderPromo(trackingOrder);
        const sellerLabel = getOrderSeller(trackingOrder);
        const assignedCourier = trackingOrder.courier?.trim() || DEFAULT_COURIER;

        return (
          <div
            className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="parcel-tracking-title"
          >
            {/* Sticky Header */}
            <header
              className="sticky top-0 z-10 flex shrink-0 items-center gap-2.5 border-b border-[#D4AF37]/40 px-3.5 py-3 text-white"
              style={{
                background: isPromo
                  ? 'linear-gradient(155deg, #003A8C 0%, #0057C2 65%, #002F73 100%)'
                  : 'linear-gradient(155deg, #7A0918 0%, #B8142C 65%, #6E0816 100%)',
              }}
            >
              <button
                type="button"
                onClick={() => setTrackingOrderId(null)}
                aria-label="Back to My Orders"
                className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#1A1615] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="min-w-0 flex-1">
                <h2
                  id="parcel-tracking-title"
                  className="font-display text-[16px] font-bold text-white truncate"
                >
                  {sellerLabel}
                </h2>
                <p className="font-mono text-[11px] text-[#FFF5E4]/90 truncate">
                  {trackingOrder.order_number}
                </p>
              </div>
              {renderStatusPill(trackingOrder.status)}
            </header>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-4 pb-28 space-y-4">
              {/* Seller-Specific Summary Card */}
              {isPromo ? (
                <section className="rounded-2xl border border-[#BFD7F5] bg-gradient-to-br from-[#F4F8FF] to-white p-4 space-y-3 card-elevated">
                  <div className="flex items-center justify-between gap-2">
                    {renderSellerBadge('Lazada Piligayon')}
                    <span className="rounded-full border border-[#A8DDC6] bg-[#EAF7F1] px-2.5 py-0.5 text-[10px] font-bold text-[#0F7B55]">
                      Free Delivery
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-[#D4E4FA] bg-white p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#0057C2]">
                        Promo Price
                      </p>
                      <p className="mt-0.5 font-display text-[20px] font-extrabold text-[#B8142C] tabular-nums">
                        {PROMO_PRICE_LABEL}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#D4E4FA] bg-white p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#0057C2]">
                        Ticket Used
                      </p>
                      <p className="mt-0.5 inline-flex items-center gap-1 font-display text-[18px] font-extrabold text-[#1A1615] tabular-nums">
                        <Ticket className="h-4 w-4 text-[#0057C2]" aria-hidden="true" />
                        <span>1 Ticket</span>
                      </p>
                    </div>
                  </div>
                  <div className="space-y-1.5 text-[12px] text-[#334155]">
                    <div className="flex flex-wrap items-center gap-2">
                      {renderTrackingCourierBadge(assignedCourier)}
                      <span className="font-semibold text-[#1A1615]">{assignedCourier}</span>
                      <span className="text-[10px] text-[#64748B]">(Assigned by Seller)</span>
                    </div>
                    <p className="text-[11px] text-[#475569]">{PROMO_COURIER_ASSIGNED_LABEL}</p>
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 shrink-0 text-[#0057C2]" aria-hidden="true" />
                      <span>{PROMO_ORIGIN}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 shrink-0 text-[#0057C2]" aria-hidden="true" />
                      <span>
                        <strong>Estimated Delivery:</strong>{' '}
                        {trackingOrder.estimated_delivery?.trim() || PROMO_ESTIMATED_DELIVERY}
                      </span>
                    </div>
                  </div>
                </section>
              ) : (
                <section className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-3 card-featured-gold">
                  <div className="flex items-center justify-between gap-2">
                    {renderSellerBadge('Pinduoduo Store')}
                    <span className="shrink-0 rounded-full border border-[#A8DDC6] bg-[#EAF7F1] px-2.5 py-0.5 text-[10px] font-bold text-[#0F7B55]">
                      Free Delivery
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E8DAC0] bg-[#FAF5EA] px-3 py-2.5">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8A6520]">
                        Points Redeemed
                      </p>
                      <p className="font-display text-[20px] font-extrabold text-[#B8142C] tabular-nums">
                        {trackingOrder.total_points.toLocaleString()} pts
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {renderTrackingCourierBadge(assignedCourier)}
                    </div>
                  </div>
                  {trackingOrder.status !== 'Cancelled' ? (
                    <div className="space-y-1 text-[12px] text-[#5E4E33]">
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 shrink-0 text-[#B8142C]" aria-hidden="true" />
                        <span>{REWARD_ORIGIN}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 shrink-0 text-[#A97E2F]" aria-hidden="true" />
                        <span>
                          <strong className="text-[#7A5416]">Estimated Delivery:</strong>{' '}
                          {trackingOrder.estimated_delivery?.trim() ||
                            getOrderFulfillmentMeta(trackingOrder).estimatedDelivery ||
                            REWARD_ESTIMATED_DELIVERY ||
                            DEFAULT_ESTIMATED_DELIVERY}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </section>
              )}

              {/* Waybill Card */}
              <section className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-2 card-elevated">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8D5A3] bg-[#FAF3E3] px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8A6520]">
                      Waybill / Tracking Number
                    </p>
                    <p className="mt-0.5 font-mono text-[13px] font-bold text-[#B8142C] break-all">
                      {trackingOrder.tracking_number?.trim() ||
                        (trackingOrder.status === 'Cancelled'
                          ? 'Order cancelled — no waybill issued'
                          : 'Awaiting courier waybill')}
                    </p>
                  </div>
                  {trackingOrder.tracking_number?.trim() ? (
                    <CopyButton value={trackingOrder.tracking_number.trim()} label="Copy" />
                  ) : null}
                </div>
              </section>

              {/* Vertical Milestone Checkpoints Timeline */}
              <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-3 card-elevated">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-[14px] font-bold text-[#1A1615]">
                    Live Tracking Timeline
                  </h3>
                  <span className="text-[11px] font-medium text-[#827874]">Latest on top</span>
                </div>

                <ol className="relative space-y-0">
                  {resolveTrackingCheckpoints(trackingOrder).map((checkpoint, idx, arr) => {
                    const isLatest = idx === 0;
                    const isLast = idx === arr.length - 1;
                    const isDelivered =
                      isLatest &&
                      (trackingOrder.status === 'Delivered' ||
                        checkpoint.status.toLowerCase().includes('delivered'));

                    return (
                      <li
                        key={`${checkpoint.id ?? idx}-${checkpoint.timestamp}`}
                        className="relative flex gap-3.5 pb-5 last:pb-0"
                      >
                        {!isLast ? (
                          <span
                            aria-hidden="true"
                            className="absolute left-[9px] top-5 bottom-0 w-0.5 bg-[#E6DDD3]"
                          />
                        ) : null}
                        <span
                          className={`relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                            isLatest
                              ? isDelivered
                                ? 'border-[#1F7A5A] bg-[#1F7A5A] text-white ring-4 ring-[#1F7A5A]/15'
                                : 'border-[#B8142C] bg-[#B8142C] text-white ring-4 ring-[#B8142C]/15'
                              : 'border-[#D5CCC4] bg-[#F7F3EE]'
                          }`}
                        >
                          {isLatest ? (
                            <span className="h-2 w-2 rounded-full bg-white" />
                          ) : (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#B5ABA3]" />
                          )}
                        </span>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-[13px] leading-snug ${
                              isLatest
                                ? isDelivered
                                  ? 'font-bold text-[#1F7A5A]'
                                  : 'font-bold text-[#B8142C]'
                                : 'font-semibold text-[#3C3532]'
                            }`}
                          >
                            {checkpoint.status}
                          </p>
                          {checkpoint.location?.trim() ? (
                            <p className="mt-0.5 text-[12px] font-medium text-[#5E5552]">
                              {checkpoint.location.trim()}
                            </p>
                          ) : null}
                          {checkpoint.note?.trim() ? (
                            <p className="mt-0.5 text-[12px] text-[#6D6360] leading-relaxed">
                              {checkpoint.note.trim()}
                            </p>
                          ) : null}
                          <p className="mt-1 text-[11px] text-[#8D827E] tabular-nums">
                            {formatDateTime(checkpoint.timestamp)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>

              {/* Items Summary */}
              <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-2.5 card-elevated">
                <h3 className="font-display text-[13px] font-bold text-[#1A1615]">Order Items</h3>
                <div className="divide-y divide-[#F4F0ED]">
                  {(trackingOrder.order_items ?? []).map((item) => {
                    const thumb = item.image_url_snapshot;
                    const broken = !thumb || failedThumbnails[thumb];
                    return (
                      <div key={item.id} className="flex items-center gap-3 py-2.5 text-[12px]">
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[#ECE4DC] bg-[#F5F1EE]">
                          {!broken && thumb ? (
                            <img
                              src={thumb}
                              alt={item.product_name_snapshot}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedThumbnails((prev) => ({ ...prev, [thumb]: true }))
                              }
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#1A1615] line-clamp-2">
                            {item.product_name_snapshot}
                          </p>
                          <p className="text-[#7A6F6B]">
                            {item.variant_label_snapshot ? `${item.variant_label_snapshot} · ` : ''}
                            Qty {item.quantity}
                          </p>
                        </div>
                        <span className="font-bold text-[#B8142C] tabular-nums shrink-0">
                          {isPromo
                            ? `${PROMO_PRICE_LABEL}`
                            : `${item.subtotal_points.toLocaleString()} pts`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Delivery Address Card */}
              {trackingOrder.shipping_snapshot?.recipient_name ? (
                <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 text-[12px] text-[#5E5552] card-elevated">
                  <p className="inline-flex items-center gap-1.5 font-display text-[13px] font-bold text-[#1A1615]">
                    <MapPin className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
                    <span>Delivery Address</span>
                  </p>
                  <p className="mt-1.5 font-semibold text-[#1A1615]">
                    {trackingOrder.shipping_snapshot.recipient_name} ·{' '}
                    {trackingOrder.shipping_snapshot.phone_number}
                  </p>
                  <p className="mt-0.5 leading-relaxed">
                    {[
                      trackingOrder.shipping_snapshot.street_address,
                      trackingOrder.shipping_snapshot.barangay,
                      trackingOrder.shipping_snapshot.city,
                      trackingOrder.shipping_snapshot.province,
                      trackingOrder.shipping_snapshot.postal_code,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </section>
              ) : null}

              {trackingOrder.status === 'Delivered' && !trackingOrder.order_received_at ? (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => openReviewSheet(trackingOrder)}
                    className="btn-shimmer-gold press-tactile flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-4 text-[14px] font-bold text-white shadow-sm hover:brightness-105 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Order Received &amp; Leave Review</span>
                  </button>
                </div>
              ) : trackingOrder.status === 'Delivered' && trackingOrder.order_received_at ? (
                <div className="rounded-xl border border-[#A8DDC6] bg-[#EAF7F1] px-4 py-3 text-center text-[12px] font-bold text-[#0F7B55]">
                  Order received on {formatDateTime(trackingOrder.order_received_at)}
                </div>
              ) : null}

              {canMemberCancelOrder(trackingOrder.status) ? (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCancelReason('');
                      setCancelTarget(trackingOrder);
                    }}
                    className="min-h-[44px] w-full rounded-xl border border-[#F2CFD4] bg-[#FDF2F3] px-4 text-[13px] font-bold text-[#B8142C] hover:bg-[#FADFE3] transition-colors cursor-pointer"
                  >
                    Cancel Order
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        );
      })() : null}

      {/* Full-Screen Pilikart Store Order Detail View */}
      {trackingPilikartOrder ? (() => {
        const pk = trackingPilikartOrder;
        const orderCode = pk.order_number || `PK-${pk.id.slice(0, 6).toUpperCase()}`;
        const safeProof = sanitizeExternalUrl(pk.gcash_proof_url ?? null);
        const pkTab = getUnifiedOrderTab(pk.status);
        const isCancelled = pkTab === 'cancelled';
        const canReorder =
          Boolean(onReorderPilikart) && (pkTab === 'delivered' || pkTab === 'cancelled');

        return (
          <div
            className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pilikart-detail-title"
          >
            <header
              className="sticky top-0 z-10 flex shrink-0 items-center gap-2.5 border-b border-white/20 px-3.5 py-3 text-white"
              style={{
                background: 'linear-gradient(155deg, #0B6243 0%, #0F7B55 65%, #074730 100%)',
              }}
            >
              <button
                type="button"
                onClick={() => setTrackingPilikartId(null)}
                aria-label="Back to My Orders"
                className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#0F7B55] shadow-sm hover:bg-[#EAF7F1] cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="min-w-0 flex-1">
                <h2
                  id="pilikart-detail-title"
                  className="font-display text-[16px] font-bold text-white truncate"
                >
                  Pilikart Store
                </h2>
                <p className="font-mono text-[11px] text-[#E6FFF5]/90 truncate">{orderCode}</p>
              </div>
              {renderStatusPill(pk.status)}
            </header>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-4 pb-28 space-y-4">
              {/* Pilikart Express Summary */}
              <section className="rounded-2xl border border-[#CBE6DA] bg-gradient-to-br from-[#F2FAF6] to-white p-4 space-y-3 card-elevated">
                <div className="flex items-center justify-between gap-2">
                  {renderSellerBadge('Pilikart Store')}
                  <span className="rounded-full border border-[#A8DDC6] bg-[#EAF7F1] px-2.5 py-0.5 text-[10px] font-bold text-[#0F7B55]">
                    Free Delivery
                  </span>
                </div>
                <PilikartExpressBadge />
                <div className="grid grid-cols-2 gap-2.5 text-[12px]">
                  <div className="rounded-xl border border-[#DCEEE5] bg-white p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#0F7B55]">
                      Total Amount
                    </p>
                    <p className="mt-0.5 font-display text-[20px] font-extrabold text-[#B8142C] tabular-nums">
                      {formatPeso(pk.total_php)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#DCEEE5] bg-white p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#0F7B55]">
                      Payment Method
                    </p>
                    <p className="mt-1 font-display text-[13px] font-bold text-[#1A1615] leading-tight">
                      {pk.payment_method}
                    </p>
                  </div>
                </div>
                <div className="space-y-1 text-[12px] text-[#3B3330]">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 shrink-0 text-[#0F7B55]" aria-hidden="true" />
                    <span>
                      <strong>Estimated Delivery:</strong> Today - Tomorrow (Pilikart Express)
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#6D6360]">
                    <span>Placed {formatDateTime(pk.created_at)}</span>
                  </div>
                </div>
              </section>

              {isCancelled && pk.cancel_reason ? (
                <section className="rounded-2xl border border-[#F2CFD4] bg-[#FDF2F3] p-4 text-[13px] text-[#8E0E22]">
                  <p className="font-display text-[12px] font-bold uppercase tracking-wider">
                    Cancellation Reason
                  </p>
                  <p className="mt-1 font-semibold">{pk.cancel_reason}</p>
                </section>
              ) : null}

              {/* Item Card */}
              <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-2.5 card-elevated">
                <h3 className="font-display text-[13px] font-bold text-[#1A1615]">Order Item</h3>
                <div className="flex items-center gap-3 text-[13px]">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#ECE4DC] bg-[#F5F1EE]">
                    {pk.product_image ? (
                      <img
                        src={pk.product_image}
                        alt={pk.product_name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#8CA89C]">
                        <Store className="h-6 w-6" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[#1A1615] leading-snug">{pk.product_name}</p>
                    <p className="mt-0.5 text-[12px] text-[#6D6360]">
                      {[pk.color, pk.size, `Qty ${pk.quantity}`].filter(Boolean).join(' · ')}
                    </p>
                    <p className="mt-0.5 text-[12px] font-semibold text-[#B8142C] tabular-nums">
                      {formatPeso(pk.unit_price_php)} each
                    </p>
                  </div>
                </div>
              </section>

              {/* Local Delivery Details */}
              <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 text-[12px] text-[#5E5552] space-y-1.5 card-elevated">
                <p className="inline-flex items-center gap-1.5 font-display text-[13px] font-bold text-[#1A1615]">
                  <MapPin className="h-4 w-4 text-[#0F7B55]" aria-hidden="true" />
                  <span>Local Delivery Details</span>
                </p>
                <p className="font-semibold text-[#1A1615]">
                  {pk.recipient_name} · {pk.phone_number}
                </p>
                <p>
                  <strong className="text-[#1A1615]">Barangay:</strong> {pk.location}
                </p>
                <p>
                  <strong className="text-[#1A1615]">Landmark:</strong> {pk.street_address}
                </p>
                {pk.note ? (
                  <p className="italic text-[#7A6F6B]">
                    <strong className="not-italic text-[#1A1615]">Note:</strong> {pk.note}
                  </p>
                ) : null}
              </section>

              {/* Uploaded GCash Proof Thumbnail with Tap-to-Zoom */}
              {safeProof ? (
                <section className="rounded-2xl border border-[#BFD7F5] bg-[#F4F8FF] p-4 space-y-2.5 card-elevated">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-[13px] font-bold text-[#0057C2]">
                      GCash Receipt Proof
                    </h3>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0057C2]">
                      <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tap to zoom</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setZoomedProofUrl(safeProof)}
                    className="group relative block w-full overflow-hidden rounded-xl border border-[#BFD7F5] bg-white cursor-pointer"
                  >
                    <img
                      src={safeProof}
                      alt="GCash receipt proof"
                      referrerPolicy="no-referrer"
                      className="max-h-56 w-full object-contain bg-[#FAFBFD] transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                  </button>
                </section>
              ) : null}
              {canReorder && onReorderPilikart ? (
                <section className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTrackingPilikartId(null);
                      onReorderPilikart(pk);
                    }}
                    className="btn-shimmer-gold press-tactile flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-5 text-[14px] font-extrabold text-white shadow-sm cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Reorder to Pilikart Cart</span>
                  </button>
                </section>
              ) : null}
            </div>
          </div>
        );
      })() : null}

      {/* Full-Screen GCash Proof Zoom Modal */}
      {zoomedProofUrl ? (
        <div
          className="fixed inset-0 z-[70] mx-auto flex w-full max-w-[430px] flex-col bg-black/95"
          role="dialog"
          aria-modal="true"
          aria-label="GCash receipt proof preview"
          onClick={() => setZoomedProofUrl(null)}
        >
          <div className="flex shrink-0 items-center justify-between px-4 py-3 text-white">
            <span className="font-display text-[14px] font-bold">GCash Receipt Proof</span>
            <button
              type="button"
              onClick={() => setZoomedProofUrl(null)}
              aria-label="Close receipt preview"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <div
            className="flex flex-1 items-center justify-center overflow-auto p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={zoomedProofUrl}
              alt="GCash receipt full preview"
              referrerPolicy="no-referrer"
              className="max-h-full max-w-full rounded-lg object-contain"
            />
          </div>
        </div>
      ) : null}

      {/* Full-Screen Cancel Confirmation Modal */}
      {cancelTarget ? (
        <div
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="sticky top-0 z-10 flex shrink-0 items-center gap-2.5 border-b border-[#D4AF37]/40 px-3.5 py-3 text-white"
            style={{
              background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 65%, #6E0816 100%)',
            }}
          >
            <button
              type="button"
              onClick={() => setCancelTarget(null)}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-[16px] font-bold text-white truncate">
                Cancel {cancelTarget.order_number}?
              </h3>
              <p className="text-[11px] text-[#FFF5E4]/85 truncate">
                Automatic stock release &amp; Ticket/Points refund
              </p>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-5 pb-28 space-y-4">
            <p className="text-[14px] text-[#5E5552] leading-relaxed">
              Your reserved stock will be released and your paid{' '}
              <strong className="font-semibold text-[#1A1615]">Tickets</strong> (for Promo) or{' '}
              <strong className="font-semibold text-[#1A1615]">Points</strong> (for Rewards) will be
              refunded automatically to your balance.
            </p>
            <div>
              <label className="mb-1.5 block text-[12px] font-semibold text-[#1A1615]">
                Reason for cancellation <span className="font-normal text-[#827874]">(optional)</span>
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Tell us why you're cancelling"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
              />
            </div>
          </div>

          <div className="shrink-0 border-t border-[#E9DFD5] bg-white px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))] flex gap-2.5">
            <button
              type="button"
              onClick={() => setCancelTarget(null)}
              className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] bg-white text-[13px] font-semibold text-[#1A1615] cursor-pointer"
            >
              Keep Order
            </button>
            <button
              type="button"
              disabled={cancelling}
              onClick={handleConfirmCancel}
              className="min-h-[44px] flex-1 rounded-xl bg-[#B8142C] text-[13px] font-semibold text-white hover:bg-[#990F23] disabled:opacity-60 cursor-pointer"
            >
              {cancelling ? 'Refunding…' : 'Confirm Cancel'}
            </button>
          </div>
        </div>
      ) : null}

      {/* Full-Screen Order Received & Verified Buyer Review Sheet */}
      {reviewTarget ? (
        <div
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm order received and leave review"
        >
          <div
            className="sticky top-0 z-10 flex shrink-0 items-center gap-2.5 border-b border-[#D4AF37]/40 px-3.5 py-3 text-white"
            style={{
              background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 65%, #6E0816 100%)',
            }}
          >
            <button
              type="button"
              disabled={submittingReview}
              onClick={() => setReviewTarget(null)}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-[16px] font-bold text-white truncate">
                Order Received
              </h3>
              <p className="text-[11px] text-[#FFF5E4]/85 truncate font-mono">
                {reviewTarget.order_number}
              </p>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-4 pb-28 space-y-4">
            <div className="rounded-2xl border border-[#E9D3A1] bg-[#FAF5EA] p-3.5 text-[12px] text-[#5E4E33]">
              Confirm you received your parcel safely! You can confirm receipt right away or share a
              verified buyer review (appears after Seller approval).
            </div>

            {reviewTarget.order_items?.[0] ? (
              <div className="flex items-center gap-3 rounded-2xl border border-[#E9E4E1] bg-white p-3">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[#ECE4DC] bg-[#F5F1EE]">
                  {reviewTarget.order_items[0].image_url_snapshot ? (
                    <img
                      src={reviewTarget.order_items[0].image_url_snapshot}
                      alt={reviewTarget.order_items[0].product_name_snapshot}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                      <ShoppingBag className="h-5 w-5" aria-hidden="true" />
                    </div>
                  )}
                </div>
                <p className="min-w-0 flex-1 text-[13px] font-bold text-[#1A1615] line-clamp-2">
                  {reviewTarget.order_items[0].product_name_snapshot}
                </p>
              </div>
            ) : null}

            {/* 1–5 Star Rating */}
            <div className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-2.5">
              <p className="font-display text-[13px] font-bold text-[#1A1615]">Rate This Item</p>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    aria-label={`${star} star${star > 1 ? 's' : ''}`}
                    onClick={() => setReviewRating(star)}
                    className="press-tactile flex h-11 w-11 items-center justify-center rounded-xl border border-[#E9DFD5] bg-[#FFFDF9] cursor-pointer"
                  >
                    <Star
                      className={`h-6 w-6 ${
                        star <= reviewRating
                          ? 'fill-[#D4AF37] text-[#D4AF37]'
                          : 'text-[#D6CCC4]'
                      }`}
                    />
                  </button>
                ))}
                <span className="ml-1 font-display text-[14px] font-bold text-[#7A0918] tabular-nums">
                  {reviewRating}.0 / 5
                </span>
              </div>
            </div>

            {/* Review Comment */}
            <div className="space-y-1.5">
              <label
                htmlFor="buyer-review-comment"
                className="block text-[12px] font-semibold text-[#1A1615]"
              >
                Write a short message <span className="font-normal text-[#827874]">(optional)</span>
              </label>
              <textarea
                id="buyer-review-comment"
                rows={3}
                maxLength={600}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share quality, delivery speed, or packaging feedback…"
                className="w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 py-2.5 text-[13px] text-[#1A1615] leading-relaxed focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
              />
            </div>

            {/* Photo or Video Upload / URL */}
            <div className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-[13px] font-bold text-[#1A1615]">
                  Add Photo or Video <span className="font-normal text-[#827874]">(optional)</span>
                </p>
                {reviewMediaUrl ? (
                  <button
                    type="button"
                    onClick={() => {
                      setReviewMediaUrl('');
                      setReviewUploadSummary(null);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B8142C] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="press-tactile flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#E9D3A1] bg-[#FAF5EA] px-3 text-[12px] font-semibold text-[#70531E] hover:bg-[#F3E7CC]">
                  <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{uploadingReviewMedia ? 'Uploading…' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingReviewMedia}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      void handleReviewFileChange(file);
                    }}
                  />
                </label>

                <label className="press-tactile flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#DDD6D2] bg-white px-3 text-[12px] font-semibold text-[#4C4340] hover:bg-[#FAF7F5]">
                  <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{uploadingReviewMedia ? 'Uploading…' : 'Upload Video'}</span>
                  <input
                    type="file"
                    accept="video/*"
                    disabled={uploadingReviewMedia}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      void handleReviewFileChange(file);
                    }}
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <input
                  type="url"
                  value={reviewMediaUrl}
                  onChange={(e) => setReviewMediaUrl(e.target.value)}
                  placeholder="Or paste https:// photo/video link"
                  className="h-10 w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3 text-[12px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                />
                {reviewMediaUrl.trim() ? (
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="text-[#7A6F6B]">Link type:</span>
                    <button
                      type="button"
                      onClick={() => setReviewMediaType('photo')}
                      className={`rounded-md px-2 py-0.5 font-semibold cursor-pointer ${
                        reviewMediaType === 'photo'
                          ? 'bg-[#B8142C] text-white'
                          : 'bg-[#F2ECE6] text-[#5E5552]'
                      }`}
                    >
                      Photo
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewMediaType('video')}
                      className={`rounded-md px-2 py-0.5 font-semibold cursor-pointer ${
                        reviewMediaType === 'video'
                          ? 'bg-[#B8142C] text-white'
                          : 'bg-[#F2ECE6] text-[#5E5552]'
                      }`}
                    >
                      Video
                    </button>
                  </div>
                ) : null}
              </div>

              {reviewUploadSummary ? (
                <p className="text-[11px] font-medium text-[#0F7B55]">{reviewUploadSummary}</p>
              ) : null}

              {sanitizeExternalUrl(reviewMediaUrl) ? (
                <div className="overflow-hidden rounded-xl border border-[#E5DDD5] bg-[#F5F1EE]">
                  {reviewMediaType === 'video' ? (
                    <video
                      src={sanitizeExternalUrl(reviewMediaUrl) ?? undefined}
                      controls
                      playsInline
                      className="max-h-48 w-full bg-black"
                    />
                  ) : (
                    <img
                      src={sanitizeExternalUrl(reviewMediaUrl) ?? undefined}
                      alt="Review preview"
                      referrerPolicy="no-referrer"
                      className="max-h-48 w-full object-cover"
                    />
                  )}
                </div>
              ) : null}
            </div>

            {reviewError ? <StatusNotice tone="warning" message={reviewError} /> : null}
          </div>

          <div className="shrink-0 border-t border-[#E9DFD5] bg-white px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))] space-y-2">
            <button
              type="button"
              disabled={submittingReview || uploadingReviewMedia}
              onClick={() => void handleSubmitOrderReceived(true)}
              className="btn-shimmer-gold press-tactile flex min-h-[46px] w-full items-center justify-center rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-4 text-[14px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer"
            >
              {submittingReview ? 'Submitting…' : 'Confirm Received & Submit Review'}
            </button>
            <button
              type="button"
              disabled={submittingReview || uploadingReviewMedia}
              onClick={() => void handleSubmitOrderReceived(false)}
              className="min-h-[40px] w-full rounded-xl border border-[#DDD6D2] bg-white px-4 text-[12px] font-semibold text-[#5E5552] hover:bg-[#FAF7F5] disabled:opacity-60 cursor-pointer"
            >
              Confirm Receipt Only (Skip Review)
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
