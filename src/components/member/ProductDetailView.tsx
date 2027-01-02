import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Play,
  ShoppingBag,
  Star,
  Truck,
  X,
} from 'lucide-react';
import {
  formatRewardsPaymentLabel,
  getCategoryFulfillmentMeta,
  PROMO_PAYMENT_SUMMARY_LABEL,
} from '../../config/categoryMeta';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { fetchApprovedProductReviews } from '../../services/memberService';
import { sanitizeExternalUrl } from '../../utils/urlSafety';
import {
  isPromoCategory,
  MAX_PRODUCT_IMAGES,
  PROMO_PESO_PRICE,
  PROMO_TICKET_COST,
  type ProductReview,
  type ProductVariant,
  type ProductWithDetails,
  type ShippingAddress,
  type UserProfile,
} from '../../types/domain';
import { StarRatingDisplay } from '../StarRatingDisplay';
import { formatTicketCount } from '../TicketBadge';
import {
  createInitialCheckoutDraft,
  RewardCheckoutView,
  type CheckoutDraft,
} from './RewardCheckoutView';
import { OrderPlacedCelebrationModal } from './OrderPlacedCelebrationModal';
import { OrderSuccessView, type OrderSuccessData } from './OrderSuccessView';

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
  const safeImages = Array.isArray(product?.product_images) ? product.product_images : [];
  const orderedImages = [...safeImages]
    .filter((img): img is NonNullable<typeof img> => Boolean(img && img.image_url))
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .slice(0, MAX_PRODUCT_IMAGES);

  const safeVariants = Array.isArray(product?.product_variants) ? product.product_variants : [];
  const activeVariants: ProductVariant[] = safeVariants.filter(
    (v): v is ProductVariant => Boolean(v && v.is_available && !v.is_archived),
  );
  const defaultVariant = activeVariants[0] ?? null;
  const safeAddresses = Array.isArray(addresses) ? addresses : [];
  const safeAvailablePoints =
    typeof availablePoints === 'number' && Number.isFinite(availablePoints)
      ? availablePoints
      : typeof profile?.available_points === 'number' && Number.isFinite(profile.available_points)
        ? profile.available_points
        : 0;

  const [step, setStep] = useState<'detail' | 'checkout' | 'success'>('detail');
  const [variantSheetOpen, setVariantSheetOpen] = useState(false);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    defaultVariant?.id ?? null,
  );
  const [checkoutDraft, setCheckoutDraft] = useState<CheckoutDraft>(() =>
    createInitialCheckoutDraft(safeAddresses, profile),
  );
  const [completedOrder, setCompletedOrder] = useState<OrderSuccessData | null>(null);
  const [celebrationOpen, setCelebrationOpen] = useState(false);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [reviewLightbox, setReviewLightbox] = useState<{
    url: string;
    type: 'photo' | 'video';
  } | null>(null);

  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    void fetchApprovedProductReviews(product.id).then((res) => {
      if (active && res.status === 'success') {
        setReviews(res.data ?? []);
      }
    });
    return () => {
      active = false;
    };
  }, [product.id]);

  // Guarantee no stuck scroll/pointer lock can ever persist on unmount
  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') {
        document.body.style.overflow = '';
        document.body.style.pointerEvents = '';
        document.documentElement.style.overflow = '';
        document.documentElement.style.pointerEvents = '';
        const rootEl = document.getElementById('root');
        if (rootEl) {
          rootEl.style.overflow = '';
          rootEl.style.pointerEvents = '';
        }
      }
    };
  }, []);

  const closeVariantSheet = useCallback(() => {
    setVariantSheetOpen(false);
  }, []);

  // Always keep variant sheet closed whenever leaving the detail step
  useEffect(() => {
    if (step !== 'detail') {
      setVariantSheetOpen(false);
    }
  }, [step]);

  // Separate Back layers ensure hardware/browser Back steps:
  // variantSheet -> Product Detail -> Rewards tab, and checkout -> Product Detail -> Rewards tab
  // (useBackNavigation swaps layers via history.replaceState when transitioning Sheet -> Checkout).
  const handleRootBack = useCallback(() => {
    setVariantSheetOpen(false);
    setReviewLightbox(null);
    if (step === 'success') {
      void onBackToRewards();
      return;
    }
    onClose();
  }, [onBackToRewards, onClose, step]);

  const handleCheckoutBack = useCallback(() => {
    setVariantSheetOpen(false);
    setStep('detail');
  }, []);

  const isVariantSheetActive = variantSheetOpen && step === 'detail';

  useBackNavigation(true, handleRootBack, 10);
  useBackNavigation(step === 'checkout' && !reviewLightbox, handleCheckoutBack, 20);
  useBackNavigation(isVariantSheetActive && !reviewLightbox, closeVariantSheet, 25);
  useBackNavigation(Boolean(reviewLightbox), () => setReviewLightbox(null), 30);

  // Always keep a valid variant selected when options exist, or safely null (displayed as "Default").
  const chosenVariant =
    activeVariants.find((v) => v.id === selectedVariantId) ?? defaultVariant ?? null;
  const chosenVariantLabel = chosenVariant?.label?.trim() || 'Default';
  const coverImage = orderedImages[0]?.image_url ?? null;
  const categoryMeta = getCategoryFulfillmentMeta(product?.category);
  const isPromo = isPromoCategory(product?.category);

  const ticketBalance =
    typeof profile?.ticket_balance === 'number' && Number.isFinite(profile.ticket_balance)
      ? Math.max(0, Math.floor(profile.ticket_balance))
      : 0;
  // Base points price on chosen variant override if set, otherwise product main price.
  // Promo items unlock with 1 Ticket (ticket_balance >= 1) + ₱45 COD with Seller-assigned courier.
  const basePointsPrice =
    typeof product?.points_price === 'number' && Number.isFinite(product.points_price)
      ? product.points_price
      : 0;
  const requiredPoints =
    typeof chosenVariant?.points_price_override === 'number' &&
    Number.isFinite(chosenVariant.points_price_override)
      ? chosenVariant.points_price_override
      : basePointsPrice;
  const requiredTickets = PROMO_TICKET_COST;
  const mainStock =
    typeof product?.stock === 'number' && Number.isFinite(product.stock) ? product.stock : 0;

  const isUnavailable = !product?.is_available || Boolean(product?.is_archived);
  const isSoldOut = mainStock <= 0;
  const canAfford = isPromo
    ? ticketBalance >= requiredTickets
    : safeAvailablePoints >= requiredPoints;
  const shortfall = isPromo
    ? Math.max(0, requiredTickets - ticketBalance)
    : Math.max(0, requiredPoints - safeAvailablePoints);

  const redeemDisabled = isUnavailable || isSoldOut || !canAfford;
  const redeemLabel = isUnavailable
    ? 'Unavailable'
    : isSoldOut
      ? 'Sold Out'
      : isPromo
        ? canAfford
          ? `Redeem (₱${PROMO_PESO_PRICE})`
          : `Need ${requiredTickets} Ticket`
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

  // Step 3: Order Successful Screen + Confetti Celebration Modal
  if (step === 'success' && completedOrder) {
    return (
      <>
        <OrderSuccessView
          order={completedOrder}
          onViewOrders={() => void onViewOrders()}
          onBackToRewards={() => void onBackToRewards()}
        />
        <OrderPlacedCelebrationModal
          open={celebrationOpen}
          data={{
            productImage: completedOrder.imageUrl,
            productName: completedOrder.productName,
            orderNumber: completedOrder.orderNumber,
            paymentSummary:
              completedOrder.paymentMethod ||
              (isPromo
                ? PROMO_PAYMENT_SUMMARY_LABEL
                : formatRewardsPaymentLabel(completedOrder.totalPoints)),
            storeBadge: isPromo ? 'Lazada Piligayon' : 'Pinduoduo Store',
          }}
          onViewOrders={() => {
            setCelebrationOpen(false);
            void onViewOrders();
          }}
          onClose={() => setCelebrationOpen(false)}
        />
      </>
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
        addresses={safeAddresses}
        availablePoints={safeAvailablePoints}
        draft={checkoutDraft}
        onDraftChange={setCheckoutDraft}
        onBack={handleCheckoutBack}
        onOrderSuccess={(order) => {
          setCompletedOrder(order);
          setCelebrationOpen(true);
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
          onClick={handleRootBack}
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
          {isPromo
            ? formatTicketCount(ticketBalance)
            : `${safeAvailablePoints.toLocaleString()} pts`}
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

          {isSoldOut ? (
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

        {/* Bold Crimson Price Bar with Static Qty: 1 & Category-Specific Price */}
        <div className="bg-gradient-to-r from-[#8F0E21] via-[#B8142C] to-[#9B1126] px-4 py-3.5 text-white flex items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-[#F5D487]">
              {isPromo ? 'Promo Price' : 'Redemption Price'}
            </p>
            <p className="font-display text-[26px] font-extrabold leading-none tabular-nums">
              {categoryMeta.formatPrice(requiredPoints)}
            </p>
          </div>

          <div className="flex flex-col items-end gap-1 text-[11px]">
            <span className="rounded-full border border-[#A8DDC6]/70 bg-[#0F7B55] px-2.5 py-0.5 font-bold text-white">
              Free Delivery
            </span>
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
                {categoryMeta.label}
              </span>
              <span
                className={`tabular-nums ${
                  mainStock <= 0
                    ? 'text-[#B8142C]'
                    : mainStock <= 5
                      ? 'text-[#B8142C]'
                      : 'text-[#1F7A5A]'
                }`}
              >
                {mainStock <= 0
                  ? 'Out of stock'
                  : mainStock <= 5
                    ? `Only ${mainStock} left`
                    : `${mainStock} in stock`}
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

            {/* Origin & Estimated Delivery */}
            <div className="mt-3 grid grid-cols-1 gap-1.5 rounded-xl border border-[#EFE6DC] bg-[#FFFBF4] px-3 py-2.5 text-[12px] text-[#5E4E33]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#1A1615]">
                  <MapPin className="h-3.5 w-3.5 text-[#B8142C]" aria-hidden="true" />
                  <span>{categoryMeta.origin}</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#A8DDC6] bg-[#EAF7F1] px-2 py-0.5 text-[10px] font-bold text-[#0F7B55]">
                  <Truck className="h-3 w-3" aria-hidden="true" />
                  Free Delivery
                </span>
              </div>
              <p className="inline-flex items-center gap-1.5 font-medium">
                <Clock className="h-3.5 w-3.5 text-[#A97E2F]" aria-hidden="true" />
                <span>
                  {isPromo
                    ? `${categoryMeta.estimatedDelivery} · J&T Express / Flash Express • Assigned by Seller`
                    : `${categoryMeta.estimatedDelivery} · J&T Express`}
                </span>
              </p>
              <p className="rounded-lg border border-[#E6C782] bg-[#FFF6DF] px-2.5 py-1.5 text-[11px] font-bold leading-snug text-[#7A5416]">
                {isPromo
                  ? PROMO_PAYMENT_SUMMARY_LABEL
                  : formatRewardsPaymentLabel(requiredPoints)}
              </p>
            </div>
          </section>

          {/* Variant Selector (labels only — no per-option pts or stock counts) */}
          {activeVariants.length > 0 ? (
            <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-2.5 card-elevated">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-[13px] font-bold text-[#1A1615]">
                  Color / Size Options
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
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => setSelectedVariantId(variant.id)}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-left text-[13px] font-semibold transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#B8142C] bg-[#FDF2F3] text-[#B8142C] ring-1 ring-[#B8142C]/30'
                          : 'border-[#DDD6D2] bg-white text-[#1A1615] hover:border-[#B8142C]/50'
                      }`}
                    >
                      {isSelected ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
                      <span>{variant.label}</span>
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

          {/* Verified Buyer Customer Reviews (Approved Only) */}
          <section className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-3 card-featured-gold">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-display text-[14px] font-bold text-[#1A1615]">
                  Customer Reviews ({reviews.length})
                </p>
                {reviews.length > 0 ? (
                  <p className="text-[11px] font-semibold text-[#A97E2F] tabular-nums">
                    {(
                      reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
                    ).toFixed(1)}{' '}
                    / 5.0 average rating
                  </p>
                ) : null}
              </div>
              <span className="rounded-full bg-[#EAF7F1] px-2.5 py-0.5 text-[10px] font-bold text-[#0F7B55]">
                Verified Buyers
              </span>
            </div>

            {reviews.length === 0 ? (
              <p className="rounded-xl bg-[#FAF7F5] px-3.5 py-4 text-center text-[12px] text-[#827874]">
                No verified buyer reviews yet. Be the first to review after receiving this item!
              </p>
            ) : (
              <div className="divide-y divide-[#F0EBE8]">
                {reviews.map((review) => {
                  const mediaList = (
                    Array.isArray(review.media_urls) && review.media_urls.length > 0
                      ? review.media_urls
                      : review.media_url
                        ? [review.media_url]
                        : []
                  )
                    .map((u) => sanitizeExternalUrl(u))
                    .filter((u): u is string => Boolean(u));
                  const mediaType = review.media_type === 'video' ? 'video' : 'photo';
                  return (
                    <article key={review.id} className="py-3 first:pt-1 last:pb-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[12px] font-bold text-[#1A1615] truncate">
                          {review.reviewer_name || 'Verified Buyer'}
                        </p>
                        <span className="shrink-0 text-[10px] text-[#8D827E] tabular-nums">
                          {new Date(review.created_at).toLocaleDateString('en-PH', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                      </div>

                      <div className="flex items-center gap-0.5" aria-label={`${review.rating} out of 5 stars`}>
                        {Array.from({ length: 5 }, (_, idx) => (
                          <Star
                            key={idx}
                            className={`h-3.5 w-3.5 ${
                              idx < review.rating
                                ? 'fill-[#D4AF37] text-[#D4AF37]'
                                : 'text-[#DDD6D2]'
                            }`}
                          />
                        ))}
                      </div>

                      {review.comment ? (
                        <p className="whitespace-pre-line text-[12px] leading-relaxed text-[#4E4542]">
                          {review.comment}
                        </p>
                      ) : null}

                      {mediaList.length > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-2">
                          {mediaList.map((url, idx) => (
                            <button
                              key={`${url}-${idx}`}
                              type="button"
                              onClick={() => setReviewLightbox({ url, type: mediaType })}
                              className="inline-flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-[#E5DDD5] bg-[#F6EFE4] cursor-pointer"
                            >
                              {mediaType === 'video' ? (
                                <div className="flex flex-col items-center justify-center text-[#7A0918]">
                                  <Play className="h-5 w-5 fill-current" aria-hidden="true" />
                                  <span className="text-[9px] font-bold">Video</span>
                                </div>
                              ) : (
                                <img
                                  src={url}
                                  alt={`Buyer review photo ${idx + 1}`}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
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
                {categoryMeta.formatPrice(requiredPoints)}
              </span>
            </div>
            {!isUnavailable && !isSoldOut && !canAfford ? (
              <p className="mt-0.5 text-[11px] font-semibold text-[#B8142C] leading-tight">
                {isPromo
                  ? `Need 1 Ticket • Balance: ${formatTicketCount(ticketBalance)}`
                  : `Insufficient points — need ${shortfall.toLocaleString()} more pts`}
              </p>
            ) : (
              <p className="mt-0.5 text-[11px] text-[#7A6F6B] leading-tight tabular-nums">
                {isPromo
                  ? `${formatTicketCount(ticketBalance)} · Free Delivery`
                  : `Balance: ${safeAvailablePoints.toLocaleString()} pts`}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={redeemDisabled}
            onClick={() => {
              if (activeVariants.length > 0 && !activeVariants.some((v) => v.id === selectedVariantId)) {
                setSelectedVariantId(activeVariants[0]?.id ?? null);
              }
              setVariantSheetOpen(true);
            }}
            className={`btn-shimmer-gold press-tactile min-h-[46px] shrink-0 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-7 text-[14px] font-bold text-white shadow-sm hover:brightness-105 cursor-pointer whitespace-nowrap ${
              redeemDisabled ? 'pointer-events-none opacity-60 from-[#B9B0AC] to-[#A69C98] shadow-none' : ''
            }`}
          >
            {redeemLabel}
          </button>
        </div>
      </div>

      {/* Shopee / Lazada-Style Bottom Confirmation Sheet on "Redeem" */}
      {isVariantSheetActive ? (
        <div
          key="variant-confirmation-sheet"
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col justify-end pointer-events-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm reward selection"
        >
          <div
            onClick={closeVariantSheet}
            aria-hidden="true"
            className="absolute inset-0 bg-black/50 cursor-pointer pointer-events-auto"
          />

          <div className="relative z-10 flex max-h-[82dvh] flex-col rounded-t-3xl border-t border-[#E9D3A1] bg-[#FFFDF9] shadow-2xl pointer-events-auto">
            {/* Sheet Header: Thumbnail, Price & Close */}
            <div className="flex items-start gap-3 border-b border-[#EFE6DC] p-4">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-[#E9D3A1] bg-[#F5F1EE]">
                {coverImage && !failedImages[coverImage] ? (
                  <img
                    src={coverImage}
                    alt={product.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                    <ShoppingBag className="h-7 w-7" aria-hidden="true" />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="font-display text-[22px] font-extrabold leading-none text-[#B8142C] tabular-nums">
                  {categoryMeta.formatPrice(requiredPoints)}
                </p>
                <p className="mt-1.5 text-[13px] font-semibold text-[#1A1615] line-clamp-2 leading-snug">
                  {product.name}
                </p>
                <p className="mt-1 text-[11px] font-medium text-[#7A6F6B] tabular-nums">
                  Qty: 1 · {mainStock > 0 ? `${mainStock} in stock` : 'Out of stock'}
                </p>
              </div>

              <button
                type="button"
                onClick={closeVariantSheet}
                aria-label="Close"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5DDD5] bg-white text-[#5E5552] hover:bg-[#FAF5EA] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Color / Size Picker (NO per-option pts or stock counts) */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-4 space-y-4">
              {activeVariants.length > 0 ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-[13px] font-bold text-[#1A1615]">
                      Choose Color / Size
                    </p>
                    {chosenVariant ? (
                      <span className="text-[12px] font-semibold text-[#B8142C] truncate">
                        {chosenVariant.label}
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-[#827874]">Required</span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {activeVariants.map((variant) => {
                      const isSelected = variant.id === selectedVariantId;
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => setSelectedVariantId(variant.id)}
                          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-4 py-2 text-[13px] font-semibold transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-[#B8142C] bg-[#FDF2F3] text-[#B8142C] ring-1 ring-[#B8142C]/35'
                              : 'border-[#DDD6D2] bg-white text-[#1A1615] hover:border-[#B8142C]/50'
                          }`}
                        >
                          {isSelected ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
                          <span>{variant.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-[13px] font-bold text-[#1A1615]">
                      Option
                    </p>
                    <span className="text-[12px] font-semibold text-[#B8142C]">
                      {chosenVariantLabel}
                    </span>
                  </div>
                  <div className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#B8142C] bg-[#FDF2F3] px-4 py-2 text-[13px] font-semibold text-[#B8142C] ring-1 ring-[#B8142C]/30">
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Default</span>
                  </div>
                  <p className="text-[12px] text-[#5E5552]">
                    Standard edition pre-selected. Tap <strong>Proceed</strong> below to enter your delivery details.
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between rounded-xl border border-[#EFE6DC] bg-white px-3.5 py-2.5 text-[13px]">
                <span className="font-medium text-[#5E5552]">Quantity</span>
                <span className="rounded-full border border-[#E9D3A1] bg-[#FAF5EA] px-3 py-0.5 text-[12px] font-bold text-[#7A5416] tabular-nums">
                  1 item
                </span>
              </div>

              <div className="rounded-xl border border-[#E6C782] bg-[#FFF8E6] px-3.5 py-2.5 text-[12px] font-semibold leading-snug text-[#7A5416]">
                {isPromo
                  ? PROMO_PAYMENT_SUMMARY_LABEL
                  : formatRewardsPaymentLabel(requiredPoints)}
              </div>
            </div>

            {/* Bold Crimson Proceed Action */}
            <div className="shrink-0 border-t border-[#EFE6DC] bg-white px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={isUnavailable || isSoldOut || !canAfford}
                onClick={() => {
                  try {
                    if (
                      activeVariants.length > 0 &&
                      !activeVariants.some((v) => v.id === selectedVariantId)
                    ) {
                      setSelectedVariantId(activeVariants[0]?.id ?? null);
                    }
                    closeVariantSheet();
                    setStep('checkout');
                  } catch {
                    closeVariantSheet();
                  }
                }}
                className="btn-shimmer-gold press-tactile min-h-[48px] w-full rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-5 text-[15px] font-bold text-white shadow-md hover:brightness-105 disabled:opacity-55 disabled:pointer-events-none cursor-pointer"
              >
                Proceed
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {reviewLightbox ? (
        <div
          className="fixed inset-0 z-[60] mx-auto flex w-full max-w-[430px] flex-col items-center justify-center bg-black/90 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Review media preview"
        >
          <button
            type="button"
            onClick={() => setReviewLightbox(null)}
            aria-label="Close preview"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          {reviewLightbox.type === 'video' ? (
            <video
              src={reviewLightbox.url}
              controls
              autoPlay
              playsInline
              className="max-h-[80dvh] w-full rounded-2xl bg-black"
            />
          ) : (
            <img
              src={reviewLightbox.url}
              alt="Buyer review attachment"
              referrerPolicy="no-referrer"
              className="max-h-[80dvh] w-auto max-w-full rounded-2xl object-contain"
            />
          )}
        </div>
      ) : null}
    </div>
  );
}
