import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  MessageSquareQuote,
  Package,
  PackageCheck,
  Truck,
  Volume2,
  X,
} from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import {
  getSoundEnabled,
  startDeliveryAlarm,
  stopDeliveryAlarm,
  subscribeSoundPreference,
  unlockAndTriggerDeliveryAlarm,
} from '../../lib/soundEffects';
import { type NotificationItem } from '../../types/domain';
import { sanitizeExternalUrl } from '../../utils/urlSafety';

export interface DeliveryAlertPayload {
  order_id: string | null;
  status: 'Out for Delivery' | 'Delivered';
  raw_status: string;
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
  onAcknowledge: (notification: NotificationItem) => void | Promise<void>;
}

function normalizeStatusLabel(raw: string, fallbackTitle = '', fallbackBody = ''): 'Out for Delivery' | 'Delivered' {
  const combined = `${raw} ${fallbackTitle} ${fallbackBody}`.toLowerCase();
  if (combined.includes('delivered') || combined.includes('received') || combined.includes('completed')) {
    return 'Delivered';
  }
  return 'Out for Delivery';
}

function readOptionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Safely parses `notification.body` as JSON matching
 * `{ order_id, status, product_title, product_photo, courier, seller_note, source_table }`,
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

        return {
          order_id: readOptionalString(parsed.order_id),
          status,
          raw_status: rawStatus || status,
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
    product_title: fallbackTitle?.trim() || (status === 'Delivered' ? 'Order Delivered' : 'Order Out for Delivery'),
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
  parts.push(
    parsed.status === 'Delivered'
      ? `${parsed.product_title} has been delivered.`
      : `${parsed.product_title} is now Out for Delivery.`,
  );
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
  onAcknowledge,
}: DeliveryAlertModalProps) {
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => getSoundEnabled());
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const closingRef = useRef(false);

  const payload = notification
    ? parseDeliveryAlertBody(notification.body, notification.title)
    : null;
  const isDelivered = payload?.status === 'Delivered';

  useEffect(() => {
    closingRef.current = false;
    setImageLoaded(false);
    setImageFailed(false);
  }, [notification?.id]);

  // Manage repeating Web Audio delivery alarm chime and header sound toggle
  useEffect(() => {
    if (!notification) {
      stopDeliveryAlarm();
      setAudioBlocked(false);
      return;
    }

    const enabled = getSoundEnabled();
    setSoundEnabledState(enabled);
    if (enabled) {
      startDeliveryAlarm({
        onAutoplayBlocked: (blocked) => setAudioBlocked(blocked),
      });
    } else {
      stopDeliveryAlarm();
      setAudioBlocked(false);
    }

    const unsubscribe = subscribeSoundPreference((nextEnabled) => {
      setSoundEnabledState(nextEnabled);
      if (nextEnabled) {
        startDeliveryAlarm({
          onAutoplayBlocked: (blocked) => setAudioBlocked(blocked),
        });
      } else {
        stopDeliveryAlarm();
        setAudioBlocked(false);
      }
    });

    return () => {
      unsubscribe();
      stopDeliveryAlarm();
    };
  }, [notification]);

  // If browser blocked autoplay before first gesture, start alarm on next tap anywhere
  useEffect(() => {
    if (!notification || !soundEnabled || !audioBlocked) return;

    const handleFirstGesture = () => {
      unlockAndTriggerDeliveryAlarm();
    };

    window.addEventListener('pointerdown', handleFirstGesture, { once: true, passive: true });
    window.addEventListener('touchstart', handleFirstGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('touchstart', handleFirstGesture);
    };
  }, [notification, soundEnabled, audioBlocked]);

  const handleDismiss = useCallback(() => {
    if (!notification || closingRef.current || busy) return;
    closingRef.current = true;
    stopDeliveryAlarm();
    setAudioBlocked(false);
    void onAcknowledge(notification);
  }, [busy, notification, onAcknowledge]);

  useBackNavigation(Boolean(notification), handleDismiss);

  if (!notification || !payload) return null;

  const showImage = Boolean(payload.product_photo && !imageFailed);

  return (
    <div
      className="fixed inset-0 z-[90] mx-auto flex w-full max-w-[430px] items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delivery-alert-title"
      aria-describedby="delivery-alert-desc"
    >
      <div className="relative w-full overflow-hidden rounded-[28px] border-2 border-[#D4AF37]/85 bg-[#FFFDF9] shadow-[0_24px_60px_-14px_rgba(62,4,14,0.65)]">
        {/* Royal-Crimson & Gold Header Band */}
        <div
          className="relative px-5 pt-6 pb-5 text-center text-white"
          style={{
            background: isDelivered
              ? 'linear-gradient(155deg, #6E0816 0%, #9E1025 58%, #156246 100%)'
              : 'linear-gradient(155deg, #6E0816 0%, #B8142C 62%, #8A0B1D 100%)',
          }}
        >
          {/* Decorative top gold hairline */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#C89322] via-[#F7DC88] to-[#C89322]"
          />

          {/* Top-right Close (X) */}
          <button
            type="button"
            disabled={busy}
            onClick={handleDismiss}
            aria-label="Close delivery alert"
            className="press-tactile absolute top-3.5 right-3.5 flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-white/15 text-white hover:bg-white/25 disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>

          {/* Animated Pulsing Status Icon Badge */}
          <div className="relative mx-auto mb-3 flex h-16 w-16 items-center justify-center">
            <span
              aria-hidden="true"
              className={`absolute inset-0 rounded-full animate-ping opacity-35 ${
                isDelivered ? 'bg-[#5BE3B0]' : 'bg-[#F7DC88]'
              }`}
            />
            <span
              className={`relative flex h-16 w-16 items-center justify-center rounded-full border-2 border-white/80 shadow-lg ${
                isDelivered
                  ? 'bg-gradient-to-br from-[#23966C] via-[#187A56] to-[#D4AF37]'
                  : 'bg-gradient-to-br from-[#F7DC88] via-[#E5B84B] to-[#C08B1F]'
              }`}
            >
              {isDelivered ? (
                <PackageCheck className="h-8 w-8 text-white drop-shadow-sm" aria-hidden="true" />
              ) : (
                <Truck className="h-8 w-8 text-[#5C0813] drop-shadow-sm" aria-hidden="true" />
              )}
            </span>
          </div>

          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#FCE6AA]">
            {isDelivered ? 'Parcel Delivered' : 'Live Delivery Alert'}
          </p>
          <h2
            id="delivery-alert-title"
            className="mt-1 font-display text-[21px] font-extrabold leading-tight text-white"
          >
            {isDelivered ? 'Your Order Has Arrived!' : 'Out for Delivery Now!'}
          </h2>
        </div>

        {/* Body */}
        <div id="delivery-alert-desc" className="space-y-4 px-5 pt-5 pb-5">
          {/* Autoplay Blocked Sound Prompt */}
          {soundEnabled && audioBlocked ? (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => unlockAndTriggerDeliveryAlarm()}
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
              {showImage ? (
                <>
                  {!imageLoaded ? (
                    <div
                      aria-hidden="true"
                      className="skeleton-ivory absolute inset-0 rounded-2xl"
                    />
                  ) : null}
                  <img
                    src={payload.product_photo ?? ''}
                    alt={payload.product_title}
                    referrerPolicy="no-referrer"
                    onLoad={() => setImageLoaded(true)}
                    onError={() => {
                      setImageFailed(true);
                      setImageLoaded(true);
                    }}
                    className={`h-full w-full object-cover transition-opacity duration-200 ${
                      imageLoaded ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                </>
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-[#F6EFE4] text-[#B89D72]">
                  <Package className="h-8 w-8" aria-hidden="true" />
                </div>
              )}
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
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    isDelivered
                      ? 'border border-[#A8DDC6] bg-[#EAF7F1] text-[#0F7B55]'
                      : 'border border-[#F2CFD4] bg-[#FDF2F3] text-[#B8142C]'
                  }`}
                >
                  {isDelivered ? 'Delivered' : 'Out for Delivery'}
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
              <Truck className="h-5 w-5 shrink-0" aria-hidden="true" />
            )}
            <span>{isDelivered ? 'Confirm Received' : 'Got It, Thank You'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
