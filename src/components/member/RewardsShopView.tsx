import { useEffect, useMemo, useState } from 'react';
import { ShoppingBag, Tag } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { StarRatingDisplay } from '../StarRatingDisplay';
import {
  type ProductCategory,
  type ProductWithDetails,
  type ShippingAddress,
  type UserProfile,
} from '../../types/domain';
import { ProductDetailView } from './ProductDetailView';

interface RewardsShopViewProps {
  profile: UserProfile;
  products: ProductWithDetails[];
  addresses: ShippingAddress[];
  availablePoints: number;
  loading: boolean;
  onOverlayChange?: (isOpen: boolean) => void;
  onRedeemed: () => Promise<void>;
  onViewOrders: () => Promise<void>;
}

const CATEGORY_LABELS: Record<ProductCategory, string> = {
  piso_deal: 'Piso Deal',
  freebie: 'Freebie',
  reward: 'Reward',
};

export function RewardsShopView({
  profile,
  products,
  addresses,
  availablePoints,
  loading,
  onOverlayChange,
  onRedeemed,
  onViewOrders,
}: RewardsShopViewProps) {
  const [filter, setFilter] = useState<'all' | ProductCategory>('all');
  const [selectedProduct, setSelectedProduct] = useState<ProductWithDetails | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    onOverlayChange?.(Boolean(selectedProduct));
    return () => {
      onOverlayChange?.(false);
    };
  }, [selectedProduct, onOverlayChange]);

  const filtered = useMemo(
    () => (filter === 'all' ? products : products.filter((p) => p.category === filter)),
    [filter, products],
  );

  const handleBackToRewards = async () => {
    setSelectedProduct(null);
    await onRedeemed();
  };

  const handleViewOrders = async () => {
    setSelectedProduct(null);
    await onViewOrders();
  };

  return (
    <div className="space-y-4">
      <div className="animate-fade-up flex flex-col gap-3 rounded-2xl border border-[#E9D3A1] bg-white p-3.5 card-featured-gold">
        <div className="px-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A97E2F]">
            Available Points
          </p>
          <p className="font-display text-[22px] font-bold text-[#B8142C] tabular-nums leading-tight">
            {availablePoints.toLocaleString()} pts
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Filter rewards by category"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E9DFD5] bg-[#FAF4EB] p-1"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'piso_deal', label: 'Piso Deals' },
              { id: 'freebie', label: 'Freebies' },
              { id: 'reward', label: 'Rewards' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`press-tactile min-h-[34px] flex-1 rounded-lg px-2 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-[#B8142C] text-white'
                  : 'text-[#5E5552] hover:bg-white hover:text-[#1A1615]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-60 animate-pulse rounded-2xl border border-[#E9D3A1]/50 bg-white/80 card-elevated"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E9D3A1] bg-white card-elevated">
          <EmptyState
            icon={<Tag className="h-5 w-5" aria-hidden="true" />}
            title="No rewards available yet"
            description="Products added by verified Admin accounts will appear here with real stock counts and variants."
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {filtered.map((product) => {
            const images = [...(product.product_images ?? [])].sort(
              (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
            );
            const cover = images[0]?.image_url ?? null;
            const coverBroken = !cover || failedImages[cover];
            const variants = (product.product_variants ?? []).filter(
              (v) => v.is_available && !v.is_archived,
            );
            const totalStock =
              variants.length > 0
                ? variants.reduce((sum, v) => sum + v.stock, 0)
                : product.stock;
            const isSoldOut = totalStock <= 0;

            return (
              <article
                key={product.id}
                onClick={() => setSelectedProduct(product)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedProduct(product);
                  }
                }}
                role="button"
                tabIndex={0}
                aria-label={`View details for ${product.name}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[#E9D3A1]/70 bg-white text-left transition-all hover:border-[#C59B42] cursor-pointer card-elevated focus:outline-none focus:ring-2 focus:ring-[#B8142C]/35"
              >
                <div className="relative aspect-square w-full overflow-hidden bg-[#F5F1EE]">
                  {!coverBroken && cover ? (
                    <img
                      src={cover}
                      alt={product.name}
                      referrerPolicy="no-referrer"
                      onError={() => setFailedImages((prev) => ({ ...prev, [cover]: true }))}
                      className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 ${
                        isSoldOut ? 'grayscale-[45%] opacity-75' : ''
                      }`}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                      <ShoppingBag className="h-8 w-8" aria-hidden="true" />
                    </div>
                  )}

                  {product.badge_label?.trim() ? (
                    <span className="absolute left-2 top-2 rounded-full border border-[#F5D487]/60 bg-gradient-to-r from-[#B8142C] to-[#8F0E21] px-2 py-0.5 text-[10px] font-bold text-[#FFF7E6] shadow-sm">
                      {product.badge_label.trim()}
                    </span>
                  ) : null}

                  {isSoldOut ? (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                      <span className="rounded-full border border-white/70 bg-[#1A1615]/90 px-3 py-1 font-display text-[11px] font-extrabold uppercase tracking-wider text-white">
                        Sold Out
                      </span>
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-1 flex-col p-3">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-medium text-[#827874]">
                    <span className="text-[#A97E2F] font-semibold">
                      {CATEGORY_LABELS[product.category]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`tabular-nums ${
                        totalStock > 0 && totalStock <= 5 ? 'font-semibold text-[#B8142C]' : ''
                      }`}
                    >
                      {isSoldOut
                        ? 'Out of stock'
                        : totalStock <= 5
                          ? `Only ${totalStock} left`
                          : `${totalStock} left`}
                    </span>
                  </div>

                  <h3 className="mt-1 font-display text-[13px] font-bold text-[#1A1615] line-clamp-2 leading-snug">
                    {product.name}
                  </h3>

                  {typeof product.star_rating === 'number' && product.star_rating >= 1 ? (
                    <StarRatingDisplay
                      rating={product.star_rating}
                      emoji={product.rating_emoji}
                      size="sm"
                      className="mt-1"
                    />
                  ) : null}

                  <div className="mt-auto pt-2 flex items-end justify-between gap-1.5">
                    <div className="min-w-0">
                      <span className="font-display text-[15px] font-extrabold text-[#B8142C] tabular-nums">
                        {product.points_price.toLocaleString()} pts
                      </span>
                      {product.sold_display?.trim() ? (
                        <p className="text-[10px] text-[#7A6F6B] truncate">
                          {product.sold_display.trim()}
                        </p>
                      ) : null}
                    </div>

                    <span className="shrink-0 rounded-lg bg-[#FDF2F3] px-2 py-1 text-[10px] font-semibold text-[#B8142C] group-hover:bg-[#B8142C] group-hover:text-white transition-colors">
                      {isSoldOut ? 'View' : 'Details'}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full 2-Step Mobile Product Detail -> Checkout -> Order Successful Flow */}
      {selectedProduct ? (
        <ProductDetailView
          product={selectedProduct}
          profile={profile}
          addresses={addresses}
          availablePoints={availablePoints}
          onClose={() => setSelectedProduct(null)}
          onViewOrders={handleViewOrders}
          onBackToRewards={handleBackToRewards}
          onOrderRedeemed={onRedeemed}
        />
      ) : null}
    </div>
  );
}
