import { useEffect, useMemo, type CSSProperties } from 'react';
import { Gift, Sparkles, Ticket, X } from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { playGiftCodeCelebrationSound } from '../../lib/soundEffects';

export interface GiftCodeCelebrationData {
  code: string;
  pointsAwarded: number;
  newBalance: number;
}

interface GiftCodeCelebrationModalProps {
  data: GiftCodeCelebrationData | null;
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
  '#FFE28A',
  '#F5B301',
  '#FFFDF9',
  '#FF4D67',
  '#C21833',
  '#F9D45E',
];

export function GiftCodeCelebrationModal({
  data,
  onClose,
}: GiftCodeCelebrationModalProps) {
  const open = Boolean(data);
  useBackNavigation(open, onClose, 30);

  useEffect(() => {
    if (!data) return;
    playGiftCodeCelebrationSound();
  }, [data]);

  const confettiPieces = useMemo<ConfettiPiece[]>(
    () =>
      Array.from({ length: 28 }, (_, idx) => {
        const angle = (Math.PI * 2 * idx) / 28 + (idx % 2 === 0 ? 0.08 : -0.08);
        const dist = 92 + (idx % 4) * 30;
        const tx = `${Math.round(Math.cos(angle) * dist)}px`;
        const ty = `${Math.round(Math.sin(angle) * dist - 42)}px`;
        const rot = `${(idx % 2 === 0 ? 1 : -1) * (180 + (idx % 5) * 60)}deg`;
        return {
          id: idx,
          tx,
          ty,
          rot,
          delay: `${(idx % 7) * 0.04}s`,
          color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
          size: idx % 3 === 0 ? 'h-2.5 w-2.5' : 'h-2 w-3.5',
          rounded: idx % 3 === 0,
        };
      }),
    [],
  );

  if (!data) return null;

  return (
    <div
      className="fixed inset-0 z-[95] mx-auto flex w-full max-w-[430px] items-center justify-center bg-[#3A040C]/72 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gift-code-celebration-title"
      onClick={onClose}
    >
      <div
        className="checkin-modal-pop relative w-full max-w-[356px] overflow-hidden rounded-3xl border-2 border-[#F5B301] bg-[#FFFDF9] shadow-[0_28px_70px_-14px_rgba(104,7,21,0.75)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Animated Sparkle-Confetti Burst */}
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
          onClick={onClose}
          aria-label="Close Gift Code Unlocked pop-up"
          className="absolute right-3 top-3 z-30 flex h-9 w-9 items-center justify-center rounded-full border border-[#FFE28A]/50 bg-black/20 text-white hover:bg-black/35 transition-colors cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Royal Crimson & Metallic Gold Header */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#680715] via-[#9E1025] to-[#C21833] px-5 pt-8 pb-6 text-center text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-10 left-1/2 h-48 w-48 -translate-x-1/2 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(255,226,138,0.44) 0%, rgba(245,179,1,0.16) 50%, transparent 74%)',
            }}
          />

          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-5 top-10 text-[20px] animate-bounce"
          >
            🎉
          </span>
          <Sparkles
            aria-hidden="true"
            className="pointer-events-none absolute right-8 bottom-8 h-4 w-4 text-[#FFE28A] animate-pulse"
          />

          <div className="relative z-10 mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-[#FFE28A] bg-gradient-to-br from-[#FFE28A] via-[#F5B301] to-[#C98E00] text-[#680715] shadow-[0_12px_28px_-6px_rgba(0,0,0,0.45)]">
            <Gift className="h-8 w-8 stroke-[2.25]" aria-hidden="true" />
          </div>

          <h2
            id="gift-code-celebration-title"
            className="relative z-10 mt-3.5 font-display text-[23px] font-extrabold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(245,179,1,0.35)]"
          >
            Gift Code Unlocked! 🎉
          </h2>

          {/* Claimed Code Pill */}
          <div className="relative z-10 mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#FFE28A] bg-black/20 px-3.5 py-1 text-[12px] font-bold text-[#FFE28A] shadow-inner">
            <Ticket className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="font-mono tracking-wider">{data.code}</span>
          </div>
        </div>

        {/* Gold Shimmer Divider */}
        <div
          aria-hidden="true"
          className="h-[3px] w-full bg-gradient-to-r from-[#680715] via-[#FFE28A] to-[#680715]"
        />

        {/* Warm Ivory Body Content */}
        <div className="bg-[#FFFDF9] px-5 py-5 text-center space-y-4">
          {/* Bold +X Points! Reward Badge */}
          <div className="rounded-2xl border-2 border-[#F5B301] bg-gradient-to-br from-[#FFF9E6] via-[#FFF0BE] to-[#FFE28A] px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#7A5416]">
              Bonus Reward Added
            </p>
            <p className="mt-1 font-display text-[32px] font-extrabold leading-none text-[#680715] tabular-nums">
              +{data.pointsAwarded.toLocaleString()} Points!
            </p>
          </div>

          {/* Updated Points Balance */}
          <div className="flex items-center justify-between rounded-xl border border-[#F5B301]/45 bg-[#FFF9EE] px-4 py-2.5 text-left">
            <span className="text-[12px] font-semibold text-[#6F5829]">
              Updated Balance
            </span>
            <span className="font-display text-[16px] font-bold text-[#680715] tabular-nums">
              {data.newBalance.toLocaleString()} pts
            </span>
          </div>

          {/* Full-Width Primary CTA */}
          <button
            type="button"
            onClick={onClose}
            className="btn-shimmer-gold press-tactile flex h-12 w-full items-center justify-center rounded-xl border border-[#FFE28A] bg-gradient-to-br from-[#680715] via-[#9E1025] to-[#C21833] text-[15px] font-bold text-white shadow-[0_8px_20px_-8px_rgba(104,7,21,0.65)] hover:brightness-105 cursor-pointer"
          >
            Awesome! OK
          </button>
        </div>
      </div>
    </div>
  );
}
