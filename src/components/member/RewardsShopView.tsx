import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, MapPin, Search, ShoppingBag, Tag, X } from 'lucide-react';
import { getCategoryFulfillmentMeta } from '../../config/categoryMeta';
import { EmptyState } from '../EmptyState';
import { FadeProductImage } from '../FadeProductImage';
import { StarRatingDisplay } from '../StarRatingDisplay';
import { TicketBadge } from '../TicketBadge';
import {
  isPromoCategory,
  type ProductCategory,
  type ProductWithDetails,
  type ShippingAddress,
  type UserProfile,
} from '../../types/domain';
import { ProductDetailView } from './ProductDetailView';
import { RewardsPromoShowcase } from './RewardsPromoShowcase';

interface RewardsShopViewProps {
  profile: UserProfile;
  products: ProductWithDetails[];
  addresses: ShippingAddress[];
  availablePoints: number;
  loading: boolean;
  onOverlayChange?: (isOpen: boolean) => void;
  onReturnTabChange?: (tab: 'rewards' | null) => void;
  onRedeemed: () => Promise<void>;
  onViewOrders: () => Promise<void>;
}

const SESSION_ORDER_KEY = 'pdd_rewards_shuffle_order_v1';
const SHUFFLE_INTERVAL_MS = 120_000; // 2 minutes
const RETURN_GRACE_MS = 3_000; // Never jump order immediately on Back navigation

interface SessionShuffleState {
  ids: string[];
  shuffledAt: number;
}

function fisherYatesShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildShuffledIds(products: ProductWithDetails[]): string[] {
  const inStockIds = fisherYatesShuffle(products.filter((p) => p.stock > 0).map((p) => p.id));
  const soldOutIds = fisherYatesShuffle(products.filter((p) => p.stock <= 0).map((p) => p.id));
  return [...inStockIds, ...soldOutIds];
}

function loadSessionShuffleState(): SessionShuffleState | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_ORDER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);

    // Migrate legacy string[] format cleanly without reshuffling on read
    if (Array.isArray(parsed)) {
      const ids = parsed.filter((x): x is string => typeof x === 'string');
      return ids.length > 0 ? { ids, shuffledAt: Date.now() } : null;
    }

    if (
      parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as SessionShuffleState).ids)
    ) {
      const ids = (parsed as SessionShuffleState).ids.filter(
        (x): x is string => typeof x === 'string',
      );
      const shuffledAt =
        typeof (parsed as SessionShuffleState).shuffledAt === 'number' &&
        Number.isFinite((parsed as SessionShuffleState).shuffledAt)
          ? (parsed as SessionShuffleState).shuffledAt
          : Date.now();
      return ids.length > 0 ? { ids, shuffledAt } : null;
    }

    return null;
  } catch {
    return null;
  }
}

function saveSessionShuffleState(state: SessionShuffleState): void {
  try {
    window.sessionStorage.setItem(SESSION_ORDER_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export function RewardsShopView({
  profile,
  products,
  addresses,
  availablePoints,
  loading,
  onOverlayChange,
  onReturnTabChange,
  onRedeemed,
  onViewOrders,
}: RewardsShopViewProps) {
  const [filter, setFilter] = useState<'all' | ProductCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<ProductWithDetails | null>(null);
  const [shuffleState, setShuffleState] = useState<SessionShuffleState>(() => {
    return loadSessionShuffleState() ?? { ids: [], shuffledAt: 0 };
  });

  const savedScrollYRef = useRef<number>(0);
  const productsRef = useRef<ProductWithDetails[]>(products);
  const isViewingItemRef = useRef<boolean>(false);
  const lastReturnedAtRef = useRef<number>(0);
  const wasViewingItemRef = useRef<boolean>(false);

  productsRef.current = products;
  const isViewingItem = Boolean(selectedProduct);
  isViewingItemRef.current = isViewingItem;

  // Sync sessionStorage product order when products load or change without reshuffling existing items
  useEffect(() => {
    if (products.length === 0) return;

    setShuffleState((prev) => {
      const productIdSet = new Set(products.map((p) => p.id));
      const base = prev.ids.length > 0 ? prev : loadSessionShuffleState();

      if (base && base.ids.length > 0) {
        const preserved = base.ids.filter((id) => productIdSet.has(id));
        const preservedSet = new Set(preserved);
        const newcomers = fisherYatesShuffle(
          products.filter((p) => !preservedSet.has(p.id)).map((p) => p.id),
        );
        const merged = [...preserved, ...newcomers];
        const next: SessionShuffleState = {
          ids: merged,
          shuffledAt: base.shuffledAt || Date.now(),
        };
        if (
          newcomers.length > 0 ||
          preserved.length !== base.ids.length ||
          prev.ids.length === 0
        ) {
          saveSessionShuffleState(next);
          return next;
        }
        return prev;
      }

      const fresh: SessionShuffleState = {
        ids: buildShuffledIds(products),
        shuffledAt: Date.now(),
      };
      saveSessionShuffleState(fresh);
      return fresh;
    });
  }, [products]);

  // Track when the user returns from Product Detail / variant sheet / Checkout
  useEffect(() => {
    if (wasViewingItemRef.current && !isViewingItem) {
      lastReturnedAtRef.current = Date.now();
    }
    wasViewingItemRef.current = isViewingItem;
  }, [isViewingItem]);

  // Auto-shuffle every 2 minutes while on the Rewards Shop grid; pause whenever viewing an item
  useEffect(() => {
    if (isViewingItem || products.length === 0 || shuffleState.ids.length === 0) {
      return;
    }

    const now = Date.now();
    const elapsedSinceShuffle = now - shuffleState.shuffledAt;
    const elapsedSinceReturn = now - lastReturnedAtRef.current;

    const remainingUntilDue = Math.max(0, SHUFFLE_INTERVAL_MS - elapsedSinceShuffle);
    const remainingGrace =
      lastReturnedAtRef.current > 0 ? Math.max(0, RETURN_GRACE_MS - elapsedSinceReturn) : 0;
    const waitMs = Math.max(remainingUntilDue, remainingGrace);

    const timer = window.setTimeout(() => {
      if (isViewingItemRef.current) return;
      const latestProducts = productsRef.current;
      if (latestProducts.length === 0) return;

      const fresh: SessionShuffleState = {
        ids: buildShuffledIds(latestProducts),
        shuffledAt: Date.now(),
      };
      saveSessionShuffleState(fresh);
      setShuffleState(fresh);
    }, waitMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isViewingItem, products.length, shuffleState.ids.length, shuffleState.shuffledAt]);

  useEffect(() => {
    onOverlayChange?.(isViewingItem);
    onReturnTabChange?.(isViewingItem ? 'rewards' : null);
    return () => {
      onOverlayChange?.(false);
    };
  }, [isViewingItem, onOverlayChange, onReturnTabChange]);

  const orderedProducts = useMemo(() => {
    const rankMap = new Map<string, number>();
    shuffleState.ids.forEach((id, idx) => rankMap.set(id, idx));

    const sorted = [...products].sort((a, b) => {
      const ra = rankMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const rb = rankMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });

    // Keep sold-out items neatly after in-stock items while preserving session order within each group
    const inStock = sorted.filter((p) => p.stock > 0);
    const soldOut = sorted.filter((p) => p.stock <= 0);
    return [...inStock, ...soldOut];
  }, [products, shuffleState.ids]);

  const filtered = useMemo(() => {
    const byCategory =
      filter === 'all'
        ? orderedProducts
        : filter === 'piso_deal'
          ? orderedProducts.filter((p) => isPromoCategory(p.category))
          : orderedProducts.filter((p) => p.category === filter);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byCategory;
    return byCategory.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q) ||
        (p.badge_label ?? '').toLowerCase().includes(q),
    );
  }, [filter, orderedProducts, searchQuery]);

  const openProductDetail = (product: ProductWithDetails) => {
    savedScrollYRef.current = window.scrollY;
    onReturnTabChange?.('rewards');
    setSelectedProduct(product);
  };

  const restoreScrollPosition = () => {
    const y = savedScrollYRef.current;
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: y, behavior: 'auto' });
    });
  };

  const handleCloseDetail = () => {
    setSelectedProduct(null);
    onReturnTabChange?.(null);
    restoreScrollPosition();
  };

  const handleBackToRewards = async () => {
    setSelectedProduct(null);
    onReturnTabChange?.(null);
    restoreScrollPosition();
    await onRedeemed();
  };

  const handleViewOrders = async () => {
    setSelectedProduct(null);
    onReturnTabChange?.(null);
    await onViewOrders();
  };

  return (
    <div className="space-y-4">
      <div className="animate-fade-up flex flex-col gap-3 rounded-2xl border border-[#E9D3A1] bg-white p-3.5 card-featured-gold">
        <div className="flex flex-wrap items-end justify-between gap-2 px-1">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A97E2F]">
              Available Points
            </p>
            <p className="font-display text-[22px] font-bold text-[#B8142C] tabular-nums leading-tight">
              {availablePoints.toLocaleString()} pts
            </p>
          </div>
          <TicketBadge variant="pill" count={Number(profile?.ticket_balance ?? 0)} />
        </div>

        {/* Search input (preserved when returning from Product Detail) */}
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9A908C]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Promo, Rewards, or Freebies…"
            aria-label="Search rewards"
            className="h-10 w-full rounded-xl border border-[#E5DDD5] bg-[#FFFDF9] pl-9 pr-9 text-[13px] text-[#1A1615] placeholder:text-[#9A908C] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[#7A6F6B] hover:bg-[#F2ECE6] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div
          role="tablist"
          aria-label="Filter rewards by category"
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-xl border border-[#E9D3A1]/85 bg-[#FAF4EB] p-1 shadow-[inset_0_1px_2px_rgba(122,9,24,0.04)]"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'piso_deal', label: 'Promo' },
              { id: 'reward', label: 'Rewards' },
              { id: 'freebie', label: 'Freebies' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`press-tactile min-h-[36px] shrink-0 rounded-lg px-3.5 text-[12px] font-bold transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-gradient-to-b from-[#C71A34] to-[#990F23] text-white shadow-sm'
                  : 'text-[#5E5552] hover:bg-white hover:text-[#1A1615]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2-Column Lazada-Style Promo Showcase */}
      <RewardsPromoShowcase />

      {loading ? (
        <div className="grid grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="overflow-hidden rounded-2xl border border-[#E9D3A1]/50 bg-white card-elevated"
            >
              <div className="skeleton-ivory aspect-square w-full" />
              <div className="space-y-2 p-2.5">
                <div className="skeleton-ivory h-3 w-3/4 rounded-full" />
                <div className="skeleton-ivory h-3 w-1/2 rounded-full" />
                <div className="skeleton-ivory h-4 w-2/5 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E9D3A1] bg-white card-elevated">
          <EmptyState
            icon={<Tag className="h-5 w-5" aria-hidden="true" />}
            title={searchQuery.trim() ? 'No matching items found' : 'No rewards available yet'}
            description={
              searchQuery.trim()
                ? 'Try a different keyword or switch back to the All category.'
                : 'Products added by the verified Seller will appear here with real stock counts and variants.'
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {filtered.map((product) => {
            const images = [...(product.product_images ?? [])].sort(
              (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
            );
            const cover = images[0]?.image_url ?? null;
            const totalStock = product.stock;
            const isSoldOut = totalStock <= 0;
            const meta = getCategoryFulfillmentMeta(product.category);

            return (
              <article
                key={product.id}
                onClick={() => openProductDetail(product)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openProductDetail(product);
                  }
                }}
                role="button"
                tabIndex={0}
                aria-label={`View details for ${product.name}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[#E9D3A1]/80 bg-white text-left transition-all duration-150 hover:border-[#C59B42] active:scale-[0.98] cursor-pointer card-elevated focus:outline-none focus:ring-2 focus:ring-[#B8142C]/35"
              >
                <div className="relative aspect-square w-full overflow-hidden bg-[#F6EFE4]">
                  <FadeProductImage
                    src={cover}
                    alt={product.name}
                    dimmed={isSoldOut}
                    className={`transition-transform duration-300 group-hover:scale-105 ${
                      isSoldOut ? 'grayscale-[45%]' : ''
                    }`}
                    fallback={<ShoppingBag className="h-8 w-8" aria-hidden="true" />}
                  />

                  {product.badge_label?.trim() ? (
                    <span className="absolute left-2 top-2 rounded-full border border-[#F5D487]/60 bg-gradient-to-r from-[#B8142C] to-[#8F0E21] px-2 py-0.5 text-[10px] font-bold text-[#FFF7E6] shadow-sm">
                      {product.badge_label.trim()}
                    </span>
                  ) : null}

                  <span className="absolute bottom-2 left-2 rounded-full border border-[#A8DDC6]/80 bg-[#0F7B55]/95 px-2 py-0.5 text-[9px] font-bold text-white shadow-xs">
                    Free Delivery
                  </span>

                  {isSoldOut ? (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                      <span className="rounded-full border border-white/70 bg-[#1A1615]/90 px-3 py-1 font-display text-[11px] font-extrabold uppercase tracking-wider text-white">
                        Sold Out
                      </span>
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-1 flex-col p-2.5">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-medium text-[#827874]">
                    <span className="text-[#A97E2F] font-semibold">{meta.label}</span>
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

                  {/* Origin & Estimated Delivery */}
                  <div className="mt-1.5 space-y-0.5 text-[10px] text-[#6D6360]">
                    <p className="inline-flex items-center gap-1 leading-tight">
                      <MapPin className="h-2.5 w-2.5 shrink-0 text-[#B8142C]" aria-hidden="true" />
                      <span className="truncate">{meta.origin}</span>
                    </p>
                    <p className="inline-flex items-center gap-1 leading-tight">
                      <Clock className="h-2.5 w-2.5 shrink-0 text-[#A97E2F]" aria-hidden="true" />
                      <span className="truncate">{meta.estimatedDelivery}</span>
                    </p>
                  </div>

                  <div className="mt-auto pt-2 flex items-end justify-between gap-1.5">
                    <div className="min-w-0">
                      <span className="font-display text-[15px] font-extrabold text-[#B8142C] tabular-nums">
                        {meta.formatPrice(product.points_price)}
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
          onClose={handleCloseDetail}
          onViewOrders={handleViewOrders}
          onBackToRewards={handleBackToRewards}
          onOrderRedeemed={onRedeemed}
        />
      ) : null}
    </div>
  );
}
