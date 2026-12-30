import { useMemo, useState } from 'react';
import { ArrowLeft, Clock, Package, ShoppingBag, Truck, X } from 'lucide-react';
import { CopyButton } from '../CopyButton';
import { EmptyState } from '../EmptyState';
import { JntExpressBadge } from '../JntExpressBadge';
import { StatusNotice } from '../StatusNotice';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { adminCancelAndRefundOrder, adminUpdateOrderStatus } from '../../services/adminService';
import {
  DEFAULT_COURIER,
  DEFAULT_ESTIMATED_DELIVERY,
  ORDER_TIMELINE_STEPS,
  type OrderStatus,
  type OrderWithItems,
} from '../../types/domain';
import { ConfirmActionDialog } from './ConfirmActionDialog';

interface AdminOrdersViewProps {
  orders: OrderWithItems[];
  onChanged: () => Promise<void>;
}

const ALL_STATUSES: OrderStatus[] = [...ORDER_TIMELINE_STEPS, 'Cancelled'];

export function AdminOrdersView({ orders, onChanged }: AdminOrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [editingOrder, setEditingOrder] = useState<OrderWithItems | null>(null);
  const [nextStatus, setNextStatus] = useState<OrderStatus>('Confirmed');
  const [courier, setCourier] = useState(DEFAULT_COURIER);
  const [trackingNumber, setTrackingNumber] = useState('');
  const [estimatedDelivery, setEstimatedDelivery] = useState(DEFAULT_ESTIMATED_DELIVERY);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [refundTarget, setRefundTarget] = useState<OrderWithItems | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [failedThumbnails, setFailedThumbnails] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );

  useBackNavigation(Boolean(editingOrder) && !busy, () => setEditingOrder(null));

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
    } finally {
      setBusy(false);
    }
  };

  const executeCancelRefund = async () => {
    if (!refundTarget) return;
    setBusy(true);
    try {
      const res = await adminCancelAndRefundOrder(refundTarget.id, refundReason);
      if (res.status !== 'success' || !res.data) {
        setFeedback({ tone: 'warning', message: res.message ?? 'Cancel/refund failed.' });
      } else {
        setFeedback({
          tone: 'neutral',
          message: `Order ${res.data.order_number} cancelled. +${res.data.refunded_points.toLocaleString()} pts refunded and stock restored.`,
        });
        await onChanged();
      }
      setRefundTarget(null);
      setRefundReason('');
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
          className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-order-update-title"
        >
          <div className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#E3DDD9] bg-white">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[#E3DDD9] bg-white px-4 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditingOrder(null)}
                  aria-label="Back"
                  className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-[#DDD6D2] bg-white text-[#1A1615] hover:bg-[#FAF5EA] disabled:opacity-50 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <div className="min-w-0">
                  <h3
                    id="admin-order-update-title"
                    className="font-display text-[16px] font-bold text-[#1A1615] truncate"
                  >
                    Update {editingOrder.order_number}
                  </h3>
                  <p className="text-[11px] text-[#7A6F6B] truncate">
                    Saved directly to the member&apos;s parcel tracking timeline.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setEditingOrder(null)}
                aria-label="Close"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#5E5552] hover:bg-[#F5F3F1] disabled:opacity-50 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 pb-6 space-y-4">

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
                Courier Name
              </label>
              <input
                id="admin-order-courier"
                type="text"
                value={courier}
                onChange={(e) => setCourier(e.target.value)}
                placeholder="J&T Express"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3 text-[13px] focus:border-[#B8142C] focus:outline-none"
              />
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
        </div>
      ) : null}

      <ConfirmActionDialog
        open={Boolean(refundTarget)}
        title={`Cancel & Refund ${refundTarget?.order_number ?? ''}?`}
        description={`This restores reserved product stock and atomically refunds ${(
          refundTarget?.total_points ?? 0
        ).toLocaleString()} pts to the member's balance.`}
        confirmLabel="Cancel & Refund"
        destructive
        busy={busy}
        onConfirm={executeCancelRefund}
        onCancel={() => setRefundTarget(null)}
      />
    </div>
  );
}
