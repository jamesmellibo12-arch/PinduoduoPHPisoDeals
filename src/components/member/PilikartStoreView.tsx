import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Star,
  Store,
  Trash2,
  Wallet,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { playChatReceiveSound, playRedeemSound } from '../../lib/soundEffects';
import { fetchApprovedProductReviews } from '../../services/memberService';
import { placePilikartOrder, uploadGcashProofPhoto } from '../../services/pilikartService';
import { sanitizeExternalUrl } from '../../utils/urlSafety';
import {
  PILIKART_CART_STORAGE_KEY,
  PILIKART_GCASH_ACCOUNT_LABEL,
  PILIKART_GCASH_NUMBER,
  PILIKART_LOCATIONS,
  PILIKART_PAYMENT_METHODS,
  type PilikartCartItem,
  type PilikartLocation,
  type PilikartOrder,
  type PilikartPaymentMethod,
  type PilikartProduct,
  type ProductReview,
  type UserProfile,
} from '../../types/domain';
import { CopyButton } from '../CopyButton';
import { EmptyState } from '../EmptyState';
import { FadeProductImage } from '../FadeProductImage';
import { PilikartExpressBadge } from '../PilikartExpressBadge';
import { StatusNotice } from '../StatusNotice';
import { OrderPlacedCelebrationModal } from './OrderPlacedCelebrationModal';
import { PilikartPromoShowcase } from './RewardsPromoShowcase';

interface PilikartStoreViewProps {
  profile: UserProfile;
  products: PilikartProduct[];
  loading: boolean;
  error?: string | null;
  location: PilikartLocation;
  initialStep?: 'grid' | 'cart';
  cartSyncNonce?: number;
  onChangeLocation: () => void;
  onRefreshProducts?: () => Promise<void> | void;
  onOrderPlaced?: () => Promise<void> | void;
  onViewOrders?: () => Promise<void> | void;
  onClose: () => void;
}

function formatPeso(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return `₱${safe.toLocaleString('en-PH', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function makeCartKey(productId: string, color: string | null, size: string | null): string {
  return `${productId}__${(color ?? '').trim()}__${(size ?? '').trim()}`;
}

function loadPilikartCart(): PilikartCartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PILIKART_CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry) => entry && typeof entry === 'object' && typeof entry.product_id === 'string')
      .map((entry) => {
        const productId = String(entry.product_id);
        const color = typeof entry.color === 'string' && entry.color.trim() ? entry.color.trim() : null;
        const size = typeof entry.size === 'string' && entry.size.trim() ? entry.size.trim() : null;
        const stock = Number.isFinite(Number(entry.stock)) ? Math.max(0, Math.floor(Number(entry.stock))) : 0;
        const rawQty = Number.isFinite(Number(entry.quantity)) ? Math.max(1, Math.floor(Number(entry.quantity))) : 1;
        return {
          key: typeof entry.key === 'string' && entry.key ? entry.key : makeCartKey(productId, color, size),
          product_id: productId,
          name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : 'Pilikart Item',
          price_php: Number.isFinite(Number(entry.price_php)) ? Math.max(0, Number(entry.price_php)) : 0,
          stock,
          quantity: stock > 0 ? Math.min(rawQty, stock) : rawQty,
          color,
          size,
          image_url: typeof entry.image_url === 'string' && entry.image_url.trim() ? entry.image_url.trim() : null,
          selected: entry.selected !== false,
        };
      });
  } catch {
    return [];
  }
}

function savePilikartCart(items: PilikartCartItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PILIKART_CART_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

const PILIKART_SESSION_ORDER_KEY = 'pdd_pilikart_grid_order';
const PILIKART_SHUFFLE_INTERVAL_MS = 120_000; // 2 minutes
const PILIKART_RETURN_GRACE_MS = 3_000; // Preserve exact grid order immediately on Back

interface PilikartSessionShuffleState {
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

function buildShuffledPilikartIds(products: PilikartProduct[]): string[] {
  const inStockIds = fisherYatesShuffle(products.filter((p) => p.stock > 0).map((p) => p.id));
  const soldOutIds = fisherYatesShuffle(products.filter((p) => p.stock <= 0).map((p) => p.id));
  return [...inStockIds, ...soldOutIds];
}

function loadPilikartShuffleState(): PilikartSessionShuffleState | null {
  try {
    const raw = window.sessionStorage.getItem(PILIKART_SESSION_ORDER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);

    if (
      parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as PilikartSessionShuffleState).ids)
    ) {
      const ids = (parsed as PilikartSessionShuffleState).ids.filter(
        (x): x is string => typeof x === 'string',
      );
      const shuffledAt =
        typeof (parsed as PilikartSessionShuffleState).shuffledAt === 'number' &&
        Number.isFinite((parsed as PilikartSessionShuffleState).shuffledAt)
          ? (parsed as PilikartSessionShuffleState).shuffledAt
          : Date.now();
      return ids.length > 0 ? { ids, shuffledAt } : null;
    }

    return null;
  } catch {
    return null;
  }
}

function savePilikartShuffleState(state: PilikartSessionShuffleState): void {
  try {
    window.sessionStorage.setItem(PILIKART_SESSION_ORDER_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export function PilikartStoreView({
  profile,
  products,
  loading,
  error,
  location,
  initialStep = 'grid',
  cartSyncNonce = 0,
  onChangeLocation,
  onRefreshProducts,
  onOrderPlaced,
  onViewOrders,
  onClose,
}: PilikartStoreViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<PilikartProduct | null>(null);
  const [step, setStep] = useState<'grid' | 'detail' | 'cart' | 'checkout' | 'receipt'>(initialStep);
  const [checkoutSource, setCheckoutSource] = useState<'detail' | 'cart'>('detail');
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [cart, setCart] = useState<PilikartCartItem[]>(() => loadPilikartCart());
  const [cartToast, setCartToast] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PilikartPaymentMethod>('Cash on Delivery');
  const [firstName, setFirstName] = useState(() => (profile.first_name ?? '').trim());
  const [lastName, setLastName] = useState(() => (profile.last_name ?? '').trim());
  const [phoneNumber, setPhoneNumber] = useState(() => profile.phone_number ?? '');
  const [barangay, setBarangay] = useState<PilikartLocation>(location);
  const [landmark, setLandmark] = useState('');
  const [gcashProofUrl, setGcashProofUrl] = useState<string | null>(null);
  const [gcashProofSummary, setGcashProofSummary] = useState<string | null>(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<PilikartOrder | null>(null);
  const [celebrationOpen, setCelebrationOpen] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [receiptPreviewOpen, setReceiptPreviewOpen] = useState(false);
  const [receiptZoomed, setReceiptZoomed] = useState(false);
  const [productReviews, setProductReviews] = useState<ProductReview[]>([]);
  const [reviewLightbox, setReviewLightbox] = useState<{
    url: string;
    type: 'photo' | 'video';
  } | null>(null);
  const [optionSheetOpen, setOptionSheetOpen] = useState(false);
  const [refreshingStore, setRefreshingStore] = useState(false);
  const savedGridScrollYRef = useRef(0);
  const gridMainRef = useRef<HTMLElement | null>(null);
  const [shuffleState, setShuffleState] = useState<PilikartSessionShuffleState>(() => {
    try {
      const navEntries =
        typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function'
          ? (performance.getEntriesByType('navigation') as PerformanceNavigationTiming[])
          : [];
      const isPageReload = navEntries[0]?.type === 'reload';
      if (isPageReload && products.length > 0) {
        const fresh = {
          ids: buildShuffledPilikartIds(products),
          shuffledAt: Date.now(),
        };
        savePilikartShuffleState(fresh);
        return fresh;
      }
      if (isPageReload) {
        window.sessionStorage.removeItem(PILIKART_SESSION_ORDER_KEY);
        return { ids: [], shuffledAt: 0 };
      }
    } catch {
      // Fallback to stored shuffle state
    }
    return loadPilikartShuffleState() ?? { ids: [], shuffledAt: 0 };
  });
  const touchStartX = useRef<number | null>(null);
  const submittingRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const productsRef = useRef<PilikartProduct[]>(products);
  const isAwayFromGridRef = useRef<boolean>(false);
  const wasAwayFromGridRef = useRef<boolean>(false);
  const lastReturnedAtRef = useRef<number>(0);

  productsRef.current = products;
  const isAwayFromGrid = step !== 'grid' || receiptPreviewOpen || optionSheetOpen || Boolean(reviewLightbox);
  isAwayFromGridRef.current = isAwayFromGrid;

  const liveProductMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  const getEffectiveStock = useCallback(
    (item: PilikartCartItem) => {
      const live = liveProductMap.get(item.product_id);
      return live ? Math.max(0, live.stock) : Math.max(0, item.stock);
    },
    [liveProductMap],
  );

  // Sync cart from localStorage when opened via Reorder
  useEffect(() => {
    if (cartSyncNonce <= 0) return;
    setCart(loadPilikartCart());
    if (initialStep === 'cart') {
      setCheckoutError(null);
      setStep('cart');
    }
  }, [cartSyncNonce, initialStep]);

  // Persist cart changes to localStorage
  useEffect(() => {
    savePilikartCart(cart);
  }, [cart]);

  // Keep cart item prices/stocks/images fresh whenever live products reload
  useEffect(() => {
    if (products.length === 0) return;
    const productMap = new Map(products.map((p) => [p.id, p]));
    setCart((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        const live = productMap.get(item.product_id);
        if (!live) return item;
        const nextQty = live.stock > 0 ? Math.min(item.quantity, live.stock) : item.quantity;
        const nextImg = live.photo_urls[0] ?? item.image_url;
        const nextSelected = live.stock <= 0 ? false : item.selected;
        if (
          live.price_php !== item.price_php ||
          live.stock !== item.stock ||
          live.name !== item.name ||
          nextQty !== item.quantity ||
          nextImg !== item.image_url ||
          nextSelected !== item.selected
        ) {
          changed = true;
          return {
            ...item,
            name: live.name,
            price_php: live.price_php,
            stock: live.stock,
            quantity: nextQty,
            image_url: nextImg,
            selected: nextSelected,
          };
        }
        return item;
      });
      return changed ? next : prev;
    });
    setSelectedProduct((prev) => {
      if (!prev) return prev;
      const live = productMap.get(prev.id);
      if (!live) return prev;
      if (
        live.stock !== prev.stock ||
        live.price_php !== prev.price_php ||
        live.name !== prev.name ||
        live.sold_count !== prev.sold_count
      ) {
        return live;
      }
      return prev;
    });
  }, [products]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showCartToast = useCallback((message: string) => {
    setCartToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setCartToast(null);
      toastTimerRef.current = null;
    }, 2000);
  }, []);

  const cartBadgeCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  );
  const selectableCartItems = useMemo(
    () => cart.filter((item) => getEffectiveStock(item) > 0),
    [cart, getEffectiveStock],
  );
  const checkedCartItems = useMemo(
    () =>
      cart
        .filter((item) => item.selected && getEffectiveStock(item) > 0)
        .map((item) => {
          const liveStock = getEffectiveStock(item);
          return {
            ...item,
            stock: liveStock,
            quantity: Math.max(1, Math.min(item.quantity, liveStock)),
          };
        }),
    [cart, getEffectiveStock],
  );
  const checkedTotalQty = useMemo(
    () => checkedCartItems.reduce((sum, item) => sum + item.quantity, 0),
    [checkedCartItems],
  );
  const checkedTotalPhp = useMemo(
    () => checkedCartItems.reduce((sum, item) => sum + item.price_php * item.quantity, 0),
    [checkedCartItems],
  );
  const allChecked =
    selectableCartItems.length > 0 && selectableCartItems.every((item) => item.selected);

  const checkoutItems = useMemo<PilikartCartItem[]>(() => {
    if (checkoutSource === 'cart') {
      return checkedCartItems;
    }
    if (!selectedProduct) return [];
    return [
      {
        key: makeCartKey(selectedProduct.id, selectedColor, selectedSize),
        product_id: selectedProduct.id,
        name: selectedProduct.name,
        price_php: selectedProduct.price_php,
        stock: selectedProduct.stock,
        quantity,
        color: selectedColor,
        size: selectedSize,
        image_url: selectedProduct.photo_urls[0] ?? null,
        selected: true,
      },
    ];
  }, [checkoutSource, checkedCartItems, selectedProduct, selectedColor, selectedSize, quantity]);

  const handleCloseStore = useCallback(() => {
    setOptionSheetOpen(false);
    setReviewLightbox(null);
    setSelectedProduct(null);
    setStep('grid');
    onClose();
  }, [onClose]);

  const restoreGridScroll = useCallback(() => {
    const y = savedGridScrollYRef.current;
    window.requestAnimationFrame(() => {
      if (gridMainRef.current) {
        gridMainRef.current.scrollTop = y;
      }
    });
  }, []);

  const handleBackToGrid = useCallback(() => {
    setOptionSheetOpen(false);
    setReviewLightbox(null);
    setSelectedProduct(null);
    setCheckoutError(null);
    setGcashProofUrl(null);
    setGcashProofSummary(null);
    setStep('grid');
    restoreGridScroll();
  }, [restoreGridScroll]);

  const handleBackFromCart = useCallback(() => {
    setCheckoutError(null);
    setStep('grid');
    restoreGridScroll();
  }, [restoreGridScroll]);

  const handleBackFromCheckout = useCallback(() => {
    setCheckoutError(null);
    setGcashProofUrl(null);
    setGcashProofSummary(null);
    setStep(checkoutSource === 'cart' ? 'cart' : 'detail');
  }, [checkoutSource]);

  const openCart = useCallback(() => {
    setOptionSheetOpen(false);
    setCheckoutError(null);
    setStep('cart');
  }, []);

  const handleCloseReceiptPreview = useCallback(() => {
    setReceiptPreviewOpen(false);
    setReceiptZoomed(false);
  }, []);

  const handleRefreshAndShuffle = useCallback(async () => {
    if (refreshingStore) return;
    setRefreshingStore(true);
    try {
      if (onRefreshProducts) {
        await onRefreshProducts();
      }
      const latestProducts = productsRef.current;
      if (latestProducts.length > 0) {
        const fresh: PilikartSessionShuffleState = {
          ids: buildShuffledPilikartIds(latestProducts),
          shuffledAt: Date.now(),
        };
        savePilikartShuffleState(fresh);
        setShuffleState(fresh);
      }
      showCartToast('Refreshed & shuffled items!');
    } finally {
      window.setTimeout(() => setRefreshingStore(false), 350);
    }
  }, [onRefreshProducts, refreshingStore, showCartToast]);

  useEffect(() => {
    if (step !== 'detail') {
      setOptionSheetOpen(false);
    }
  }, [step]);

  useBackNavigation(true, handleCloseStore, 10);
  useBackNavigation(
    step === 'detail' && !optionSheetOpen && !reviewLightbox,
    handleBackToGrid,
    15,
  );
  useBackNavigation(
    step === 'detail' && optionSheetOpen && !reviewLightbox,
    () => setOptionSheetOpen(false),
    25,
  );
  useBackNavigation(step === 'cart', handleBackFromCart, 15);
  useBackNavigation(step === 'checkout' && !receiptPreviewOpen, handleBackFromCheckout, 20);
  useBackNavigation(step === 'receipt', handleBackToGrid, 15);
  useBackNavigation(receiptPreviewOpen, handleCloseReceiptPreview, 30);
  useBackNavigation(Boolean(reviewLightbox), () => setReviewLightbox(null), 30);

  // Fetch approved verified-buyer reviews for the selected Pilikart product
  useEffect(() => {
    if (step !== 'detail' || !selectedProduct) {
      setProductReviews([]);
      return;
    }
    let active = true;
    void fetchApprovedProductReviews(selectedProduct.id).then((res) => {
      if (active && res.status === 'success') {
        setProductReviews(res.data ?? []);
      }
    });
    return () => {
      active = false;
    };
  }, [selectedProduct?.id, step]);

  // Sync sessionStorage product order when products load without reshuffling existing items
  useEffect(() => {
    if (products.length === 0) return;

    setShuffleState((prev) => {
      const productIdSet = new Set(products.map((p) => p.id));
      const base = prev.ids.length > 0 ? prev : loadPilikartShuffleState();

      if (base && base.ids.length > 0) {
        const preserved = base.ids.filter((id) => productIdSet.has(id));
        const preservedSet = new Set(preserved);
        const newcomers = fisherYatesShuffle(
          products.filter((p) => !preservedSet.has(p.id)).map((p) => p.id),
        );
        const merged = [...preserved, ...newcomers];
        const next: PilikartSessionShuffleState = {
          ids: merged,
          shuffledAt: base.shuffledAt || Date.now(),
        };
        if (
          newcomers.length > 0 ||
          preserved.length !== base.ids.length ||
          prev.ids.length === 0
        ) {
          savePilikartShuffleState(next);
          return next;
        }
        return prev;
      }

      const fresh: PilikartSessionShuffleState = {
        ids: buildShuffledPilikartIds(products),
        shuffledAt: Date.now(),
      };
      savePilikartShuffleState(fresh);
      return fresh;
    });
  }, [products]);

  // Track when the user returns from Product Detail, My Cart, Checkout, or Receipt
  useEffect(() => {
    if (wasAwayFromGridRef.current && !isAwayFromGrid) {
      lastReturnedAtRef.current = Date.now();
    }
    wasAwayFromGridRef.current = isAwayFromGrid;
  }, [isAwayFromGrid]);

  // Auto-shuffle every 2 minutes while on the Pilikart grid; pause during Detail, Cart, or Checkout
  useEffect(() => {
    if (isAwayFromGrid || products.length === 0 || shuffleState.ids.length === 0) {
      return;
    }

    const now = Date.now();
    const elapsedSinceShuffle = now - shuffleState.shuffledAt;
    const elapsedSinceReturn = now - lastReturnedAtRef.current;

    const remainingUntilDue = Math.max(0, PILIKART_SHUFFLE_INTERVAL_MS - elapsedSinceShuffle);
    const remainingGrace =
      lastReturnedAtRef.current > 0 ? Math.max(0, PILIKART_RETURN_GRACE_MS - elapsedSinceReturn) : 0;
    const waitMs = Math.max(remainingUntilDue, remainingGrace);

    const timer = window.setTimeout(() => {
      if (isAwayFromGridRef.current) return;
      const latestProducts = productsRef.current;
      if (latestProducts.length === 0) return;

      const fresh: PilikartSessionShuffleState = {
        ids: buildShuffledPilikartIds(latestProducts),
        shuffledAt: Date.now(),
      };
      savePilikartShuffleState(fresh);
      setShuffleState(fresh);
    }, waitMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isAwayFromGrid, products.length, shuffleState.ids.length, shuffleState.shuffledAt]);

  const orderedProducts = useMemo(() => {
    const rankMap = new Map<string, number>();
    shuffleState.ids.forEach((id, idx) => rankMap.set(id, idx));

    const sorted = [...products].sort((a, b) => {
      const ra = rankMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const rb = rankMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });

    // Keep out-of-stock (stock <= 0) items after in-stock items while preserving session order
    const inStock = sorted.filter((p) => p.stock > 0);
    const soldOut = sorted.filter((p) => p.stock <= 0);
    return [...inStock, ...soldOut];
  }, [products, shuffleState.ids]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orderedProducts;
    return orderedProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.colors.some((c) => c.toLowerCase().includes(q)) ||
        p.sizes.some((s) => s.toLowerCase().includes(q)),
    );
  }, [orderedProducts, searchQuery]);

  const openProduct = (product: PilikartProduct) => {
    const live = liveProductMap.get(product.id) ?? product;
    savedGridScrollYRef.current = gridMainRef.current?.scrollTop ?? 0;
    setSelectedProduct(live);
    setActivePhotoIdx(0);
    setSelectedColor(live.colors[0] ?? null);
    setSelectedSize(live.sizes[0] ?? null);
    setQuantity(1);
    setOptionSheetOpen(false);
    setBarangay(location);
    setGcashProofUrl(null);
    setGcashProofSummary(null);
    setCheckoutError(null);
    setStep('detail');
  };

  const handleAddToCart = () => {
    if (!selectedProduct || selectedProduct.stock <= 0) return;
    const key = makeCartKey(selectedProduct.id, selectedColor, selectedSize);
    const existing = cart.find((item) => item.key === key);
    if (existing && existing.quantity >= selectedProduct.stock) {
      showCartToast(`Max stock: ${selectedProduct.stock} reached!`);
      return;
    }
    const addedCount = existing
      ? Math.min(selectedProduct.stock - existing.quantity, quantity)
      : Math.min(quantity, selectedProduct.stock);

    setCart((prev) => {
      const idx = prev.findIndex((item) => item.key === key);
      if (idx !== -1) {
        const curr = prev[idx];
        const nextQty = Math.min(selectedProduct.stock, curr.quantity + quantity);
        const updated = [...prev];
        updated[idx] = {
          ...curr,
          name: selectedProduct.name,
          price_php: selectedProduct.price_php,
          stock: selectedProduct.stock,
          quantity: nextQty,
          image_url: selectedProduct.photo_urls[0] ?? curr.image_url,
          selected: true,
        };
        return updated;
      }
      return [
        {
          key,
          product_id: selectedProduct.id,
          name: selectedProduct.name,
          price_php: selectedProduct.price_php,
          stock: selectedProduct.stock,
          quantity: Math.min(quantity, selectedProduct.stock),
          color: selectedColor,
          size: selectedSize,
          image_url: selectedProduct.photo_urls[0] ?? null,
          selected: true,
        },
        ...prev,
      ];
    });
    playChatReceiveSound();
    showCartToast(
      addedCount < quantity
        ? `Added ${addedCount} (Max stock: ${selectedProduct.stock})`
        : `Added ${addedCount} to Cart!`,
    );
  };

  const toggleCartItemSelected = (key: string) => {
    setCart((prev) =>
      prev.map((item) =>
        item.key === key && getEffectiveStock(item) > 0
          ? { ...item, selected: !item.selected }
          : item,
      ),
    );
  };

  const toggleSelectAllCart = () => {
    const nextSelected = !allChecked;
    setCart((prev) =>
      prev.map((item) =>
        getEffectiveStock(item) > 0 ? { ...item, selected: nextSelected } : { ...item, selected: false },
      ),
    );
  };

  const updateCartItemQuantity = (key: string, delta: number) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        const maxStock = getEffectiveStock(item);
        if (maxStock <= 0) return { ...item, stock: 0, selected: false };
        const nextQty = Math.max(1, Math.min(maxStock, item.quantity + delta));
        return { ...item, stock: maxStock, quantity: nextQty };
      }),
    );
  };

  const removeCartItem = (key: string) => {
    setCart((prev) => prev.filter((item) => item.key !== key));
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const photos = selectedProduct?.photo_urls ?? [];
    if (touchStartX.current === null || photos.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 40) return;
    setActivePhotoIdx((i) =>
      delta < 0 ? (i + 1) % photos.length : (i - 1 + photos.length) % photos.length,
    );
  };

  const submitOrderInternal = async (proofUrlOverride?: string | null) => {
    if (checkoutItems.length === 0 || submittingRef.current) return;
    setCheckoutError(null);

    if (checkoutItems.some((item) => item.stock <= 0)) {
      setCheckoutError('One or more selected items are currently out of stock.');
      return;
    }
    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const cleanPhone = phoneNumber.trim();
    const cleanLandmark = landmark.trim();
    const activeProofUrl =
      proofUrlOverride !== undefined ? proofUrlOverride : gcashProofUrl;

    if (!cleanFirst || !cleanLast) {
      setCheckoutError('Please enter your First Name and Last Name.');
      return;
    }
    if (!cleanPhone) {
      setCheckoutError('Please enter your Phone Number.');
      return;
    }
    if (!cleanLandmark) {
      setCheckoutError('Please enter your Landmark (e.g., purok, chapel, or store nearby).');
      return;
    }
    if (paymentMethod === 'GCash' && !activeProofUrl) {
      setCheckoutError('Please upload your GCash receipt proof photo first.');
      return;
    }

    const totalQty = checkoutItems.reduce((sum, item) => sum + item.quantity, 0);
    const orderedKeys = new Set(checkoutItems.map((item) => item.key));

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await placePilikartOrder({
        userId: profile.id,
        product: checkoutSource === 'detail' ? selectedProduct : null,
        cartItems: checkoutItems,
        quantity: totalQty,
        color: checkoutItems.length === 1 ? checkoutItems[0].color : null,
        size: checkoutItems.length === 1 ? checkoutItems[0].size : null,
        location: barangay,
        recipientName: `${cleanFirst} ${cleanLast}`.trim(),
        phoneNumber: cleanPhone,
        streetAddress: cleanLandmark,
        paymentMethod,
        gcashProofUrl: paymentMethod === 'GCash' ? activeProofUrl : null,
      });

      if (res.status !== 'success' || !res.data) {
        setCheckoutError(res.message ?? 'Could not place your Pilikart Store order.');
        return;
      }

      playRedeemSound();
      if (checkoutSource === 'cart') {
        setCart((prev) => prev.filter((item) => !orderedKeys.has(item.key)));
      }
      setCompletedOrder(res.data);
      setCelebrationOpen(true);
      setReceiptPreviewOpen(false);
      setReceiptZoomed(false);
      setGcashProofUrl(null);
      setGcashProofSummary(null);
      setLandmark('');
      setStep('receipt');
      // Immediately re-fetch pilikart_products so live stock drops right away in UI state
      await Promise.allSettled([
        Promise.resolve(onRefreshProducts?.()),
        Promise.resolve(onOrderPlaced?.()),
      ]);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Could not place order.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmitOrder = async () => {
    if (submittingRef.current) return;
    await submitOrderInternal();
  };

  const handleGcashProofSelected = async (file: File | undefined) => {
    if (!file || uploadingProof || submittingRef.current) return;
    setCheckoutError(null);
    setGcashProofSummary(null);
    setUploadingProof(true);
    try {
      const uploadRes = await uploadGcashProofPhoto(profile.id, file);
      if (uploadRes.status !== 'success' || !uploadRes.data) {
        setCheckoutError(uploadRes.message ?? 'Could not upload GCash receipt proof.');
        return;
      }
      setGcashProofUrl(uploadRes.data.url);
      setGcashProofSummary(uploadRes.data.summary);
    } finally {
      setUploadingProof(false);
    }
  };

  // Receipt Step
  if (step === 'receipt' && completedOrder) {
    const isPaymentPending = completedOrder.status === 'Payment Pending';
    return (
      <div
        className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col overflow-y-auto overscroll-y-contain bg-[#FFF9F2] shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="Pilikart Order Confirmed"
      >
        <div
          className="relative overflow-hidden px-6 pt-14 pb-9 text-center text-white"
          style={{
            background: isPaymentPending
              ? 'linear-gradient(155deg, #004BB5 0%, #0070F3 58%, #003A8C 100%)'
              : 'linear-gradient(155deg, #0B6243 0%, #0F7B55 58%, #094D35 100%)',
          }}
        >
          <button
            type="button"
            onClick={handleBackToGrid}
            aria-label="Back to Pilikart Store"
            className="press-tactile absolute top-3 left-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/85 bg-white px-3 text-[13px] font-bold text-[#1A1615] shadow-md cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Back</span>
          </button>

          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-4 border-[#FFE59B] bg-white/15 text-[#FFE59B] shadow-lg">
            <Check className="h-9 w-9 stroke-[3]" aria-hidden="true" />
          </div>
          <h1 className="mt-3 font-display text-[24px] font-extrabold">
            {isPaymentPending ? 'GCash Order Received!' : 'Order Confirmed!'}
          </h1>
          <p className="mt-1 text-[12px] text-white/90">
            {isPaymentPending
              ? 'Status: Payment Pending. Our Admin is verifying your GCash receipt proof now.'
              : `Pilikart Express will deliver to ${completedOrder.location} today or tomorrow. No Points or Tickets were deducted.`}
          </p>
        </div>

        <div className="flex-1 space-y-4 px-4 pt-5 pb-[max(24px,env(safe-area-inset-bottom))]">
          {completedOrder.order_number ? (
            <section className="rounded-2xl border border-[#A8DDC6] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0F7B55]">
                  Order Number
                </p>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    isPaymentPending
                      ? 'bg-[#E8F1FF] text-[#0057C2]'
                      : 'bg-[#FAF5EA] text-[#8A6520] border border-[#E8DAC0]'
                  }`}
                >
                  {completedOrder.status}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="font-mono text-[16px] font-extrabold text-[#1A1615] break-all">
                  {completedOrder.order_number}
                </span>
                <CopyButton value={completedOrder.order_number} label="Copy" />
              </div>
            </section>
          ) : null}

          <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-2 text-[13px]">
            {completedOrder.cart_items && completedOrder.cart_items.length > 0 ? (
              <div className="space-y-2">
                {completedOrder.cart_items.map((item, idx) => (
                  <div
                    key={`${item.product_id}-${idx}`}
                    className="flex items-start justify-between gap-2 text-[12px]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-display font-bold text-[#1A1615] line-clamp-2">
                        {item.name}
                      </p>
                      <p className="text-[#5E5552]">
                        {[item.color, item.size, `Qty: ${item.quantity}`]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <span className="shrink-0 font-bold text-[#B8142C] tabular-nums">
                      {formatPeso(item.price_php * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <>
                <p className="font-display text-[15px] font-bold text-[#1A1615]">
                  {completedOrder.product_name}
                </p>
                <p className="text-[12px] text-[#5E5552]">
                  {[completedOrder.color, completedOrder.size, `Qty: ${completedOrder.quantity}`]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </>
            )}
            <div className="space-y-1 border-t border-[#F0EBE8] pt-2 text-[12px] text-[#5E5552]">
              <p>
                <strong className="text-[#1A1615]">Recipient:</strong>{' '}
                {completedOrder.recipient_name} · {completedOrder.phone_number}
              </p>
              <p>
                <strong className="text-[#1A1615]">Barangay:</strong> {completedOrder.location}
              </p>
              <p>
                <strong className="text-[#1A1615]">Landmark:</strong>{' '}
                {completedOrder.street_address}
              </p>
            </div>
            <div className="flex items-center justify-between border-t border-[#F0EBE8] pt-2">
              <span className="text-[#5E5552]">Payment Method</span>
              <span className="font-bold text-[#1A1615]">{completedOrder.payment_method}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#5E5552]">Delivery Fee</span>
              <span className="font-bold text-[#0F7B55]">Free Delivery</span>
            </div>
            <div className="flex items-center justify-between border-t border-[#F0EBE8] pt-2">
              <span className="font-semibold text-[#1A1615]">Total Payable</span>
              <span className="font-display text-[18px] font-extrabold text-[#B8142C] tabular-nums">
                {formatPeso(completedOrder.total_php)}
              </span>
            </div>
            {completedOrder.gcash_proof_url ? (
              <div className="border-t border-[#F0EBE8] pt-2.5">
                <p className="mb-1.5 text-[11px] font-semibold text-[#0057C2]">
                  Uploaded GCash Receipt Proof
                </p>
                <img
                  src={completedOrder.gcash_proof_url}
                  alt="GCash receipt proof"
                  referrerPolicy="no-referrer"
                  className="max-h-48 w-full rounded-xl border border-[#DCE7FA] object-contain bg-[#F7FAFF]"
                />
              </div>
            ) : null}
          </section>

          <PilikartExpressBadge />

          <div className="space-y-2">
            {onViewOrders ? (
              <button
                type="button"
                onClick={() => void onViewOrders()}
                className="press-tactile min-h-[46px] w-full rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-5 text-[14px] font-bold text-white shadow-sm cursor-pointer"
              >
                View My Orders
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleBackToGrid}
              className="press-tactile min-h-[44px] w-full rounded-xl border border-[#E9D3A1] bg-white px-5 text-[13px] font-bold text-[#7A0918] cursor-pointer"
            >
              Continue Shopping in Pilikart
            </button>
          </div>
        </div>

        <OrderPlacedCelebrationModal
          open={celebrationOpen}
          data={{
            productImage: completedOrder.product_image,
            productName: completedOrder.product_name,
            orderNumber: completedOrder.order_number || completedOrder.id.slice(0, 8).toUpperCase(),
            paymentSummary: `${formatPeso(completedOrder.total_php)} • ${completedOrder.payment_method} (Free Delivery)`,
            storeBadge: 'Pilikart Store',
          }}
          onViewOrders={() => {
            setCelebrationOpen(false);
            void onViewOrders?.();
          }}
          onClose={() => setCelebrationOpen(false)}
        />
      </div>
    );
  }

  // Full-Screen Shopee / Lazada-Style Cart View
  if (step === 'cart') {
    return (
      <div
        className="fixed inset-0 z-50 mx-auto flex h-[100dvh] w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="My Cart"
      >
        <header className="sticky top-0 z-20 flex shrink-0 items-center justify-between gap-2 border-b border-[#D4AF37]/40 bg-gradient-to-r from-[#7A0918] via-[#B8142C] to-[#7A0918] px-3 py-2.5 text-white shadow-sm">
          <button
            type="button"
            onClick={handleBackFromCart}
            aria-label="Back to Pilikart Store"
            className="press-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/85 bg-white px-3 text-[13px] font-bold text-[#7A0918] shadow-sm cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Back</span>
          </button>

          <p className="truncate font-display text-[15px] font-extrabold text-white">
            My Cart ({cartBadgeCount})
          </p>

          <div className="w-[76px] shrink-0" aria-hidden="true" />
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-3.5 py-3.5 pb-28">
          {cart.length === 0 ? (
            <div className="rounded-2xl border border-[#E9D3A1] bg-white p-4">
              <EmptyState
                icon={<ShoppingCart className="h-5 w-5" aria-hidden="true" />}
                title="Your Pilikart cart is empty"
                description="Tap Add to Cart on any Pilikart Store item to save it here and check out multiple items together."
              />
              <button
                type="button"
                onClick={handleBackFromCart}
                className="press-tactile mt-3 min-h-[44px] w-full rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-5 text-[13px] font-bold text-white shadow-sm cursor-pointer"
              >
                Browse Pilikart Store
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {cart.map((item) => {
                const effectiveStock = getEffectiveStock(item);
                const outOfStock = effectiveStock <= 0;
                const displayQty = outOfStock
                  ? item.quantity
                  : Math.max(1, Math.min(item.quantity, effectiveStock));
                const atMaxStock = !outOfStock && displayQty >= effectiveStock;
                const imgBroken = !item.image_url || failedImages[item.image_url];
                return (
                  <article
                    key={item.key}
                    className={`flex items-start gap-2.5 rounded-2xl border bg-white p-3 transition-colors ${
                      item.selected && !outOfStock
                        ? 'border-[#D4AF37] shadow-xs'
                        : 'border-[#EAE2DA]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => toggleCartItemSelected(item.key)}
                      aria-label={item.selected && !outOfStock ? `Unselect ${item.name}` : `Select ${item.name}`}
                      aria-pressed={item.selected && !outOfStock}
                      className={`mt-6 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors ${
                        outOfStock
                          ? 'border-[#D6CEC7] bg-[#F2ECE6] cursor-not-allowed'
                          : item.selected
                            ? 'border-[#B8142C] bg-[#B8142C] text-white cursor-pointer'
                            : 'border-[#C9BFAF] bg-white cursor-pointer'
                      }`}
                    >
                      {item.selected && !outOfStock ? (
                        <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                      ) : null}
                    </button>

                    <div className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-xl border border-[#EFE6DC] bg-[#F6EFE4]">
                      {!imgBroken && item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({
                              ...prev,
                              [item.image_url as string]: true,
                            }))
                          }
                          className={`h-full w-full object-cover ${outOfStock ? 'grayscale opacity-60' : ''}`}
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                          <ShoppingBag className="h-6 w-6" aria-hidden="true" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-display text-[13px] font-bold text-[#1A1615] line-clamp-2 leading-snug">
                          {item.name}
                        </p>
                        <button
                          type="button"
                          onClick={() => removeCartItem(item.key)}
                          aria-label={`Remove ${item.name}`}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#9A908C] hover:bg-[#FDF2F3] hover:text-[#B8142C] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      {item.color || item.size ? (
                        <p className="inline-flex flex-wrap items-center gap-1 rounded-md bg-[#FAF5EA] px-2 py-0.5 text-[10px] font-semibold text-[#7A5416]">
                          {[item.color, item.size].filter(Boolean).join(' · ')}
                        </p>
                      ) : null}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div>
                          <p className="font-display text-[14px] font-extrabold text-[#B8142C] tabular-nums leading-tight">
                            {formatPeso(item.price_php)}
                          </p>
                          {outOfStock ? (
                            <span className="mt-1 inline-flex items-center rounded-full border border-[#F2CFD4] bg-[#FDF2F3] px-2 py-0.5 text-[10px] font-bold text-[#B8142C]">
                              Out of stock
                            </span>
                          ) : (
                            <p className="text-[10px] font-medium text-[#7A6F6B] tabular-nums">
                              Stock: {effectiveStock}
                            </p>
                          )}
                        </div>

                        {!outOfStock ? (
                          <div className="flex flex-col items-end gap-0.5">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={displayQty <= 1}
                                onClick={() => updateCartItemQuantity(item.key, -1)}
                                aria-label="Decrease quantity"
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#DDD6D2] bg-white text-[#1A1615] disabled:opacity-40 cursor-pointer"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="w-6 text-center font-display text-[13px] font-bold tabular-nums">
                                {displayQty}
                              </span>
                              <button
                                type="button"
                                disabled={atMaxStock}
                                onClick={() => updateCartItemQuantity(item.key, 1)}
                                aria-label="Increase quantity"
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#DDD6D2] bg-white text-[#1A1615] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                            {atMaxStock ? (
                              <span className="text-[9px] font-semibold text-[#A97E2F] tabular-nums">
                                Max stock: {effectiveStock}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>

        <footer className="sticky bottom-0 z-30 shrink-0 border-t border-[#E9D3A1] bg-white/95 px-3.5 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur-md shadow-[0_-6px_24px_-12px_rgba(90,6,18,0.18)]">
          <div className="flex items-center justify-between gap-2.5">
            <button
              type="button"
              disabled={selectableCartItems.length === 0}
              onClick={toggleSelectAllCart}
              className="inline-flex shrink-0 items-center gap-2 text-[12px] font-bold text-[#1A1615] disabled:opacity-40 cursor-pointer"
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-md border-2 transition-colors ${
                  allChecked
                    ? 'border-[#B8142C] bg-[#B8142C] text-white'
                    : 'border-[#C9BFAF] bg-white'
                }`}
              >
                {allChecked ? <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" /> : null}
              </span>
              <span>Select All</span>
            </button>

            <div className="min-w-0 flex-1 text-right">
              <p className="text-[10px] font-medium text-[#7A6F6B] leading-tight">Total</p>
              <p className="font-display text-[16px] font-extrabold text-[#B8142C] tabular-nums leading-tight truncate">
                {formatPeso(checkedTotalPhp)}
              </p>
            </div>

            <button
              type="button"
              disabled={checkedCartItems.length === 0}
              onClick={() => {
                setCheckoutSource('cart');
                setBarangay(location);
                setGcashProofUrl(null);
                setGcashProofSummary(null);
                setCheckoutError(null);
                setStep('checkout');
              }}
              className="btn-shimmer-gold press-tactile min-h-[44px] shrink-0 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-4 text-[13px] font-bold text-white shadow-sm disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            >
              Buy Now ({checkedTotalQty})
            </button>
          </div>
        </footer>
      </div>
    );
  }

  // Checkout Step
  if (step === 'checkout' && checkoutItems.length > 0) {
    const subtotal = checkoutItems.reduce((sum, item) => sum + item.price_php * item.quantity, 0);
    const totalQty = checkoutItems.reduce((sum, item) => sum + item.quantity, 0);
    const isGcash = paymentMethod === 'GCash';
    const submitBlocked = submitting || uploadingProof || (isGcash && !gcashProofUrl);

    return (
      <div
        className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFF9F2] shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="Pilikart Checkout"
      >
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-white/15 bg-gradient-to-r from-[#7A0918] via-[#B8142C] to-[#7A0918] px-3 py-2.5 text-white shadow-sm">
          <button
            type="button"
            disabled={submitting || uploadingProof}
            onClick={handleBackFromCheckout}
            aria-label={checkoutSource === 'cart' ? 'Back to cart' : 'Back to product details'}
            className="press-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/85 bg-white px-3 text-[13px] font-bold text-[#7A0918] shadow-sm cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Back</span>
          </button>
          <p className="font-display text-[15px] font-bold truncate">Pilikart Checkout</p>
          <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-semibold">
            <MapPin className="h-3 w-3" aria-hidden="true" />
            {barangay}
          </span>
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-3.5 py-4 pb-28 space-y-3.5">
          <section className="rounded-2xl border border-[#E9D3A1] bg-white p-3.5 space-y-3">
            {checkoutItems.map((item) => (
              <div key={item.key} className="flex items-center gap-3">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#EFE6DC] bg-[#F5F1EE]">
                  {item.image_url && !failedImages[item.image_url] ? (
                    <img
                      src={item.image_url}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                      <ShoppingBag className="h-5 w-5" aria-hidden="true" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-[13px] font-bold text-[#1A1615] line-clamp-2 leading-snug">
                    {item.name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#7A6F6B]">
                    {[item.color, item.size, `Qty: ${item.quantity}`].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <p className="shrink-0 font-display text-[14px] font-extrabold text-[#B8142C] tabular-nums">
                  {formatPeso(item.price_php * item.quantity)}
                </p>
              </div>
            ))}
            <div className="flex items-center justify-between border-t border-[#F0E6D2] pt-2.5">
              <span className="text-[12px] font-semibold text-[#5E4E33]">Total Amount</span>
              <span className="font-display text-[16px] font-extrabold text-[#B8142C] tabular-nums">
                {formatPeso(subtotal)}
              </span>
            </div>
          </section>

          <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-3">
            <h2 className="inline-flex items-center gap-1.5 font-display text-[14px] font-bold text-[#1A1615]">
              <MapPin className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
              <span>Delivery Details</span>
            </h2>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#5E5552]">
                  First Name *
                </label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Juan"
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3 text-[14px] focus:border-[#B8142C] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#5E5552]">
                  Last Name *
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Dela Cruz"
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3 text-[14px] focus:border-[#B8142C] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#5E5552]">
                Phone Number *
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="0917 123 4567"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] tabular-nums focus:border-[#B8142C] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#5E5552]">
                Barangay *
              </label>
              <select
                value={barangay}
                onChange={(e) => setBarangay(e.target.value as PilikartLocation)}
                aria-label="Select barangay"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] font-semibold text-[#1A1615] focus:border-[#B8142C] focus:outline-none"
              >
                {PILIKART_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#5E5552]">
                Landmark *
              </label>
              <input
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="e.g., purok, chapel, or store nearby"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] focus:border-[#B8142C] focus:outline-none"
              />
            </div>
          </section>

          <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-3">
            <h2 className="inline-flex items-center gap-1.5 font-display text-[14px] font-bold text-[#1A1615]">
              <Wallet className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
              <span>Payment Method</span>
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {PILIKART_PAYMENT_METHODS.map((method) => {
                const active = paymentMethod === method;
                return (
                  <button
                    key={method}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(method);
                      setCheckoutError(null);
                    }}
                    className={`min-h-[46px] rounded-xl border-2 px-3 text-[12px] font-bold transition-colors cursor-pointer ${
                      active
                        ? method === 'GCash'
                          ? 'border-[#0070F3] bg-[#EBF3FF] text-[#004BB5]'
                          : 'border-[#0F7B55] bg-[#EAF7F1] text-[#0B6243]'
                        : 'border-[#E5DDD5] bg-white text-[#5E5552] hover:border-[#B8142C]/50'
                    }`}
                  >
                    {method}
                  </button>
                );
              })}
            </div>

            {isGcash ? (
              <div className="rounded-2xl border-2 border-[#0070F3]/40 bg-gradient-to-br from-[#F0F7FF] to-[#E3F0FF] p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#0057C2]">
                      Send GCash Payment To
                    </p>
                    <p className="mt-0.5 font-display text-[18px] font-extrabold text-[#003380] tabular-nums">
                      {PILIKART_GCASH_ACCOUNT_LABEL}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-[#2E5591]">
                      Amount to send: <strong>{formatPeso(subtotal)}</strong>
                    </p>
                  </div>
                  <CopyButton value={PILIKART_GCASH_NUMBER} label="Copy Number" />
                </div>

                <div className="space-y-2 border-t border-[#C4DCFB] pt-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] font-bold text-[#003380]">
                      Upload GCash Receipt Proof *
                    </p>
                    <span className="text-[10px] font-medium text-[#2E5591]">Auto-WebP ≤900px</span>
                  </div>

                  {gcashProofUrl ? (
                    <div className="space-y-2">
                      <div className="relative overflow-hidden rounded-xl border border-[#8CB9F5] bg-white p-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setReceiptZoomed(false);
                            setReceiptPreviewOpen(true);
                          }}
                          className="block w-full cursor-zoom-in"
                          aria-label="Preview uploaded GCash receipt proof"
                        >
                          <img
                            src={gcashProofUrl}
                            alt="Uploaded GCash receipt proof"
                            referrerPolicy="no-referrer"
                            className="max-h-44 w-full rounded-lg object-contain bg-[#F7FAFF]"
                          />
                        </button>
                        <button
                          type="button"
                          disabled={submitting || uploadingProof}
                          onClick={() => {
                            setGcashProofUrl(null);
                            setGcashProofSummary(null);
                            setReceiptPreviewOpen(false);
                            setReceiptZoomed(false);
                          }}
                          aria-label="Remove receipt proof"
                          className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setReceiptZoomed(false);
                            setReceiptPreviewOpen(true);
                          }}
                          className="press-tactile inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#8CB9F5] bg-white px-3 text-[12px] font-bold text-[#0057C2] hover:bg-[#F5FAFF] cursor-pointer"
                        >
                          <ZoomIn className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Preview</span>
                        </button>
                        <button
                          type="button"
                          disabled={uploadingProof || submitting}
                          onClick={() => receiptInputRef.current?.click()}
                          className="press-tactile inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#0070F3] bg-[#EBF3FF] px-3 text-[12px] font-bold text-[#004BB5] hover:bg-[#DCEBFF] disabled:opacity-50 cursor-pointer"
                        >
                          <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{uploadingProof ? 'Uploading…' : 'Change Photo'}</span>
                        </button>
                      </div>
                    </div>
                  ) : null}

                  <input
                    ref={receiptInputRef}
                    type="file"
                    accept="image/*"
                    disabled={uploadingProof || submitting}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      void handleGcashProofSelected(file);
                    }}
                  />

                  {!gcashProofUrl ? (
                    <button
                      type="button"
                      disabled={uploadingProof || submitting}
                      onClick={() => receiptInputRef.current?.click()}
                      className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 text-[12px] font-bold transition-colors ${
                        uploadingProof || submitting
                          ? 'border-[#8CB9F5] bg-white/70 text-[#2E5591] cursor-wait'
                          : 'border-[#0070F3] bg-white text-[#0057C2] hover:bg-[#F5FAFF] cursor-pointer'
                      }`}
                    >
                      <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {uploadingProof
                          ? 'Compressing & Uploading…'
                          : submitting
                            ? 'Placing order…'
                            : 'Upload GCash Receipt Proof'}
                      </span>
                    </button>
                  ) : null}

                  {gcashProofSummary ? (
                    <p className="text-[11px] font-semibold text-[#0F7B55]">
                      {gcashProofSummary} · Tap <strong>Preview</strong> to check sharpness before placing your order.
                    </p>
                  ) : (
                    <p className="text-[10px] leading-snug text-[#2E5591]">
                      Send payment to <strong>{PILIKART_GCASH_ACCOUNT_LABEL}</strong>, upload your receipt, check it with Preview, then tap <strong>Place Order</strong>.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[#7A6F6B]">
                Pay {formatPeso(subtotal)} in cash to our Pilikart Express rider upon delivery. No
                Points or Promo Tickets are deducted.
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-[#E8DAC0] bg-[#FAF5EA] p-4 space-y-2 text-[13px]">
            <PilikartExpressBadge />
            <div className="flex justify-between pt-1 text-[#5E4E33]">
              <span>
                Subtotal ({totalQty} item{totalQty > 1 ? 's' : ''})
              </span>
              <span className="font-bold text-[#1A1615] tabular-nums">{formatPeso(subtotal)}</span>
            </div>
            <div className="flex justify-between text-[#5E4E33]">
              <span>Pilikart Express Delivery</span>
              <span className="font-bold text-[#0F7B55]">Free Delivery</span>
            </div>
            <div className="flex justify-between border-t border-[#E8DAC0] pt-2">
              <span className="font-semibold text-[#1A1615]">Total Amount</span>
              <span className="font-display text-[17px] font-extrabold text-[#B8142C] tabular-nums">
                {formatPeso(subtotal)}
              </span>
            </div>
          </section>

          {checkoutError ? <StatusNotice tone="warning" message={checkoutError} /> : null}
        </main>

        <div className="fixed bottom-0 left-1/2 z-30 w-full max-w-[430px] -translate-x-1/2 border-t border-[#E9D3A1] bg-white/95 px-3.5 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur-md">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-medium text-[#7A6F6B] leading-tight">
                {paymentMethod}
              </p>
              <p className="font-display text-[18px] font-extrabold text-[#B8142C] tabular-nums leading-tight">
                {formatPeso(subtotal)}
              </p>
            </div>
            <button
              type="button"
              disabled={submitBlocked}
              onClick={() => void handleSubmitOrder()}
              className="btn-shimmer-gold press-tactile min-h-[46px] shrink-0 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-5 text-[13px] font-bold text-white shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {submitting
                ? 'Placing order…'
                : uploadingProof
                  ? 'Uploading Proof…'
                  : isGcash && !gcashProofUrl
                    ? 'Upload Receipt First'
                    : 'Place Order'}
            </button>
          </div>
        </div>

        {/* Full-Screen Tap-to-Zoom GCash Receipt Proof Preview */}
        {receiptPreviewOpen && gcashProofUrl ? (
          <div
            className="fixed inset-0 z-[75] mx-auto flex w-full max-w-[430px] flex-col bg-black/95"
            role="dialog"
            aria-modal="true"
            aria-label="GCash receipt preview"
            onClick={handleCloseReceiptPreview}
          >
            <div
              className="flex shrink-0 items-center justify-between gap-2 px-3.5 py-3 text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="min-w-0">
                <p className="font-display text-[14px] font-bold truncate">GCash Receipt Preview</p>
                <p className="text-[10px] text-white/70">
                  {receiptZoomed ? 'Tap photo to zoom out' : 'Tap photo to zoom in & check ref #'}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReceiptZoomed((z) => !z)}
                  aria-label={receiptZoomed ? 'Zoom out receipt' : 'Zoom in receipt'}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
                >
                  {receiptZoomed ? (
                    <ZoomOut className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ZoomIn className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleCloseReceiptPreview}
                  aria-label="Close receipt preview"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div
              className="flex flex-1 items-center justify-center overflow-auto p-3"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setReceiptZoomed((z) => !z)}
                className={`block transition-transform duration-200 ${
                  receiptZoomed ? 'cursor-zoom-out scale-[1.9] origin-center my-20' : 'cursor-zoom-in'
                }`}
              >
                <img
                  src={gcashProofUrl}
                  alt="GCash receipt zoomed preview"
                  referrerPolicy="no-referrer"
                  className="max-h-[80dvh] max-w-full rounded-lg object-contain"
                />
              </button>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  // Product Detail Step
  if (step === 'detail' && selectedProduct) {
    const photos = selectedProduct.photo_urls;
    const currentPhoto = photos[activePhotoIdx] ?? null;
    const outOfStock = selectedProduct.stock <= 0;

    return (
      <div
        className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFF9F2] shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label={selectedProduct.name}
      >
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-white/15 bg-gradient-to-r from-[#7A0918] via-[#B8142C] to-[#7A0918] px-3 py-2.5 text-white shadow-sm">
          <button
            type="button"
            onClick={handleBackToGrid}
            aria-label="Back to Pilikart Store"
            className="press-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/85 bg-white px-3 text-[13px] font-bold text-[#7A0918] shadow-sm cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Back</span>
          </button>
          <p className="font-display text-[14px] font-bold truncate">Pilikart Item</p>
          <button
            type="button"
            onClick={openCart}
            aria-label={`Open cart (${cartBadgeCount} items)`}
            className="press-tactile relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#FFE59B]/60 bg-black/20 text-white hover:bg-black/30 cursor-pointer"
          >
            <ShoppingCart className="h-4.5 w-4.5" aria-hidden="true" />
            {cartBadgeCount > 0 ? (
              <span className="absolute -top-1 -right-1 flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full border border-white bg-gradient-to-b from-[#FFD86B] to-[#C98A00] px-1 text-[10px] font-extrabold text-[#5E0612] shadow-sm tabular-nums">
                {cartBadgeCount > 99 ? '99+' : cartBadgeCount}
              </span>
            ) : null}
          </button>
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y pb-40">
          <div
            className="relative aspect-square w-full overflow-hidden bg-[#F2ECE6]"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {currentPhoto && !failedImages[currentPhoto] ? (
              <img
                src={currentPhoto}
                alt={selectedProduct.name}
                referrerPolicy="no-referrer"
                onError={() => setFailedImages((prev) => ({ ...prev, [currentPhoto]: true }))}
                className="h-full w-full object-cover select-none"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                <ShoppingBag className="h-14 w-14" aria-hidden="true" />
              </div>
            )}

            {selectedProduct.badge_label?.trim() ? (
              <span className="absolute left-3 top-3 z-20 rounded-full border border-[#F5D487]/60 bg-gradient-to-r from-[#B8142C] to-[#8F0E21] px-3 py-1 text-[11px] font-bold text-[#FFF7E6] shadow-md">
                {selectedProduct.badge_label.trim()}
              </span>
            ) : null}

            {outOfStock ? (
              <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/40">
                <span className="rounded-full border border-[#FFE28A]/70 bg-[#680715]/95 px-4 py-1.5 text-[12px] font-extrabold uppercase tracking-wider text-[#FFE28A] shadow-lg">
                  Out of Stock
                </span>
              </div>
            ) : null}

            {photos.length > 0 ? (
              <span className="absolute bottom-3 right-3 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-bold text-white tabular-nums">
                {activePhotoIdx + 1}/{photos.length}
              </span>
            ) : null}

            {photos.length > 1 ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setActivePhotoIdx((i) => (i - 1 + photos.length) % photos.length)
                  }
                  aria-label="Previous photo"
                  className="absolute left-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white cursor-pointer"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setActivePhotoIdx((i) => (i + 1) % photos.length)}
                  aria-label="Next photo"
                  className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white cursor-pointer"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            ) : null}
          </div>

          {photos.length > 1 ? (
            <div className="flex gap-2 overflow-x-auto border-b border-[#EFE6DC] bg-white px-4 py-3">
              {photos.map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  onClick={() => setActivePhotoIdx(idx)}
                  className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 cursor-pointer ${
                    idx === activePhotoIdx ? 'border-[#B8142C]' : 'border-[#E5DDD5] opacity-75'
                  }`}
                >
                  <img
                    src={url}
                    alt={`Photo ${idx + 1}`}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-[#8F0E21] via-[#B8142C] to-[#9B1126] px-4 py-3.5 text-white">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-[#FFE59B]">
                Pilikart Store Price
              </p>
              <div className="flex flex-wrap items-baseline gap-2">
                <p className="font-display text-[26px] font-extrabold leading-none tabular-nums">
                  {formatPeso(selectedProduct.price_php)}
                </p>
                {selectedProduct.original_price_php != null &&
                selectedProduct.original_price_php > selectedProduct.price_php ? (
                  <p className="text-[14px] font-semibold text-white/75 line-through tabular-nums">
                    {formatPeso(selectedProduct.original_price_php)}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="text-right text-[11px] font-semibold space-y-1">
              <p className="inline-flex items-center gap-1 rounded-full bg-black/25 px-2.5 py-0.5 text-[#FFE59B] tabular-nums">
                <Star className="h-3 w-3 fill-[#FFE59B] text-[#FFE59B]" aria-hidden="true" />
                {selectedProduct.rating.toFixed(1)} · {selectedProduct.sold_count.toLocaleString()}{' '}
                sold
              </p>
              <p className="text-white/90 tabular-nums">
                {outOfStock ? 'Out of stock' : `${selectedProduct.stock} in stock`}
              </p>
            </div>
          </div>

          <div className="space-y-3 p-3.5">
            <section className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-3">
              <h1 className="font-display text-[19px] font-extrabold leading-snug text-[#1A1615]">
                {selectedProduct.name}
              </h1>
              <PilikartExpressBadge />
              <p className="text-[12px] text-[#5E5552]">
                Delivering to <strong>{location}</strong> · Pay via GCash or Cash on Delivery (no
                Points or Tickets needed).
              </p>
            </section>

            {selectedProduct.colors.length > 0 ? (
              <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-2">
                <p className="font-display text-[13px] font-bold text-[#1A1615]">Color</p>
                <div className="flex flex-wrap gap-2">
                  {selectedProduct.colors.map((color) => {
                    const active = selectedColor === color;
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setSelectedColor(color)}
                        className={`min-h-[38px] rounded-xl border px-3.5 text-[12px] font-semibold cursor-pointer ${
                          active
                            ? 'border-[#B8142C] bg-[#FDF2F3] text-[#B8142C]'
                            : 'border-[#DDD6D2] bg-white text-[#1A1615]'
                        }`}
                      >
                        {color}
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {selectedProduct.sizes.length > 0 ? (
              <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-2">
                <p className="font-display text-[13px] font-bold text-[#1A1615]">Size</p>
                <div className="flex flex-wrap gap-2">
                  {selectedProduct.sizes.map((size) => {
                    const active = selectedSize === size;
                    return (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setSelectedSize(size)}
                        className={`min-h-[38px] rounded-xl border px-3.5 text-[12px] font-semibold cursor-pointer ${
                          active
                            ? 'border-[#B8142C] bg-[#FDF2F3] text-[#B8142C]'
                            : 'border-[#DDD6D2] bg-white text-[#1A1615]'
                        }`}
                      >
                        {size}
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {selectedProduct.description ? (
              <section className="rounded-2xl border border-[#E9E4E1] bg-white p-4 space-y-1.5">
                <p className="font-display text-[13px] font-bold text-[#1A1615]">Description</p>
                <p className="whitespace-pre-line text-[13px] leading-relaxed text-[#4E4542]">
                  {selectedProduct.description}
                </p>
              </section>
            ) : null}

            {/* Verified Buyer Customer Reviews (Approved Only) */}
            <section className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-3 card-featured-gold">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-display text-[14px] font-bold text-[#1A1615]">
                    Customer Reviews ({productReviews.length})
                  </p>
                  {productReviews.length > 0 ? (
                    <p className="text-[11px] font-semibold text-[#A97E2F] tabular-nums">
                      {(
                        productReviews.reduce((sum, r) => sum + r.rating, 0) /
                        productReviews.length
                      ).toFixed(1)}{' '}
                      / 5.0 average rating
                    </p>
                  ) : null}
                </div>
                <span className="rounded-full bg-[#EAF7F1] px-2.5 py-0.5 text-[10px] font-bold text-[#0F7B55]">
                  Verified Buyers
                </span>
              </div>

              {productReviews.length === 0 ? (
                <p className="rounded-xl bg-[#FAF7F5] px-3.5 py-4 text-center text-[12px] text-[#827874]">
                  No verified buyer reviews yet. Be the first to review after delivery!
                </p>
              ) : (
                <div className="divide-y divide-[#F0EBE8]">
                  {productReviews.map((review) => {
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

                        <div
                          className="flex items-center gap-0.5"
                          aria-label={`${review.rating} out of 5 stars`}
                        >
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

        {cartToast ? (
          <div className="pointer-events-none fixed bottom-[calc(148px+env(safe-area-inset-bottom,0px))] left-1/2 z-40 -translate-x-1/2 rounded-full border border-[#FFE59B] bg-[#0F7B55] px-4 py-1.5 text-[12px] font-bold text-white shadow-lg">
            {cartToast}
          </div>
        ) : null}

        <div className="fixed bottom-0 left-1/2 z-30 w-full max-w-[430px] -translate-x-1/2 border-t border-[#E9D3A1] bg-white/95 px-3.5 pt-2.5 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur-md shadow-[0_-6px_24px_-12px_rgba(90,6,18,0.18)]">
          {/* Two Equal-Width Split Action Buttons that open the crisp Option Confirmation Sheet */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={outOfStock}
              onClick={() => {
                if (outOfStock) return;
                setOptionSheetOpen(true);
              }}
              className="press-tactile inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border-2 border-[#D4AF37] bg-[#FFF8E6] px-3 text-[13px] font-extrabold text-[#7A5416] shadow-xs hover:bg-[#FFF0CC] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <ShoppingCart className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{outOfStock ? 'Out of Stock' : 'Add to Cart'}</span>
            </button>
            <button
              type="button"
              disabled={outOfStock}
              onClick={() => {
                if (outOfStock) return;
                setOptionSheetOpen(true);
              }}
              className="btn-shimmer-gold press-tactile inline-flex min-h-[46px] items-center justify-center rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-3 text-[13px] font-extrabold text-white shadow-sm active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {outOfStock ? 'Out of Stock' : 'Buy Now'}
            </button>
          </div>
        </div>

        {/* Bottom Option Confirmation Sheet (matching Rewards Shop style) */}
        {optionSheetOpen ? (
          <div
            key="pilikart-option-sheet"
            className="fixed inset-0 z-[70] mx-auto flex w-full max-w-[430px] flex-col justify-end pointer-events-auto"
            role="dialog"
            aria-modal="true"
            aria-label="Confirm Pilikart item options"
          >
            <div
              onClick={() => setOptionSheetOpen(false)}
              aria-hidden="true"
              className="absolute inset-0 bg-black/50 cursor-pointer pointer-events-auto"
            />

            <div className="relative z-10 flex max-h-[82dvh] flex-col rounded-t-3xl border-t border-[#E9D3A1] bg-[#FFFDF9] shadow-2xl pointer-events-auto">
              {/* Sheet Header: Thumbnail, Peso Price, Stock & Close */}
              <div className="flex items-start gap-3 border-b border-[#EFE6DC] p-4">
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-[#E9D3A1] bg-[#F5F1EE]">
                  {photos[0] && !failedImages[photos[0]] ? (
                    <img
                      src={photos[0]}
                      alt={selectedProduct.name}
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
                  <div className="flex flex-wrap items-baseline gap-2">
                    <p className="font-display text-[22px] font-extrabold leading-none text-[#B8142C] tabular-nums">
                      {formatPeso(selectedProduct.price_php)}
                    </p>
                    {selectedProduct.original_price_php != null &&
                    selectedProduct.original_price_php > selectedProduct.price_php ? (
                      <p className="text-[13px] font-semibold text-slate-400 line-through tabular-nums">
                        {formatPeso(selectedProduct.original_price_php)}
                      </p>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-[13px] font-semibold text-[#1A1615] line-clamp-2 leading-snug">
                    {selectedProduct.name}
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-[#7A6F6B] tabular-nums">
                    {outOfStock ? 'Out of stock' : `${selectedProduct.stock} in stock`} · Qty: {quantity}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setOptionSheetOpen(false)}
                  aria-label="Close options"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5DDD5] bg-white text-[#5E5552] hover:bg-[#FAF5EA] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Scrollable Color / Size Picker & Quantity Stepper */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-4 space-y-4">
                {selectedProduct.colors.length === 0 && selectedProduct.sizes.length === 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-display text-[13px] font-bold text-[#1A1615]">Option</p>
                      <span className="text-[12px] font-semibold text-[#B8142C]">Default</span>
                    </div>
                    <div className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#B8142C] bg-[#FDF2F3] px-4 py-2 text-[13px] font-semibold text-[#B8142C] ring-1 ring-[#B8142C]/30">
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Default</span>
                    </div>
                  </div>
                ) : (
                  <>
                    {selectedProduct.colors.length > 0 ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-display text-[13px] font-bold text-[#1A1615]">Color</p>
                          {selectedColor ? (
                            <span className="text-[12px] font-semibold text-[#B8142C] truncate">
                              {selectedColor}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {selectedProduct.colors.map((color) => {
                            const isSelected = selectedColor === color;
                            return (
                              <button
                                key={color}
                                type="button"
                                onClick={() => setSelectedColor(color)}
                                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-[13px] font-semibold transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'border-[#B8142C] bg-[#FDF2F3] text-[#B8142C] ring-1 ring-[#B8142C]/35'
                                    : 'border-[#DDD6D2] bg-white text-[#1A1615] hover:border-[#B8142C]/50'
                                }`}
                              >
                                {isSelected ? (
                                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                ) : null}
                                <span>{color}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    {selectedProduct.sizes.length > 0 ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-display text-[13px] font-bold text-[#1A1615]">Size</p>
                          {selectedSize ? (
                            <span className="text-[12px] font-semibold text-[#B8142C] truncate">
                              {selectedSize}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {selectedProduct.sizes.map((size) => {
                            const isSelected = selectedSize === size;
                            return (
                              <button
                                key={size}
                                type="button"
                                onClick={() => setSelectedSize(size)}
                                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-[13px] font-semibold transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'border-[#B8142C] bg-[#FDF2F3] text-[#B8142C] ring-1 ring-[#B8142C]/35'
                                    : 'border-[#DDD6D2] bg-white text-[#1A1615] hover:border-[#B8142C]/50'
                                }`}
                              >
                                {isSelected ? (
                                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                ) : null}
                                <span>{size}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </>
                )}

                <div className="flex items-center justify-between rounded-xl border border-[#EFE6DC] bg-white px-3.5 py-2.5 text-[13px]">
                  <span className="font-semibold text-[#1A1615]">Quantity</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={quantity <= 1}
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      aria-label="Decrease quantity"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#DDD6D2] bg-white text-[#1A1615] disabled:opacity-40 cursor-pointer"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-7 text-center font-display text-[15px] font-bold tabular-nums">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      disabled={quantity >= selectedProduct.stock}
                      onClick={() => setQuantity((q) => Math.min(selectedProduct.stock, q + 1))}
                      aria-label="Increase quantity"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#DDD6D2] bg-white text-[#1A1615] disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Split Add to Cart / Proceed Buttons */}
              <div className="grid shrink-0 grid-cols-2 gap-2.5 border-t border-[#EFE6DC] bg-white px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => {
                    if (outOfStock) return;
                    handleAddToCart();
                    setOptionSheetOpen(false);
                  }}
                  className="press-tactile inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border-2 border-[#D4AF37] bg-[#FFF8E6] px-3 text-[13px] font-extrabold text-[#7A5416] shadow-xs hover:bg-[#FFF0CC] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ShoppingCart className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{outOfStock ? 'Out of Stock' : 'Add to Cart'}</span>
                </button>
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => {
                    if (outOfStock) return;
                    setOptionSheetOpen(false);
                    setCheckoutSource('detail');
                    setBarangay(location);
                    setGcashProofUrl(null);
                    setGcashProofSummary(null);
                    setCheckoutError(null);
                    setStep('checkout');
                  }}
                  className="btn-shimmer-gold press-tactile inline-flex min-h-[48px] items-center justify-center rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-4 text-[14px] font-extrabold text-white shadow-md hover:brightness-105 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {outOfStock ? 'Out of Stock' : 'Proceed'}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* Full-Screen Review Media Lightbox */}
        {reviewLightbox ? (
          <div
            className="fixed inset-0 z-[80] mx-auto flex w-full max-w-[430px] flex-col bg-black/95"
            role="dialog"
            aria-modal="true"
            aria-label="Review media preview"
            onClick={() => setReviewLightbox(null)}
          >
            <div className="flex shrink-0 items-center justify-between px-4 py-3 text-white">
              <span className="font-display text-[14px] font-bold">
                {reviewLightbox.type === 'video' ? 'Review Video' : 'Review Photo'}
              </span>
              <button
                type="button"
                onClick={() => setReviewLightbox(null)}
                aria-label="Close review media"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div
              className="flex flex-1 items-center justify-center overflow-auto p-3"
              onClick={(e) => e.stopPropagation()}
            >
              {reviewLightbox.type === 'video' ? (
                <video
                  src={reviewLightbox.url}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-full max-w-full rounded-lg bg-black object-contain"
                />
              ) : (
                <img
                  src={reviewLightbox.url}
                  alt="Review media full view"
                  referrerPolicy="no-referrer"
                  className="max-h-full max-w-full rounded-lg object-contain"
                />
              )}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  // Main Pilikart Store Grid
  return (
    <div
      className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFF9F2] shadow-2xl"
      role="dialog"
      aria-modal="true"
      aria-label="Pilikart Store"
    >
      <header
        className="sticky top-0 z-20 shrink-0 border-b border-[#D4AF37]/40 px-3.5 pt-3 pb-3.5 text-white shadow-sm space-y-3"
        style={{
          background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 62%, #6E0816 100%)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleCloseStore}
            aria-label="Back to Home"
            className="press-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/85 bg-white px-3 text-[13px] font-bold text-[#7A0918] shadow-sm cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Back</span>
          </button>

          <div className="min-w-0 flex-1 text-center">
            <h1 className="inline-flex items-center justify-center gap-1.5 font-display text-[17px] font-extrabold text-white">
              <Store className="h-4 w-4 text-[#FFE59B]" aria-hidden="true" />
              <span>Pilikart Store</span>
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleRefreshAndShuffle()}
              disabled={refreshingStore}
              aria-label="Refresh and shuffle Pilikart Store"
              title="Refresh & shuffle"
              className="press-tactile inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#FFE59B]/60 bg-black/20 text-white hover:bg-black/30 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshingStore ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={openCart}
              aria-label={`Open cart (${cartBadgeCount} items)`}
              className="press-tactile relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#FFE59B]/60 bg-black/20 text-white hover:bg-black/30 cursor-pointer"
            >
              <ShoppingCart className="h-4.5 w-4.5" aria-hidden="true" />
              {cartBadgeCount > 0 ? (
                <span className="absolute -top-1 -right-1 flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full border border-white bg-gradient-to-b from-[#FFD86B] to-[#C98A00] px-1 text-[10px] font-extrabold text-[#5E0612] shadow-sm tabular-nums">
                  {cartBadgeCount > 99 ? '99+' : cartBadgeCount}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <PilikartExpressBadge compact />
          <button
            type="button"
            onClick={onChangeLocation}
            className="inline-flex min-h-[28px] items-center gap-1 rounded-full border border-[#FFE59B]/60 bg-black/20 px-2.5 text-[10px] font-bold text-[#FFE59B] cursor-pointer"
          >
            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate max-w-[120px]">{location}</span>
          </button>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9A908C]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Pilikart Store items…"
            className="h-10 w-full rounded-xl border border-white/30 bg-white pl-9 pr-9 text-[13px] text-[#1A1615] placeholder:text-[#9A908C] focus:outline-none"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[#7A6F6B] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </header>

      <main
        ref={gridMainRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-3.5 py-4 pb-[max(24px,env(safe-area-inset-bottom))]"
      >
        {error ? (
          <div className="mb-3">
            <StatusNotice tone="warning" message={error} />
          </div>
        ) : null}

        <div className="-mx-3.5">
          <PilikartPromoShowcase containerClassName="grid grid-cols-2 gap-2.5 px-3 mb-3" />
        </div>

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
        ) : filteredProducts.length === 0 ? (
          <div className="rounded-2xl border border-[#E9D3A1] bg-white">
            <EmptyState
              icon={<Store className="h-5 w-5" aria-hidden="true" />}
              title={searchQuery.trim() ? 'No matching Pilikart items' : 'No Pilikart items yet'}
              description="Physical shop items added in the Admin Dashboard will appear here with Peso prices and Pilikart Express delivery."
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {filteredProducts.map((product) => {
              const cover = product.photo_urls[0] ?? null;
              const soldOut = product.stock <= 0;

              return (
                <article
                  key={product.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openProduct(product)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openProduct(product);
                    }
                  }}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-[#E9D3A1]/80 bg-white text-left transition-all duration-150 hover:border-[#0F7B55] active:scale-[0.98] cursor-pointer card-elevated"
                >
                  <div className="relative aspect-square w-full overflow-hidden bg-[#F6EFE4]">
                    <FadeProductImage
                      src={cover}
                      alt={product.name}
                      dimmed={soldOut}
                      className={`transition-transform duration-300 group-hover:scale-105 ${
                        soldOut ? 'grayscale-[45%]' : ''
                      }`}
                      fallback={<ShoppingBag className="h-8 w-8" aria-hidden="true" />}
                    />
                    {product.badge_label?.trim() ? (
                      <span className="absolute left-2 top-2 z-10 rounded-full border border-[#F5D487]/60 bg-gradient-to-r from-[#B8142C] to-[#8F0E21] px-2 py-0.5 text-[10px] font-bold text-[#FFF7E6] shadow-sm">
                        {product.badge_label.trim()}
                      </span>
                    ) : null}
                    {soldOut ? (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                        <span className="rounded-full border border-[#FFE28A]/70 bg-[#680715]/95 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#FFE28A] shadow-sm">
                          Out of Stock
                        </span>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-1 flex-col p-2.5 gap-1.5">
                    <h3 className="font-display text-[13px] font-bold text-[#1A1615] line-clamp-2 leading-snug">
                      {product.name}
                    </h3>

                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#6D6360] tabular-nums">
                      <span className="inline-flex items-center gap-0.5 text-[#A97E2F]">
                        <Star className="h-3 w-3 fill-[#D4AF37] text-[#D4AF37]" aria-hidden="true" />
                        {product.rating.toFixed(1)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{product.sold_count.toLocaleString()} sold</span>
                    </div>

                    <PilikartExpressBadge compact />

                    <div className="mt-auto flex items-end justify-between gap-1 pt-1">
                      <div className="flex flex-wrap items-baseline gap-1 min-w-0">
                        <span className="font-display text-[16px] font-extrabold text-[#B8142C] tabular-nums">
                          {formatPeso(product.price_php)}
                        </span>
                        {product.original_price_php != null &&
                        product.original_price_php > product.price_php ? (
                          <span className="text-[11px] font-semibold text-slate-400 line-through tabular-nums">
                            {formatPeso(product.original_price_php)}
                          </span>
                        ) : null}
                      </div>
                      <span className="shrink-0 text-[10px] font-semibold text-[#7A6F6B] tabular-nums">
                        {soldOut ? '0 left' : `${product.stock} left`}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
