import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Clock,
  Package,
  Plus,
  ShoppingBag,
  Store,
  Ticket,
  Trash2,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import { CopyButton } from '../CopyButton';
import { EmptyState } from '../EmptyState';
import { JntExpressBadge } from '../JntExpressBadge';
import { PilikartExpressBadge } from '../PilikartExpressBadge';
import { StatusNotice } from '../StatusNotice';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import {
  adminCancelAndRefundOrder,
  adminDeleteCancelledOrder,
  adminUpdateOrderStatus,
} from '../../services/adminService';
import { adminUpdatePilikartOrderStatus } from '../../services/pilikartService';
import { ConfirmActionDialog } from './ConfirmActionDialog';
import { PROMO_PRICE_LABEL } from '../../config/categoryMeta';
import { sanitizeExternalUrl } from '../../utils/urlSafety';
import {
  COURIER_OPTIONS,
  DEFAULT_COURIER,
  DEFAULT_ESTIMATED_DELIVERY,
  isPromoCategory,
  ORDER_TIMELINE_STEPS,
  type OrderStatus,
  type OrderWithItems,
  type PilikartOrder,
  type PilikartOrderStatus,
  type ProductWithDetails,
  type TrackingCheckpoint,
} from '../../types/domain';

interface AdminOrdersViewProps {
  orders: OrderWithItems[];
  pilikartOrders?: PilikartOrder[];
  products?: ProductWithDetails[];
  onChanged: () => Promise<void>;
}

type SellerFilter = 'all' | 'Pinduoduo Store' | 'Lazada Piligayon' | 'Pilikart Store';
type SellerLabel = Exclude<SellerFilter, 'all'>;

type UnifiedAdminOrder =
  | {
      kind: 'marketplace';
      id: string;
      createdAt: string;
      status: string;
      seller: 'Pinduoduo Store' | 'Lazada Piligayon';
      order: OrderWithItems;
    }
  | {
      kind: 'pilikart';
      id: string;
      createdAt: string;
      status: string;
      seller: 'Pilikart Store';
      order: PilikartOrder;
    };

const ALL_STATUSES: OrderStatus[] = [...ORDER_TIMELINE_STEPS, 'Cancelled'];
const FILTER_STATUS_OPTIONS: string[] = [
  'Payment Pending',
  ...ALL_STATUSES,
];
const PILIKART_ADMIN_STATUS_OPTIONS: PilikartOrderStatus[] = [
  'Payment Pending',
  'Pending',
  'Processing',
  'On the Way',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];
const PILIKART_CANCEL_REASONS = [
  'Invalid GCash receipt',
  'Out of stock',
  'Unable to reach recipient',
  'Duplicate order',
];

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

function formatPeso(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return `₱${safe.toLocaleString('en-PH', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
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

export function AdminOrdersView({
  orders,
  pilikartOrders = [],
  products = [],
  onChanged,
}: AdminOrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sellerFilter, setSellerFilter] = useState<SellerFilter>('all');
  const [editingOrder, setEditingOrder] = useState<OrderWithItems | null>(null);
  const [nextStatus, setNextStatus] = useState<OrderStatus>('Confirmed');
  const [courier, setCourier] = useState(DEFAULT_COURIER);
  const [trackingNumber, setTrackingNumber] = useState('');
  const [estimatedDelivery, setEstimatedDelivery] = useState(DEFAULT_ESTIMATED_DELIVERY);
  const [note, setNote] = useState('');
  const [checkpoints, setCheckpoints] = useState<TrackingCheckpoint[]>([]);
  const [busy, setBusy] = useState(false);
  const [updatingPilikartId, setUpdatingPilikartId] = useState<string | null>(null);
  const [refundTarget, setRefundTarget] = useState<OrderWithItems | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [cancelPilikartTarget, setCancelPilikartTarget] = useState<PilikartOrder | null>(null);
  const [pilikartCancelReason, setPilikartCancelReason] = useState('');
  const [deleteCancelledTarget, setDeleteCancelledTarget] = useState<{
    id: string;
    orderNumber: string;
    sourceTable: 'orders' | 'pilikart_orders';
  } | null>(null);
  const [deletingCancelled, setDeletingCancelled] = useState(false);
  const [pilikartSellerNotes, setPilikartSellerNotes] = useState<Record<string, string>>({});
  const [zoomedProofUrl, setZoomedProofUrl] = useState<string | null>(null);
  const [failedThumbnails, setFailedThumbnails] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );
  const [editorError, setEditorError] = useState<string | null>(null);
  const [orderToast, setOrderToast] = useState<string | null>(null);

  const showOrderToast = (msg = 'Order updated!') => {
    setOrderToast(msg);
    window.setTimeout(() => {
      setOrderToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  useBackNavigation(Boolean(zoomedProofUrl), () => setZoomedProofUrl(null));
  useBackNavigation(Boolean(editingOrder) && !busy && !zoomedProofUrl, () => setEditingOrder(null));
  useBackNavigation(Boolean(refundTarget) && !busy, () => setRefundTarget(null));
  useBackNavigation(Boolean(cancelPilikartTarget) && !busy, () => setCancelPilikartTarget(null));
  useBackNavigation(Boolean(deleteCancelledTarget) && !deletingCancelled, () =>
    setDeleteCancelledTarget(null),
  );

  const executeDeleteCancelled = async () => {
    if (!deleteCancelledTarget) return;
    setDeletingCancelled(true);
    setFeedback(null);
    try {
      const res = await adminDeleteCancelledOrder(
        deleteCancelledTarget.id,
        deleteCancelledTarget.sourceTable,
      );
      if (res.status !== 'success') {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not delete cancelled order.',
        });
      } else {
        setFeedback({
          tone: 'neutral',
          message: `Deleted cancelled order ${deleteCancelledTarget.orderNumber}.`,
        });
        await onChanged();
      }
      setDeleteCancelledTarget(null);
    } finally {
      setDeletingCancelled(false);
    }
  };

  const productById = useMemo(() => {
    const map = new Map<string, ProductWithDetails>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const unifiedOrders = useMemo<UnifiedAdminOrder[]>(() => {
    const mkt: UnifiedAdminOrder[] = orders.map((order) => {
      const isPromo = (order.order_items ?? []).some((item) => {
        const matched = item.product_id ? productById.get(item.product_id) : undefined;
        return isPromoCategory(matched?.category);
      });
      return {
        kind: 'marketplace',
        id: `mkt-${order.id}`,
        createdAt: order.created_at,
        status: order.status,
        seller: isPromo ? 'Lazada Piligayon' : 'Pinduoduo Store',
        order,
      };
    });

    const pk: UnifiedAdminOrder[] = pilikartOrders.map((order) => ({
      kind: 'pilikart',
      id: `pk-${order.id}`,
      createdAt: order.created_at,
      status: order.status,
      seller: 'Pilikart Store',
      order,
    }));

    return [...mkt, ...pk].sort((a, b) => {
      const ta = new Date(a.createdAt).getTime();
      const tb = new Date(b.createdAt).getTime();
      if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
      return tb - ta;
    });
  }, [orders, pilikartOrders, productById]);

  const sellerCounts = useMemo(() => {
    const counts: Record<SellerFilter, number> = {
      all: unifiedOrders.length,
      'Pinduoduo Store': 0,
      'Lazada Piligayon': 0,
      'Pilikart Store': 0,
    };
    unifiedOrders.forEach((item) => {
      counts[item.seller] += 1;
    });
    return counts;
  }, [unifiedOrders]);

  const filtered = useMemo(
    () =>
      unifiedOrders.filter((entry) => {
        if (sellerFilter !== 'all' && entry.seller !== sellerFilter) return false;
        if (statusFilter !== 'all' && entry.status !== statusFilter) return false;
        return true;
      }),
    [sellerFilter, statusFilter, unifiedOrders],
  );

  const openEditor = (order: OrderWithItems) => {
    setEditorError(null);
    setEditingOrder(order);
    setNextStatus(order.status === 'Cancelled' ? 'Cancelled' : order.status);
    setCourier(order.courier?.trim() || DEFAULT_COURIER);
    setTrackingNumber(order.tracking_number ?? '');
    setEstimatedDelivery(order.estimated_delivery?.trim() || DEFAULT_ESTIMATED_DELIVERY);
    setNote('');

    const existing = Array.isArray(order.tracking_timeline) ? order.tracking_timeline : [];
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
    setCheckpoints((prev) => prev.map((cp) => (cp.id === id ? { ...cp, ...patch } : cp)));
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
    setEditorError(null);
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
        const msg = res.message ?? 'Order update failed. Please try again.';
        setEditorError(msg);
        setFeedback({ tone: 'warning', message: msg });
        return;
      }

      setEditorError(null);
      setFeedback({
        tone: res.data?.warning ? 'warning' : 'neutral',
        message:
          res.data?.warning ?? `Order ${editingOrder.order_number} updated to ${nextStatus}.`,
      });
      await onChanged();
      showOrderToast('Order updated!');
      setEditingOrder(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Order update failed. Please try again.';
      setEditorError(msg);
      setFeedback({
        tone: 'warning',
        message: msg,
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
            ? `+${res.data.refunded_coins.toLocaleString()} ${res.data.refunded_coins === 1 ? 'Ticket' : 'Tickets'} refunded`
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

  const handlePilikartStatusChange = async (
    order: PilikartOrder,
    next: PilikartOrderStatus,
  ) => {
    if (next === 'Cancelled') {
      setCancelPilikartTarget(order);
      setPilikartCancelReason('');
      return;
    }
    setUpdatingPilikartId(order.id);
    try {
      const sellerNote = pilikartSellerNotes[order.id]?.trim() || '';
      const res = await adminUpdatePilikartOrderStatus(
        order.id,
        next,
        undefined,
        sellerNote || undefined,
      );
      if (res.status !== 'success') {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not update Pilikart Store order status.',
        });
        return;
      }
      if (sellerNote) {
        setPilikartSellerNotes((prev) => {
          const copy = { ...prev };
          delete copy[order.id];
          return copy;
        });
      }
      setFeedback({
        tone: 'neutral',
        message: `Order updated! Pilikart order ${order.order_number || order.id.slice(0, 6)} is now ${next}${sellerNote ? ' with Seller Note.' : '.'}`,
      });
      showOrderToast('Order updated!');
      await onChanged();
    } finally {
      setUpdatingPilikartId(null);
    }
  };

  const executeCancelPilikart = async () => {
    if (!cancelPilikartTarget) return;
    setBusy(true);
    try {
      const res = await adminUpdatePilikartOrderStatus(
        cancelPilikartTarget.id,
        'Cancelled',
        pilikartCancelReason.trim() || undefined,
      );
      if (res.status !== 'success') {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not cancel Pilikart Store order.',
        });
      } else {
        setFeedback({
          tone: 'neutral',
          message: `Pilikart order ${cancelPilikartTarget.order_number || cancelPilikartTarget.id.slice(0, 6)} cancelled${pilikartCancelReason.trim() ? `: ${pilikartCancelReason.trim()}` : '.'}`,
        });
        await onChanged();
      }
      setCancelPilikartTarget(null);
      setPilikartCancelReason('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {orderToast ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 top-16 z-[95] -translate-x-1/2 rounded-full border-2 border-[#FFE28A] bg-gradient-to-br from-[#680715] via-[#9E1025] to-[#C21833] px-5 py-2 text-[13px] font-extrabold text-white shadow-xl whitespace-nowrap"
        >
          ✓ {orderToast}
        </div>
      ) : null}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-[#E9D3A1] bg-white p-3 card-featured-gold">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'all', label: `All (${sellerCounts.all})` },
              { id: 'Pinduoduo Store', label: `Pinduoduo (${sellerCounts['Pinduoduo Store']})` },
              { id: 'Lazada Piligayon', label: `Lazada (${sellerCounts['Lazada Piligayon']})` },
              { id: 'Pilikart Store', label: `Pilikart (${sellerCounts['Pilikart Store']})` },
            ] as Array<{ id: SellerFilter; label: string }>
          ).map((pill) => {
            const active = sellerFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setSellerFilter(pill.id)}
                className={`min-h-[34px] shrink-0 rounded-full border px-3 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[#B8142C] bg-[#B8142C] text-white'
                    : 'border-[#E3DDD9] bg-[#FAF8F5] text-[#5E5552] hover:bg-white'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter orders by status"
          className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3 text-[13px]"
        >
          <option value="all">All Statuses ({unifiedOrders.length})</option>
          {FILTER_STATUS_OPTIONS.map((s) => (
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
            description="Rewards, Promo, and Pilikart Store orders will appear here for fulfillment."
            compact
          />
        </div>
      ) : (
        <div className="space-y-3.5">
          {filtered.map((entry) => {
            if (entry.kind === 'pilikart') {
              const pk = entry.order;
              const orderCode = pk.order_number || `PK-${pk.id.slice(0, 6).toUpperCase()}`;
              const safeProof = sanitizeExternalUrl(pk.gcash_proof_url ?? null);
              const isCancelled = pk.status.toLowerCase() === 'cancelled';
              const isDelivered = pk.status.toLowerCase() === 'delivered';
              const statusOptions = PILIKART_ADMIN_STATUS_OPTIONS.includes(
                pk.status as PilikartOrderStatus,
              )
                ? PILIKART_ADMIN_STATUS_OPTIONS
                : ([pk.status, ...PILIKART_ADMIN_STATUS_OPTIONS] as PilikartOrderStatus[]);

              return (
                <article
                  key={entry.id}
                  className="overflow-hidden rounded-2xl border border-[#CBE6DA] bg-white card-elevated"
                >
                  {/* Header */}
                  <div className="flex flex-col gap-2 border-b border-[#E5F2EC] bg-[#F7FCFA] px-4 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {renderSellerBadge('Pilikart Store')}
                      {renderStatusPill(pk.status)}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#6D6360]">
                      <span className="font-mono font-semibold text-[#1A1615]">{orderCode}</span>
                      <CopyButton value={orderCode} label="Copy ID" />
                      <span aria-hidden="true">·</span>
                      <span>
                        {new Date(pk.created_at).toLocaleString('en-PH', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-[16px] font-extrabold text-[#B8142C] tabular-nums">
                        {formatPeso(pk.total_php)}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          pk.payment_method === 'GCash'
                            ? 'border border-[#BFD7F5] bg-[#E8F1FF] text-[#0057C2]'
                            : 'border border-[#A8DDC6] bg-[#EAF7F1] text-[#0F7B55]'
                        }`}
                      >
                        {pk.payment_method}
                      </span>
                    </div>
                  </div>

                  {/* Product & Delivery Info */}
                  <div className="space-y-3 px-4 py-3 text-[12px]">
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[#ECE4DC] bg-[#F5F1EE]">
                        {pk.product_image ? (
                          <img
                            src={pk.product_image}
                            alt={pk.product_name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#8CA89C]">
                            <Store className="h-5 w-5" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[#1A1615] truncate">{pk.product_name}</p>
                        <p className="text-[#6D6360]">
                          {[pk.color, pk.size, `Qty ${pk.quantity}`].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#FAF9F8] p-2.5 text-[#3B3330] space-y-0.5">
                      <p>
                        <strong>{pk.recipient_name}</strong> · {pk.phone_number}
                      </p>
                      <p>
                        <strong>Barangay:</strong> {pk.location} · <strong>Landmark:</strong>{' '}
                        {pk.street_address}
                      </p>
                      {pk.note ? <p className="italic text-[#7A6F6B]">Note: {pk.note}</p> : null}
                      {isCancelled && pk.cancel_reason ? (
                        <p className="font-semibold text-[#B8142C]">
                          Cancel reason: {pk.cancel_reason}
                        </p>
                      ) : null}
                    </div>

                    {/* Uploaded GCash Proof Thumbnail with Tap-to-Zoom */}
                    {safeProof ? (
                      <div className="rounded-xl border border-[#BFD7F5] bg-[#F4F8FF] p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#0057C2]">
                            GCash Receipt Proof
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0057C2]">
                            <ZoomIn className="h-3 w-3" aria-hidden="true" />
                            <span>Tap to zoom</span>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setZoomedProofUrl(safeProof)}
                          className="block w-full overflow-hidden rounded-lg border border-[#BFD7F5] bg-white cursor-pointer"
                        >
                          <img
                            src={safeProof}
                            alt="GCash receipt proof"
                            referrerPolicy="no-referrer"
                            className="h-32 w-full object-contain bg-[#FAFBFD]"
                          />
                        </button>
                      </div>
                    ) : null}

                    <PilikartExpressBadge compact />
                  </div>

                  {/* Admin Controls */}
                  <div className="border-t border-[#E5F2EC] bg-[#FAFDFB] px-4 py-3 space-y-2.5">
                    {!isCancelled ? (
                      <>
                        <div>
                          <label
                            htmlFor={`pk-note-${pk.id}`}
                            className="mb-1 block text-[11px] font-semibold text-[#5E5552]"
                          >
                            Seller Note{' '}
                            <span className="font-normal text-[#827874]">
                              (optional · shown in Delivery Alert pop-up)
                            </span>
                          </label>
                          <input
                            id={`pk-note-${pk.id}`}
                            type="text"
                            maxLength={240}
                            disabled={updatingPilikartId === pk.id}
                            value={pilikartSellerNotes[pk.id] ?? ''}
                            onChange={(e) =>
                              setPilikartSellerNotes((prev) => ({
                                ...prev,
                                [pk.id]: e.target.value,
                              }))
                            }
                            placeholder="e.g., Rider is on the way, please keep phone open"
                            className="h-9 w-full rounded-lg border border-[#DDD6D2] bg-white px-2.5 text-[12px] text-[#1A1615] placeholder:text-[#A49B97] focus:border-[#0F7B55] focus:outline-none"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`pk-status-${pk.id}`}
                            className="text-[11px] font-semibold text-[#5E5552]"
                          >
                            Status
                          </label>
                          <select
                            id={`pk-status-${pk.id}`}
                            value={pk.status}
                            disabled={updatingPilikartId === pk.id}
                            onChange={(e) =>
                              void handlePilikartStatusChange(
                                pk,
                                e.target.value as PilikartOrderStatus,
                              )
                            }
                            className="h-9 flex-1 max-w-[200px] rounded-lg border border-[#DDD6D2] bg-white px-2.5 text-[12px] font-semibold text-[#1A1615]"
                          >
                            {statusOptions.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                      </>
                    ) : null}

                    {isCancelled ? (
                      <div className="flex items-center justify-end gap-2">
                        {(() => {
                          const cancelledMs = new Date(
                            pk.cancelled_at || pk.updated_at || pk.created_at,
                          ).getTime();
                          const twoDaysOld =
                            Number.isFinite(cancelledMs) &&
                            Date.now() - cancelledMs >= 48 * 60 * 60 * 1000;
                          return twoDaysOld ? (
                            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              2+ days
                            </span>
                          ) : null;
                        })()}
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteCancelledTarget({
                              id: pk.id,
                              orderNumber: pk.order_number || pk.id.slice(0, 8),
                              sourceTable: 'pilikart_orders',
                            })
                          }
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#F2CFD4] bg-[#FDF2F3] px-3 text-[12px] font-semibold text-[#B8142C] hover:bg-[#FADFE3] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Delete Cancelled</span>
                        </button>
                      </div>
                    ) : !isDelivered ? (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setPilikartCancelReason('');
                            setCancelPilikartTarget(pk);
                          }}
                          className="min-h-[34px] rounded-lg border border-[#F2CFD4] bg-[#FDF2F3] px-3 text-[12px] font-semibold text-[#B8142C] hover:bg-[#FADFE3] cursor-pointer"
                        >
                          Cancel Order
                        </button>
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            }

            const order = entry.order;
            const isPromo = entry.seller === 'Lazada Piligayon';

            return (
              <article
                key={entry.id}
                className="overflow-hidden rounded-2xl border border-[#E9D3A1]/70 bg-white card-elevated"
              >
                {/* Parcel Header */}
                <div className="flex flex-col gap-2 border-b border-[#F0EBE8] bg-[#FFFDF9] px-4 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {renderSellerBadge(entry.seller)}
                    {renderStatusPill(order.status)}
                  </div>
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
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    {isPromo ? (
                      <div className="flex items-center gap-1.5">
                        <span className="font-display text-[16px] font-extrabold text-[#B8142C] tabular-nums">
                          {PROMO_PRICE_LABEL}
                        </span>
                        <span className="rounded-full border border-[#BFD7F5] bg-[#E8F1FF] px-2 py-0.5 text-[10px] font-bold text-[#0057C2]">
                          1 Ticket
                        </span>
                      </div>
                    ) : (
                      <span className="font-display text-[16px] font-bold text-[#1A1615] tabular-nums">
                        {order.total_points.toLocaleString()} pts
                      </span>
                    )}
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
                            Qty {item.quantity}
                            {isPromo ? '' : ` · ${item.unit_points_price.toLocaleString()} pts each`}
                          </p>
                        </div>
                        <span className="font-bold text-[#1A1615] tabular-nums shrink-0">
                          {isPromo ? PROMO_PRICE_LABEL : `${item.subtotal_points.toLocaleString()} pts`}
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
                          <span aria-hidden="true" className="text-[#C7B99D]">
                            ·
                          </span>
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

                  {order.status === 'Cancelled' ? (
                    <div className="flex items-center justify-end gap-2 pt-1">
                      {(() => {
                        const cancelledMs = new Date(
                          order.cancelled_at || order.updated_at || order.created_at,
                        ).getTime();
                        const twoDaysOld =
                          Number.isFinite(cancelledMs) &&
                          Date.now() - cancelledMs >= 48 * 60 * 60 * 1000;
                        return twoDaysOld ? (
                          <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            2+ days
                          </span>
                        ) : null;
                      })()}
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteCancelledTarget({
                            id: order.id,
                            orderNumber: order.order_number || order.id.slice(0, 8),
                            sourceTable: 'orders',
                          })
                        }
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#F2CFD4] bg-[#FDF2F3] px-3 text-[12px] font-semibold text-[#B8142C] hover:bg-[#FADFE3] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete Cancelled</span>
                      </button>
                    </div>
                  ) : order.status !== 'Delivered' ? (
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
            );
          })}
        </div>
      )}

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

      {/* Update Marketplace Order Status Modal */}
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
            {editorError ? (
              <div
                role="alert"
                className="rounded-xl border border-[#F2CFD4] bg-[#FDF2F3] px-3.5 py-2.5 text-[12px] font-semibold text-[#8E0E22] break-words"
              >
                {editorError}
              </div>
            ) : null}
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
                Shown on Member Orders and tracking card. Defaults to &ldquo;
                {DEFAULT_ESTIMATED_DELIVERY}&rdquo; if cleared.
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
                Seller Note / Status Update{' '}
                <span className="font-normal text-[#7A6F6B]">(optional)</span>
              </label>
              <input
                id="admin-order-note"
                type="text"
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., Rider is on the way — please keep your phone nearby"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3 text-[13px] focus:border-[#B8142C] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[#7A6F6B]">
                Saved right before updating status and shown in the member&apos;s Delivery Alert
                pop-up for <strong>Out for Delivery</strong> or <strong>Delivered</strong>.
                {editingOrder.admin_note ? (
                  <>
                    {' '}
                    Last note: <span className="italic">&ldquo;{editingOrder.admin_note}&rdquo;</span>
                  </>
                ) : null}
              </p>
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
                  No custom checkpoints yet. Tap <strong>Add Step</strong> to add a location/hub
                  update.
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

            {editorError ? (
              <div
                role="alert"
                className="rounded-xl border border-[#F2CFD4] bg-[#FDF2F3] px-3.5 py-2.5 text-[12px] font-semibold text-[#8E0E22] break-words"
              >
                {editorError}
              </div>
            ) : null}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditorError(null);
                  setEditingOrder(null);
                }}
                className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] bg-white text-[13px] font-semibold disabled:opacity-60 cursor-pointer"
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

      {/* Marketplace Cancel & Refund Bottom Sheet */}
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
                <strong>Promo Tickets</strong> or <strong>Points</strong> (Rewards), and sends a
                notification to the member.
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

      {/* Pilikart Store Cancel Order Bottom Sheet */}
      {cancelPilikartTarget ? (
        <div
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col justify-end bg-black/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pilikart-cancel-title"
        >
          <div className="rounded-t-3xl border-t border-[#CBE6DA] bg-[#FFFDF9] p-5 pb-[max(20px,env(safe-area-inset-bottom))] space-y-4 shadow-2xl">
            <div>
              <h3
                id="pilikart-cancel-title"
                className="font-display text-[17px] font-bold text-[#1A1615]"
              >
                Cancel Pilikart Order{' '}
                {cancelPilikartTarget.order_number || cancelPilikartTarget.id.slice(0, 6)}?
              </h3>
              <p className="mt-1 text-[13px] text-[#5E5552] leading-relaxed">
                Select or enter an optional cancellation reason. The member will see this exact
                status and reason in their Orders tab.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A6F6B]">
                Quick Reason
              </p>
              <div className="flex flex-wrap gap-2">
                {PILIKART_CANCEL_REASONS.map((preset) => {
                  const active = pilikartCancelReason === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setPilikartCancelReason(preset)}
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
                value={pilikartCancelReason}
                onChange={(e) => setPilikartCancelReason(e.target.value)}
                placeholder="Or enter a custom reason (optional)…"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[13px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
              />
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setCancelPilikartTarget(null);
                  setPilikartCancelReason('');
                }}
                className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] bg-white text-[13px] font-semibold text-[#1A1615] cursor-pointer"
              >
                Keep Order
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void executeCancelPilikart()}
                className="min-h-[44px] flex-1 rounded-xl bg-[#B8142C] text-[13px] font-bold text-white hover:bg-[#990F23] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Cancelling…' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmActionDialog
        open={Boolean(deleteCancelledTarget)}
        title="Delete cancelled order?"
        description={`Permanently delete cancelled order ${deleteCancelledTarget?.orderNumber ?? ''}? This cannot be undone.`}
        confirmLabel="Delete Cancelled"
        destructive
        busy={deletingCancelled}
        onConfirm={executeDeleteCancelled}
        onCancel={() => setDeleteCancelledTarget(null)}
      />
    </div>
  );
}
