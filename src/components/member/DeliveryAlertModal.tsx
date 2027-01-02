import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  CheckCircle2,
  Clock,
  MessageSquareQuote,
  Package,
  PackageCheck,
  Sparkles,
  Truck,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import {
  getSoundEnabled,
  playDeliveryStatusChime,
  startDeliveryAlarm,
  stopDeliveryAlarm,
  subscribeSoundPreference,
  unlockAndTriggerDeliveryAlarm,
} from '../../lib/soundEffects';
import {
  type NotificationItem,
  type OrderWithItems,
  type PilikartOrder,
  type PilikartProduct,
  type ProductWithDetails,
} from '../../types/domain';
import { sanitizeExternalUrl } from '../../utils/urlSafety';

export interface DeliveryAlertPayload {
  order_id: string | null;
  status: string;
  raw_status: string;
  is_alarm: boolean;
  product_title: string;
  product_photo: string | null;
  courier: string | null;
  seller_note: string | null;
  source_table: string | null;
  fallback_text: string | null;
}

interface DeliveryAlertModalProps {
  notification: NotificationItem | null;
  busy?: boolean;
  orders?: OrderWithItems[];
  pilikartOrders?: PilikartOrder[];
  products?: ProductWithDetails[];
  pilikartProducts?: PilikartProduct[];
  onAcknowledge: (notification: NotificationItem) => void | Promise<void>;
}

function resolveCachedOrderPhoto(params: {
  payload: DeliveryAlertPayload;
  orders?: OrderWithItems[];
  pilikartOrders?: PilikartOrder[];
  products?: ProductWithDetails[];
  pilikartProducts?: PilikartProduct[];
}): string | null {
  const { payload, orders = [], pilikartOrders = [], products = [], pilikartProducts = [] } = params;
  const targetId = payload.order_id?.trim() || '';
  const targetTitle = payload.product_title.trim().toLowerCase();

  if (targetId) {
    const pkOrder = pilikartOrders.find((o) => o.id === targetId);
    if (pkOrder) {
      const direct = sanitizeExternalUrl(pkOrder.product_image ?? null);
      if (direct) return direct;
      const cartImg = sanitizeExternalUrl(pkOrder.cart_items?.[0]?.image_url ?? null);
      if (cartImg) return cartImg;
      if (pkOrder.product_id) {
        const pkProd = pilikartProducts.find((p) => p.id === pkOrder.product_id);
        const prodImg = sanitizeExternalUrl(pkProd?.photo_urls?.[0] ?? null);
        if (prodImg) return prodImg;
      }
    }

    const mktOrder = orders.find((o) => o.id === targetId);
    if (mktOrder) {
      const firstItem = mktOrder.order_items?.[0];
      const snap = sanitizeExternalUrl(firstItem?.image_url_snapshot ?? null);
      if (snap) return snap;
      if (firstItem?.product_id) {
        const prod = products.find((p) => p.id === firstItem.product_id);
        const primaryImg = [...(prod?.product_images ?? [])].sort(
          (a, b) => Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary)) || (a.sort_order ?? 0) - (b.sort_order ?? 0),
        )[0]?.image_url;
        const prodImg = sanitizeExternalUrl(primaryImg ?? null);
        if (prodImg) return prodImg;
      }
    }
  }

  if (targetTitle) {
    const matchedPk = pilikartProducts.find(
      (p) => p.name.trim().toLowerCase() === targetTitle,
    );
    if (matchedPk) {
      const img = sanitizeExternalUrl(matchedPk.photo_urls?.[0] ?? null);
      if (img) return img;
    }

    const matchedProd = products.find(
      (p) => p.name.trim().toLowerCase() === targetTitle,
    );
    if (matchedProd) {
      const primaryImg = [...(matchedProd.product_images ?? [])].sort(
        (a, b) => Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary)) || (a.sort_order ?? 0) - (b.sort_order ?? 0),
      )[0]?.image_url;
      const img = sanitizeExternalUrl(primaryImg ?? null);
      if (img) return img;
    }
  }

  return null;
}

function isAlarmStatus(status: string): boolean {
  const lower = status.trim().toLowerCase();
  return (
    lower.includes('on the way') ||
    lower.includes('out for delivery') ||
    lower === 'delivered' ||
    lower.includes('delivered') ||
    lower.includes('received') ||
    lower.includes('completed')
  );
}

function normalizeStatusLabel(raw: string, fallbackTitle = '', fallbackBody = ''): string {
  const direct = raw.trim();
  if (direct) {
    const lower = direct.toLowerCase();
    if (lower.includes('on the way')) return 'On the Way';
    if (lower.includes('out for delivery')) return 'Out for Delivery';
    if (lower.includes('delivered') || lower.includes('received') || lower.includes('completed')) {
      return 'Delivered';
    }
    if (lower.includes('cancel')) return 'Cancelled';
    if (lower.includes('ship') || lower.includes('transit')) return 'Shipped';
    if (lower.includes('process') || lower.includes('pack') || lower.includes('confirm')) {
      return 'Processing';
    }
    if (lower.includes('pending') || lower.includes('placed')) return 'Pending';
    return direct;
  }

  const combined = `${fallbackTitle} ${fallbackBody}`.toLowerCase();
  if (combined.includes('delivered') || combined.includes('received') || combined.includes('completed')) {
    return 'Delivered';
  }
  if (combined.includes('out for delivery')) return 'Out for Delivery';
  if (combined.includes('on the way')) return 'On the Way';
  if (combined.includes('cancel')) return 'Cancelled';
  if (combined.includes('ship') || combined.includes('transit')) return 'Shipped';
  if (combined.includes('process') || combined.includes('pack') || combined.includes('confirm')) {
    return 'Processing';
  }
  return 'Order Update';
}

function readOptionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Safely parses `notification.body` as JSON matching
 * `{ order_id, status, is_alarm, product_title, product_photo, courier, seller_note, source_table }`,
 * falling back cleanly to plain text if older rows are non-JSON.
 */
export function parseDeliveryAlertBody(
  body: string | null | undefined,
  fallbackTitle?: string,
): DeliveryAlertPayload {
  const rawBody = typeof body === 'string' ? body.trim() : '';

  if (rawBody.startsWith('{') && rawBody.endsWith('}')) {
    try {
      const parsed = JSON.parse(rawBody) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const rawStatus = readOptionalString(parsed.status) ?? '';
        const status = normalizeStatusLabel(rawStatus, fallbackTitle ?? '', '');
        const sourceTable = readOptionalString(parsed.source_table);
        const rawCourier = readOptionalString(parsed.courier);
        const defaultCourier =
          sourceTable === 'pilikart_orders' ? 'Pilikart Express' : rawCourier;
        const rawPhoto = readOptionalString(parsed.product_photo);
        const safePhoto = rawPhoto ? sanitizeExternalUrl(rawPhoto) : null;
        const isAlarm =
          typeof parsed.is_alarm === 'boolean'
            ? parsed.is_alarm
            : isAlarmStatus(status);

        return {
          order_id: readOptionalString(parsed.order_id),
          status,
          raw_status: rawStatus || status,
          is_alarm: isAlarm,
          product_title:
            readOptionalString(parsed.product_title) ??
            fallbackTitle?.trim() ??
            'Your Order',
          product_photo: safePhoto,
          courier: rawCourier ?? defaultCourier ?? null,
          seller_note: readOptionalString(parsed.seller_note),
          source_table: sourceTable,
          fallback_text: null,
        };
      }
    } catch {
      // Fall through cleanly to plain-text fallback
    }
  }

  const status = normalizeStatusLabel('', fallbackTitle ?? '', rawBody);
  return {
    order_id: null,
    status,
    raw_status: status,
    is_alarm: isAlarmStatus(status),
    product_title: fallbackTitle?.trim() || `Order ${status}`,
    product_photo: null,
    courier: null,
    seller_note: null,
    source_table: null,
    fallback_text: rawBody || null,
  };
}

/** Formats a `delivery_alert` notification into human-readable copy for the Notifications list. */
export function formatDeliveryAlertSummary(notification: NotificationItem): string {
  const parsed = parseDeliveryAlertBody(notification.body, notification.title);
  if (parsed.fallback_text) return parsed.fallback_text;

  const parts: string[] = [];
  const lower = parsed.status.toLowerCase();
  if (lower === 'delivered') {
    parts.push(`${parsed.product_title} has been delivered.`);
  } else if (lower === 'out for delivery') {
    parts.push(`${parsed.product_title} is now Out for Delivery.`);
  } else {
    parts.push(`${parsed.product_title} status updated to ${parsed.status}.`);
  }
  if (parsed.courier) {
    parts.push(`Courier: ${parsed.courier}.`);
  }
  if (parsed.seller_note) {
    parts.push(`Seller note: "${parsed.seller_note}"`);
  }
  return parts.join(' ');
}

export function DeliveryAlertModal({
  notification,
  busy = false,
  orders,
  pilikartOrders,
  products,
  pilikartProducts,
  onAcknowledge,
}: DeliveryAlertModalProps) {
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => getSoundEnabled());
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [failedSrcs, setFailedSrcs] = useState<string[]>([]);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const closingRef = useRef(false);

  const payload = notification
    ? parseDeliveryAlertBody(notification.body, notification.title)
    : null;
  const cachedFallbackPhoto = useMemo(() => {
    if (!payload) return null;
    return resolveCachedOrderPhoto({
      payload,
      orders,
      pilikartOrders,
      products,
      pilikartProducts,
    });
  }, [payload, orders, pilikartOrders, products, pilikartProducts]);

  const activePhotoUrl = useMemo(() => {
    const candidates = [payload?.product_photo ?? null, cachedFallbackPhoto].filter(
      (url): url is string => Boolean(url),
    );
    return candidates.find((url) => !failedSrcs.includes(url)) ?? null;
  }, [payload?.product_photo, cachedFallbackPhoto, failedSrcs]);
  const statusLower = (payload?.status ?? '').toLowerCase();
  const isDelivered = statusLower === 'delivered';
  const isOutForDelivery = statusLower === 'out for delivery';
  const isOnTheWay = statusLower === 'on the way';
  const isCancelled = statusLower.includes('cancel');
  const shouldAlarm = Boolean(payload?.is_alarm) || isOnTheWay || isOutForDelivery || isDelivered;

  const confettiPieces = useMemo(
    () =>
      Array.from({ length: 22 }, (_, idx) => {
        const angle = (Math.PI * 2 * idx) / 22 + (idx % 2 === 0 ? 0.08 : -0.08);
        const dist = 88 + (idx % 4) * 26;
        const colors = ['#FFE28A', '#F5B301', '#FFFDF9', '#FF5A73', '#C21833'];
        return {
          id: idx,
          tx: `${Math.round(Math.cos(angle) * dist)}px`,
          ty: `${Math.round(Math.sin(angle) * dist - 36)}px`,
          rot: `${(idx % 2 === 0 ? 1 : -1) * (180 + (idx % 5) * 60)}deg`,
          delay: `${(idx % 6) * 0.04}s`,
          color: colors[idx % colors.length],
          size: idx % 3 === 0 ? 'h-2.5 w-2.5' : 'h-2 w-3.5',
          rounded: idx % 3 === 0,
        };
      }),
    [],
  );

  useEffect(() => {
    closingRef.current = false;
    setFailedSrcs([]);
    setLoadedSrc(null);
  }, [notification?.id]);

  // Manage Web Audio chime: repeating alarm every 2.6s when is_alarm=true (or Out for Delivery/Delivered),
  // single chime for all other status updates. Respects header sound toggle.
  useEffect(() => {
    if (!notification || !payload) {
      stopDeliveryAlarm();
      setAudioBlocked(false);
      return;
    }

    const triggerAudio = () => {
      if (shouldAlarm) {
        startDeliveryAlarm({
          onAutoplayBlocked: (blocked) => setAudioBlocked(blocked),
        });
      } else {
        playDeliveryStatusChime({
          onAutoplayBlocked: (blocked) => setAudioBlocked(blocked),
        });
      }
    };

    const enabled = getSoundEnabled();
    setSoundEnabledState(enabled);
    if (enabled) {
      triggerAudio();
    } else {
      stopDeliveryAlarm();
      setAudioBlocked(false);
    }

    const unsubscribe = subscribeSoundPreference((nextEnabled) => {
      setSoundEnabledState(nextEnabled);
      if (nextEnabled) {
        triggerAudio();
      } else {
        stopDeliveryAlarm();
        setAudioBlocked(false);
      }
    });

    return () => {
      unsubscribe();
      stopDeliveryAlarm();
    };
  }, [notification, payload?.status, shouldAlarm]);

  // If browser blocked autoplay before first gesture, trigger sound on next tap anywhere
  useEffect(() => {
    if (!notification || !soundEnabled || !audioBlocked) return;

    const handleFirstGesture = () => {
      if (shouldAlarm) {
        unlockAndTriggerDeliveryAlarm();
      } else {
        playDeliveryStatusChime({
          onAutoplayBlocked: (blocked) => setAudioBlocked(blocked),
        });
      }
    };

    window.addEventListener('pointerdown', handleFirstGesture, { once: true, passive: true });
    window.addEventListener('touchstart', handleFirstGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('touchstart', handleFirstGesture);
    };
  }, [notification, soundEnabled, audioBlocked, shouldAlarm]);

  const handleDismiss = useCallback(() => {
    if (!notification || closingRef.current || busy) return;
    closingRef.current = true;
    stopDeliveryAlarm();
    setAudioBlocked(false);
    void onAcknowledge(notification);
  }, [busy, notification, onAcknowledge]);

  useBackNavigation(Boolean(notification), handleDismiss, 30);

  if (!notification || !payload) return null;

  const showImage = Boolean(activePhotoUrl);

  const kicker = isDelivered
    ? 'Parcel Delivered'
    : isOutForDelivery
      ? 'Live Delivery Alert'
      : isOnTheWay
        ? 'On the Way Alert'
        : isCancelled
          ? 'Order Cancelled'
          : 'Order Status Update';

  const heading = isDelivered
    ? 'Your Order Has Arrived! 🎉'
    : isOutForDelivery
      ? 'Out for Delivery Now!'
      : isOnTheWay
        ? 'Your Order Is On the Way!'
        : isCancelled
          ? 'Order Status Updated'
          : `Order is ${payload.status}!`;

  const ctaLabel = isDelivered ? 'Confirm Received' : 'Got It, Thank You';

  const statusPillClasses = 'border border-[#F5B301] bg-[#FFF8E6] text-[#680715]';

  return (
    <div
      className="fixed inset-0 z-[90] mx-auto flex w-full max-w-[430px] items-center justify-center bg-[#3A040C]/70 p-4 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delivery-alert-title"
      aria-describedby="delivery-alert-desc"
    >
      <div className="checkin-modal-pop relative w-full overflow-hidden rounded-[28px] border-2 border-[#F5B301] bg-[#FFFDF9] shadow-[0_24px_60px_-14px_rgba(104,7,21,0.7)]">
        {/* Bursting Confetti Layer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-20 z-20 h-0 w-0"
        >
          {confettiPieces.map((piece) => (
            <span
              key={piece.id}
              className={`confetti-coin absolute -left-1 -top-1 block ${piece.size} ${
                piece.rounded ? 'rounded-full' : 'rounded-xs'
              }`}
              style={
                {
                  backgroundColor: piece.color,
                  animationDelay: piece.delay,
                  '--tx': piece.tx,
                  '--ty': piece.ty,
                  '--rot': piece.rot,
                } as CSSProperties
              }
            />
          ))}
        </div>

        {/* Royal-Crimson & Metallic-Gold Header Band */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#680715] via-[#9E1025] to-[#C21833] px-5 pt-6 pb-5 text-center text-white">
          {/* Decorative top gold hairline */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#F5B301] via-[#FFE28A] to-[#F5B301]"
          />

          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-5 top-8 text-[18px] animate-bounce"
          >
            🎉
          </span>
          <Sparkles
            aria-hidden="true"
            className="pointer-events-none absolute right-6 bottom-6 h-4 w-4 text-[#FFE28A] animate-pulse"
          />

          {/* Top-right Close (X) */}
          <button
            type="button"
            disabled={busy}
            onClick={handleDismiss}
            aria-label="Close delivery alert"
            className="press-tactile absolute top-3.5 right-3.5 z-30 flex h-9 w-9 items-center justify-center rounded-full border border-[#FFE28A]/50 bg-black/20 text-white hover:bg-black/35 disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>

          {/* Status Icon Badge (pulsing gold ring when alarm active) */}
          <div className="relative mx-auto mb-3 flex h-16 w-16 items-center justify-center">
            {shouldAlarm ? (
              <span
                aria-hidden="true"
                className="absolute inset-0 rounded-full animate-ping opacity-35 bg-[#FFE28A]"
              />
            ) : null}
            <span className="relative flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#FFE28A] bg-gradient-to-br from-[#FFE28A] via-[#F5B301] to-[#C98E00] shadow-lg">
              {isDelivered ? (
                <PackageCheck className="h-8 w-8 text-[#680715] drop-shadow-sm" aria-hidden="true" />
              ) : isCancelled ? (
                <XCircle className="h-8 w-8 text-[#680715] drop-shadow-sm" aria-hidden="true" />
              ) : isOnTheWay || isOutForDelivery || statusLower.includes('ship') ? (
                <Truck className="h-8 w-8 text-[#680715] drop-shadow-sm" aria-hidden="true" />
              ) : (
                <Clock className="h-8 w-8 text-[#680715] drop-shadow-sm" aria-hidden="true" />
              )}
            </span>
          </div>

          <p className="inline-flex items-center gap-1 rounded-full border border-[#FFE28A]/65 bg-black/20 px-3 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#FFE28A]">
            <span>{kicker}</span>
          </p>
          <h2
            id="delivery-alert-title"
            className="mt-2 font-display text-[21px] font-extrabold leading-tight text-white"
          >
            {heading}
          </h2>
        </div>

        {/* Metallic Gold Divider */}
        <div
          aria-hidden="true"
          className="h-[3px] w-full bg-gradient-to-r from-[#680715] via-[#FFE28A] to-[#680715]"
        />

        {/* Warm Ivory Body */}
        <div id="delivery-alert-desc" className="bg-[#FFFDF9] space-y-4 px-5 pt-5 pb-5">
          {/* Autoplay Blocked Sound Prompt */}
          {soundEnabled && audioBlocked ? (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => {
                  if (shouldAlarm) {
                    unlockAndTriggerDeliveryAlarm();
                  } else {
                    playDeliveryStatusChime({
                      onAutoplayBlocked: (blocked) => setAudioBlocked(blocked),
                    });
                  }
                }}
                className="press-tactile inline-flex items-center gap-1.5 rounded-full border border-[#E9D3A1] bg-[#FFF8EB] px-3 py-1 text-[11px] font-bold text-[#8A5A10] shadow-xs hover:bg-[#FDEFD1] cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5 text-[#B8142C]" aria-hidden="true" />
                <span>Tap to enable sound</span>
              </button>
            </div>
          ) : null}

          {/* Product Thumbnail + Title + Courier Pill */}
          <div className="flex items-center gap-3.5 rounded-2xl border border-[#EFE2CA] bg-[#FFFBF4] p-3">
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-[#E9D3A1] bg-[#F6EFE4]">
              <div
                aria-hidden={showImage}
                className="flex h-full w-full items-center justify-center bg-[#F6EFE4] text-[#B89D72]"
              >
                <Package className="h-8 w-8" aria-hidden="true" />
              </div>
              {showImage && activePhotoUrl ? (
                <img
                  key={activePhotoUrl}
                  src={activePhotoUrl}
                  alt={payload.product_title}
                  loading="eager"
                  decoding="sync"
                  fetchPriority="high"
                  referrerPolicy="no-referrer"
                  onLoad={() => setLoadedSrc(activePhotoUrl)}
                  onError={() => {
                    setFailedSrcs((prev) =>
                      prev.includes(activePhotoUrl) ? prev : [...prev, activePhotoUrl],
                    );
                  }}
                  className={`absolute inset-0 z-10 h-full w-full object-contain ${
                    loadedSrc === activePhotoUrl ? 'bg-[#F6EFE4] opacity-100' : 'bg-transparent'
                  }`}
                />
              ) : null}
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="font-display text-[15px] font-extrabold leading-snug text-[#1A1615] line-clamp-2">
                {payload.product_title}
              </p>

              <div className="flex flex-wrap items-center gap-1.5">
                {payload.courier ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#E6D2A4] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#7A5416]">
                    <Truck className="h-3 w-3 shrink-0 text-[#B8142C]" aria-hidden="true" />
                    <span>{payload.courier}</span>
                  </span>
                ) : null}
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusPillClasses}`}
                >
                  {payload.status}
                </span>
              </div>
            </div>
          </div>

          {/* Highlighted Seller Note Quote Card */}
          {payload.seller_note ? (
            <div className="rounded-2xl border border-[#E9D3A1] border-l-4 border-l-[#D4AF37] bg-[#FFF8EB] px-3.5 py-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#8A6520]">
                <MessageSquareQuote className="h-3.5 w-3.5 shrink-0 text-[#C89322]" aria-hidden="true" />
                <span>Note from Seller</span>
              </div>
              <p className="mt-1 text-[13px] font-medium leading-relaxed text-[#3B3022] break-words">
                &ldquo;{payload.seller_note}&rdquo;
              </p>
            </div>
          ) : null}

          {/* Plain-text fallback for older non-JSON alerts */}
          {!payload.seller_note && payload.fallback_text ? (
            <div className="rounded-2xl border border-[#EFE2CA] bg-[#FFFBF4] px-3.5 py-3 text-[13px] leading-relaxed text-[#3B3330] break-words">
              {payload.fallback_text}
            </div>
          ) : null}

          {/* Bold Full-Width Crimson-Gold Confirmation CTA */}
          <button
            type="button"
            disabled={busy}
            onClick={handleDismiss}
            className="press-tactile flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl border border-[#F5CE62]/80 px-5 text-[15px] font-extrabold text-white shadow-[0_10px_22px_-8px_rgba(142,14,34,0.65)] transition-transform hover:brightness-105 disabled:opacity-65 cursor-pointer"
            style={{
              background: isDelivered
                ? 'linear-gradient(135deg, #177D57 0%, #9E1025 55%, #C89322 100%)'
                : 'linear-gradient(135deg, #8E0E22 0%, #B8142C 58%, #C89322 100%)',
            }}
          >
            {isDelivered ? (
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            ) : (
              <Package className="h-5 w-5 shrink-0" aria-hidden="true" />
            )}
            <span>{ctaLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
