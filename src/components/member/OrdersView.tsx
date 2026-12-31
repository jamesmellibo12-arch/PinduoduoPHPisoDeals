import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  MapPin,
  Package,
  ShoppingBag,
  Truck,
  XCircle,
} from 'lucide-react';
import { CopyButton } from '../CopyButton';
import { EmptyState } from '../EmptyState';
import { JntExpressBadge } from '../JntExpressBadge';
import { StatusNotice } from '../StatusNotice';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { cancelMyOrder } from '../../services/memberService';
import { getCategoryFulfillmentMeta } from '../../config/categoryMeta';
import {
  DEFAULT_COURIER,
  DEFAULT_ESTIMATED_DELIVERY,
  type OrderStatus,
  type OrderWithItems,
  type ProductWithDetails,
  type TrackingCheckpoint,
} from '../../types/domain';

type OrderTabKey = 'processing' | 'shipped' | 'delivered' | 'cancelled';

interface OrdersViewProps {
  orders: OrderWithItems[];
  products?: ProductWithDetails[];
  loading: boolean;
  onOrderChanged: () => Promise<void>;
  onBrowseRewards?: () => void;
  onOverlayChange?: (open: boolean) => void;
}

const PROCESSING_STATUSES = new Set<OrderStatus>([
  'Pending',
  'Confirmed',
  'Processing',
  'Packed',
]);

const SHIPPED_STATUSES = new Set<OrderStatus>([
  'Shipped',
  'In Transit',
  'Arrived at Destination Country',
  'Arrived at Local Sorting Facility',
  'Out for Delivery',
]);

function getOrderTab(status: OrderStatus): OrderTabKey {
  if (status === 'Cancelled') return 'cancelled';
  if (status === 'Delivered') return 'delivered';
  if (SHIPPED_STATUSES.has(status)) return 'shipped';
  if (PROCESSING_STATUSES.has(status)) return 'processing';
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
          ? 'This order was cancelled and points were refunded.'
          : 'Order received and being prepared for fulfillment.',
      timestamp: order.updated_at || order.created_at,
    },
  ];
}

export function OrdersView({
  orders,
  products = [],
  loading,
  onOrderChanged,
  onBrowseRewards,
  onOverlayChange,
}: OrdersViewProps) {
  const [activeTab, setActiveTab] = useState<OrderTabKey>('processing');
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<OrderWithItems | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [failedThumbnails, setFailedThumbnails] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );

  const productById = useMemo(() => {
    const map = new Map<string, ProductWithDetails>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const getOrderFulfillmentMeta = (order: OrderWithItems) => {
    const firstProductId = order.order_items?.[0]?.product_id;
    const matched = firstProductId ? productById.get(firstProductId) : undefined;
    return getCategoryFulfillmentMeta(matched?.category);
  };

  const trackingOrder = useMemo(
    () => (trackingOrderId ? orders.find((o) => o.id === trackingOrderId) ?? null : null),
    [orders, trackingOrderId],
  );

  useEffect(() => {
    onOverlayChange?.(Boolean(trackingOrder) || Boolean(cancelTarget));
    return () => {
      onOverlayChange?.(false);
    };
  }, [cancelTarget, onOverlayChange, trackingOrder]);

  useBackNavigation(Boolean(cancelTarget) && !cancelling, () => setCancelTarget(null));
  useBackNavigation(Boolean(trackingOrder) && !cancelTarget, () => setTrackingOrderId(null));

  const tabCounts = useMemo(() => {
    const counts: Record<OrderTabKey, number> = {
      processing: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0,
    };
    orders.forEach((order) => {
      counts[getOrderTab(order.status)] += 1;
    });
    return counts;
  }, [orders]);

  const filteredOrders = useMemo(
    () => orders.filter((order) => getOrderTab(order.status) === activeTab),
    [activeTab, orders],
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

      const refundSummary =
        result.data.currency === 'coins' && result.data.refunded_coins > 0
          ? `+${result.data.refunded_coins.toLocaleString()} Coins refunded.`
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

  const renderStatusPill = (status: OrderStatus) => {
    if (status === 'Cancelled') {
      return (
        <span className="inline-flex items-center rounded-full bg-[#FDF2F3] px-2.5 py-0.5 text-[11px] font-bold text-[#B8142C]">
          {status}
        </span>
      );
    }
    if (status === 'Delivered') {
      return (
        <span className="inline-flex items-center rounded-full bg-[#EAF7F1] px-2.5 py-0.5 text-[11px] font-bold text-[#1F7A5A]">
          {status}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-full border border-[#E8DAC0] bg-[#FAF5EA] px-2.5 py-0.5 text-[11px] font-bold text-[#8A6520]">
        {status}
      </span>
    );
  };

  return (
    <div className="space-y-3.5">
      {/* Shopee / Lazada-Style 4-Icon Horizontal Order Status Tabs */}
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
                      isActive
                        ? 'bg-[#B8142C] text-white'
                        : 'bg-[#E9DFD5] text-[#5E4E33]'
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
      ) : orders.length === 0 ? (
        <div className="animate-fade-up rounded-2xl border border-[#E9D3A1] bg-white card-featured-gold">
          <EmptyState
            icon={<Package className="h-5 w-5" aria-hidden="true" />}
            title="No redemption orders yet"
            description="When you redeem an item in the Rewards Shop, your order details and shipping timeline will appear here."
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
      ) : filteredOrders.length === 0 ? (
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
          {filteredOrders.map((order) => {
            const isCancelled = order.status === 'Cancelled';
            const latestCheckpoint = resolveTrackingCheckpoints(order)[0];

            return (
              <article
                key={order.id}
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
                {/* Parcel Header */}
                <div className="flex flex-col gap-2 border-b border-[#EFE6DC] bg-[#FFFDF9] px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="flex flex-wrap items-center gap-1.5 text-[12px] text-[#7A6F6B] min-w-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="font-mono font-bold text-[#1A1615] truncate">
                        {order.order_number}
                      </span>
                      <CopyButton value={order.order_number} label="Copy" />
                    </div>
                    {renderStatusPill(order.status)}
                  </div>
                  <p className="text-[11px] text-[#827874]">{formatDateTime(order.created_at)}</p>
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
                        <span className="font-bold text-[#1A1615] tabular-nums shrink-0">
                          {item.subtotal_points.toLocaleString()} pts
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Compact Live Checkpoint Preview & Track Parcel CTA */}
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
                            order.status === 'Delivered'
                              ? 'text-[#1F7A5A]'
                              : 'text-[#8F0E21]'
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
                    <span className="font-display text-[15px] font-extrabold text-[#B8142C] tabular-nums">
                      {order.total_points.toLocaleString()} pts
                    </span>
                    <div className="flex items-center gap-2">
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

      {/* Full-Screen Lazada / Shopee-Style Parcel Tracking View */}
      {trackingOrder ? (
        <div
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="parcel-tracking-title"
        >
          {/* Sticky Crimson Header */}
          <header
            className="sticky top-0 z-10 flex shrink-0 items-center gap-2.5 border-b border-[#D4AF37]/40 px-3.5 py-3 text-white"
            style={{
              background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 65%, #6E0816 100%)',
            }}
          >
            <button
              type="button"
              onClick={() => setTrackingOrderId(null)}
              aria-label="Back to My Orders"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h2
                id="parcel-tracking-title"
                className="font-display text-[16px] font-bold text-white truncate"
              >
                Parcel Tracking
              </h2>
              <p className="font-mono text-[11px] text-[#FFF5E4]/90 truncate">
                {trackingOrder.order_number}
              </p>
            </div>
            {renderStatusPill(trackingOrder.status)}
          </header>

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-4 pb-28 space-y-4">
            {/* Courier, Waybill & Delivery Estimate Card */}
            <section className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-3 card-featured-gold">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <JntExpressBadge compact />
                  <span className="font-display text-[14px] font-bold text-[#1A1615] truncate">
                    {trackingOrder.courier?.trim() || DEFAULT_COURIER}
                  </span>
                </div>
                {trackingOrder.status !== 'Cancelled' ? (
                  <span className="shrink-0 rounded-full border border-[#A8DDC6] bg-[#EAF7F1] px-2.5 py-0.5 text-[10px] font-bold text-[#0F7B55]">
                    Free Delivery
                  </span>
                ) : null}
              </div>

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

              {trackingOrder.status !== 'Cancelled' ? (
                <div className="space-y-1 text-[12px] text-[#5E4E33]">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 shrink-0 text-[#A97E2F]" aria-hidden="true" />
                    <span>
                      <strong className="text-[#7A5416]">Estimated Delivery:</strong>{' '}
                      {trackingOrder.estimated_delivery?.trim() ||
                        getOrderFulfillmentMeta(trackingOrder).estimatedDelivery ||
                        DEFAULT_ESTIMATED_DELIVERY}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-[#B8142C]" aria-hidden="true" />
                    <span>{getOrderFulfillmentMeta(trackingOrder).origin}</span>
                  </div>
                </div>
              ) : null}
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

            {/* Reward Items Summary */}
            <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-2.5 card-elevated">
              <h3 className="font-display text-[13px] font-bold text-[#1A1615]">
                Order Items
              </h3>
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
                        {item.subtotal_points.toLocaleString()} pts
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
                Automatic stock release &amp; Coins/Points refund
              </p>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-5 pb-28 space-y-4">
            <p className="text-[14px] text-[#5E5552] leading-relaxed">
              Your reserved stock will be released and your paid{' '}
              <strong className="font-semibold text-[#1A1615]">Coins</strong> (for Piso Deals) or{' '}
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
    </div>
  );
}
