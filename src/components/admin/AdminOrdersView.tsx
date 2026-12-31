import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Clock,
  Package,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
} from 'lucide-react';
import { CopyButton } from '../CopyButton';
import { EmptyState } from '../EmptyState';
import { JntExpressBadge } from '../JntExpressBadge';
import { StatusNotice } from '../StatusNotice';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { adminCancelAndRefundOrder, adminUpdateOrderStatus } from '../../services/adminService';
import {
  COURIER_OPTIONS,
  DEFAULT_COURIER,
  DEFAULT_ESTIMATED_DELIVERY,
  ORDER_TIMELINE_STEPS,
  type OrderStatus,
  type OrderWithItems,
  type TrackingCheckpoint,
} from '../../types/domain';

interface AdminOrdersViewProps {
  orders: OrderWithItems[];
  onChanged: () => Promise<void>;
}

const ALL_STATUSES: OrderStatus[] = [...ORDER_TIMELINE_STEPS, 'Cancelled'];

function toLocalDateTimeInput(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
}

function fromLocalDateTimeInput(value: string, fallbackIso: string): string {
  if (!value) return fallbackIso;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return fallbackIso;
  return parsed.toISOString();
}

export function AdminOrdersView({ orders, onChanged }: AdminOrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [editingOrder, setEditingOrder] = useState<OrderWithItems | null>(null);
  const [nextStatus, setNextStatus] = useState<OrderStatus>('Confirmed');
  const [courier, setCourier] = useState(DEFAULT_COURIER);
  const [trackingNumber, setTrackingNumber] = useState('');
  const [estimatedDelivery, setEstimatedDelivery] = useState(DEFAULT_ESTIMATED_DELIVERY);
  const [note, setNote] = useState('');
  const [checkpoints, setCheckpoints] = useState<TrackingCheckpoint[]>([]);
  const [busy, setBusy] = useState(false);
  const [refundTarget, setRefundTarget] = useState<OrderWithItems | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [failedThumbnails, setFailedThumbnails] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );

  useBackNavigation(Boolean(editingOrder) && !busy, () => setEditingOrder(null));
  useBackNavigation(Boolean(refundTarget) && !busy, () => setRefundTarget(null));

  const filtered = useMemo(
    () => (statusFilter === 'all' ? orders : orders.filter((o) => o.status === statusFilter)),
    [orders, statusFilter],
  );

  const openEditor = (order: OrderWithItems) => {
    setEditingOrder(order);
    setNextStatus(order.status === 'Cancelled' ? 'Cancelled' : order.status);
    setCourier(order.courier?.trim() || DEFAULT_COURIER);
    setTrackingNumber(order.tracking_number ?? '');
    setEstimatedDelivery(order.estimated_delivery?.trim() || DEFAULT_ESTIMATED_DELIVERY);
    setNote('');

    const existing = Array.isArray(order.tracking_timeline)
      ? order.tracking_timeline
      : [];
    if (existing.length > 0) {
      setCheckpoints(
        existing.map((cp, idx) => ({
          id: cp.id || `cp-${idx}-${Date.now()}`,
          status: cp.status ?? '',
          location: cp.location ?? '',
          note: cp.note ?? '',
          timestamp: cp.timestamp || new Date().toISOString(),
        })),
      );
    } else if (Array.isArray(order.status_timeline) && order.status_timeline.length > 0) {
      setCheckpoints(
        [...order.status_timeline].reverse().map((entry, idx) => ({
          id: `legacy-${idx}-${Date.now()}`,
          status: entry.status ?? '',
          location: '',
          note: entry.note ?? '',
          timestamp: entry.timestamp || new Date().toISOString(),
        })),
      );
    } else {
      setCheckpoints([]);
    }
  };

  const handleAddCheckpoint = () => {
    const newItem: TrackingCheckpoint = {
      id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      status: nextStatus,
      location: '',
      note: note.trim(),
      timestamp: new Date().toISOString(),
    };
    setCheckpoints((prev) => [newItem, ...prev]);
  };

  const handleUpdateCheckpoint = (
    id: string,
    patch: Partial<Pick<TrackingCheckpoint, 'status' | 'location' | 'note' | 'timestamp'>>,
  ) => {
    setCheckpoints((prev) =>
      prev.map((cp) => (cp.id === id ? { ...cp, ...patch } : cp)),
    );
  };

  const handleMoveCheckpoint = (index: number, direction: -1 | 1) => {
    setCheckpoints((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  };

  const handleDeleteCheckpoint = (id: string) => {
    setCheckpoints((prev) => prev.filter((cp) => cp.id !== id));
  };

  const handleSaveStatus = async () => {
    if (!editingOrder) return;
    if (nextStatus === 'Cancelled') {
      setRefundTarget(editingOrder);
      setRefundReason(note);
      setEditingOrder(null);
      return;
    }

    setBusy(true);
    try {
      const res = await adminUpdateOrderStatus({
        orderId: editingOrder.id,
        status: nextStatus,
        courier: courier.trim() || DEFAULT_COURIER,
        trackingNumber,
        estimatedDelivery: estimatedDelivery.trim() || DEFAULT_ESTIMATED_DELIVERY,
        trackingTimeline: checkpoints,
        note,
      });

      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Order update failed.' });
        return;
      }

      setFeedback({
        tone: res.data?.warning ? 'warning' : 'neutral',
        message:
          res.data?.warning ?? `Order ${editingOrder.order_number} updated to ${nextStatus}.`,
      });
      setEditingOrder(null);
      await onChanged();
    } catch (err) {
      setFeedback({
        tone: 'warning',
        message: err instanceof Error ? err.message : 'Order update failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const executeCancelRefund = async () => {
    if (!refundTarget) return;
    setBusy(true);
    try {
      const res = await adminCancelAndRefundOrder(
        refundTarget.id,
        refundReason.trim() || 'Out of stock',
      );
      if (res.status !== 'success' || !res.data) {
        setFeedback({ tone: 'warning', message: res.message ?? 'Cancel/refund failed.' });
      } else {
        const refundSummary =
          res.data.currency === 'coins' && res.data.refunded_coins > 0
            ? `+${res.data.refunded_coins.toLocaleString()} Coins refunded`
            : `+${res.data.refunded_points.toLocaleString()} pts refunded`;
        setFeedback({
          tone: 'neutral',
          message: `Order ${res.data.order_number} cancelled. ${refundSummary} and stock restored.`,
        });
        await onChanged();
      }
      setRefundTarget(null);
      setRefundReason('');
    } catch (err) {
      setFeedback({
        tone: 'warning',
        message: err instanceof Error ? err.message : 'Cancel/refund failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 rounded-2xl border border-[#E9D3A1] bg-white p-3 card-featured-gold">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
          aria-label="Filter orders by status"
          className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3 text-[13px]"
        >
          <option value="all">All Statuses ({orders.length})</option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E9D3A1] bg-white card-elevated">
          <EmptyState
            icon={<Package className="h-5 w-5" aria-hidden="true" />}
            title="No orders matching this filter"
            description="Member reward redemptions will appear here for fulfillment and tracking updates."
            compact
          />
        </div>
      ) : (
        <div className="space-y-3.5">
          {filtered.map((order) => (
            <article
              key={order.id}
              className="overflow-hidden rounded-2xl border border-[#E9D3A1]/70 bg-white card-elevated"
            >
              {/* Parcel Header */}
              <div className="flex flex-col gap-2 border-b border-[#F0EBE8] bg-[#FFFDF9] px-4 py-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#827874]">
                    <span className="font-mono font-semibold text-[#1A1615]">
                      {order.order_number}
                    </span>
                    <CopyButton value={order.order_number} label="Copy ID" />
                    <span aria-hidden="true">·</span>
                    <span>
                      {new Date(order.created_at).toLocaleString('en-PH', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                  <p
                    className={`mt-1 inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      order.status === 'Cancelled'
                        ? 'bg-[#FDF2F3] text-[#B8142C]'
                        : order.status === 'Delivered'
                          ? 'bg-[#EAF7F1] text-[#1F7A5A]'
                          : 'bg-[#FAF5EA] text-[#8A6520] border border-[#E8DAC0]'
                    }`}
                  >
                    {order.status}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="font-display text-[16px] font-bold text-[#1A1615] tabular-nums">
                    {order.total_points.toLocaleString()} pts
                  </span>
                  {order.status !== 'Cancelled' ? (
                    <button
                      type="button"
                      onClick={() => openEditor(order)}
                      className="min-h-[38px] rounded-lg bg-[#191615] px-3.5 text-[12px] font-semibold text-white hover:bg-[#2F2927] cursor-pointer whitespace-nowrap"
                    >
                      Update Status
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Order Items with Snapshot Thumbnails */}
              <div className="divide-y divide-[#F4F0ED] px-4">
                {(order.order_items ?? []).map((item) => {
                  const thumb = item.image_url_snapshot;
                  const broken = !thumb || failedThumbnails[thumb];
                  return (
                    <div key={item.id} className="flex items-center gap-3 py-3 text-[12px]">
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
                        <p className="font-semibold text-[#1A1615] truncate">
                          {item.product_name_snapshot}
                        </p>
                        <p className="text-[#7A6F6B]">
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

              {/* Tracking & Shipping Footer */}
              <div className="border-t border-[#F0EBE8] bg-[#FAF8F5] px-4 py-3 text-[12px] space-y-2">
                {order.courier || order.tracking_number ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E8DAC0] bg-[#FAF5EA] px-3 py-2 text-[#1A1615]">
                    {(order.courier ?? '').toLowerCase().includes('j&t') ? (
                      <JntExpressBadge compact />
                    ) : (
                      <Truck className="h-4 w-4 shrink-0 text-[#B8142C]" aria-hidden="true" />
                    )}
                    <span className="font-semibold">{order.courier || DEFAULT_COURIER}</span>
                    {order.tracking_number ? (
                      <>
                        <span aria-hidden="true" className="text-[#C7B99D]">·</span>
                        <span className="font-mono font-semibold text-[#B8142C]">
                          {order.tracking_number}
                        </span>
                        <CopyButton value={order.tracking_number} label="Copy" />
                      </>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#827874] italic">
                    No courier tracking number entered yet.
                  </p>
                )}

                <div className="flex items-center gap-1.5 text-[12px] text-[#5E4E33]">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-[#A97E2F]" aria-hidden="true" />
                  <span>
                    <strong className="text-[#7A5416]">Delivery Estimate:</strong>{' '}
                    {order.estimated_delivery?.trim() || DEFAULT_ESTIMATED_DELIVERY}
                  </span>
                </div>

                {order.shipping_snapshot?.recipient_name ? (
                  <p className="text-[#6D6360]">
                    <strong className="text-[#1A1615]">Ship to:</strong>{' '}
                    {order.shipping_snapshot.recipient_name} ·{' '}
                    {order.shipping_snapshot.phone_number} ·{' '}
                    {[
                      order.shipping_snapshot.street_address,
                      order.shipping_snapshot.barangay,
                      order.shipping_snapshot.city,
                      order.shipping_snapshot.province,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                ) : null}

                {order.status !== 'Cancelled' && order.status !== 'Delivered' ? (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRefundReason('');
                        setRefundTarget(order);
                      }}
                      className="min-h-[34px] rounded-lg border border-[#F2CFD4] bg-[#FDF2F3] px-3 text-[12px] font-semibold text-[#B8142C] hover:bg-[#FADFE3] cursor-pointer"
                    >
                      Cancel &amp; Refund
                    </button>
                  </div>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Update Status Modal */}
      {editingOrder ? (
        <div
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-order-update-title"
        >
          <div
            className="sticky top-0 z-10 flex shrink-0 items-center gap-2.5 border-b border-[#D4AF37]/40 px-3.5 py-3 text-white"
            style={{
              background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 65%, #6E0816 100%)',
            }}
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditingOrder(null)}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] disabled:opacity-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h3
                id="admin-order-update-title"
                className="font-display text-[16px] font-bold text-white truncate"
              >
                Update {editingOrder.order_number}
              </h3>
              <p className="text-[11px] text-[#FFF5E4]/85 truncate">
                Saved directly to the member&apos;s parcel tracking timeline.
              </p>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-5 pb-28 space-y-4">

            <div>
              <label
                htmlFor="admin-order-status"
                className="mb-1 block text-[12px] font-semibold text-[#1A1615]"
              >
                Order Status
              </label>
              <select
                id="admin-order-status"
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as OrderStatus)}
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3 text-[14px] focus:border-[#B8142C] focus:outline-none"
              >
                {ALL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="admin-order-courier"
                className="mb-1 block text-[12px] font-semibold text-[#1A1615]"
              >
                Courier
              </label>
              <select
                id="admin-order-courier"
                value={
                  COURIER_OPTIONS.includes(courier as (typeof COURIER_OPTIONS)[number])
                    ? courier
                    : DEFAULT_COURIER
                }
                onChange={(e) => setCourier(e.target.value)}
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3 text-[13px] font-semibold focus:border-[#B8142C] focus:outline-none"
              >
                {COURIER_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="admin-order-estimate"
                className="mb-1 block text-[12px] font-semibold text-[#1A1615]"
              >
                Delivery Estimate
              </label>
              <input
                id="admin-order-estimate"
                type="text"
                maxLength={80}
                value={estimatedDelivery}
                onChange={(e) => setEstimatedDelivery(e.target.value)}
                placeholder="e.g., Estimated 15–20 days or Target date note"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3 text-[13px] focus:border-[#B8142C] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[#7A6F6B]">
                Shown on Member Orders and tracking card. Defaults to &ldquo;{DEFAULT_ESTIMATED_DELIVERY}&rdquo; if cleared.
              </p>
            </div>

            <div>
              <label
                htmlFor="admin-order-tracking"
                className="mb-1 block text-[12px] font-semibold text-[#1A1615]"
              >
                Tracking / Waybill Number
              </label>
              <input
                id="admin-order-tracking"
                type="text"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="PH261230849201"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3 text-[13px] font-mono focus:border-[#B8142C] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[#7A6F6B]">
                Enter the real courier waybill manually. Never auto-generated.
              </p>
            </div>

            <div>
              <label
                htmlFor="admin-order-note"
                className="mb-1 block text-[12px] font-semibold text-[#1A1615]"
              >
                Status Update Note <span className="font-normal text-[#7A6F6B]">(optional)</span>
              </label>
              <input
                id="admin-order-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., Handed over to courier sorting hub"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3 text-[13px] focus:border-[#B8142C] focus:outline-none"
              />
            </div>

            {/* Admin-Editable Live Tracking Timeline Checkpoints */}
            <section className="space-y-3 rounded-2xl border border-[#E9D3A1] bg-[#FFFBF4] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="font-display text-[13px] font-bold text-[#1A1615]">
                    Tracking Timeline Checkpoints
                  </h4>
                  <p className="text-[11px] text-[#7A6F6B]">
                    Shown in the member&apos;s Parcel Tracking timeline.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddCheckpoint}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl bg-[#B8142C] px-3 text-[12px] font-bold text-white hover:bg-[#990F23] cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Step</span>
                </button>
              </div>

              {checkpoints.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#DFD6CC] bg-white px-3 py-3 text-center text-[12px] text-[#827874]">
                  No custom checkpoints yet. Tap <strong>Add Step</strong> to add a location/hub update.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {checkpoints.map((cp, idx) => (
                    <div
                      key={cp.id || idx}
                      className="rounded-xl border border-[#E6DDD3] bg-white p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#8A6520]">
                          Step #{checkpoints.length - idx}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveCheckpoint(idx, -1)}
                            aria-label="Move checkpoint up"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5DDD5] text-[#5E5552] hover:bg-[#FAF5EA] disabled:opacity-35 cursor-pointer"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === checkpoints.length - 1}
                            onClick={() => handleMoveCheckpoint(idx, 1)}
                            aria-label="Move checkpoint down"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5DDD5] text-[#5E5552] hover:bg-[#FAF5EA] disabled:opacity-35 cursor-pointer"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCheckpoint(cp.id || String(idx))}
                            aria-label="Delete checkpoint"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#F2CFD4] bg-[#FDF2F3] text-[#B8142C] hover:bg-[#FADFE3] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={cp.status}
                        onChange={(e) =>
                          handleUpdateCheckpoint(cp.id || String(idx), { status: e.target.value })
                        }
                        placeholder="Status title (e.g., Arrived at Manila Sorting Hub)"
                        className="h-10 w-full rounded-lg border border-[#DDD6D2] px-2.5 text-[12px] font-semibold focus:border-[#B8142C] focus:outline-none"
                      />

                      <input
                        type="text"
                        value={cp.location ?? ''}
                        onChange={(e) =>
                          handleUpdateCheckpoint(cp.id || String(idx), { location: e.target.value })
                        }
                        placeholder="Location / Hub / Note (e.g., Parañaque Sorting Center)"
                        className="h-10 w-full rounded-lg border border-[#DDD6D2] px-2.5 text-[12px] focus:border-[#B8142C] focus:outline-none"
                      />

                      <input
                        type="text"
                        value={cp.note ?? ''}
                        onChange={(e) =>
                          handleUpdateCheckpoint(cp.id || String(idx), { note: e.target.value })
                        }
                        placeholder="Optional detail note (e.g., Parcel departed hub)"
                        className="h-10 w-full rounded-lg border border-[#DDD6D2] px-2.5 text-[12px] focus:border-[#B8142C] focus:outline-none"
                      />

                      <input
                        type="datetime-local"
                        value={toLocalDateTimeInput(cp.timestamp)}
                        onChange={(e) =>
                          handleUpdateCheckpoint(cp.id || String(idx), {
                            timestamp: fromLocalDateTimeInput(e.target.value, cp.timestamp),
                          })
                        }
                        aria-label="Checkpoint timestamp"
                        className="h-10 w-full rounded-lg border border-[#DDD6D2] px-2.5 text-[12px] focus:border-[#B8142C] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] bg-white text-[13px] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveStatus()}
                className="min-h-[44px] flex-1 rounded-xl bg-[#B8142C] text-[13px] font-semibold text-white hover:bg-[#990F23] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Saving…' : 'Save Update'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {refundTarget ? (
        <div
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col justify-end bg-black/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="seller-refund-title"
        >
          <div className="rounded-t-3xl border-t border-[#E9D3A1] bg-[#FFFDF9] p-5 pb-[max(20px,env(safe-area-inset-bottom))] space-y-4 shadow-2xl">
            <div>
              <h3
                id="seller-refund-title"
                className="font-display text-[17px] font-bold text-[#1A1615]"
              >
                Cancel &amp; Refund {refundTarget.order_number}?
              </h3>
              <p className="mt-1 text-[13px] text-[#5E5552] leading-relaxed">
                Automatically restores reserved <strong>products.stock</strong>, refunds{' '}
                <strong>Coins</strong> (Piso Deals) or <strong>Points</strong> (Rewards), and sends
                a notification to the member.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A6F6B]">
                Quick Reason
              </p>
              <div className="flex flex-wrap gap-2">
                {['Out of stock', 'Unable to reach recipient', 'Duplicate order'].map((preset) => {
                  const active = refundReason === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRefundReason(preset)}
                      className={`min-h-[34px] rounded-full border px-3 text-[12px] font-semibold cursor-pointer ${
                        active
                          ? 'border-[#B8142C] bg-[#FDF2F3] text-[#B8142C]'
                          : 'border-[#DDD6D2] bg-white text-[#5E5552]'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Or enter a custom reason…"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[13px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
              />
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setRefundTarget(null);
                  setRefundReason('');
                }}
                className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] bg-white text-[13px] font-semibold text-[#1A1615] cursor-pointer"
              >
                Keep Order
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void executeCancelRefund()}
                className="min-h-[44px] flex-1 rounded-xl bg-[#B8142C] text-[13px] font-bold text-white hover:bg-[#990F23] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Refunding…' : 'Cancel & Refund'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
