import { ArrowLeft, Check, Clock, Package, ShoppingBag, Sparkles } from 'lucide-react';
import { DEFAULT_COURIER, DEFAULT_ESTIMATED_DELIVERY } from '../../types/domain';
import { CopyButton } from '../CopyButton';
import { JntExpressBadge } from '../JntExpressBadge';

export interface OrderSuccessData {
  orderNumber: string;
  productName: string;
  variantLabel: string | null;
  imageUrl: string | null;
  totalPoints: number;
  remainingBalance: number;
  courier?: string | null;
  estimatedDelivery?: string | null;
  priceLabel?: string | null;
  origin?: string | null;
  currencyLabel?: 'Ticket' | 'Coins' | 'pts';
  paymentMethod?: string | null;
}

interface OrderSuccessViewProps {
  order: OrderSuccessData;
  onViewOrders: () => void;
  onBackToRewards: () => void;
}

export function OrderSuccessView({
  order,
  onViewOrders,
  onBackToRewards,
}: OrderSuccessViewProps) {
  const deliveryEstimate = order.estimatedDelivery?.trim() || DEFAULT_ESTIMATED_DELIVERY;
  const courierLabel = order.courier?.trim() || DEFAULT_COURIER;
  const isJnt =
    courierLabel.toLowerCase().includes('j&t') &&
    !courierLabel.toLowerCase().includes('assigned by seller');
  const isTicket = order.currencyLabel === 'Ticket';

  return (
    <div
      className="fixed inset-y-0 left-1/2 z-50 flex w-full max-w-[430px] -translate-x-1/2 flex-col overflow-y-auto overscroll-y-contain bg-[#FFF9F2] shadow-2xl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-success-title"
    >
      {/* Festive Crimson & Gold Hero Band */}
      <div
        className="relative overflow-hidden px-6 pt-14 pb-10 text-center text-white"
        style={{
          background: 'linear-gradient(155deg, #6E0816 0%, #B8142C 58%, #7A0918 100%)',
        }}
      >
        <button
          type="button"
          onClick={onBackToRewards}
          aria-label="Back to Rewards Shop"
          className="press-tactile absolute top-3 left-3 z-20 inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-full border border-white/85 bg-white px-3 text-[13px] font-bold text-[#7A0918] shadow-md hover:bg-[#FFF5E4] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Back</span>
        </button>
        <div
          className="pointer-events-none absolute left-1/2 top-8 h-48 w-48 -translate-x-1/2 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(255,229,155,0.36) 0%, rgba(212,175,55,0.12) 48%, transparent 72%)',
          }}
          aria-hidden="true"
        />

        <div className="relative z-10 mx-auto flex h-20 w-20 items-center justify-center rounded-full border-4 border-[#FFE59B] bg-gradient-to-br from-[#D4AF37] to-[#9E7217] text-white shadow-[0_0_32px_rgba(255,229,155,0.45)]">
          <Check className="h-10 w-10 stroke-[3]" aria-hidden="true" />
        </div>

        <div className="relative z-10 mt-4 inline-flex items-center gap-1 rounded-full border border-[#FFE59B]/50 bg-black/20 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#FFE59B]">
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          <span>Redemption Confirmed</span>
        </div>

        <h1
          id="order-success-title"
          className="relative z-10 mt-2.5 font-display text-[26px] font-extrabold leading-tight tracking-tight text-white"
        >
          Order Successful!
        </h1>
        <p className="relative z-10 mt-1.5 text-[13px] leading-relaxed text-[#FFF5E4]/90">
          Thank you for redeeming with PINDUODUO PH. Your reward order is now recorded in our queue.
        </p>

        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px]"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, #D4AF37 20%, #FFE59B 50%, #D4AF37 80%, transparent 100%)',
          }}
          aria-hidden="true"
        />
      </div>

      {/* Receipt Content */}
      <div className="flex-1 space-y-4 px-4 pt-5 pb-[max(24px,env(safe-area-inset-bottom))]">
        {/* Order Number + One-Tap Copy */}
        <section className="rounded-2xl border border-[#E9D3A1] bg-white p-4 card-featured-gold">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A97E2F]">
            Order Number
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="font-mono text-[17px] font-extrabold text-[#1A1615] break-all">
              {order.orderNumber}
            </span>
            <CopyButton value={order.orderNumber} label="Copy" />
          </div>
        </section>

        {/* Item Summary (Qty: 1) */}
        <section className="flex items-center gap-3 rounded-2xl border border-[#E9E4E1] bg-white p-4 card-elevated">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#EFE6DC] bg-[#F5F1EE]">
            {order.imageUrl ? (
              <img
                src={order.imageUrl}
                alt={order.productName}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                <ShoppingBag className="h-6 w-6" aria-hidden="true" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-display text-[14px] font-bold text-[#1A1615] line-clamp-2 leading-snug">
              {order.productName}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-[#7A6F6B]">
              {order.variantLabel ? (
                <>
                  <span>{order.variantLabel}</span>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
              <span className="font-semibold text-[#1A1615]">Qty: 1</span>
            </div>
          </div>
        </section>

        {/* Points / Tickets & Payment Summary */}
        <section className="rounded-2xl border border-[#E8DAC0] bg-[#FAF5EA] p-4 space-y-2 text-[13px]">
          {order.paymentMethod ? (
            <div className="mb-1 rounded-xl border border-[#E6C782] bg-[#FFF8E6] px-3 py-2 text-[12px] font-semibold text-[#7A5416]">
              Payment Method: <strong>{order.paymentMethod}</strong>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2 text-[#5E4E33]">
            <span>
              {isTicket || order.currencyLabel === 'Coins'
                ? 'Tickets Used'
                : 'Points Deducted'}
            </span>
            <span className="font-display text-[16px] font-extrabold text-[#B8142C] tabular-nums">
              {isTicket || order.currencyLabel === 'Coins'
                ? `-${order.totalPoints.toLocaleString()} ${order.totalPoints === 1 ? 'Ticket' : 'Tickets'}`
                : `-${order.totalPoints.toLocaleString()} pts`}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-[#E8DAC0] pt-2 text-[#5E4E33]">
            <span>
              {isTicket || order.currencyLabel === 'Coins'
                ? 'Remaining Tickets'
                : 'Remaining Balance'}
            </span>
            <span className="font-display text-[15px] font-bold text-[#1A1615] tabular-nums">
              {isTicket || order.currencyLabel === 'Coins'
                ? `${order.remainingBalance.toLocaleString()} ${order.remainingBalance === 1 ? 'Ticket' : 'Tickets'}`
                : `${order.remainingBalance.toLocaleString()} ${order.currencyLabel ?? 'pts'}`}
            </span>
          </div>
        </section>

        {/* Courier & Delivery Estimate Notice */}
        <section className="rounded-2xl border border-[#E9D3A1] bg-[#FFFDF4] p-4 space-y-2.5 text-[12px] leading-relaxed text-[#5E4E33]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE3C6] pb-2.5">
            <div className="flex items-center gap-2">
              {isJnt ? <JntExpressBadge compact /> : null}
              <span className="font-semibold text-[#1A1615]">{courierLabel}</span>
            </div>
            <span className="inline-flex items-center rounded-full border border-[#A8DDC6] bg-[#0F7B55] px-2.5 py-0.5 text-[10px] font-bold text-white">
              Free Delivery
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#A97E2F]" aria-hidden="true" />
            <p>
              <strong className="font-bold text-[#7A5416]">{deliveryEstimate}</strong>
              {order.origin ? ` (${order.origin})` : ''} — This is an estimate only and not a
              guaranteed exact delivery date. You can track live status updates anytime in My
              Orders.
            </p>
          </div>
        </section>

        {/* Action Buttons */}
        <div className="space-y-2.5 pt-2">
          <button
            type="button"
            onClick={onViewOrders}
            className="btn-shimmer-gold press-tactile flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-5 text-[14px] font-bold text-white shadow-sm hover:brightness-105 cursor-pointer"
          >
            <Package className="h-4 w-4" aria-hidden="true" />
            <span>View My Orders</span>
          </button>

          <button
            type="button"
            onClick={onBackToRewards}
            className="press-tactile flex min-h-[46px] w-full items-center justify-center rounded-xl border border-[#E9D3A1] bg-white px-5 text-[14px] font-semibold text-[#7A0918] hover:bg-[#FFF9EE] cursor-pointer"
          >
            Back to Rewards
          </button>
        </div>
      </div>
    </div>
  );
}
