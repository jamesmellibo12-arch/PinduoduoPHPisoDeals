import { useEffect, useState } from 'react';
import { BRAND_CONFIG } from '../config/brand';

interface SplashScreenProps {
  onComplete: () => void;
  durationMs?: number;
}

const SPARKLES = [
  { left: '12%', top: '18%', size: 6, delay: '0s', duration: '3.8s' },
  { left: '84%', top: '22%', size: 8, delay: '0.6s', duration: '4.4s' },
  { left: '22%', top: '76%', size: 5, delay: '1.1s', duration: '3.6s' },
  { left: '78%', top: '72%', size: 7, delay: '0.3s', duration: '4.2s' },
  { left: '48%', top: '12%', size: 5, delay: '1.5s', duration: '4.0s' },
  { left: '66%', top: '34%', size: 4, delay: '0.9s', duration: '3.4s' },
  { left: '30%', top: '42%', size: 6, delay: '1.8s', duration: '4.6s' },
  { left: '90%', top: '52%', size: 5, delay: '0.4s', duration: '3.9s' },
  { left: '8%', top: '56%', size: 7, delay: '1.3s', duration: '4.1s' },
  { left: '54%', top: '86%', size: 6, delay: '0.7s', duration: '3.7s' },
];

export function SplashScreen({ onComplete, durationMs = 5000 }: SplashScreenProps) {
  const [exiting, setExiting] = useState(false);

  const finish = () => {
    setExiting(true);
    window.setTimeout(onComplete, 420);
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setExiting(true);
      window.setTimeout(onComplete, 420);
    }, durationMs);

    return () => window.clearTimeout(timer);
  }, [durationMs, onComplete]);

  return (
    <div
      role="dialog"
      aria-label={BRAND_CONFIG.fullName}
      className={`fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-[100] flex flex-col items-center justify-center overflow-hidden auth-crimson-bg px-6 text-white shadow-2xl transition-opacity duration-400 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Floating lightweight gold sparkle bokeh particles */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {SPARKLES.map((s, idx) => (
          <span
            key={idx}
            className="sparkle-bokeh absolute rounded-full"
            style={{
              left: s.left,
              top: s.top,
              width: `${s.size}px`,
              height: `${s.size}px`,
              animationDelay: s.delay,
              animationDuration: s.duration,
            }}
          />
        ))}
      </div>

      {/* Top-right Skip control */}
      <button
        type="button"
        onClick={finish}
        className="press-tactile absolute right-5 top-5 z-20 inline-flex min-h-[38px] items-center rounded-full border border-[#E6C782]/40 bg-black/20 px-4 text-[12px] font-semibold tracking-wide text-[#FFF3D1] backdrop-blur-sm hover:bg-black/35 cursor-pointer"
      >
        Skip
      </button>

      {/* Radial spotlight glow */}
      <div
        className="pointer-events-none absolute h-80 w-80 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(242, 206, 114, 0.32) 0%, rgba(212, 175, 55, 0.12) 42%, transparent 72%)',
        }}
        aria-hidden="true"
      />

      {/* Centered Crisp Original Logo — animations run strictly on outer ring siblings, never scaling the bitmap */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-md">
        <div className="relative flex h-36 w-36 items-center justify-center">
          {/* Outer animated gold shimmer ring wrapper */}
          <div
            className="splash-ring-sweep pointer-events-none absolute -inset-2.5 rounded-full"
            aria-hidden="true"
          />
          <div
            className="splash-ring-glow pointer-events-none absolute -inset-1 rounded-full border border-[#FFE59B]/60"
            aria-hidden="true"
          />
          {/* Static unscaled high-DPI logo frame */}
          <div className="relative z-10 flex h-36 w-36 items-center justify-center overflow-hidden rounded-full border-2 border-[#D4AF37] bg-black p-1 shadow-[0_0_32px_rgba(212,175,55,0.42)]">
            {BRAND_CONFIG.officialLogoUrl ? (
              <img
                src={BRAND_CONFIG.officialLogoUrl}
                alt={BRAND_CONFIG.fullName}
                width={144}
                height={144}
                decoding="sync"
                loading="eager"
                className="h-full w-full object-contain"
              />
            ) : (
              <span className="font-display text-lg font-extrabold text-[#E6C782]">
                {BRAND_CONFIG.shortName}
              </span>
            )}
          </div>
        </div>

        <h1
          className="mt-8 font-display text-[22px] font-extrabold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.35)] animate-fade-up"
          style={{ animationDelay: '0.2s', textWrap: 'balance' }}
        >
          PINDUODUO PH &ndash; PISO DEALS &amp; FREEBIES
        </h1>

        <p
          className="mt-2.5 text-[11px] font-semibold tracking-[0.18em] text-[#F2D58A] animate-fade-up"
          style={{ animationDelay: '0.35s' }}
        >
          {BRAND_CONFIG.tagline}
        </p>

        {/* Sleek 5-second gold progress bar */}
        <div className="mt-8 w-56 overflow-hidden rounded-full bg-white/15 p-[2px] border border-[#E6C782]/30">
          <div
            className="splash-progress-fill h-1.5 rounded-full bg-gradient-to-r from-[#C89A32] via-[#FFE59B] to-[#D4AF37]"
            style={{ animationDuration: `${durationMs}ms` }}
          />
        </div>
      </div>
    </div>
  );
}
