import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Image as ImageIcon,
  Plus,
  ShoppingBag,
  Store,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import {
  adminDeletePilikartProduct,
  adminFetchPilikartOrders,
  adminSavePilikartProduct,
  adminUpdatePilikartOrderStatus,
  fetchPilikartProducts,
  PILIKART_MAX_PHOTOS,
  uploadPilikartPhoto,
} from '../../services/pilikartService';
import {
  adminDeleteCancelledOrder,
} from '../../services/adminService';
import {
  PILIKART_BADGE_TAGS,
  PILIKART_ORDER_STATUSES,
  type PilikartOrder,
  type PilikartOrderStatus,
  type PilikartProduct,
} from '../../types/domain';
import { EmptyState } from '../EmptyState';
import { PilikartExpressBadge } from '../PilikartExpressBadge';
import { StatusNotice } from '../StatusNotice';
import { sanitizeExternalUrl } from '../../utils/urlSafety';
import { AdminPilikartShowcaseCard } from './AdminPilikartShowcaseCard';
import { ConfirmActionDialog } from './ConfirmActionDialog';

interface AdminPilikartViewProps {
  adminId: string;
}

function formatPeso(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return `₱${safe.toLocaleString('en-PH', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function AdminPilikartView({ adminId }: AdminPilikartViewProps) {
  const [subTab, setSubTab] = useState<'products' | 'orders'>('products');
  const [products, setProducts] = useState<PilikartProduct[]>([]);
  const [orders, setOrders] = useState<PilikartOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );
  const [orderToast, setOrderToast] = useState<string | null>(null);

  const showOrderToast = (msg = 'Order updated!') => {
    setOrderToast(msg);
    window.setTimeout(() => {
      setOrderToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  // Editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [pricePhp, setPricePhp] = useState('199');
  const [originalPricePhp, setOriginalPricePhp] = useState('');
  const [badgeLabel, setBadgeLabel] = useState('');
  const [stock, setStock] = useState('10');
  const [rating, setRating] = useState('5');
  const [soldCount, setSoldCount] = useState('0');
  const [colorsText, setColorsText] = useState('');
  const [sizesText, setSizesText] = useState('');
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [isActive, setIsActive] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadSummary, setUploadSummary] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<PilikartProduct | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteCancelledTarget, setDeleteCancelledTarget] = useState<PilikartOrder | null>(null);
  const [deletingCancelled, setDeletingCancelled] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [zoomedProofUrl, setZoomedProofUrl] = useState<string | null>(null);
  const [cancelOrderTarget, setCancelOrderTarget] = useState<PilikartOrder | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [sellerNotes, setSellerNotes] = useState<Record<string, string>>({});

  useBackNavigation(Boolean(zoomedProofUrl), () => setZoomedProofUrl(null));
  useBackNavigation(Boolean(cancelOrderTarget) && !updatingOrderId, () => setCancelOrderTarget(null));
  useBackNavigation(Boolean(deleteCancelledTarget) && !deletingCancelled, () =>
    setDeleteCancelledTarget(null),
  );
  useBackNavigation(editorOpen && !saving && !uploading, () => setEditorOpen(false));

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, ordRes] = await Promise.all([
        fetchPilikartProducts({ includeInactive: true }),
        adminFetchPilikartOrders(),
      ]);

      if (prodRes.status === 'success') {
        setProducts(prodRes.data ?? []);
      } else if (prodRes.message) {
        setFeedback({ tone: 'warning', message: prodRes.message });
      }

      if (ordRes.status === 'success') {
        setOrders(ordRes.data ?? []);
      } else if (ordRes.message && prodRes.status === 'success') {
        setFeedback({ tone: 'warning', message: ordRes.message });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openNew = () => {
    setEditingId(undefined);
    setName('');
    setDescription('');
    setPricePhp('199');
    setOriginalPricePhp('');
    setBadgeLabel('');
    setStock('10');
    setRating('5');
    setSoldCount('0');
    setColorsText('');
    setSizesText('');
    setPhotoUrls([]);
    setIsActive(true);
    setUploadSummary(null);
    setEditorError(null);
    setEditorOpen(true);
  };

  const openEdit = (p: PilikartProduct) => {
    setEditingId(p.id);
    setName(p.name);
    setDescription(p.description);
    setPricePhp(String(p.price_php));
    setOriginalPricePhp(p.original_price_php != null && p.original_price_php > 0 ? String(p.original_price_php) : '');
    setBadgeLabel(p.badge_label ?? '');
    setStock(String(p.stock));
    setRating(String(p.rating));
    setSoldCount(String(p.sold_count));
    setColorsText(p.colors.join(', '));
    setSizesText(p.sizes.join(', '));
    setPhotoUrls(p.photo_urls);
    setIsActive(p.is_active);
    setUploadSummary(null);
    setEditorError(null);
    setEditorOpen(true);
  };

  const handlePhotoUpload = async (file: File) => {
    setEditorError(null);
    setUploadSummary(null);
    if (photoUrls.length >= PILIKART_MAX_PHOTOS) {
      setEditorError(`Maximum of ${PILIKART_MAX_PHOTOS} photos allowed.`);
      return;
    }
    setUploading(true);
    try {
      const res = await uploadPilikartPhoto(adminId, file);
      if (res.status !== 'success' || !res.data) {
        setEditorError(res.message ?? 'Could not upload photo.');
        return;
      }
      setPhotoUrls((prev) => [...prev, res.data!.url].slice(0, PILIKART_MAX_PHOTOS));
      setUploadSummary(res.data.summary);
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    setEditorError(null);
    if (name.trim().length < 2) {
      setEditorError('Enter a product name.');
      return;
    }
    const parsedPrice = Number(pricePhp);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setEditorError('Enter a valid Peso price.');
      return;
    }

    const trimmedOriginal = originalPricePhp.trim();
    const parsedOriginal = trimmedOriginal ? Number(trimmedOriginal) : null;
    if (parsedOriginal !== null && (!Number.isFinite(parsedOriginal) || parsedOriginal < 0)) {
      setEditorError('Enter a valid Original Price or leave it blank.');
      return;
    }

    setSaving(true);
    try {
      const res = await adminSavePilikartProduct({
        id: editingId,
        name: name.trim(),
        description: description.trim(),
        price_php: parsedPrice,
        original_price_php: parsedOriginal && parsedOriginal > 0 ? parsedOriginal : null,
        badge_label: badgeLabel.trim() || null,
        stock: Math.max(0, Math.floor(Number(stock) || 0)),
        rating: Math.min(5, Math.max(0, Number(rating) || 5)),
        sold_count: Math.max(0, Math.floor(Number(soldCount) || 0)),
        photo_urls: photoUrls,
        colors: colorsText
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean),
        sizes: sizesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        is_active: isActive,
      });

      if (res.status !== 'success') {
        setEditorError(res.message ?? 'Could not save Pilikart product.');
        return;
      }

      setEditorOpen(false);
      setFeedback({ tone: 'neutral', message: `Saved "${name.trim()}" to Pilikart Store.` });
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await adminDeletePilikartProduct(deleteTarget.id);
      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Could not delete item.' });
      } else {
        setFeedback({ tone: 'neutral', message: `Deleted "${deleteTarget.name}".` });
        await loadData();
      }
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleStatusChange = async (orderId: string, nextStatus: PilikartOrderStatus) => {
    setUpdatingOrderId(orderId);
    try {
      const sellerNote = sellerNotes[orderId]?.trim() || '';
      const res = await adminUpdatePilikartOrderStatus(
        orderId,
        nextStatus,
        undefined,
        sellerNote || undefined,
      );
      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Could not update status.' });
        return;
      }
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? { ...o, status: nextStatus, ...(sellerNote ? { note: sellerNote } : {}) }
            : o,
        ),
      );
      if (sellerNote) {
        setSellerNotes((prev) => {
          const copy = { ...prev };
          delete copy[orderId];
          return copy;
        });
      }
      setFeedback({
        tone: 'neutral',
        message: `Order updated! Status is now ${nextStatus}${sellerNote ? ' with Seller Note.' : '.'}`,
      });
      showOrderToast('Order updated!');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleConfirmCancelOrder = async () => {
    if (!cancelOrderTarget) return;
    setUpdatingOrderId(cancelOrderTarget.id);
    try {
      const trimmed = cancelReason.trim();
      const res = await adminUpdatePilikartOrderStatus(
        cancelOrderTarget.id,
        'Cancelled',
        trimmed || undefined,
      );
      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Could not cancel order.' });
        return;
      }
      setOrders((prev) =>
        prev.map((o) =>
          o.id === cancelOrderTarget.id
            ? { ...o, status: 'Cancelled', cancel_reason: trimmed || null }
            : o,
        ),
      );
      setFeedback({
        tone: 'neutral',
        message: `Order cancelled${trimmed ? `: ${trimmed}` : '.'}`,
      });
      setCancelOrderTarget(null);
      setCancelReason('');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleConfirmDeleteCancelled = async () => {
    if (!deleteCancelledTarget) return;
    setDeletingCancelled(true);
    try {
      const res = await adminDeleteCancelledOrder(deleteCancelledTarget.id, 'pilikart_orders');
      if (res.status !== 'success') {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not delete cancelled order.',
        });
      } else {
        setOrders((prev) => prev.filter((o) => o.id !== deleteCancelledTarget.id));
        setFeedback({
          tone: 'neutral',
          message: `Deleted cancelled order ${deleteCancelledTarget.order_number || deleteCancelledTarget.id.slice(0, 6)}.`,
        });
      }
      setDeleteCancelledTarget(null);
    } finally {
      setDeletingCancelled(false);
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
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-[#E3DDD9] bg-white p-1">
            <button
              type="button"
              onClick={() => setSubTab('products')}
              className={`min-h-[36px] rounded-lg px-3.5 text-[12px] font-semibold cursor-pointer whitespace-nowrap ${
                subTab === 'products' ? 'bg-[#191615] text-white' : 'text-[#5E5552]'
              }`}
            >
              Products ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('orders')}
              className={`min-h-[36px] rounded-lg px-3.5 text-[12px] font-semibold cursor-pointer whitespace-nowrap ${
                subTab === 'orders' ? 'bg-[#191615] text-white' : 'text-[#5E5552]'
              }`}
            >
              Orders ({orders.length})
            </button>
          </div>
          <PilikartExpressBadge compact />
        </div>

        {subTab === 'products' ? (
          <>
            <AdminPilikartShowcaseCard adminId={adminId} />
            <button
              type="button"
              onClick={openNew}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#B8142C] px-4 text-[13px] font-semibold text-white hover:bg-[#990F23] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Pilikart Product</span>
            </button>
          </>
        ) : null}
      </div>

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      {loading ? (
        <div className="rounded-xl border border-[#E3DDD9] bg-white p-8 text-center text-[13px] text-[#827874]">
          Loading Pilikart Store…
        </div>
      ) : subTab === 'products' ? (
        products.length === 0 ? (
          <div className="rounded-xl border border-[#E3DDD9] bg-white">
            <EmptyState
              icon={<Store className="h-5 w-5" aria-hidden="true" />}
              title="No Pilikart products yet"
              description="Add physical shop items with Peso pricing, up to 5 WebP-compressed photos, colors, and sizes."
              compact
            />
          </div>
        ) : (
          <div className="space-y-3">
            {products.map((p) => (
              <article
                key={p.id}
                className="flex gap-3 rounded-xl border border-[#E3DDD9] bg-white p-3.5"
              >
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[#EFE6DC] bg-[#F5F1EE]">
                  {p.photo_urls[0] ? (
                    <img
                      src={p.photo_urls[0]}
                      alt={p.name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                      <ShoppingBag className="h-6 w-6" aria-hidden="true" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      {p.badge_label ? (
                        <span className="inline-flex items-center rounded-md bg-[#B8142C] px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {p.badge_label}
                        </span>
                      ) : null}
                      <h3 className="font-display text-[14px] font-bold text-[#1A1615] line-clamp-2 leading-snug">
                        {p.name}
                      </h3>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="block font-display text-[15px] font-extrabold text-[#B8142C] tabular-nums">
                        {formatPeso(p.price_php)}
                      </span>
                      {p.original_price_php != null && p.original_price_php > p.price_php ? (
                        <span className="block text-[11px] font-semibold text-slate-400 line-through tabular-nums">
                          {formatPeso(p.original_price_php)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <p className="text-[11px] text-[#5E5552] tabular-nums">
                    {p.is_active ? 'Active' : 'Hidden'} · Stock: {p.stock} · ★ {p.rating.toFixed(1)}{' '}
                    · {p.sold_count} sold · {p.photo_urls.length}/{PILIKART_MAX_PHOTOS} photos
                  </p>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="min-h-[34px] flex-1 rounded-lg border border-[#DDD6D2] bg-white text-[12px] font-semibold text-[#1A1615] cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-[#F2CFD4] bg-[#FDF2F3] px-3 text-[12px] font-semibold text-[#B8142C] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )
      ) : orders.length === 0 ? (
        <div className="rounded-xl border border-[#E3DDD9] bg-white">
          <EmptyState
            icon={<ShoppingBag className="h-5 w-5" aria-hidden="true" />}
            title="No Pilikart orders yet"
            description="Orders placed from Piligayon, Balubal, and Kibaga will appear here."
            compact
          />
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const safeProof = sanitizeExternalUrl(order.gcash_proof_url ?? null);
            const isCancelled = order.status.toLowerCase() === 'cancelled';
            const isDelivered = order.status.toLowerCase() === 'delivered';
            const cancelledAtMs = new Date(
              order.cancelled_at || order.updated_at || order.created_at,
            ).getTime();
            const isCancelledTwoDaysOld =
              isCancelled &&
              Number.isFinite(cancelledAtMs) &&
              Date.now() - cancelledAtMs >= 48 * 60 * 60 * 1000;
            return (
              <article
                key={order.id}
                className="rounded-xl border border-[#E3DDD9] bg-white p-4 space-y-2.5 text-[12px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] font-bold text-[#7A5416]">
                      {order.order_number || order.id.slice(0, 8)}
                    </p>
                    <p className="font-display text-[14px] font-bold text-[#1A1615]">
                      {order.product_name}
                    </p>
                    <p className="text-[#5E5552]">
                      {[order.color, order.size, `Qty: ${order.quantity}`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <p className="font-display text-[15px] font-extrabold text-[#B8142C] tabular-nums">
                      {formatPeso(order.total_php)}
                    </p>
                    <p className="text-[11px] font-semibold text-[#0F7B55]">{order.payment_method}</p>
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isCancelled
                          ? 'bg-[#FDF2F3] text-[#B8142C]'
                          : isDelivered
                            ? 'bg-[#EAF7F1] text-[#1F7A5A]'
                            : order.status.toLowerCase() === 'payment pending'
                              ? 'border border-[#BFD7F5] bg-[#E8F1FF] text-[#0057C2]'
                              : 'border border-[#E8DAC0] bg-[#FAF5EA] text-[#8A6520]'
                      }`}
                    >
                      {order.status}
                    </span>
                  </div>
                </div>

                <div className="rounded-lg bg-[#FAF9F8] p-2.5 text-[#3B3330] space-y-0.5">
                  <p>
                    <strong>{order.recipient_name}</strong> · {order.phone_number}
                  </p>
                  <p>
                    {order.street_address}, <strong>{order.location}</strong>
                  </p>
                  {order.note ? <p className="italic text-[#7A6F6B]">Note: {order.note}</p> : null}
                  {isCancelled && order.cancel_reason ? (
                    <p className="font-semibold text-[#B8142C]">
                      Cancel reason: {order.cancel_reason}
                    </p>
                  ) : null}
                </div>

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

                <div className="space-y-2.5 border-t border-[#F0EBE8] pt-2.5">
                  {!isCancelled ? (
                    <div>
                      <label
                        htmlFor={`apk-note-${order.id}`}
                        className="mb-1 block text-[11px] font-semibold text-[#5E5552]"
                      >
                        Seller Note{' '}
                        <span className="font-normal text-[#827874]">
                          (optional · shown in Delivery Alert pop-up)
                        </span>
                      </label>
                      <input
                        id={`apk-note-${order.id}`}
                        type="text"
                        maxLength={240}
                        disabled={updatingOrderId === order.id}
                        value={sellerNotes[order.id] ?? ''}
                        onChange={(e) =>
                          setSellerNotes((prev) => ({
                            ...prev,
                            [order.id]: e.target.value,
                          }))
                        }
                        placeholder="e.g., Rider is on the way, please keep phone open"
                        className="h-9 w-full rounded-lg border border-[#DDD6D2] bg-white px-2.5 text-[12px] text-[#1A1615] placeholder:text-[#A49B97] focus:border-[#0F7B55] focus:outline-none"
                      />
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] font-semibold text-[#5E5552]">Status</label>
                      <select
                        value={order.status}
                        disabled={updatingOrderId === order.id}
                        onChange={(e) =>
                          void handleStatusChange(order.id, e.target.value as PilikartOrderStatus)
                        }
                        className="h-9 rounded-lg border border-[#DDD6D2] bg-white px-2.5 text-[12px] font-semibold text-[#1A1615]"
                      >
                        {PILIKART_ORDER_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    {isCancelled ? (
                      <div className="flex items-center gap-2">
                        {isCancelledTwoDaysOld ? (
                          <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            2+ days
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setDeleteCancelledTarget(order)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#F2CFD4] bg-[#FDF2F3] px-3 text-[12px] font-semibold text-[#B8142C] hover:bg-[#FADFE3] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Delete Cancelled</span>
                        </button>
                      </div>
                    ) : !isDelivered ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCancelReason('');
                          setCancelOrderTarget(order);
                        }}
                        className="min-h-[34px] rounded-lg border border-[#F2CFD4] bg-[#FDF2F3] px-3 text-[12px] font-semibold text-[#B8142C] hover:bg-[#FADFE3] cursor-pointer"
                      >
                        Cancel Order
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editorOpen ? (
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
              disabled={saving || uploading}
              onClick={() => setEditorOpen(false)}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <h2 className="font-display text-[16px] font-bold truncate">
              {editingId ? 'Edit Pilikart Product' : 'New Pilikart Product'}
            </h2>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-4 pb-28 space-y-3.5">
            {editorError ? <StatusNotice tone="warning" message={editorError} /> : null}

            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                Product Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Fresh Mango Basket"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3.5 text-[14px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                  Price (₱) *
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={pricePhp}
                  onChange={(e) => setPricePhp(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3 text-[14px] tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                  Original Price (₱){' '}
                  <span className="font-normal text-[#827874]">(optional)</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={originalPricePhp}
                  onChange={(e) => setOriginalPricePhp(e.target.value)}
                  placeholder="e.g., 299"
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3 text-[14px] tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                  Badge Tag
                </label>
                <select
                  value={badgeLabel}
                  onChange={(e) => setBadgeLabel(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3 text-[13px] font-semibold text-[#1A1615]"
                >
                  <option value="">None</option>
                  {PILIKART_BADGE_TAGS.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                  Stock
                </label>
                <input
                  type="number"
                  min={0}
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3 text-[14px] tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                  Rating (0–5)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  step="0.1"
                  value={rating}
                  onChange={(e) => setRating(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3 text-[14px] tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                  Sold Count
                </label>
                <input
                  type="number"
                  min={0}
                  value={soldCount}
                  onChange={(e) => setSoldCount(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3 text-[14px] tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                Colors (comma-separated)
              </label>
              <input
                type="text"
                value={colorsText}
                onChange={(e) => setColorsText(e.target.value)}
                placeholder="Red, Black, Gold"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3.5 text-[13px]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                Sizes (comma-separated)
              </label>
              <input
                type="text"
                value={sizesText}
                onChange={(e) => setSizesText(e.target.value)}
                placeholder="Small, Medium, Large"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3.5 text-[13px]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                Description
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Product details, pickup info, or delivery notes"
                className="w-full rounded-xl border border-[#DDD6D2] px-3.5 py-2 text-[13px]"
              />
            </div>

            {/* Photos up to 5 (WebP <= 900px) */}
            <div className="rounded-xl border border-[#E9DFD5] bg-[#FFFBF5] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#1A1615]">
                  <ImageIcon className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
                  <span>
                    Photos ({photoUrls.length}/{PILIKART_MAX_PHOTOS})
                  </span>
                </p>
                <span className="text-[10px] font-medium text-[#7A6F6B]">Auto-WebP ≤900px</span>
              </div>

              {photoUrls.length > 0 ? (
                <div className="grid grid-cols-5 gap-2">
                  {photoUrls.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className="relative aspect-square overflow-hidden rounded-lg border border-[#E3DDD9] bg-white"
                    >
                      <img
                        src={url}
                        alt={`Product photo ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPhotoUrls((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove photo"
                        className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}

              {photoUrls.length < PILIKART_MAX_PHOTOS ? (
                <label className="flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#D4AF37] bg-white px-3 text-[12px] font-semibold text-[#7A5416] hover:bg-[#FFF8EB]">
                  <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{uploading ? 'Compressing & uploading…' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploading}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handlePhotoUpload(file);
                      e.target.value = '';
                    }}
                  />
                </label>
              ) : null}

              {uploadSummary ? (
                <p className="text-[11px] font-semibold text-[#0F7B55]">{uploadSummary}</p>
              ) : null}
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#5E5552]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-[#B8142C]"
              />
              <span>Active and visible in Pilikart Store</span>
            </label>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={saving || uploading}
                onClick={() => setEditorOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] bg-white text-[13px] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || uploading}
                onClick={() => void handleSave()}
                className="min-h-[44px] flex-1 rounded-xl bg-[#B8142C] text-[13px] font-bold text-white cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Save Product'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmActionDialog
        open={Boolean(deleteTarget)}
        title="Delete Pilikart product?"
        description={`Permanently delete "${deleteTarget?.name ?? ''}" from public.pilikart_products?`}
        confirmLabel="Delete Product"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmActionDialog
        open={Boolean(deleteCancelledTarget)}
        title="Delete cancelled order?"
        description={`Permanently delete cancelled order ${deleteCancelledTarget?.order_number || deleteCancelledTarget?.id.slice(0, 6) || ''}? This cannot be undone.`}
        confirmLabel="Delete Cancelled"
        destructive
        busy={deletingCancelled}
        onConfirm={handleConfirmDeleteCancelled}
        onCancel={() => setDeleteCancelledTarget(null)}
      />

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

      {cancelOrderTarget ? (
        <div
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col justify-end bg-black/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="rounded-t-3xl border-t border-[#CBE6DA] bg-[#FFFDF9] p-5 pb-[max(20px,env(safe-area-inset-bottom))] space-y-4 shadow-2xl">
            <div>
              <h3 className="font-display text-[17px] font-bold text-[#1A1615]">
                Cancel Order {cancelOrderTarget.order_number || cancelOrderTarget.id.slice(0, 6)}?
              </h3>
              <p className="mt-1 text-[13px] text-[#5E5552]">
                Select or enter an optional reason for cancelling this Pilikart Store order.
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {['Invalid GCash receipt', 'Out of stock', 'Unable to reach recipient', 'Duplicate order'].map(
                  (preset) => {
                    const active = cancelReason === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCancelReason(preset)}
                        className={`min-h-[34px] rounded-full border px-3 text-[12px] font-semibold cursor-pointer ${
                          active
                            ? 'border-[#B8142C] bg-[#FDF2F3] text-[#B8142C]'
                            : 'border-[#DDD6D2] bg-white text-[#5E5552]'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  },
                )}
              </div>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Or enter a custom reason (optional)…"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[13px]"
              />
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={Boolean(updatingOrderId)}
                onClick={() => {
                  setCancelOrderTarget(null);
                  setCancelReason('');
                }}
                className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] bg-white text-[13px] font-semibold text-[#1A1615] cursor-pointer"
              >
                Keep Order
              </button>
              <button
                type="button"
                disabled={Boolean(updatingOrderId)}
                onClick={() => void handleConfirmCancelOrder()}
                className="min-h-[44px] flex-1 rounded-xl bg-[#B8142C] text-[13px] font-bold text-white hover:bg-[#990F23] disabled:opacity-60 cursor-pointer"
              >
                {updatingOrderId ? 'Cancelling…' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
