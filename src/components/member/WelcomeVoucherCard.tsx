import { AlertCircle, Gift, Sparkles, Star, Ticket, X } from 'lucide-react';
import { type WelcomeVoucherSettings } from '../../types/domain';

export const WELCOME_VOUCHER_POPUP_KEY = 'pdd_show_welcome_voucher_popup';

interface WelcomeVoucherTicketProps {
  settings: Pick<WelcomeVoucherSettings, 'title' | 'subtitle' | 'bonus_points' | 'bonus_coins'>;
  claiming?: boolean;
  error?: string | null;
  preview?: boolean;
  onClaim?: () => void;
}

/**
 * Festive Lazada-style crimson-and-gold perforated Welcome Voucher ticket.
 * Used on Member Home (right under Daily Check-In), inside the post-register
 * surprise pop-up, and as a live preview in the Seller editor.
 */
export function WelcomeVoucherTicket({
  settings,
  claiming = false,
  error = null,
  preview = false,
  onClaim,
}: WelcomeVoucherTicketProps) {
  const title = settings.title?.trim() || 'Welcome Gift Voucher!';
  const subtitle =
    settings.subtitle?.trim() ||
    'Thank you for joining PINDUODUO PH! Claim your one-time starter bonus.';
  const bonusPoints = Math.max(0, Math.round(Number(settings.bonus_points) || 0));
  const bonusCoins = Math.max(0, Math.round(Number(settings.bonus_coins) || 0));

  return (
    <section
      aria-label={title}
      className="relative overflow-hidden rounded-2xl border-2 border-[#E5C158] bg-gradient-to-br from-[#8F0E21] via-[#B8142C] to-[#6E0816] text-white shadow-[0_14px_30px_-14px_rgba(122,9,24,0.65)]"
    >
      {/* Subtle CSS sparkle accents */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-5 top-3 h-2 w-2 rounded-full bg-[#FFE59B]/80 animate-pulse"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-14 top-7 h-1.5 w-1.5 rounded-full bg-white/70 animate-pulse"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-10 bottom-14 h-1.5 w-1.5 rounded-full bg-[#FFE59B]/65 animate-pulse"
      />

      {/* Top gold ribbon edge */}
      <div
        className="h-[3px] w-full"
        style={{
          background:
            'linear-gradient(90deg, #D4AF37 0%, #FFF0B8 50%, #D4AF37 100%)',
        }}
        aria-hidden="true"
      />

      {/* Perforated ticket side notches */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-3 top-[58%] h-6 w-6 -translate-y-1/2 rounded-full border border-[#E5C158] bg-[#FBF6EE]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-3 top-[58%] h-6 w-6 -translate-y-1/2 rounded-full border border-[#E5C158] bg-[#FBF6EE]"
      />

      <div className="relative z-10 p-4 space-y-3">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#FFE59B]/65 bg-gradient-to-br from-[#F6D574] to-[#B8861B] text-[#6E0816] shadow-md">
            <Gift className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="inline-flex items-center gap-1 rounded-full border border-[#FFE59B]/45 bg-black/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FFE59B]">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>One-Time Welcome Bonus</span>
            </p>
            <h3 className="mt-1.5 font-display text-[17px] font-extrabold leading-tight text-white">
              {title}
            </h3>
            <p className="mt-1 text-[12px] leading-relaxed text-[#FFF5E4]/90">
              {subtitle}
            </p>
          </div>
        </div>

        {/* Reward Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FFE59B]/70 bg-white/15 px-3 py-1 text-[12px] font-extrabold text-[#FFF9EE] tabular-nums">
            <Star className="h-3.5 w-3.5 text-[#FFE59B]" aria-hidden="true" />
            <span>+{bonusPoints.toLocaleString()} Points</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FFE59B]/70 bg-[#D4AF37]/25 px-3 py-1 text-[12px] font-extrabold text-[#FFFDF5] tabular-nums">
            <Ticket className="h-3.5 w-3.5 text-[#FFE59B]" aria-hidden="true" />
            <span>+{bonusCoins.toLocaleString()} Tickets</span>
          </span>
        </div>

        {/* Dashed perforation divider */}
        <div className="border-t border-dashed border-[#FFE59B]/55" aria-hidden="true" />

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-white/35 bg-black/25 px-3 py-2 text-[12px] text-[#FFF5E4]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FFE59B]" aria-hidden="true" />
            <p className="leading-snug">{error}</p>
          </div>
        ) : null}

        <button
          type="button"
          disabled={claiming || preview}
          onClick={onClaim}
          className="btn-shimmer-gold press-tactile flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[#FFE59B]/80 bg-gradient-to-b from-[#FFFDF7] to-[#F7E09E] px-5 text-[14px] font-extrabold text-[#7A0918] shadow-md hover:brightness-105 disabled:opacity-65 cursor-pointer"
        >
          <Gift className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{claiming ? 'Claiming Voucher…' : 'Claim Voucher'}</span>
        </button>
      </div>
    </section>
  );
}

interface WelcomeVoucherPopupModalProps {
  open: boolean;
  settings: WelcomeVoucherSettings | null;
  claiming: boolean;
  error: string | null;
  onClaim: () => void;
  onClose: () => void;
}

/**
 * Festive post-registration surprise pop-up modal.
 * Closing via X hides only the modal and keeps the exact same ticket visible
 * on Member Home right under Daily Check-In until claimed.
 */
export function WelcomeVoucherPopupModal({
  open,
  settings,
  claiming,
  error,
  onClaim,
  onClose,
}: WelcomeVoucherPopupModalProps) {
  if (!open || !settings || !settings.is_enabled) return null;

  return (
    <div
      className="fixed inset-0 z-[70] mx-auto flex w-full max-w-[430px] items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome Gift Voucher"
    >
      <div className="relative w-full max-w-[380px] animate-fade-up">
        <button
          type="button"
          disabled={claiming}
          onClick={onClose}
          aria-label="Close welcome voucher pop-up"
          className="absolute -right-2 -top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#E5C158] bg-white text-[#7A0918] shadow-lg hover:bg-[#FFF5E4] disabled:opacity-60 cursor-pointer"
        >
          <X className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
        </button>

        <WelcomeVoucherTicket
          settings={settings}
          claiming={claiming}
          error={error}
          onClaim={onClaim}
        />

        <p className="mt-2.5 text-center text-[11px] font-medium text-white/85">
          Tap <strong>X</strong> to save this voucher on your Home screen for later.
        </p>
      </div>
    </div>
  );
}
