import { useCallback, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ShoppingBag,
} from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import {
  MAX_PRODUCT_IMAGES,
  type ProductCategory,
  type ProductVariant,
  type ProductWithDetails,
  type ShippingAddress,
  type UserProfile,
} from '../../types/domain';
import { StarRatingDisplay } from '../StarRatingDisplay';
import {
  createInitialCheckoutDraft,
  RewardCheckoutView,
  type CheckoutDraft,
} from './RewardCheckoutView';
import { OrderSuccessView, type OrderSuccessData } from './OrderSuccessView';

const CATEGORY_LABELS: Record<ProductCategory, string> = {
  piso_deal: 'Piso Deal',
  freebie: 'Freebie',
  reward: 'Reward',
};

interface ProductDetailViewProps {
  product: ProductWithDetails;
  profile: UserProfile;
  addresses: ShippingAddress[];
  availablePoints: number;
  onClose: () => void;
  onViewOrders: () => Promise<void>;
  onBackToRewards: () => Promise<void>;
  onOrderRedeemed?: () => Promise<void>;
}

export function ProductDetailView({
  product,
  profile,
  addresses,
  availablePoints,
  onClose,
  onViewOrders,
  onBackToRewards,
  onOrderRedeemed,
}: ProductDetailViewProps) {
  const orderedImages = [...(product.product_images ?? [])]
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order)
    .slice(0, MAX_PRODUCT_IMAGES);

  const activeVariants: ProductVariant[] = (product.product_variants ?? []).filter(
    (v) => v.is_available && !v.is_archived,
  );
  const defaultVariant = activeVariants.find((v) => v.stock > 0) ?? activeVariants[0] ?? null;

  const [step, setStep] = useState<'detail' | 'checkout' | 'success'>('detail');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    defaultVariant?.id ?? null,
  );
  const [checkoutDraft, setCheckoutDraft] = useState<CheckoutDraft>(() =>
    createInitialCheckoutDraft(addresses, profile),
  );
  const [completedOrder, setCompletedOrder] = useState<OrderSuccessData | null>(null);

  const touchStartX = useRef<number | null>(null);

  const handleStepBack = useCallback(() => {
    if (step === 'checkout') {
      setStep('detail');
      return;
    }
    if (step === 'success') {
      void onBackToRewards();
      return;
    }
    onClose();
  }, [onBackToRewards, onClose, step]);

  useBackNavigation(step === 'detail', onClose);
  useBackNavigation(step === 'checkout', () => setStep('detail'));
  useBackNavigation(step === 'success', () => void onBackToRewards());

  const chosenVariant = activeVariants.find((v) => v.id === selectedVariantId) ?? null;
  const coverImage = orderedImages[0]?.image_url ?? null;

  const requiredPoints = chosenVariant?.points_price_override ?? product.points_price;
  const effectiveStock = activeVariants.length > 0 ? chosenVariant?.stock ?? 0 : product.stock;
  const totalProductStock =
    activeVariants.length > 0
      ? activeVariants.reduce((sum, v) => sum + v.stock, 0)
      : product.stock;

  const isUnavailable = !product.is_available || product.is_archived;
  const isSoldOut = effectiveStock <= 0 || totalProductStock <= 0;
  const needsVariant = activeVariants.length > 0 && !chosenVariant;
  const canAfford = availablePoints >= requiredPoints;
  const shortfall = Math.max(0, requiredPoints - availablePoints);

  const redeemDisabled = isUnavailable || isSoldOut || needsVariant || !canAfford;
  const redeemLabel = isUnavailable
    ? 'Unavailable'
    : isSoldOut
      ? 'Sold Out'
      : 'Redeem';

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || orderedImages.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 40) return;
    if (delta < 0) {
      setActiveImageIdx((i) => (i + 1) % orderedImages.length);
    } else {
      setActiveImageIdx((i) => (i - 1 + orderedImages.length) % orderedImages.length);
    }
  };

  // Step 3: Order Successful Screen
  if (step === 'success' && completedOrder) {
    return (
      <OrderSuccessView
        order={completedOrder}
        onViewOrders={() => void onViewOrders()}
        onBackToRewards={() => void onBackToRewards()}
      />
    );
  }

  // Step 2: Dedicated Auto-Filled Editable Checkout View
  if (step === 'checkout') {
    return (
      <RewardCheckoutView
        product={product}
        chosenVariant={chosenVariant}
        coverImage={coverImage}
        profile={profile}
        addresses={addresses}
        availablePoints={availablePoints}
        draft={checkoutDraft}
        onDraftChange={setCheckoutDraft}
        onBack={() => setStep('detail')}
        onOrderSuccess={(order) => {
          setCompletedOrder(order);
          setStep('success');
          if (onOrderRedeemed) {
            void onOrderRedeemed();
          }
        }}
      />
    );
  }

  const currentImg = orderedImages[activeImageIdx] ?? null;
  const currentImgBroken = !currentImg || failedImages[currentImg.image_url];

  // Step 1: Product Detail Screen (Qty = 1 Only + Always-Visible Fixed Bottom "Redeem" Bar)
  return (
    <div
      className="fixed inset-y-0 left-1/2 z-50 flex w-full max-w-[430px] -translate-x-1/2 flex-col bg-[#FFF9F2] shadow-2xl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-product-title"
    >
      {/* Top Crimson App Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-white/15 bg-gradient-to-r from-[#7A0918] via-[#B8142C] to-[#7A0918] px-3 py-2.5 text-white shadow-sm">
        <button
          type="button"
          onClick={handleStepBack}
          aria-label="Back to Rewards Shop"
          className="press-tactile inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-full border border-white/80 bg-white px-3 text-[13px] font-bold text-[#7A0918] shadow-sm hover:bg-[#FFF5E4] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Back</span>
        </button>

        <p className="truncate font-display text-[14px] font-bold tracking-wide text-white">
          Reward Details
        </p>

        <div className="rounded-full border border-[#F5D487]/50 bg-black/20 px-2.5 py-1 text-[11px] font-semibold text-[#FFF5E4] tabular-nums whitespace-nowrap">
          {availablePoints.toLocaleString()} pts
        </div>
      </header>

      {/* Scrollable Body */}
      <main className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y pb-28">
        {/* Edge-to-Edge Swipeable Gallery */}
        <div
          className="relative aspect-square w-full overflow-hidden bg-[#F2ECE6]"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {/* Floating High-Contrast Circular Back Button over Gallery */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="press-tactile absolute top-3 left-3 z-40 flex h-10 w-10 min-h-[40px] min-w-[40px] items-center justify-center rounded-full border-2 border-white/90 bg-black/55 text-white shadow-[0_6px_18px_-4px_rgba(0,0,0,0.55)] backdrop-blur-md hover:bg-black/75 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFE59B] cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>

          {!currentImgBroken && currentImg ? (
            <img
              src={currentImg.image_url}
              alt={currentImg.alt_text || product.name}
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedImages((prev) => ({ ...prev, [currentImg.image_url]: true }))
              }
              className={`h-full w-full object-cover select-none ${
                isSoldOut ? 'grayscale-[40%] opacity-80' : ''
              }`}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
              <ShoppingBag className="h-14 w-14" aria-hidden="true" />
            </div>
          )}

          {product.badge_label?.trim() ? (
            <span className="absolute right-3 top-3 z-20 rounded-full border border-[#F5D487]/60 bg-gradient-to-r from-[#B8142C] to-[#8F0E21] px-3 py-1 text-[12px] font-bold text-[#FFF7E6] shadow-md">
              {product.badge_label.trim()}
            </span>
          ) : null}

          {orderedImages.length > 0 ? (
            <span className="absolute bottom-3 right-3.5 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-xs tabular-nums">
              {activeImageIdx + 1}/{orderedImages.length}
            </span>
          ) : null}

          {orderedImages.length > 1 ? (
            <>
              <button
                type="button"
                onClick={() =>
                  setActiveImageIdx(
                    (i) => (i - 1 + orderedImages.length) % orderedImages.length,
                  )
                }
                aria-label="Previous photo"
                className="absolute left-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/65 cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setActiveImageIdx((i) => (i + 1) % orderedImages.length)}
                aria-label="Next photo"
                className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/65 cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          ) : null}

          {totalProductStock <= 0 ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40">
              <span className="rounded-full border-2 border-white/80 bg-[#1A1615]/90 px-6 py-2 font-display text-[15px] font-extrabold uppercase tracking-widest text-white shadow-xl">
                Sold Out
              </span>
            </div>
          ) : null}
        </div>

        {/* Thumbnail Strip */}
        {orderedImages.length > 1 ? (
          <div className="flex gap-2 overflow-x-auto bg-white px-4 py-3 border-b border-[#EFE6DC]">
            {orderedImages.map((img, idx) => (
              <button
                key={`${img.id}-${idx}`}
                type="button"
                onClick={() => setActiveImageIdx(idx)}
                aria-label={`View photo ${idx + 1}`}
                className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition-all cursor-pointer ${
                  activeImageIdx === idx
                    ? 'border-[#B8142C] ring-2 ring-[#B8142C]/25'
                    : 'border-[#E5DDD5] opacity-75 hover:opacity-100'
                }`}
              >
                <img
                  src={img.image_url}
                  alt={`Thumbnail ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </button>
            ))}
          </div>
        ) : null}

        {/* Bold Crimson Price Bar with Static Qty: 1 */}
        <div className="bg-gradient-to-r from-[#8F0E21] via-[#B8142C] to-[#9B1126] px-4 py-3.5 text-white flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-[#F5D487]">
              Redemption Price
            </p>
            <p className="font-display text-[26px] font-extrabold leading-none tabular-nums">
              {requiredPoints.toLocaleString()}{' '}
              <span className="text-[15px] font-semibold text-[#FFF5E4]">pts</span>
            </p>
          </div>

          <div className="flex flex-col items-end gap-1 text-[11px]">
            <span className="rounded-full border border-[#F5D487]/60 bg-black/25 px-2.5 py-0.5 font-bold text-[#FFE59B]">
              Qty: 1
            </span>
            {product.sold_display?.trim() ? (
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-medium text-[#FFF5E4]">
                {product.sold_display.trim()}
              </span>
            ) : null}
          </div>
        </div>

        {/* Product Details Sections */}
        <div className="space-y-3 p-3.5">
          {/* Title, Category & Stock */}
          <section className="rounded-2xl border border-[#E9D3A1] bg-white p-4 card-featured-gold">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="rounded-md bg-[#FAF5EA] px-2 py-0.5 text-[#A97E2F] border border-[#E8DAC0]">
                {CATEGORY_LABELS[product.category]}
              </span>
              <span
                className={`tabular-nums ${
                  effectiveStock <= 0
                    ? 'text-[#B8142C]'
                    : effectiveStock <= 5
                      ? 'text-[#B8142C]'
                      : 'text-[#1F7A5A]'
                }`}
              >
                {effectiveStock <= 0
                  ? 'Out of stock'
                  : effectiveStock <= 5
                    ? `Only ${effectiveStock} left`
                    : `${effectiveStock} in stock`}
              </span>
              <span className="text-[#9A908C]">·</span>
              <span className="text-[#7A5416]">1 item per order</span>
            </div>

            <h1
              id="pdp-product-title"
              className="mt-2 font-display text-[19px] font-extrabold leading-snug text-[#1A1615]"
            >
              {product.name}
            </h1>

            {typeof product.star_rating === 'number' && product.star_rating >= 1 ? (
              <div className="mt-2 flex items-center">
                <StarRatingDisplay
                  rating={product.star_rating}
                  emoji={product.rating_emoji}
                  size="md"
                  className="rounded-full border border-[#F5DFA0] bg-[#FFFBEB] px-2.5 py-1"
                />
              </div>
            ) : null}
          </section>

          {/* Variant Selector */}
          {activeVariants.length > 0 ? (
            <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-2.5 card-elevated">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-[13px] font-bold text-[#1A1615]">
                  Select Variant
                </p>
                {chosenVariant ? (
                  <span className="text-[12px] text-[#7A6F6B] truncate">
                    Selected: <strong className="text-[#1A1615]">{chosenVariant.label}</strong>
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {activeVariants.map((variant) => {
                  const isSelected = variant.id === selectedVariantId;
                  const outOfStock = variant.stock <= 0;
                  const varPrice = variant.points_price_override ?? product.points_price;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      disabled={outOfStock}
                      onClick={() => setSelectedVariantId(variant.id)}
                      className={`min-h-[42px] rounded-xl border px-3.5 py-1.5 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        isSelected
                          ? 'border-[#B8142C] bg-[#FDF2F3] text-[#B8142C] ring-1 ring-[#B8142C]/30'
                          : 'border-[#DDD6D2] bg-white text-[#1A1615] hover:border-[#B8142C]/50'
                      }`}
                    >
                      <p className="text-[13px] font-semibold leading-tight">{variant.label}</p>
                      <p className="text-[11px] opacity-80 tabular-nums">
                        {varPrice.toLocaleString()} pts · {outOfStock ? 'Sold out' : `${variant.stock} left`}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* Description & Redemption Notes */}
          <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-2 card-elevated">
            <p className="font-display text-[13px] font-bold text-[#1A1615]">
              Description &amp; Redemption Notes
            </p>
            <p className="whitespace-pre-line text-[13px] leading-relaxed text-[#4E4542]">
              {product.description?.trim()
                ? product.description.trim()
                : 'Authentic PINDUODUO PH reward item redeemed with your earned points. Tap Redeem below to proceed to your auto-filled shipping checkout.'}
            </p>
          </section>
        </div>
      </main>

      {/* Always-Visible Fixed Bottom Action Bar (Qty: 1 Static + Bold Crimson "Redeem") */}
      <div className="fixed bottom-0 left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2 border-t border-[#E9D3A1] bg-white/95 px-3.5 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur-md shadow-[0_-6px_24px_-12px_rgba(90,6,18,0.22)]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#7A6F6B]">
              <span>Qty: 1</span>
              <span aria-hidden="true">·</span>
              <span className="font-display text-[16px] font-extrabold text-[#B8142C] tabular-nums">
                {requiredPoints.toLocaleString()} pts
              </span>
            </div>
            {!isUnavailable && !isSoldOut && !canAfford ? (
              <p className="mt-0.5 text-[11px] font-semibold text-[#B8142C] leading-tight">
                Insufficient points — need {shortfall.toLocaleString()} more pts
              </p>
            ) : (
              <p className="mt-0.5 text-[11px] text-[#7A6F6B] leading-tight tabular-nums">
                Balance: {availablePoints.toLocaleString()} pts
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={redeemDisabled}
            onClick={() => setStep('checkout')}
            className={`btn-shimmer-gold press-tactile min-h-[46px] shrink-0 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-7 text-[14px] font-bold text-white shadow-sm hover:brightness-105 cursor-pointer whitespace-nowrap ${
              redeemDisabled ? 'pointer-events-none opacity-60 from-[#B9B0AC] to-[#A69C98] shadow-none' : ''
            }`}
          >
            {redeemLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
