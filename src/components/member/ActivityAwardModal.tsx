import { Gift, Sparkles, X } from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { type NotificationItem } from '../../types/domain';

interface ActivityAwardModalProps {
  notification: NotificationItem | null;
  busy?: boolean;
  onAcknowledge: (notification: NotificationItem) => Promise<void>;
}

interface ExtractedAward {
  amount: number;
  currency: 'Points' | 'Tickets';
}

function extractAward(notification: NotificationItem): ExtractedAward | null {
  const combined = `${notification.title} ${notification.body}`;
  const coinPlus = combined.match(/\+\s*(\d{1,7})\s*(?:coins?|tickets?)\b/i);
  if (coinPlus?.[1]) {
    const val = Number(coinPlus[1]);
    if (Number.isFinite(val) && val > 0) return { amount: val, currency: 'Tickets' };
  }
  const coinWorded = combined.match(/\b(\d{1,7})\s*(?:coins?|tickets?)\b/i);
  if (coinWorded?.[1]) {
    const val = Number(coinWorded[1]);
    if (Number.isFinite(val) && val > 0) return { amount: val, currency: 'Tickets' };
  }
  const plusMatch = combined.match(/\+\s*(\d{1,7})\s*(?:pts?|points?)\b/i);
  if (plusMatch?.[1]) {
    const val = Number(plusMatch[1]);
    if (Number.isFinite(val) && val > 0) return { amount: val, currency: 'Points' };
  }
  const wordedMatch = combined.match(/\b(\d{1,7})\s*(?:pts?|points?)\b/i);
  if (wordedMatch?.[1]) {
    const val = Number(wordedMatch[1]);
    if (Number.isFinite(val) && val > 0) return { amount: val, currency: 'Points' };
  }
  return null;
}

export function ActivityAwardModal({
  notification,
  busy = false,
  onAcknowledge,
}: ActivityAwardModalProps) {
  useBackNavigation(
    Boolean(notification) && !busy,
    () => {
      if (notification) {
        void onAcknowledge(notification);
      }
    },
    30,
  );

  if (!notification) return null;

  const award = extractAward(notification);

  return (
    <div
      className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="activity-award-modal-title"
    >
      <div className="animate-fade-up relative w-full overflow-hidden rounded-3xl border-2 border-[#E6C782] bg-[#FFFDF9] shadow-[0_24px_64px_-18px_rgba(122,9,24,0.55)]">
        {/* Top-right X close button */}
        <button
          type="button"
          disabled={busy}
          onClick={() => void onAcknowledge(notification)}
          aria-label="Close reward pop-up"
          className="absolute right-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-black/20 text-white hover:bg-black/35 transition-colors cursor-pointer disabled:opacity-60"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Festive Crimson & Gold Header */}
        <div
          className="relative overflow-hidden px-6 pt-8 pb-6 text-center text-white"
          style={{
            background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 58%, #8C0C1F 100%)',
          }}
        >
          <div
            className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 h-40 w-40 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(255,229,155,0.34) 0%, rgba(212,175,55,0.08) 52%, transparent 74%)',
            }}
            aria-hidden="true"
          />

          <div className="relative z-10 mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-[#FFE59B]/80 bg-gradient-to-br from-[#F2D58A] to-[#C89B2D] text-[#7A0918] shadow-[0_10px_24px_-8px_rgba(0,0,0,0.45)]">
            <Gift className="h-8 w-8" aria-hidden="true" />
          </div>

          <p className="relative z-10 mt-3 inline-flex items-center gap-1 rounded-full border border-[#FFE59B]/50 bg-white/10 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#FFE59B]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>{award?.currency === 'Tickets' ? 'Tickets Received' : 'Reward Received'}</span>
          </p>

          {award !== null ? (
            <p className="relative z-10 mt-2.5 font-display text-[28px] font-bold leading-tight text-[#FFF9EE] tabular-nums drop-shadow-[0_2px_10px_rgba(212,175,55,0.35)]">
              Congratulations! You earned +{award.amount.toLocaleString()} {award.currency}
            </p>
          ) : (
            <p className="relative z-10 mt-2.5 font-display text-[26px] font-bold leading-tight text-[#FFF9EE]">
              Congratulations! Reward Awarded
            </p>
          )}
        </div>

        {/* Gold Divider Strip */}
        <div
          className="h-[3px] w-full"
          style={{
            background:
              'linear-gradient(90deg, #B88B28 0%, #FFE59B 50%, #B88B28 100%)',
          }}
          aria-hidden="true"
        />

        {/* Body Content */}
        <div className="px-6 pt-5 pb-6 text-center space-y-4">
          <div className="space-y-1.5">
            <h2
              id="activity-award-modal-title"
              className="font-display text-[18px] font-bold text-[#1A1615]"
            >
              {notification.title}
            </h2>
            {notification.body ? (
              <p className="text-[13px] leading-relaxed text-[#5E5552]">{notification.body}</p>
            ) : null}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void onAcknowledge(notification)}
            className="press-tactile min-h-[46px] w-full rounded-xl bg-gradient-to-b from-[#C61A33] to-[#990F23] px-5 text-[14px] font-bold text-white shadow-[0_8px_20px_-8px_rgba(153,15,35,0.55)] hover:brightness-105 disabled:opacity-60 transition-all cursor-pointer"
          >
            {busy ? 'Saving…' : 'OK'}
          </button>
        </div>
      </div>
    </div>
  );
}
