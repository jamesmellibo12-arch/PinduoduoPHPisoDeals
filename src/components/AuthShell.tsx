import { useState, type ReactNode } from 'react';
import { ArrowLeft, Menu, X } from 'lucide-react';
import { BRAND_CONFIG } from '../config/brand';
import { type AppRoute } from '../types/domain';
import { BrandLogo } from './BrandLogo';
import { SoundToggleButton } from './SoundToggleButton';

interface AuthShellProps {
  activeRoute: '/login' | '/register';
  onNavigate: (route: AppRoute) => void;
  title: string;
  subtitle: string;
  onBack?: () => void;
  backLabel?: string;
  afterCard?: ReactNode;
  children: ReactNode;
}

const AUTH_LINKS: Array<{ route: '/login' | '/register'; label: string }> = [
  { route: '/login', label: 'Sign In' },
  { route: '/register', label: 'Register' },
];

const BOKEH_DOTS = [
  { left: '8%', top: '16%', size: 6, delay: '0s', duration: '4.2s' },
  { left: '24%', top: '8%', size: 5, delay: '0.8s', duration: '3.9s' },
  { left: '72%', top: '12%', size: 7, delay: '1.2s', duration: '4.6s' },
  { left: '90%', top: '26%', size: 5, delay: '0.4s', duration: '3.7s' },
  { left: '14%', top: '72%', size: 8, delay: '1.6s', duration: '4.8s' },
  { left: '82%', top: '80%', size: 6, delay: '0.9s', duration: '4.1s' },
  { left: '46%', top: '90%', size: 5, delay: '1.4s', duration: '3.8s' },
  { left: '5%', top: '44%', size: 4, delay: '0.5s', duration: '3.5s' },
];

export function AuthShell({
  activeRoute,
  onNavigate,
  title,
  subtitle,
  onBack,
  backLabel = 'Back',
  afterCard,
  children,
}: AuthShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLinkClick = (route: AppRoute) => {
    setMobileMenuOpen(false);
    onNavigate(route);
  };

  return (
    <div className="relative min-h-dvh w-full flex flex-col overflow-x-clip auth-crimson-bg text-[#1A1615]">
      {/* Subtle floating gold sparkle bokeh particles inside mobile frame */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {BOKEH_DOTS.map((d, i) => (
          <span
            key={i}
            className="sparkle-bokeh absolute rounded-full"
            style={{
              left: d.left,
              top: d.top,
              width: `${d.size}px`,
              height: `${d.size}px`,
              animationDelay: d.delay,
              animationDuration: d.duration,
            }}
          />
        ))}
      </div>

      {/* Warm crimson translucent top bar */}
      <header className="sticky top-0 z-30 h-14 border-b border-[#E6C782]/25 bg-[#6E0816]/80 backdrop-blur-md">
        <div className="flex h-full items-center justify-between gap-2 px-3">
          <div className="flex items-center gap-2 min-w-0">
            {onBack ? (
              <button
                type="button"
                onClick={onBack}
                aria-label={backLabel}
                className="press-tactile inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center gap-1 rounded-full border border-white/85 bg-white px-3 text-[13px] font-bold text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{backLabel}</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => handleLinkClick('/login')}
              className="press-tactile flex min-h-[44px] items-center whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E6C782] rounded"
              aria-label={BRAND_CONFIG.fullName}
            >
              <BrandLogo tone="light" size="sm" />
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <SoundToggleButton tone="light" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="press-tactile inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile slide-down menu */}
      {mobileMenuOpen ? (
        <div className="relative z-20 border-b border-[#E6C782]/25 bg-[#6E0816]/95 backdrop-blur-md px-4 py-3">
          <div className="flex flex-col gap-1">
            {AUTH_LINKS.map((link) => {
              const isActive = activeRoute === link.route;
              return (
                <button
                  key={link.route}
                  type="button"
                  onClick={() => handleLinkClick(link.route)}
                  className={`flex min-h-[44px] w-full items-center justify-between rounded-lg px-3 text-left text-[14px] font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-white/15 text-[#FFE59B]'
                      : 'text-white/90 hover:bg-white/10'
                  }`}
                >
                  <span>{link.label}</span>
                  {isActive ? <span className="text-[12px] text-[#FFE59B]">Active</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Strictly mobile-only vertical auth layout */}
      <main className={`relative z-10 flex w-full flex-1 flex-col items-center justify-center px-4 pt-6 ${afterCard ? 'pb-20' : 'pb-6'}`}>
        <div className="mb-5 flex flex-col items-center animate-fade-up">
          <div className="relative">
            <div
              className="pointer-events-none absolute -inset-6 rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(255,229,155,0.34) 0%, rgba(212,175,55,0.08) 55%, transparent 75%)',
              }}
              aria-hidden="true"
            />
            <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-[#E6C782] bg-[#FFFDF9] p-0.5 shadow-[0_0_28px_rgba(212,175,55,0.4)]">
              {BRAND_CONFIG.officialLogoUrl ? (
                <img
                  src={BRAND_CONFIG.officialLogoUrl}
                  alt={BRAND_CONFIG.fullName}
                  decoding="sync"
                  loading="eager"
                  className="h-full w-full object-contain"
                />
              ) : (
                <span className="font-display text-xs font-extrabold text-[#7A0918]">PDD</span>
              )}
            </div>
          </div>
          <p className="mt-2.5 text-[10px] font-semibold tracking-[0.18em] text-[#F2D58A]">
            {BRAND_CONFIG.tagline}
          </p>
        </div>

        <div className="animate-fade-up w-full overflow-hidden rounded-[26px] border border-[#E9D3A1] bg-[#FFFDF9] shadow-[0_24px_60px_-20px_rgba(35,3,8,0.65)]">
          <section className="flex flex-col justify-between bg-gradient-to-b from-[#FFFDF9] to-[#FAF3E8]/70 p-6">
            <div>
              <div className="mb-6">
                <h1
                  className="font-display text-[24px] font-bold tracking-tight text-[#1A1615]"
                  style={{ textWrap: 'balance' }}
                >
                  {title}
                </h1>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[#5E5552]">{subtitle}</p>
              </div>

              {children}
            </div>

            <footer className="mt-7 flex flex-wrap items-center justify-between gap-2 border-t border-[#E9DFD5] pt-4 text-[11px] text-[#827874]">
              <span>{BRAND_CONFIG.fullName}</span>
              <span>Role-verified access</span>
            </footer>
          </section>
        </div>

        {afterCard ? <div className="mt-4 w-full animate-fade-up">{afterCard}</div> : null}
      </main>
    </div>
  );
}
