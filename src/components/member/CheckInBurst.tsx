import { useEffect } from 'react';

interface CheckInBurstProps {
  points: number | null;
  onDone: () => void;
}

const PARTICLES = [
  { x: '-72px', y: '-68px', rot: '-25deg', delay: '0ms', color: '#FFE59B', size: 10 },
  { x: '74px', y: '-64px', rot: '22deg', delay: '40ms', color: '#D4AF37', size: 11 },
  { x: '-96px', y: '-18px', rot: '-40deg', delay: '80ms', color: '#F6C851', size: 8 },
  { x: '98px', y: '-16px', rot: '35deg', delay: '20ms', color: '#FFE59B', size: 9 },
  { x: '-44px', y: '-94px', rot: '18deg', delay: '60ms', color: '#D4AF37', size: 10 },
  { x: '46px', y: '-92px', rot: '-18deg', delay: '30ms', color: '#FFDF7E', size: 9 },
  { x: '-62px', y: '44px', rot: '30deg', delay: '90ms', color: '#F6C851', size: 8 },
  { x: '66px', y: '46px', rot: '-28deg', delay: '70ms', color: '#D4AF37', size: 8 },
  { x: '0px', y: '-106px', rot: '12deg', delay: '50ms', color: '#FFF0C2', size: 11 },
  { x: '-18px', y: '62px', rot: '-15deg', delay: '100ms', color: '#FFE59B', size: 7 },
  { x: '24px', y: '66px', rot: '24deg', delay: '110ms', color: '#D4AF37', size: 7 },
  { x: '112px', y: '-48px', rot: '45deg', delay: '90ms', color: '#FFD76A', size: 8 },
];

export function CheckInBurst({ points, onDone }: CheckInBurstProps) {
  useEffect(() => {
    if (points === null) return;
    const t = window.setTimeout(onDone, 1750);
    return () => window.clearTimeout(t);
  }, [onDone, points]);

  if (points === null) return null;

  return (
    <div
      className="pointer-events-none fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-[90] flex items-center justify-center"
      aria-live="polite"
    >
      <div className="relative flex items-center justify-center">
        {PARTICLES.map((p, idx) => (
          <span
            key={idx}
            className="confetti-coin absolute rounded-full border border-[#9E7217]/50 shadow-sm"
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
        <div className="burst-badge rounded-2xl border border-[#E6C782] bg-gradient-to-b from-[#B8142C] to-[#7A0918] px-6 py-3 text-center text-white shadow-[0_14px_34px_rgba(122,9,24,0.45)]">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[#F2D58A]">
            DAILY CHECK-IN · 2–10 RANDOM PTS
          </p>
          <p className="font-display text-[28px] font-extrabold leading-tight tabular-nums text-[#FFE59B]">
            +{points} pts!
          </p>
        </div>
      </div>
    </div>
  );
}
