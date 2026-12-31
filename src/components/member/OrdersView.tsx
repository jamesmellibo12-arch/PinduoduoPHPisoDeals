import { useState } from 'react';
import { ArrowLeft, Check, ChevronDown, ChevronUp, Clock, MapPin, Package, ShoppingBag, Truck } from 'lucide-react';
import { CopyButton } from '../CopyButton';
import { EmptyState } from '../EmptyState';
import { JntExpressBadge } from '../JntExpressBadge';
import { StatusNotice } from '../StatusNotice';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { cancelMyOrder } from '../../services/memberService';
import {
  DEFAULT_ESTIMATED_DELIVERY,
  ORDER_TIMELINE_STEPS,
  type OrderWithItems,
} from '../../types/domain';

interface OrdersViewProps {
  orders: OrderWithItems[];
  loading: boolean;
  onOrderChanged: () => Promise<void>;
  onBrowseRewards?: () => void;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-PH', {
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

export function OrdersView({
  orders,
  loading,
  onOrderChanged,
  onBrowseRewards,
}: OrdersViewProps) {
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<OrderWithItems | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [failedThumbnails, setFailedThumbnails] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );

  useBackNavigation(Boolean(expandedOrderId), () => setExpandedOrderId(null));
  useBackNavigation(Boolean(cancelTarget) && !cancelling, () => setCancelTarget(null));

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

      setFeedback({
        tone: 'neutral',
        message: `Order ${result.data.order_number} cancelled. +${result.data.refunded_points.toLocaleString()} pts refunded.`,
      });
      setCancelTarget(null);
      setCancelReason('');
      await onOrderChanged();
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-4">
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
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const isExpanded = expandedOrderId === order.id;
            const currentStepIndex = ORDER_TIMELINE_STEPS.indexOf(order.status);
            const isCancelled = order.status === 'Cancelled';
            const timelineEntries = Array.isArray(order.status_timeline)
              ? order.status_timeline
              : [];
            const timestampByStatus = new Map<string, { timestamp: string; note?: string }>();
            timelineEntries.forEach((entry) => {
              timestampByStatus.set(entry.status, {
                timestamp: entry.timestamp,
                note: entry.note,
              });
            });

            return (
              <article
                key={order.id}
                className="overflow-hidden rounded-2xl border border-[#E9D3A1] bg-white card-featured-gold"
              >
                {/* Parcel Header */}
                <div className="flex flex-col gap-2.5 border-b border-[#EFE6DC] bg-[#FFFDF9] px-4 py-3.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#7A6F6B]">
                      <span className="font-mono font-bold text-[#1A1615]">
                        {order.order_number}
                      </span>
                      <CopyButton value={order.order_number} label="Copy ID" />
                      <span aria-hidden="true">·</span>
                      <span>{formatDateTime(order.created_at)}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          isCancelled
                            ? 'bg-[#FDF2F3] text-[#B8142C]'
                            : order.status === 'Delivered'
                              ? 'bg-[#EAF7F1] text-[#1F7A5A]'
                              : 'bg-[#FAF5EA] text-[#8A6520] border border-[#E8DAC0]'
                        }`}
                      >
                        {order.status}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="font-display text-[17px] font-extrabold text-[#B8142C] tabular-nums">
                      {order.total_points.toLocaleString()} pts
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#E8DAC0] bg-[#FAF5EA] px-3 text-[12px] font-semibold text-[#1A1615] hover:border-[#B8142C] hover:text-[#B8142C] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>{isExpanded ? 'Hide Timeline' : 'Track Parcel'}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Parcel Product Items with Snapshot Thumbnail */}
                <div className="divide-y divide-[#F4F0ED] px-4">
                  {(order.order_items ?? []).map((item) => {
                    const thumb = item.image_url_snapshot;
                    const broken = !thumb || failedThumbnails[thumb];
                    return (
                      <div key={item.id} className="flex items-center gap-3 py-3.5 text-[13px]">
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
                            Qty {item.quantity} · {item.unit_points_price.toLocaleString()} pts each
                          </p>
                        </div>
                        <span className="font-bold text-[#1A1615] tabular-nums shrink-0">
                          {item.subtotal_points.toLocaleString()} pts
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Always-Visible Highlighted Tracking Number & Delivery Estimate Strip */}
                <div className="border-t border-[#F0EBE8] px-4 py-3 bg-[#FFFBF4] space-y-2">
                  {order.courier || order.tracking_number ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8D5A3] bg-[#FAF3E3] px-3.5 py-2.5 text-[13px]">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        {(order.courier ?? '').toLowerCase().includes('j&t') ? (
                          <JntExpressBadge compact />
                        ) : (
                          <Truck className="h-4 w-4 shrink-0 text-[#B8142C]" aria-hidden="true" />
                        )}
                        <span className="font-bold text-[#1A1615]">
                          {order.courier || 'Courier'}
                        </span>
                        {order.tracking_number ? (
                          <>
                            <span aria-hidden="true" className="text-[#C7B99D]">·</span>
                            <span className="font-mono font-bold text-[#B8142C] break-all">
                              {order.tracking_number}
                            </span>
                          </>
                        ) : null}
                      </div>
                      {order.tracking_number ? (
                        <CopyButton value={order.tracking_number} label="Copy" />
                      ) : null}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl border border-dashed border-[#DFD6CC] bg-[#FAF8F5] px-3.5 py-2.5 text-[12px] text-[#7A6F6B]">
                      <Truck className="h-4 w-4 shrink-0 text-[#A89E99]" aria-hidden="true" />
                      <span>
                        {isCancelled
                          ? 'Order cancelled — no parcel tracking issued.'
                          : 'Awaiting tracking number from Admin'}
                      </span>
                    </div>
                  )}

                  {!isCancelled ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E9D3A1]/70 bg-white px-3 py-2 text-[12px] text-[#5E4E33]">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-[#A97E2F]" aria-hidden="true" />
                        <span className="font-bold text-[#7A5416]">
                          {order.estimated_delivery?.trim() || DEFAULT_ESTIMATED_DELIVERY}
                        </span>
                      </span>
                      <span className="rounded-full border border-[#A8DDC6] bg-[#EAF7F1] px-2 py-0.5 text-[10px] font-bold text-[#0F7B55]">
                        Free Delivery
                      </span>
                    </div>
                  ) : null}
                </div>

                {/* Expanded Vertical Delivery Progress Stepper */}
                {isExpanded ? (
                  <div className="border-t border-[#EFE6DC] bg-[#FAF8F5] p-4 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedOrderId(null)}
                        className="press-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#DDD6D2] bg-white px-3.5 text-[12px] font-bold text-[#1A1615] hover:border-[#B8142C] hover:text-[#B8142C] cursor-pointer"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Back</span>
                      </button>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#827874]">
                        Parcel Details
                      </span>
                    </div>
                    {!isCancelled ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[12px] font-bold uppercase tracking-wider text-[#7A6F6B]">
                            Delivery Progress
                          </p>
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#E8DAC0] bg-[#FAF5EA] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5416]">
                            <Clock className="h-3 w-3 text-[#A97E2F]" aria-hidden="true" />
                            <span>
                              {order.estimated_delivery?.trim() || DEFAULT_ESTIMATED_DELIVERY}
                            </span>
                          </span>
                        </div>
                        <ol className="relative space-y-0">
                          {ORDER_TIMELINE_STEPS.map((step, index) => {
                            const reached = currentStepIndex >= index;
                            const isCurrent = currentStepIndex === index;
                            const isLast = index === ORDER_TIMELINE_STEPS.length - 1;
                            const recorded = timestampByStatus.get(step);

                            return (
                              <li key={step} className="relative flex gap-3 pb-4 last:pb-0">
                                {!isLast ? (
                                  <span
                                    aria-hidden="true"
                                    className={`absolute left-[9px] top-5 bottom-0 w-0.5 ${
                                      currentStepIndex > index ? 'bg-[#B8142C]' : 'bg-[#DDD5CE]'
                                    }`}
                                  />
                                ) : null}
                                <span
                                  className={`relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                                    isCurrent
                                      ? 'border-[#B8142C] bg-[#B8142C] text-white ring-4 ring-[#B8142C]/15'
                                      : reached
                                        ? 'border-[#B8142C] bg-[#B8142C] text-white'
                                        : 'border-[#CFC7C2] bg-white text-transparent'
                                  }`}
                                >
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p
                                    className={`text-[13px] leading-tight ${
                                      isCurrent
                                        ? 'font-bold text-[#B8142C]'
                                        : reached
                                          ? 'font-semibold text-[#1A1615]'
                                          : 'text-[#8D827E]'
                                    }`}
                                  >
                                    {step}
                                  </p>
                                  {recorded ? (
                                    <p className="mt-0.5 text-[11px] text-[#6D6360]">
                                      {formatDateTime(recorded.timestamp)}
                                      {recorded.note ? ` — ${recorded.note}` : ''}
                                    </p>
                                  ) : null}
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    ) : null}

                    {/* Recorded Event Log (only actual Admin/system events) */}
                    {timelineEntries.length > 0 ? (
                      <div className="space-y-2 border-t border-[#E6DDD3] pt-4">
                        <p className="text-[12px] font-bold uppercase tracking-wider text-[#7A6F6B]">
                          Status History
                        </p>
                        <div className="space-y-2">
                          {[...timelineEntries].reverse().map((entry, idx) => (
                            <div
                              key={idx}
                              className="rounded-xl border border-[#ECE4DC] bg-white px-3 py-2 text-[12px] text-[#5E5552]"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span className="font-bold text-[#1A1615]">{entry.status}</span>
                                <span className="text-[11px] text-[#7A6F6B]">
                                  {formatDateTime(entry.timestamp)}
                                </span>
                              </div>
                              {entry.note ? <p className="mt-0.5 text-[#6D6360]">{entry.note}</p> : null}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {order.shipping_snapshot?.recipient_name ? (
                      <div className="border-t border-[#E6DDD3] pt-4 text-[12px] text-[#5E5552]">
                        <p className="inline-flex items-center gap-1.5 font-bold text-[#1A1615]">
                          <MapPin className="h-3.5 w-3.5 text-[#B8142C]" aria-hidden="true" />
                          <span>Delivery Address</span>
                        </p>
                        <p className="mt-1 font-medium text-[#1A1615]">
                          {order.shipping_snapshot.recipient_name} ·{' '}
                          {order.shipping_snapshot.phone_number}
                        </p>
                        <p className="mt-0.5">
                          {[
                            order.shipping_snapshot.street_address,
                            order.shipping_snapshot.barangay,
                            order.shipping_snapshot.city,
                            order.shipping_snapshot.province,
                            order.shipping_snapshot.postal_code,
                          ]
                            .filter(Boolean)
                            .join(', ')}
                        </p>
                      </div>
                    ) : null}

                    {order.status === 'Pending' ? (
                      <div className="flex justify-end border-t border-[#E6DDD3] pt-4">
                        <button
                          type="button"
                          onClick={() => setCancelTarget(order)}
                          className="min-h-[40px] rounded-xl border border-[#F2CFD4] bg-[#FDF2F3] px-4 text-[13px] font-semibold text-[#B8142C] hover:bg-[#FADFE3] transition-colors cursor-pointer"
                        >
                          Cancel Order &amp; Refund
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {cancelTarget ? (
        <div
          className="fixed inset-0 z-50 mx-auto flex h-dvh w-full max-w-[430px] flex-col overflow-hidden bg-[#FFFDF9] shadow-2xl"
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
                Automatic stock release &amp; points refund
              </p>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-5 space-y-4">
            <p className="text-[14px] text-[#5E5552] leading-relaxed">
              Your stock reservation will be released and{' '}
              <strong className="font-semibold text-[#1A1615] tabular-nums">
                {cancelTarget.total_points.toLocaleString()} pts
              </strong>{' '}
              will be refunded automatically to your balance.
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
