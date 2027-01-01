import { useEffect } from 'react';
import { Gift, Sparkles, Star, X } from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';

interface CheckInBurstProps {
  points: number | null;
  newBalance?: number | null;
  onDone: () => void;
}

const CONFETTI: Array<{
  x: string;
  y: string;
  rot: string;
  delay: string;
  color: string;
  w: number;
  h: number;
  round?: boolean;
}> = [
  { x: '-116px', y: '-110px', rot: '-42deg', delay: '0ms', color: '#FFE59B', w: 11, h: 11, round: true },
  { x: '112px', y: '-108px', rot: '38deg', delay: '30ms', color: '#D4AF37', w: 12, h: 6 },
  { x: '-136px', y: '-34px', rot: '-64deg', delay: '55ms', color: '#C71A34', w: 12, h: 6 },
  { x: '134px', y: '-30px', rot: '52deg', delay: '20ms', color: '#FFFDF5', w: 10, h: 10, round: true },
  { x: '-74px', y: '-138px', rot: '24deg', delay: '45ms', color: '#D4AF37', w: 10, h: 10, round: true },
  { x: '76px', y: '-136px', rot: '-26deg', delay: '35ms', color: '#FF5A73', w: 11, h: 6 },
  { x: '-102px', y: '86px', rot: '35deg', delay: '75ms', color: '#F6C851', w: 10, h: 6 },
  { x: '104px', y: '88px', rot: '-38deg', delay: '65ms', color: '#C71A34', w: 10, h: 10, round: true },
  { x: '0px', y: '-150px', rot: '18deg', delay: '40ms', color: '#FFF4CC', w: 13, h: 7 },
  { x: '-44px', y: '108px', rot: '-22deg', delay: '85ms', color: '#FFE59B', w: 9, h: 9, round: true },
  { x: '46px', y: '112px', rot: '30deg', delay: '95ms', color: '#D4AF37', w: 11, h: 6 },
  { x: '142px', y: '-72px', rot: '48deg', delay: '70ms', color: '#FFD76A', w: 9, h: 9, round: true },
  { x: '-144px', y: '-76px', rot: '-50deg', delay: '60ms', color: '#FFF8E1', w: 11, h: 6 },
  { x: '-22px', y: '-124px', rot: '28deg', delay: '15ms', color: '#B8142C', w: 10, h: 6 },
  { x: '26px', y: '-126px', rot: '-20deg', delay: '50ms', color: '#FFE59B', w: 8, h: 8, round: true },
  { x: '-128px', y: '28px', rot: '60deg', delay: '80ms', color: '#FFFDF5', w: 11, h: 6 },
  { x: '126px', y: '34px', rot: '-55deg', delay: '75ms', color: '#F6C851', w: 10, h: 10, round: true },
  { x: '0px', y: '124px', rot: '14deg', delay: '100ms', color: '#FF5A73', w: 11, h: 6 },
];

export function CheckInBurst({ points, newBalance, onDone }: CheckInBurstProps) {
  useBackNavigation(points !== null, onDone);

  // Safety cleanup so no stuck scroll/pointer lock can ever linger after dismissing
  useEffect(() => {
    if (points === null) return;
    return () => {
      if (typeof document !== 'undefined') {
        document.body.style.pointerEvents = '';
        document.documentElement.style.pointerEvents = '';
      }
    };
  }, [points]);

  if (points === null) return null;

  return (
    <div
      className="fixed inset-0 z-[80] mx-auto flex w-full max-w-[430px] items-center justify-center px-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkin-surprise-title"
    >
      {/* Clean clickable dimmed backdrop */}
      <div
        onClick={onDone}
        aria-hidden="true"
        className="absolute inset-0 bg-black/55 cursor-pointer pointer-events-auto"
      />

      <div className="relative z-10 flex w-full max-w-[344px] items-center justify-center pointer-events-auto">
        {/* Multi-color gold, crimson & ivory CSS confetti particle burst */}
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          aria-hidden="true"
        >
          {CONFETTI.map((p, idx) => (
            <span
              key={idx}
              className={`confetti-coin absolute shadow-sm ${
                p.round ? 'rounded-full border border-[#9E7217]/35' : 'rounded-[2px]'
              }`}
              style={
                {
                  width: `${p.w}px`,
                  height: `${p.h}px`,
                  backgroundColor: p.color,
                  animationDelay: p.delay,
                  '--tx': p.x,
                  '--ty': p.y,
                  '--rot': p.rot,
                } as React.CSSProperties
              }
            />
          ))}
        </div>

        {/* Festive Royal-Crimson & Metallic-Gold Surprise Pop-Up Card */}
        <div className="checkin-modal-pop relative z-10 w-full overflow-hidden rounded-3xl border-2 border-[#E6C782] bg-[#FFFDF9] text-center shadow-[0_26px_64px_-12px_rgba(90,6,18,0.6)]">
          {/* Crimson Hero Header */}
          <div
            className="relative px-6 pt-8 pb-6 text-white"
            style={{
              background: 'linear-gradient(155deg, #6E0816 0%, #B8142C 58%, #7A0918 100%)',
            }}
          >
            {/* Gold hairline sheen at top */}
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, #D4AF37 25%, #FFE59B 50%, #D4AF37 75%, transparent 100%)',
              }}
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={onDone}
              aria-label="Close Daily Check-In pop-up"
              className="press-tactile absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-white/40 bg-black/25 text-white hover:bg-black/40 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            {/* Glowing Gold Gift Emblem with Twinkling Sparkle Stars */}
            <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
              <Star
                className="checkin-star-twinkle pointer-events-none absolute -left-3 top-1 h-4 w-4 fill-[#FFE59B] text-[#FFE59B]"
                style={{ animationDelay: '0ms' }}
                aria-hidden="true"
              />
              <Sparkles
                className="checkin-star-twinkle pointer-events-none absolute -right-3 -top-0.5 h-4 w-4 text-[#FFE59B]"
                style={{ animationDelay: '350ms' }}
                aria-hidden="true"
              />
              <Star
                className="checkin-star-twinkle pointer-events-none absolute -right-2 bottom-1 h-3.5 w-3.5 fill-[#FFD76A] text-[#FFD76A]"
                style={{ animationDelay: '700ms' }}
                aria-hidden="true"
              />
              <Sparkles
                className="checkin-star-twinkle pointer-events-none absolute -left-2 bottom-2 h-3.5 w-3.5 text-[#FFF2C6]"
                style={{ animationDelay: '520ms' }}
                aria-hidden="true"
              />

              <div className="checkin-gift-emblem flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#FFF0B8] bg-gradient-to-br from-[#F7E09B] via-[#E5BA4E] to-[#B6841E] text-[#6E0816]">
                <Gift className="h-8 w-8 drop-shadow-sm" aria-hidden="true" />
              </div>
            </div>

            <p className="mt-3 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[#FFE59B]">
              Daily Check-In Surprise!
            </p>

            {/* Large metallic-gold +X Points! badge */}
            <div className="checkin-points-reveal mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#FFF0B8]/80 bg-gradient-to-r from-[#E2B543] via-[#FCE69B] to-[#D4A02C] px-5 py-2 shadow-[0_10px_24px_-6px_rgba(0,0,0,0.4)]">
              <Sparkles className="h-4 w-4 text-[#6E0816]" aria-hidden="true" />
              <span
                id="checkin-surprise-title"
                className="font-display text-[30px] font-extrabold leading-none tracking-tight text-[#6E0816] tabular-nums"
              >
                +{points} Points!
              </span>
            </div>
          </div>

          <div className="space-y-4 px-6 py-5">
            <p className="text-[13px] leading-relaxed text-[#5E5552]">
              Congratulations! Your daily surprise bonus (2–10 pts) has been added to your wallet.
            </p>

            {typeof newBalance === 'number' ? (
              <div className="inline-flex w-full items-center justify-between rounded-2xl border border-[#E9D3A1] bg-[#FAF5EA] px-4 py-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#8A6520]">
                  Updated Points
                </span>
                <span className="font-display text-[20px] font-extrabold text-[#B8142C] tabular-nums">
                  {newBalance.toLocaleString()} pts
                </span>
              </div>
            ) : null}

            <button
              type="button"
              onClick={onDone}
              className="btn-shimmer-gold press-tactile min-h-[48px] w-full rounded-xl border border-[#E6C782] bg-gradient-to-r from-[#8E0E22] via-[#B8142C] to-[#8E0E22] px-5 text-[15px] font-bold text-white shadow-md hover:brightness-105 cursor-pointer"
            >
              Awesome! OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
