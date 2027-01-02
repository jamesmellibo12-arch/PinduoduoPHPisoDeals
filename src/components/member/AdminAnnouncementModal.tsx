import { useEffect, useMemo, type CSSProperties } from 'react';
import { Clock, Megaphone, Sparkles, X } from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { playAnnouncementBellSound } from '../../lib/soundEffects';
import { type NotificationItem } from '../../types/domain';

interface AdminAnnouncementModalProps {
  notification: NotificationItem | null;
  busy?: boolean;
  onAcknowledge: (notification: NotificationItem) => void | Promise<void>;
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

const CONFETTI_COLORS = ['#FFE28A', '#F5B301', '#FFFDF9', '#FF5A73', '#C21833', '#F7D260'];

function formatAnnouncementTimestamp(iso: string): string {
  try {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toLocaleString('en-PH', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function AdminAnnouncementModal({
  notification,
  busy = false,
  onAcknowledge,
}: AdminAnnouncementModalProps) {
  useBackNavigation(
    Boolean(notification) && !busy,
    () => {
      if (notification) {
        void onAcknowledge(notification);
      }
    },
    30,
  );

  useEffect(() => {
    if (!notification) return;
    playAnnouncementBellSound();
  }, [notification?.id]);

  const confettiPieces = useMemo<ConfettiPiece[]>(
    () =>
      Array.from({ length: 24 }, (_, idx) => {
        const angle = (Math.PI * 2 * idx) / 24 + (idx % 2 === 0 ? 0.08 : -0.08);
        const dist = 90 + (idx % 4) * 28;
        return {
          id: idx,
          tx: `${Math.round(Math.cos(angle) * dist)}px`,
          ty: `${Math.round(Math.sin(angle) * dist - 40)}px`,
          rot: `${(idx % 2 === 0 ? 1 : -1) * (180 + (idx % 5) * 60)}deg`,
          delay: `${(idx % 6) * 0.04}s`,
          color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
          size: idx % 3 === 0 ? 'h-2.5 w-2.5' : 'h-2 w-3.5',
          rounded: idx % 3 === 0,
        };
      }),
    [],
  );

  if (!notification) return null;

  return (
    <div
      className="fixed inset-0 z-[92] mx-auto flex w-full max-w-[430px] items-center justify-center bg-[#3A040C]/70 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="official-announcement-title"
    >
      <div className="checkin-modal-pop relative w-full max-w-[360px] overflow-hidden rounded-3xl border-2 border-[#F5B301] bg-[#FFFDF9] shadow-[0_28px_72px_-16px_rgba(104,7,21,0.72)]">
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

        {/* Top-Right Close Button */}
        <button
          type="button"
          disabled={busy}
          onClick={() => void onAcknowledge(notification)}
          aria-label="Close official announcement"
          className="absolute right-3 top-3 z-30 flex h-9 w-9 items-center justify-center rounded-full border border-[#FFE28A]/50 bg-black/20 text-white hover:bg-black/35 transition-colors cursor-pointer disabled:opacity-60"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Royal Crimson & Gold Header */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#680715] via-[#9E1025] to-[#C21833] px-5 pt-7 pb-6 text-center text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 left-1/2 h-44 w-44 -translate-x-1/2 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(255,226,138,0.4) 0%, rgba(245,179,1,0.14) 52%, transparent 74%)',
            }}
          />

          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-5 top-8 text-[18px] animate-bounce"
          >
            🎉
          </span>
          <Sparkles
            aria-hidden="true"
            className="pointer-events-none absolute right-7 bottom-7 h-4 w-4 text-[#FFE28A] animate-pulse"
          />

          <div className="relative z-10 mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-[#FFE28A] bg-gradient-to-br from-[#FFE28A] via-[#F5B301] to-[#C98E00] text-[#680715] shadow-[0_12px_26px_-8px_rgba(0,0,0,0.45)]">
            <Megaphone className="h-8 w-8 stroke-[2.2]" aria-hidden="true" />
          </div>

          <p className="relative z-10 mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#FFE28A]/65 bg-black/20 px-3 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#FFE28A]">
            <span>🎉</span>
            <span>Official Announcement</span>
          </p>

          <h2
            id="official-announcement-title"
            className="relative z-10 mt-2 font-display text-[19px] font-extrabold leading-snug text-white break-words"
          >
            {notification.title || 'Important Update'}
          </h2>
        </div>

        {/* Metallic Gold Divider */}
        <div
          aria-hidden="true"
          className="h-[3px] w-full bg-gradient-to-r from-[#680715] via-[#FFE28A] to-[#680715]"
        />

        {/* Warm Ivory Message Body */}
        <div className="bg-[#FFFDF9] px-5 py-5 space-y-4">
          <div className="max-h-[40vh] overflow-y-auto overscroll-y-contain rounded-2xl border border-[#F5B301]/45 bg-white px-4 py-3.5 text-left shadow-xs">
            <p className="whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-[#2C1A1D]">
              {notification.body}
            </p>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#7A5416]">
            <Clock className="h-3.5 w-3.5 shrink-0 text-[#F5B301]" aria-hidden="true" />
            <span>{formatAnnouncementTimestamp(notification.created_at)}</span>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void onAcknowledge(notification)}
            className="btn-shimmer-gold press-tactile flex h-12 w-full items-center justify-center rounded-xl border border-[#FFE28A] bg-gradient-to-br from-[#680715] via-[#9E1025] to-[#C21833] text-[15px] font-bold text-white shadow-[0_8px_20px_-8px_rgba(104,7,21,0.65)] hover:brightness-110 disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Saving…' : 'Got It'}
          </button>
        </div>
      </div>
    </div>
  );
}
