import { Ticket } from 'lucide-react';

interface TicketBadgeProps {
  count: number;
  variant?: 'hero' | 'card' | 'pill' | 'compact';
  subtitle?: string;
  className?: string;
}

export function formatTicketCount(count: number): string {
  const safe = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  return `${safe.toLocaleString()} ${safe === 1 ? 'Ticket' : 'Tickets'}`;
}

/**
 * Sleek perforated gold-and-crimson Ticket card badge for Promo access.
 */
export function TicketBadge({
  count,
  variant = 'card',
  subtitle = 'Unlocks all Promo items',
  className = '',
}: TicketBadgeProps) {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;

  if (variant === 'pill') {
    return (
      <span
        className={`relative inline-flex items-center gap-1.5 overflow-hidden rounded-full border border-[#FFE59B]/80 bg-gradient-to-r from-[#8E0E22] via-[#B8142C] to-[#7A0918] px-3 py-1 text-[11px] font-bold text-[#FFF5E4] shadow-sm tabular-nums ${className}`}
      >
        <Ticket className="h-3.5 w-3.5 shrink-0 text-[#FFE59B]" aria-hidden="true" />
        <span>{formatTicketCount(safeCount)}</span>
      </span>
    );
  }

  if (variant === 'compact') {
    return (
      <div
        className={`relative overflow-hidden rounded-2xl border border-[#D4AF37] bg-gradient-to-br from-[#FFF9E8] via-[#FCECC0] to-[#F3D999] px-2.5 py-3 text-[#6E0816] shadow-xs ${className}`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -left-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border border-[#D4AF37] bg-[#FFFDF9]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border border-[#D4AF37] bg-[#FFFDF9]"
        />
        <p className="inline-flex items-center justify-center gap-0.5 text-[10px] font-bold text-[#8E0E22]">
          <Ticket className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Tickets</span>
        </p>
        <p className="mt-0.5 font-display text-[18px] font-extrabold text-[#6E0816] tabular-nums">
          {safeCount.toLocaleString()}
        </p>
        <p className="mt-0.5 text-[9px] font-semibold text-[#7A4D05]">
          {safeCount === 1 ? '1 Ticket' : 'Promo pass'}
        </p>
      </div>
    );
  }

  if (variant === 'hero') {
    return (
      <div
        className={`relative overflow-hidden rounded-xl border border-[#FFE59B]/65 bg-gradient-to-br from-[#D4AF37]/30 via-[#B88924]/25 to-[#7A0918]/40 p-3 shadow-inner ${className}`}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -left-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-[#8E0E22]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-[#8E0E22]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-2 left-[calc(100%-18px)] border-l border-dashed border-[#FFE59B]/40"
        />
        <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#FFE59B]">
          <Ticket className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Promo Tickets</span>
        </p>
        <p className="mt-1 font-display text-[26px] font-extrabold leading-none tabular-nums text-[#FFFDF5] drop-shadow-[0_2px_10px_rgba(255,229,155,0.3)]">
          {safeCount.toLocaleString()}
        </p>
        <p className="mt-1 text-[10px] font-medium text-[#FFF5E4]/90 truncate">
          {safeCount >= 1 ? `${formatTicketCount(safeCount)} · Unlocked` : subtitle}
        </p>
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-[#D4AF37] bg-gradient-to-br from-[#FFF9E8] via-[#F9E7B6] to-[#F1D38C] p-3.5 text-[#6E0816] shadow-sm ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-2 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border border-[#D4AF37] bg-[#FFF9F2]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-2 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full border border-[#D4AF37] bg-[#FFF9F2]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 top-[54%] border-t border-dashed border-[#B88924]/35"
      />
      <p className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#8E0E22]">
        <Ticket className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Tickets Balance</span>
      </p>
      <p className="mt-1 font-display text-[22px] font-extrabold leading-none tabular-nums text-[#6E0816]">
        {formatTicketCount(safeCount)}
      </p>
      <p className="mt-1.5 text-[10px] font-semibold text-[#7A4D05]">
        {safeCount >= 1 ? '₱45 Promo unlocked' : subtitle}
      </p>
    </div>
  );
}
