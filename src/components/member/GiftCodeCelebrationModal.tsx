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
  '#FFE59B',
  '#D4AF37',
  '#FFF7E2',
  '#F5B301',
  '#FF4D67',
  '#C71A34',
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
      className="fixed inset-0 z-[95] mx-auto flex w-full max-w-[430px] items-center justify-center bg-[#1A0407]/75 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gift-code-celebration-title"
      onClick={onClose}
    >
      <div
        className="checkin-modal-pop relative w-full max-w-[356px] overflow-hidden rounded-3xl border-2 border-[#E6C782] bg-[#FFFDF7] shadow-[0_28px_70px_-14px_rgba(90,6,18,0.75)]"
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
          className="absolute right-3 top-3 z-30 flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-black/25 text-white hover:bg-black/40 transition-colors cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Royal Crimson & Warm Gold Header */}
        <div
          className="relative overflow-hidden px-5 pt-8 pb-6 text-center text-white"
          style={{
            background: 'linear-gradient(155deg, #5A0612 0%, #B8142C 54%, #7A0918 100%)',
          }}
        >
          {/* Radiant Gold Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-10 left-1/2 h-48 w-48 -translate-x-1/2 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(255,229,155,0.42) 0%, rgba(212,175,55,0.14) 50%, transparent 74%)',
            }}
          />

          {/* Subtle Decorative Sparkles */}
          <Sparkles
            aria-hidden="true"
            className="pointer-events-none absolute left-6 top-10 h-5 w-5 text-[#FFE59B]/75 animate-pulse"
          />
          <Sparkles
            aria-hidden="true"
            className="pointer-events-none absolute right-8 bottom-8 h-4 w-4 text-[#FFE59B]/80 animate-pulse"
          />

          <div className="relative z-10 mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-[#FFE59B] bg-gradient-to-br from-[#FFE9A6] via-[#E1B64D] to-[#B88924] text-[#6B0715] shadow-[0_12px_28px_-6px_rgba(0,0,0,0.45)]">
            <Gift className="h-8 w-8 stroke-[2.25]" aria-hidden="true" />
          </div>

          <h2
            id="gift-code-celebration-title"
            className="relative z-10 mt-3.5 font-display text-[23px] font-extrabold tracking-tight text-[#FFF9EE] drop-shadow-[0_2px_10px_rgba(212,175,55,0.35)]"
          >
            Gift Code Unlocked!
          </h2>

          {/* Claimed Code Pill */}
          <div className="relative z-10 mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#FFE59B]/75 bg-black/25 px-3.5 py-1 text-[12px] font-bold text-[#FFE59B] shadow-inner">
            <Ticket className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="font-mono tracking-wider">{data.code}</span>
          </div>
        </div>

        {/* Gold Shimmer Divider */}
        <div
          aria-hidden="true"
          className="h-[3px] w-full"
          style={{
            background:
              'linear-gradient(90deg, #7A0918 0%, #D4AF37 30%, #FFE59B 50%, #D4AF37 70%, #7A0918 100%)',
          }}
        />

        {/* Body Content */}
        <div className="px-5 py-5 text-center space-y-4">
          {/* Bold +X Points! Reward Badge */}
          <div className="rounded-2xl border-2 border-[#E6C782] bg-gradient-to-br from-[#FFF9E6] via-[#FFF0BE] to-[#FBE399] px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#8C6414]">
              Bonus Reward Added
            </p>
            <p className="mt-1 font-display text-[32px] font-extrabold leading-none text-[#8E0E22] tabular-nums">
              +{data.pointsAwarded.toLocaleString()} Points!
            </p>
          </div>

          {/* Updated Points Balance */}
          <div className="flex items-center justify-between rounded-xl border border-[#EFE3CC] bg-[#FAF6EE] px-4 py-2.5 text-left">
            <span className="text-[12px] font-semibold text-[#6F5829]">
              Updated Balance
            </span>
            <span className="font-display text-[16px] font-bold text-[#1A1615] tabular-nums">
              {data.newBalance.toLocaleString()} pts
            </span>
          </div>

          {/* Full-Width Primary CTA */}
          <button
            type="button"
            onClick={onClose}
            className="press-tactile flex h-12 w-full items-center justify-center rounded-xl bg-gradient-to-b from-[#C71A34] to-[#7A0918] text-[15px] font-bold text-white shadow-[0_8px_20px_-8px_rgba(122,9,24,0.65)] hover:brightness-105 cursor-pointer"
          >
            Awesome! OK
          </button>
        </div>
      </div>
    </div>
  );
}
