import { useEffect, useState } from 'react';
import { BRAND_CONFIG } from '../config/brand';

interface SplashScreenProps {
  onComplete: () => void;
  durationMs?: number;
}

const SPARKLES = [
  { left: '11%', top: '17%', size: 6, delay: '0s', duration: '3.9s' },
  { left: '84%', top: '20%', size: 8, delay: '0.5s', duration: '4.4s' },
  { left: '20%', top: '76%', size: 5, delay: '1.1s', duration: '3.7s' },
  { left: '79%', top: '73%', size: 7, delay: '0.3s', duration: '4.2s' },
  { left: '47%', top: '11%', size: 5, delay: '1.4s', duration: '4.0s' },
  { left: '68%', top: '34%', size: 4, delay: '0.8s', duration: '3.5s' },
  { left: '28%', top: '42%', size: 6, delay: '1.7s', duration: '4.6s' },
  { left: '90%', top: '52%', size: 5, delay: '0.4s', duration: '3.8s' },
  { left: '8%', top: '56%', size: 7, delay: '1.2s', duration: '4.1s' },
  { left: '54%', top: '87%', size: 6, delay: '0.7s', duration: '3.6s' },
  { left: '36%', top: '24%', size: 4, delay: '0.9s', duration: '4.3s' },
  { left: '64%', top: '64%', size: 5, delay: '1.5s', duration: '3.9s' },
];

export function SplashScreen({ onComplete, durationMs = 5000 }: SplashScreenProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    let finishTimer: number | null = null;
    const timer = window.setTimeout(() => {
      setExiting(true);
      finishTimer = window.setTimeout(onComplete, 480);
    }, durationMs);

    return () => {
      window.clearTimeout(timer);
      if (finishTimer !== null) {
        window.clearTimeout(finishTimer);
      }
    };
  }, [durationMs, onComplete]);

  return (
    <div
      role="dialog"
      aria-label={BRAND_CONFIG.fullName}
      className={`fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-[100] flex flex-col items-center justify-center overflow-hidden px-6 text-white shadow-2xl transition-opacity duration-500 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 34%, #9B1126 0%, #6E0816 54%, #4A040E 100%)',
      }}
    >
      {/* Subtle diagonal golden light shimmer across the royal crimson backdrop */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <div className="splash-diagonal-shimmer absolute -inset-y-1/2 -left-1/2 w-[200%]" />
      </div>

      {/* Floating golden bokeh particles */}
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

      {/* Soft centered radial gold halo glow behind the logo medallion */}
      <div
        className="pointer-events-none absolute h-96 w-96 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(255, 226, 138, 0.30) 0%, rgba(245, 179, 1, 0.14) 42%, transparent 72%)',
        }}
        aria-hidden="true"
      />

      {/* Centered Logo Medallion — animations run strictly on outer ring siblings, never scaling/blurring the img */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-sm">
        <div className="relative flex h-56 w-56 items-center justify-center">
          {/* Gentle expanding outer pulse ring */}
          <div
            className="splash-pulse-ring pointer-events-none absolute -inset-5 rounded-full border border-[#FFE28A]/55"
            aria-hidden="true"
          />

          {/* Outer counter-clockwise thin metallic gold halo ring */}
          <div
            className="splash-halo-ccw pointer-events-none absolute -inset-4 rounded-full"
            aria-hidden="true"
          />

          {/* Inner clockwise thin metallic gold halo ring */}
          <div
            className="splash-halo-cw pointer-events-none absolute -inset-2 rounded-full"
            aria-hidden="true"
          />

          {/* Subtle golden ambient frame glow */}
          <div
            className="splash-ring-glow pointer-events-none absolute -inset-0.5 rounded-full border border-[#FFE28A]/70"
            aria-hidden="true"
          />

          {/* Static, crisp circular logo medallion (176px x 176px) */}
          <div className="relative z-10 flex h-44 w-44 items-center justify-center overflow-hidden rounded-full border-2 border-[#F5B301] bg-white p-0.5 shadow-[0_0_40px_rgba(245,179,1,0.45)]">
            {BRAND_CONFIG.officialLogoUrl ? (
              <img
                src={BRAND_CONFIG.officialLogoUrl}
                alt={BRAND_CONFIG.fullName}
                width={176}
                height={176}
                decoding="sync"
                loading="eager"
                className="h-full w-full object-contain"
              />
            ) : (
              <span className="font-display text-lg font-extrabold text-[#7A0918]">
                {BRAND_CONFIG.shortName}
              </span>
            )}
          </div>
        </div>

        {/* Brand Title Reveal */}
        <h1
          className="mt-8 font-display text-[26px] font-extrabold tracking-[0.06em] text-white drop-shadow-[0_3px_12px_rgba(0,0,0,0.4)] animate-fade-up"
          style={{ animationDelay: '0.18s', textWrap: 'balance' }}
        >
          {BRAND_CONFIG.shortName}
        </h1>

        {/* Gold Subtitle Reveal */}
        <p
          className="mt-1.5 font-display text-[14px] font-semibold tracking-[0.14em] text-[#FFE28A] drop-shadow-[0_2px_8px_rgba(0,0,0,0.3)] animate-fade-up"
          style={{ animationDelay: '0.36s' }}
        >
          {BRAND_CONFIG.subtitle}
        </p>

        {/* Slim animated gold progress bar (0% → 100% over exactly durationMs) */}
        <div className="mt-8 w-56 overflow-hidden rounded-full border border-[#FFE28A]/35 bg-black/25 p-[2px] shadow-inner">
          <div
            className="splash-progress-fill h-1.5 rounded-full"
            style={{
              animationDuration: `${durationMs}ms`,
              background: 'linear-gradient(90deg, #D99600 0%, #FFE28A 50%, #F5B301 100%)',
            }}
          />
        </div>
      </div>
    </div>
  );
}
