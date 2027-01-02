import { useEffect, useMemo } from 'react';
import { Check, Package, ShoppingBag, Sparkles, X } from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { playOrderCelebrationSound } from '../../lib/soundEffects';

export interface OrderCelebrationData {
  productName: string;
  productImage?: string | null;
  orderNumber?: string | null;
  paymentSummary: string;
  storeBadge?: string;
}

interface OrderPlacedCelebrationModalProps {
  open: boolean;
  data: OrderCelebrationData | null;
  onViewOrders: () => void;
  onClose: () => void;
}

interface ConfettiPiece {
  id: number;
  tx: string;
  ty: string;
  rot: string;
  delay: string;
  color: string;
  size: string;
  rounded: boolean;
}

const CONFETTI_COLORS = [
  '#FFE59B',
  '#D4AF37',
  '#B8142C',
  '#FFF7E2',
  '#F5B301',
  '#E63950',
];

export function OrderPlacedCelebrationModal({
  open,
  data,
  onViewOrders,
  onClose,
}: OrderPlacedCelebrationModalProps) {
  useBackNavigation(open, onClose, 30);

  useEffect(() => {
    if (!open || !data) return;
    playOrderCelebrationSound();
  }, [open, data]);

  const confettiPieces = useMemo<ConfettiPiece[]>(
    () =>
      Array.from({ length: 24 }, (_, idx) => {
        const angle = (Math.PI * 2 * idx) / 24 + (idx % 2 === 0 ? 0.1 : -0.1);
        const dist = 95 + (idx % 4) * 32;
        const tx = `${Math.round(Math.cos(angle) * dist)}px`;
        const ty = `${Math.round(Math.sin(angle) * dist - 40)}px`;
        const rot = `${(idx % 2 === 0 ? 1 : -1) * (180 + (idx % 5) * 65)}deg`;
        return {
          id: idx,
          tx,
          ty,
          rot,
          delay: `${(idx % 6) * 0.045}s`,
          color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
          size: idx % 3 === 0 ? 'h-2.5 w-2.5' : 'h-2 w-3.5',
          rounded: idx % 3 === 0,
        };
      }),
    [],
  );

  if (!open || !data) return null;

  return (
    <div
      className="fixed inset-0 z-[90] mx-auto flex w-full max-w-[430px] items-center justify-center bg-black/65 px-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-celebration-title"
      onClick={onClose}
    >
      <div
        className="checkin-modal-pop relative w-full max-w-[360px] overflow-hidden rounded-3xl border-2 border-[#F5B301] bg-[#FFFDF9] shadow-[0_24px_60px_-12px_rgba(104,7,21,0.72)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Confetti Burst Layer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-16 z-20 h-0 w-0"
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
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        {/* Crimson & Gold Celebration Header */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#680715] via-[#9E1025] to-[#C21833] px-5 pt-7 pb-6 text-center text-white">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-5 top-8 text-[18px] animate-bounce"
          >
            🎉
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close celebration"
            className="absolute right-3 top-3 z-30 flex h-8 w-8 items-center justify-center rounded-full border border-[#FFE28A]/50 bg-black/25 text-white hover:bg-black/40 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>

          <div
            className="pointer-events-none absolute left-1/2 top-3 h-40 w-40 -translate-x-1/2 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(255,226,138,0.44) 0%, rgba(245,179,1,0.16) 50%, transparent 72%)',
            }}
            aria-hidden="true"
          />

          <div className="checkin-gift-emblem relative z-10 mx-auto flex h-16 w-16 items-center justify-center rounded-full border-4 border-[#FFE28A] bg-gradient-to-br from-[#FFE28A] via-[#F5B301] to-[#C98E00] text-[#680715] shadow-lg">
            <Check className="h-9 w-9 stroke-[3]" aria-hidden="true" />
          </div>

          <div className="relative z-10 mt-3 inline-flex items-center gap-1 rounded-full border border-[#FFE28A] bg-black/20 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FFE28A]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>{data.storeBadge || 'Order Confirmed'}</span>
          </div>

          <h2
            id="order-celebration-title"
            className="relative z-10 mt-2 font-display text-[22px] font-extrabold leading-tight text-white"
          >
            Order Placed Successfully! 🎉
          </h2>
          {data.orderNumber ? (
            <p className="relative z-10 mt-1 font-mono text-[11px] font-semibold text-[#FFF5E4]/90">
              {data.orderNumber}
            </p>
          ) : null}

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px]"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, #D4AF37 22%, #FFE59B 50%, #D4AF37 78%, transparent 100%)',
            }}
          />
        </div>

        {/* Body: Product Preview + Payment Summary + View My Orders */}
        <div className="space-y-3.5 p-4">
          <div className="flex items-center gap-3 rounded-2xl border border-[#EFE2CA] bg-[#FFFBF4] p-3">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#E9D3A1] bg-white">
              {data.productImage ? (
                <img
                  src={data.productImage}
                  alt={data.productName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                  <ShoppingBag className="h-6 w-6" aria-hidden="true" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-display text-[14px] font-bold text-[#1A1615] line-clamp-2 leading-snug">
                {data.productName}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E6C782] bg-gradient-to-br from-[#FFF8E6] to-[#FAF0DA] px-3.5 py-2.5 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#9A6E18]">
              Payment Summary
            </p>
            <p className="mt-1 text-[12px] font-bold leading-snug text-[#7A0918]">
              {data.paymentSummary}
            </p>
          </div>

          <div className="space-y-2 pt-0.5">
            <button
              type="button"
              onClick={onViewOrders}
              className="btn-shimmer-gold press-tactile flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-5 text-[14px] font-extrabold text-white shadow-md hover:brightness-105 cursor-pointer"
            >
              <Package className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>View My Orders</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="press-tactile flex min-h-[38px] w-full items-center justify-center rounded-xl border border-[#E9D3A1] bg-white px-4 text-[12px] font-bold text-[#7A5416] hover:bg-[#FFF9EE] cursor-pointer"
            >
              View Receipt
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
