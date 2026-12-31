import { Sparkles, X } from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';

interface CheckInBurstProps {
  points: number | null;
  newBalance?: number | null;
  onDone: () => void;
}

const CONFETTI = [
  { x: '-98px', y: '-86px', rot: '-35deg', delay: '0ms', color: '#FFE59B', size: 10 },
  { x: '96px', y: '-84px', rot: '28deg', delay: '40ms', color: '#D4AF37', size: 11 },
  { x: '-118px', y: '-22px', rot: '-48deg', delay: '80ms', color: '#FF5A73', size: 9 },
  { x: '116px', y: '-24px', rot: '42deg', delay: '20ms', color: '#FFE59B', size: 9 },
  { x: '-60px', y: '-112px', rot: '18deg', delay: '60ms', color: '#D4AF37', size: 10 },
  { x: '62px', y: '-108px', rot: '-22deg', delay: '30ms', color: '#FFDF7E', size: 10 },
  { x: '-84px', y: '62px', rot: '30deg', delay: '90ms', color: '#F6C851', size: 9 },
  { x: '86px', y: '64px', rot: '-32deg', delay: '70ms', color: '#FF5A73', size: 8 },
  { x: '0px', y: '-124px', rot: '12deg', delay: '50ms', color: '#FFF0C2', size: 12 },
  { x: '-36px', y: '82px', rot: '-18deg', delay: '100ms', color: '#FFE59B', size: 8 },
  { x: '38px', y: '86px', rot: '24deg', delay: '110ms', color: '#D4AF37', size: 8 },
  { x: '124px', y: '-54px', rot: '45deg', delay: '90ms', color: '#FFD76A', size: 9 },
  { x: '-126px', y: '-58px', rot: '-40deg', delay: '65ms', color: '#F6C851', size: 8 },
  { x: '-16px', y: '-98px', rot: '20deg', delay: '15ms', color: '#FFDF7E', size: 7 },
];

export function CheckInBurst({ points, newBalance, onDone }: CheckInBurstProps) {
  useBackNavigation(points !== null, onDone);

  if (points === null) return null;

  return (
    <div
      className="fixed inset-0 z-[95] mx-auto flex w-full max-w-[430px] items-center justify-center bg-black/55 px-5 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkin-surprise-title"
    >
      <div className="relative flex w-full max-w-[340px] items-center justify-center">
        {/* Lightweight CSS confetti & gold sparkle burst */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
          {CONFETTI.map((p, idx) => (
            <span
              key={idx}
              className="confetti-coin absolute rounded-full border border-[#9E7217]/40 shadow-sm"
              style={
                {
                  width: `${p.size}px`,
                  height: `${p.size}px`,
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

        {/* Festive Crimson & Gold Surprise Pop-Up Card */}
        <div
          className="burst-badge relative z-10 w-full overflow-hidden rounded-3xl border-2 border-[#E6C782] bg-[#FFFDF9] text-center shadow-[0_24px_60px_-14px_rgba(90,6,18,0.55)]"
        >
          {/* Decorative crimson hero header */}
          <div
            className="relative px-6 pt-7 pb-6 text-white"
            style={{
              background: 'linear-gradient(155deg, #6E0816 0%, #B8142C 60%, #7A0918 100%)',
            }}
          >
            <button
              type="button"
              onClick={onDone}
              aria-label="Close pop-up"
              className="press-tactile absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-white/40 bg-black/20 text-white hover:bg-black/35 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#FFE59B] bg-gradient-to-br from-[#F2D58A] to-[#B6841E] text-[#6E0816] shadow-[0_0_24px_rgba(255,229,155,0.5)]">
              <Sparkles className="h-7 w-7" aria-hidden="true" />
            </div>

            <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFE59B]">
              Daily Check-In Reward
            </p>
            <h2
              id="checkin-surprise-title"
              className="mt-1 font-display text-[36px] font-extrabold leading-none tracking-tight text-white tabular-nums drop-shadow-[0_2px_10px_rgba(212,175,55,0.35)]"
            >
              +{points} Points!
            </h2>
          </div>

          <div className="space-y-4 px-6 py-5">
            <p className="text-[13px] leading-relaxed text-[#5E5552]">
              Congratulations! Your daily bonus has been added to your account.
            </p>

            {typeof newBalance === 'number' ? (
              <div className="rounded-2xl border border-[#E9D3A1] bg-[#FAF5EA] px-4 py-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8A6520]">
                  Updated Available Balance
                </p>
                <p className="mt-0.5 font-display text-[22px] font-extrabold text-[#B8142C] tabular-nums">
                  {newBalance.toLocaleString()} pts
                </p>
              </div>
            ) : null}

            <button
              type="button"
              onClick={onDone}
              className="btn-shimmer-gold press-tactile min-h-[46px] w-full rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-5 text-[15px] font-bold text-white shadow-md hover:brightness-105 cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
