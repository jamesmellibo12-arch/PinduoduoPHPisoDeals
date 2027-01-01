import { useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Plus,
  RotateCcw,
  ShoppingBag,
  Star,
  Tag,
  Trash2,
} from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { StarRatingDisplay } from '../StarRatingDisplay';
import { StatusNotice } from '../StatusNotice';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import {
  compressImageFile,
  formatBytes,
  formatCompressionNote,
  PRODUCT_MAX_DIMENSION,
  TARGET_IMAGE_BYTES,
} from '../../lib/imageCompression';
import {
  adminSaveProduct,
  adminToggleProductArchive,
  getEffectiveProductStock,
  LOW_STOCK_THRESHOLD,
  type ProductImageInput,
  type ProductVariantInput,
  uploadCompressedMediaImage,
} from '../../services/adminService';
import {
  MAX_PRODUCT_IMAGES,
  PRODUCT_BADGE_PRESETS,
  PRODUCT_RATING_EMOJIS,
  type ProductCategory,
  type ProductWithDetails,
} from '../../types/domain';
import { ConfirmActionDialog } from './ConfirmActionDialog';

interface AdminProductsViewProps {
  adminId: string;
  products: ProductWithDetails[];
  onChanged: () => Promise<void>;
}

const EMPTY_VARIANT: ProductVariantInput = {
  label: '',
  size: '',
  color: '',
  sku: '',
  points_price_override: '',
  stock: '0',
  is_available: true,
};

function sortImagesPrimaryFirst(product: ProductWithDetails) {
  return [...(product.product_images ?? [])].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
  );
}

export function AdminProductsView({ adminId, products, onChanged }: AdminProductsViewProps) {
  const [filter, setFilter] = useState<'active' | 'low' | 'out' | 'archived' | 'all'>('active');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ProductCategory>('reward');
  const [pointsPrice, setPointsPrice] = useState('0');
  const [stock, setStock] = useState('0');
  const [isAvailable, setIsAvailable] = useState(true);
  const [badgeLabel, setBadgeLabel] = useState('');
  const [soldDisplay, setSoldDisplay] = useState('');
  const [starRating, setStarRating] = useState<number | null>(null);
  const [ratingEmoji, setRatingEmoji] = useState('');
  const [images, setImages] = useState<ProductImageInput[]>([]);
  const [manualImageUrl, setManualImageUrl] = useState('');
  const [variants, setVariants] = useState<ProductVariantInput[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadInfo, setUploadInfo] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );
  const [archiveTarget, setArchiveTarget] = useState<ProductWithDetails | null>(null);
  const [failedThumbnails, setFailedThumbnails] = useState<Record<string, boolean>>({});

  useBackNavigation(editorOpen && !saving && !uploading, () => setEditorOpen(false));

  const filtered = useMemo(() => {
    return products.filter((p) => {
      const eff = getEffectiveProductStock(p);
      if (filter === 'active') return !p.is_archived;
      if (filter === 'archived') return p.is_archived;
      if (filter === 'low') return !p.is_archived && eff > 0 && eff <= LOW_STOCK_THRESHOLD;
      if (filter === 'out') return !p.is_archived && eff === 0;
      return true;
    });
  }, [filter, products]);

  const openNew = () => {
    setEditingId(undefined);
    setName('');
    setDescription('');
    setCategory('reward');
    setPointsPrice('100');
    setStock('10');
    setIsAvailable(true);
    setBadgeLabel('');
    setSoldDisplay('');
    setStarRating(null);
    setRatingEmoji('');
    setImages([]);
    setManualImageUrl('');
    setVariants([]);
    setUploadInfo(null);
    setFormError(null);
    setEditorOpen(true);
  };

  const openEdit = (p: ProductWithDetails) => {
    setEditingId(p.id);
    setName(p.name);
    setDescription(p.description);
    setCategory(p.category);
    setPointsPrice(String(p.points_price));
    setStock(String(p.stock));
    setIsAvailable(p.is_available);
    setBadgeLabel(p.badge_label ?? '');
    setSoldDisplay(p.sold_display ?? '');
    setStarRating(typeof p.star_rating === 'number' && p.star_rating >= 1 ? p.star_rating : null);
    setRatingEmoji(p.rating_emoji ?? '');

    const sortedImgs = sortImagesPrimaryFirst(p)
      .slice(0, MAX_PRODUCT_IMAGES)
      .map((img, idx, arr) => ({
        url: img.image_url,
        is_primary: arr.some((x) => x.is_primary) ? img.is_primary : idx === 0,
      }));
    setImages(sortedImgs);
    setManualImageUrl('');
    setVariants(
      (p.product_variants ?? [])
        .filter((v) => !v.is_archived)
        .map((v) => ({
          id: v.id,
          label: v.label,
          size: v.size ?? '',
          color: v.color ?? '',
          sku: v.sku ?? '',
          points_price_override:
            v.points_price_override !== null ? String(v.points_price_override) : '',
          stock: String(v.stock),
          is_available: v.is_available,
        })),
    );
    setUploadInfo(null);
    setFormError(null);
    setEditorOpen(true);
  };

  const handleCompressAndUploadBatch = async (fileList: FileList) => {
    setFormError(null);
    setUploadInfo(null);

    const remainingSlots = MAX_PRODUCT_IMAGES - images.length;
    if (remainingSlots <= 0) {
      setFormError(`Maximum of ${MAX_PRODUCT_IMAGES} product photos reached. Remove a photo to add another.`);
      return;
    }

    const picked = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (picked.length === 0) {
      setFormError('Please select image files from your device gallery.');
      return;
    }

    const toProcess = picked.slice(0, remainingSlots);
    const skippedCount = picked.length - toProcess.length;

    setUploading(true);
    try {
      const uploadedItems: ProductImageInput[] = [];
      let totalOrig = 0;
      let totalComp = 0;
      const formats = new Set<'WebP' | 'JPEG'>();

      for (const file of toProcess) {
        const compressed = await compressImageFile(file, {
          maxDimension: PRODUCT_MAX_DIMENSION,
          targetBytes: TARGET_IMAGE_BYTES,
          initialQuality: 0.78,
          fallbackQuality: 0.65,
        });
        totalOrig += compressed.originalBytes;
        totalComp += compressed.compressedBytes;
        formats.add(compressed.formatLabel);

        const uploaded = await uploadCompressedMediaImage(
          'products',
          compressed.fileName,
          compressed.blob,
          compressed.mimeType,
        );
        if (uploaded.status !== 'success' || !uploaded.data) {
          setFormError(uploaded.message ?? `Failed uploading ${file.name}.`);
          break;
        }
        uploadedItems.push({ url: uploaded.data, is_primary: false });
      }

      if (uploadedItems.length > 0) {
        setImages((prev) => {
          const hasPrimary = prev.some((i) => i.is_primary);
          const next = [...prev, ...uploadedItems].slice(0, MAX_PRODUCT_IMAGES);
          if (!hasPrimary && next.length > 0) {
            next[0] = { ...next[0], is_primary: true };
          }
          return next;
        });
        const formatText = Array.from(formats).join('/');
        const extra = skippedCount > 0 ? ` (${skippedCount} skipped — max ${MAX_PRODUCT_IMAGES} photos)` : '';
        if (uploadedItems.length === 1) {
          setUploadInfo(`${formatCompressionNote(totalOrig, totalComp, formats.has('WebP') && !formats.has('JPEG') ? 'WebP' : 'JPEG')}${extra}`);
        } else {
          setUploadInfo(
            `Compressed ${uploadedItems.length} photos: ${formatBytes(totalOrig)} → ${formatBytes(totalComp)} (${formatText})${extra}`,
          );
        }
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Image compression failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleAddManualUrl = () => {
    setFormError(null);
    const trimmed = manualImageUrl.trim();
    if (!trimmed) return;
    if (images.length >= MAX_PRODUCT_IMAGES) {
      setFormError(`Maximum of ${MAX_PRODUCT_IMAGES} photos per product.`);
      return;
    }
    if (!/^https?:\/\//i.test(trimmed)) {
      setFormError('Paste a valid https:// or http:// image URL.');
      return;
    }
    setImages((prev) => {
      const next = [...prev, { url: trimmed, is_primary: prev.length === 0 }];
      return next.slice(0, MAX_PRODUCT_IMAGES);
    });
    setManualImageUrl('');
  };

  const setCoverImage = (targetIdx: number) => {
    setImages((prev) => prev.map((img, i) => ({ ...img, is_primary: i === targetIdx })));
  };

  const moveImage = (idx: number, direction: -1 | 1) => {
    setImages((prev) => {
      const nextIdx = idx + direction;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[nextIdx];
      copy[nextIdx] = temp;
      return copy;
    });
  };

  const removeImage = (idx: number) => {
    setImages((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length > 0 && !next.some((img) => img.is_primary)) {
        next[0] = { ...next[0], is_primary: true };
      }
      return next;
    });
  };

  const handleSave = async () => {
    setFormError(null);
    if (name.trim().length < 2) {
      setFormError('Enter a product name.');
      return;
    }
    const priceVal = Math.max(0, Math.round(Number(pointsPrice) || 0));
    const stockVal = Math.max(0, Math.round(Number(stock) || 0));

    setSaving(true);
    try {
      const res = await adminSaveProduct({
        adminId,
        id: editingId,
        name,
        description,
        category,
        points_price: priceVal,
        stock: stockVal,
        is_available: isAvailable,
        badge_label: badgeLabel,
        sold_display: soldDisplay,
        star_rating: starRating,
        rating_emoji: starRating !== null ? ratingEmoji || null : null,
        images,
        variants,
      });

      if (res.status !== 'success') {
        setFormError(res.message ?? 'Could not save product.');
        return;
      }

      setEditorOpen(false);
      setFeedback({
        tone: res.data?.warning ? 'warning' : 'neutral',
        message: res.data?.warning ?? `Saved "${name.trim()}".`,
      });
      await onChanged();
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async () => {
    if (!archiveTarget) return;
    const res = await adminToggleProductArchive({
      adminId,
      productId: archiveTarget.id,
      archive: !archiveTarget.is_archived,
    });
    if (res.status !== 'success') {
      setFeedback({ tone: 'warning', message: res.message ?? 'Action failed.' });
    } else {
      setFeedback({
        tone: 'neutral',
        message: archiveTarget.is_archived
          ? `Restored "${archiveTarget.name}".`
          : `Archived "${archiveTarget.name}".`,
      });
      await onChanged();
    }
    setArchiveTarget(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl border border-[#E9D3A1] bg-white p-1 card-featured-gold">
          {(
            [
              { id: 'active', label: 'Active' },
              { id: 'low', label: 'Low Stock' },
              { id: 'out', label: 'Out of Stock' },
              { id: 'archived', label: 'Archived' },
              { id: 'all', label: 'All' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`min-h-[36px] rounded-lg px-3 text-[12px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                filter === f.id ? 'bg-[#191615] text-white' : 'text-[#5E5552] hover:bg-[#FAF4EB]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={openNew}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#B8142C] px-4 text-[13px] font-semibold text-white hover:bg-[#990F23] cursor-pointer whitespace-nowrap shadow-sm"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add Product</span>
        </button>
      </div>

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E9D3A1] bg-white card-elevated">
          <EmptyState
            icon={<Tag className="h-5 w-5" aria-hidden="true" />}
            title="No products in this view"
            description="Add a Promo, Reward, or Freebie product with up to 5 compressed photos, badges, and variants."
            compact
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {filtered.map((p) => {
            const effStock = getEffectiveProductStock(p);
            const activeVars = (p.product_variants ?? []).filter((v) => !v.is_archived);
            const sortedImgs = sortImagesPrimaryFirst(p);
            const cover = sortedImgs[0]?.image_url ?? null;
            const coverBroken = !cover || failedThumbnails[cover];
            const isSoldOut = effStock === 0;

            return (
              <article
                key={p.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-[#E3DDD9] bg-white card-elevated"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F5F1EE]">
                  {!coverBroken && cover ? (
                    <img
                      src={cover}
                      alt={p.name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => setFailedThumbnails((prev) => ({ ...prev, [cover]: true }))}
                      className={`h-full w-full object-cover ${isSoldOut ? 'grayscale-[45%] opacity-75' : ''}`}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                      <ShoppingBag className="h-8 w-8" aria-hidden="true" />
                    </div>
                  )}

                  {p.badge_label?.trim() ? (
                    <span className="absolute left-2.5 top-2.5 rounded-full bg-gradient-to-r from-[#B8142C] to-[#8F0E21] px-2.5 py-0.5 text-[11px] font-bold text-[#FFF7E6] shadow-sm border border-[#F5D487]/50">
                      {p.badge_label.trim()}
                    </span>
                  ) : null}

                  {sortedImgs.length > 1 ? (
                    <span className="absolute bottom-2 right-2 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs tabular-nums">
                      {sortedImgs.length}/{MAX_PRODUCT_IMAGES} photos
                    </span>
                  ) : null}

                  {isSoldOut ? (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                      <span className="rounded-full border border-white/60 bg-[#1A1615]/90 px-4 py-1 font-display text-[12px] font-bold uppercase tracking-wider text-white">
                        Sold Out
                      </span>
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-1 flex-col p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#A97E2F]">
                        {p.category === 'piso_deal' ? 'Promo' : p.category.replace('_', ' ')} ·{' '}
                        {p.is_archived ? 'Archived' : p.is_available ? 'Available' : 'Hidden'}
                      </p>
                      <h3 className="font-display text-[15px] font-bold text-[#1A1615] truncate">
                        {p.name}
                      </h3>
                    </div>
                    <span className="font-display text-[15px] font-bold text-[#B8142C] tabular-nums shrink-0">
                      {p.points_price.toLocaleString()} pts
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#5E5552] tabular-nums">
                    <span>
                      Stock:{' '}
                      <strong
                        className={
                          effStock === 0
                            ? 'text-[#B8142C]'
                            : effStock <= LOW_STOCK_THRESHOLD
                              ? 'text-[#A97E2F]'
                              : 'text-[#1A1615]'
                        }
                      >
                        {effStock}
                      </strong>
                    </span>
                    {activeVars.length > 0 ? <span>· {activeVars.length} variants</span> : null}
                    {p.sold_display?.trim() ? (
                      <span className="font-medium text-[#7A6B5D]">
                        · Sold label: {p.sold_display.trim()}
                      </span>
                    ) : null}
                  </div>

                  {typeof p.star_rating === 'number' && p.star_rating >= 1 ? (
                    <StarRatingDisplay
                      rating={p.star_rating}
                      emoji={p.rating_emoji}
                      size="sm"
                    />
                  ) : null}

                  <div className="mt-auto flex gap-2 border-t border-[#F0EBE8] pt-3">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="min-h-[38px] flex-1 rounded-lg border border-[#DDD6D2] bg-white text-[12px] font-semibold text-[#1A1615] hover:border-[#191615] cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setArchiveTarget(p)}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-[#DDD6D2] bg-[#FAF9F8] px-3 text-[12px] font-semibold text-[#5E5552] hover:text-[#B8142C] cursor-pointer"
                    >
                      {p.is_archived ? (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Restore</span>
                        </>
                      ) : (
                        <>
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Archive</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Product Editor Modal */}
      {editorOpen ? (
        <div
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-editor-title"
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
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] disabled:opacity-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h2 id="product-editor-title" className="font-display text-[17px] font-bold text-white truncate">
                {editingId ? 'Edit Product' : 'New Product'}
              </h2>
              <p className="text-[11px] text-[#FFF5E4]/85 truncate">
                Up to {MAX_PRODUCT_IMAGES} gallery photos (≤ 1 MB each)
              </p>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-4 pb-28 space-y-5">

            {/* Basic Product Info */}
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                  Product name *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Insulated Tumbler 900ml"
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3.5 text-[14px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProductCategory)}
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3 text-[14px] focus:border-[#B8142C] focus:outline-none"
                >
                  <option value="piso_deal">Promo (₱45 + 1 Ticket)</option>
                  <option value="reward">Reward</option>
                  <option value="freebie">Freebie</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                    Points Price
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={pointsPrice}
                    onChange={(e) => setPointsPrice(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3 text-[14px] tabular-nums focus:border-[#B8142C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                    Base Stock
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3 text-[14px] tabular-nums focus:border-[#B8142C] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                  Description &amp; Redemption Notes
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe item specifications, included accessories, or redemption reminders..."
                  className="w-full rounded-xl border border-[#DDD6D2] px-3.5 py-2.5 text-[14px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#5E5552]">
              <input
                type="checkbox"
                checked={isAvailable}
                onChange={(e) => setIsAvailable(e.target.checked)}
                className="h-4 w-4 accent-[#B8142C]"
              />
              <span>Visible &amp; available in Member Rewards Shop</span>
            </label>

            {/* Merchandising Badge & Custom Sold Label */}
            <div className="space-y-3 border-t border-[#E3DDD9] pt-4">
              <div>
                <p className="font-display text-[13px] font-bold text-[#1A1615]">
                  Merchandising Badge <span className="font-normal text-[#7A6F6B]">(optional)</span>
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBadgeLabel('')}
                    className={`min-h-[32px] rounded-full border px-3 text-[11px] font-semibold cursor-pointer transition-colors ${
                      badgeLabel.trim() === ''
                        ? 'border-[#191615] bg-[#191615] text-white'
                        : 'border-[#DDD6D2] bg-white text-[#5E5552] hover:bg-[#F7F4F2]'
                    }`}
                  >
                    None
                  </button>
                  {PRODUCT_BADGE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBadgeLabel(preset)}
                      className={`min-h-[32px] rounded-full border px-3 text-[11px] font-semibold cursor-pointer transition-colors ${
                        badgeLabel === preset
                          ? 'border-[#B8142C] bg-[#B8142C] text-white'
                          : 'border-[#E8DAC0] bg-[#FAF5EA] text-[#6B501C] hover:border-[#C59B42]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  maxLength={32}
                  value={badgeLabel}
                  onChange={(e) => setBadgeLabel(e.target.value)}
                  placeholder="Or type a custom badge (e.g., 12.12 Special)"
                  className="mt-2 h-10 w-full rounded-xl border border-[#DDD6D2] px-3 text-[13px] focus:border-[#B8142C] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-sold-display"
                  className="mb-1 block font-display text-[13px] font-bold text-[#1A1615]"
                >
                  Custom Sold Label <span className="font-normal text-[#7A6F6B]">(optional)</span>
                </label>
                <input
                  id="admin-sold-display"
                  type="text"
                  maxLength={32}
                  value={soldDisplay}
                  onChange={(e) => setSoldDisplay(e.target.value)}
                  placeholder="e.g., 99 sold (leave blank to hide)"
                  className="h-10 w-full rounded-xl border border-[#DDD6D2] px-3 text-[13px] focus:border-[#B8142C] focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-[#7A6F6B]">
                  Displayed exactly as entered on the product card and detail page. Leave blank to hide — never auto-generated.
                </p>
              </div>
            </div>

            {/* Admin-Editable 1–5 Star Rating & Emoji */}
            <div className="space-y-3 border-t border-[#E3DDD9] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-display text-[13px] font-bold text-[#1A1615]">
                  Star Rating (1–5) <span className="font-normal text-[#7A6F6B]">(optional)</span>
                </p>
                {starRating !== null ? (
                  <StarRatingDisplay rating={starRating} emoji={ratingEmoji} size="md" />
                ) : (
                  <span className="text-[11px] font-medium text-[#827874]">Hidden</span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setStarRating(null);
                    setRatingEmoji('');
                  }}
                  className={`min-h-[34px] rounded-full border px-3 text-[11px] font-semibold cursor-pointer transition-colors ${
                    starRating === null
                      ? 'border-[#191615] bg-[#191615] text-white'
                      : 'border-[#DDD6D2] bg-white text-[#5E5552] hover:bg-[#F7F4F2]'
                  }`}
                >
                  None
                </button>
                {[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((value) => {
                  const selected = starRating === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setStarRating(value)}
                      className={`inline-flex min-h-[34px] items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold tabular-nums cursor-pointer transition-colors ${
                        selected
                          ? 'border-[#D99B00] bg-[#FFF5CC] text-[#7A5416] ring-1 ring-[#F5B301]/50'
                          : 'border-[#E8DAC0] bg-[#FAF8F4] text-[#5E5552] hover:border-[#F5B301]'
                      }`}
                    >
                      <Star
                        className={`h-3 w-3 ${
                          selected
                            ? 'text-[#F5B301] fill-[#F5B301]'
                            : 'text-[#C8B99D] fill-[#EFE7D6]'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{Number.isInteger(value) ? `${value}.0` : value.toFixed(1)}</span>
                    </button>
                  );
                })}
              </div>

              <div>
                <p className="mb-1.5 text-[12px] font-semibold text-[#1A1615]">
                  Rating Emoji <span className="font-normal text-[#7A6F6B]">(optional)</span>
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRatingEmoji('')}
                    className={`min-h-[34px] rounded-full border px-3 text-[11px] font-semibold cursor-pointer transition-colors ${
                      ratingEmoji === ''
                        ? 'border-[#191615] bg-[#191615] text-white'
                        : 'border-[#DDD6D2] bg-white text-[#5E5552] hover:bg-[#F7F4F2]'
                    }`}
                  >
                    Clear
                  </button>
                  {PRODUCT_RATING_EMOJIS.map((emoji) => {
                    const selected = ratingEmoji === emoji;
                    return (
                      <button
                        key={emoji}
                        type="button"
                        aria-label={`Select emoji ${emoji}`}
                        disabled={starRating === null}
                        onClick={() => setRatingEmoji(emoji)}
                        className={`flex h-9 w-9 items-center justify-center rounded-full border text-[18px] cursor-pointer transition-transform disabled:opacity-40 disabled:cursor-not-allowed ${
                          selected
                            ? 'border-[#D99B00] bg-[#FFF5CC] scale-110 ring-1 ring-[#F5B301]/60'
                            : 'border-[#E8DAC0] bg-white hover:border-[#F5B301]'
                        }`}
                      >
                        {emoji}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[11px] text-[#7A6F6B]">
                  Ratings appear on Rewards Shop cards and Product Detail Page only when set here — never auto-generated.
                </p>
              </div>
            </div>

            {/* Up to 5 Gallery Photos Manager */}
            <div className="space-y-3 border-t border-[#E3DDD9] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-display text-[13px] font-bold text-[#1A1615]">
                    Product Photos ({images.length}/{MAX_PRODUCT_IMAGES})
                  </p>
                  <p className="text-[11px] text-[#7A6F6B]">
                    Select from device gallery (no camera forced). Choose a Main/Cover photo and reorder.
                  </p>
                </div>

                <label
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 text-[12px] font-semibold transition-colors ${
                    uploading || images.length >= MAX_PRODUCT_IMAGES
                      ? 'cursor-not-allowed border-[#E3DDD9] bg-[#F5F3F1] text-[#9A908C]'
                      : 'cursor-pointer border-[#E8DAC0] bg-[#FAF5EA] text-[#1A1615] hover:border-[#B8142C] hover:bg-[#FDF2F3]'
                  }`}
                >
                  <ImagePlus className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
                  <span>
                    {uploading
                      ? 'Uploading…'
                      : images.length >= MAX_PRODUCT_IMAGES
                        ? 'Max 5 Photos'
                        : 'Pick from Gallery'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploading || images.length >= MAX_PRODUCT_IMAGES}
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        void handleCompressAndUploadBatch(e.target.files);
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {uploadInfo ? <p className="text-[12px] font-medium text-[#1F7A5A]">{uploadInfo}</p> : null}

              {images.length > 0 ? (
                <div className="grid grid-cols-2 gap-2.5">
                  {images.map((img, idx) => (
                    <div
                      key={`${img.url}-${idx}`}
                      className={`overflow-hidden rounded-xl border bg-[#FAF9F8] ${
                        img.is_primary ? 'border-[#C59B42] ring-2 ring-[#E8C56E]/50' : 'border-[#E3DDD9]'
                      }`}
                    >
                      <div className="relative aspect-square w-full bg-[#EFEBE7]">
                        <img
                          src={img.url}
                          alt={`Product photo ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute left-1.5 top-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                          #{idx + 1}
                        </span>
                        {img.is_primary ? (
                          <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-md bg-[#B8142C] px-1.5 py-0.5 text-[10px] font-bold text-[#FFF5E4]">
                            <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                            Cover
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center justify-between gap-1 p-1.5">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveImage(idx, -1)}
                            aria-label="Move photo left"
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#DDD6D2] bg-white text-[#5E5552] disabled:opacity-35 cursor-pointer"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === images.length - 1}
                            onClick={() => moveImage(idx, 1)}
                            aria-label="Move photo right"
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#DDD6D2] bg-white text-[#5E5552] disabled:opacity-35 cursor-pointer"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {!img.is_primary ? (
                          <button
                            type="button"
                            onClick={() => setCoverImage(idx)}
                            className="min-h-[28px] rounded-md border border-[#E8DAC0] bg-[#FAF5EA] px-2 text-[10px] font-semibold text-[#6B501C] hover:border-[#C59B42] cursor-pointer"
                          >
                            Set Cover
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => removeImage(idx)}
                          aria-label="Remove photo"
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#F2CFD4] bg-[#FDF2F3] text-[#B8142C] hover:bg-[#FADFE3] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#D8CECA] bg-[#FAF9F8] px-4 py-5 text-center text-[12px] text-[#7A6F6B]">
                  No photos added yet. Pick up to {MAX_PRODUCT_IMAGES} images from your gallery or paste an HTTPS URL below.
                </div>
              )}

              {images.length < MAX_PRODUCT_IMAGES ? (
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={manualImageUrl}
                    onChange={(e) => setManualImageUrl(e.target.value)}
                    placeholder="Or paste https://... image URL"
                    className="h-10 flex-1 rounded-xl border border-[#DDD6D2] px-3 text-[13px] focus:border-[#B8142C] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddManualUrl}
                    className="min-h-[40px] rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[12px] font-semibold text-[#1A1615] hover:border-[#B8142C] cursor-pointer whitespace-nowrap"
                  >
                    Add URL
                  </button>
                </div>
              ) : null}
            </div>

            {/* Variants */}
            <div className="space-y-2.5 border-t border-[#E3DDD9] pt-4">
              <div className="flex items-center justify-between">
                <p className="font-display text-[13px] font-bold text-[#1A1615]">
                  Variants (Size / Color)
                </p>
                <button
                  type="button"
                  onClick={() => setVariants((prev) => [...prev, { ...EMPTY_VARIANT }])}
                  className="text-[12px] font-semibold text-[#B8142C] hover:underline cursor-pointer"
                >
                  + Add variant
                </button>
              </div>

              {variants.map((v, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-2 gap-2 rounded-xl border border-[#E9E4E1] bg-[#FAF9F8] p-3"
                >
                  <input
                    type="text"
                    value={v.label}
                    onChange={(e) =>
                      setVariants((p) =>
                        p.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)),
                      )
                    }
                    placeholder="Label (Red / L)"
                    className="col-span-2 h-10 rounded-lg border border-[#DDD6D2] bg-white px-2.5 text-[12px]"
                  />
                  <input
                    type="text"
                    value={v.size}
                    onChange={(e) =>
                      setVariants((p) =>
                        p.map((x, i) => (i === idx ? { ...x, size: e.target.value } : x)),
                      )
                    }
                    placeholder="Size"
                    className="h-10 rounded-lg border border-[#DDD6D2] bg-white px-2.5 text-[12px]"
                  />
                  <input
                    type="text"
                    value={v.color}
                    onChange={(e) =>
                      setVariants((p) =>
                        p.map((x, i) => (i === idx ? { ...x, color: e.target.value } : x)),
                      )
                    }
                    placeholder="Color"
                    className="h-10 rounded-lg border border-[#DDD6D2] bg-white px-2.5 text-[12px]"
                  />
                  <input
                    type="number"
                    min={0}
                    value={v.stock}
                    onChange={(e) =>
                      setVariants((p) =>
                        p.map((x, i) => (i === idx ? { ...x, stock: e.target.value } : x)),
                      )
                    }
                    placeholder="Stock"
                    className="h-10 rounded-lg border border-[#DDD6D2] bg-white px-2.5 text-[12px] tabular-nums"
                  />
                  <div className="flex gap-1">
                    <input
                      type="number"
                      min={0}
                      value={v.points_price_override}
                      onChange={(e) =>
                        setVariants((p) =>
                          p.map((x, i) =>
                            i === idx ? { ...x, points_price_override: e.target.value } : x,
                          ),
                        )
                      }
                      placeholder="Pts*"
                      className="h-10 min-w-0 flex-1 rounded-lg border border-[#DDD6D2] bg-white px-2 text-[12px] tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setVariants((p) => p.filter((_, i) => i !== idx))}
                      aria-label="Remove variant"
                      className="flex h-10 w-9 shrink-0 items-center justify-center rounded-lg border border-[#DDD6D2] bg-white text-[#B8142C] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {formError ? <StatusNotice tone="warning" message={formError} /> : null}

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] bg-white text-[13px] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || uploading}
                onClick={() => void handleSave()}
                className="min-h-[44px] flex-1 rounded-xl bg-[#B8142C] text-[13px] font-semibold text-white hover:bg-[#990F23] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving…' : 'Save Product'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmActionDialog
        open={Boolean(archiveTarget)}
        title={archiveTarget?.is_archived ? 'Restore Product?' : 'Archive Product?'}
        description={
          archiveTarget?.is_archived
            ? `"${archiveTarget.name}" will be restored and made available again.`
            : `"${archiveTarget?.name}" will be hidden from the Rewards Shop without deleting order history.`
        }
        confirmLabel={archiveTarget?.is_archived ? 'Restore' : 'Archive'}
        destructive={!archiveTarget?.is_archived}
        onConfirm={handleArchiveToggle}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
