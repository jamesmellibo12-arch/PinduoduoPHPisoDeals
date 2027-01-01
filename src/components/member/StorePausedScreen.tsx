import { LogOut, RefreshCw, Wrench } from 'lucide-react';
import { BrandLogo } from '../BrandLogo';
import { type StoreMaintenanceSettings } from '../../types/domain';

interface StorePausedScreenProps {
  settings: StoreMaintenanceSettings;
  refreshing?: boolean;
  onRefresh: () => Promise<void> | void;
  onLogout: () => Promise<void>;
}

export function StorePausedScreen({
  settings,
  refreshing = false,
  onRefresh,
  onLogout,
}: StorePausedScreenProps) {
  const title = settings.title?.trim() || 'Store Temporarily Paused';
  const message =
    settings.message?.trim() ||
    'We are currently restocking and preparing fresh rewards. Please check back shortly!';

  return (
    <div
      className="min-h-dvh w-full flex flex-col items-center justify-center px-5 py-10 text-white"
      style={{
        background:
          'linear-gradient(165deg, #5C0612 0%, #8F0E21 48%, #B8142C 78%, #6B0816 100%)',
      }}
    >
      <div className="w-full max-w-[390px] overflow-hidden rounded-3xl border-2 border-[#E9D3A1] bg-[#FFFDF9] text-[#1A1615] shadow-[0_24px_60px_-20px_rgba(32,4,8,0.65)]">
        <div
          className="relative px-6 pt-6 pb-5 text-center text-white"
          style={{
            background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 68%, #6E0816 100%)',
          }}
        >
          <div className="flex justify-center">
            <BrandLogo tone="light" size="md" />
          </div>
          <div className="mx-auto mt-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#FFE59B]/70 bg-white/15 text-[#FFE59B] shadow-inner">
            <Wrench className="h-7 w-7" aria-hidden="true" />
          </div>
          <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.16em] text-[#F5D487]">
            Maintenance Notice
          </p>
          <div
            className="mx-auto mt-3 h-[2px] w-24 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, #FFE59B 50%, transparent 100%)',
            }}
            aria-hidden="true"
          />
        </div>

        <div className="px-6 py-6 text-center space-y-4">
          <div className="space-y-2">
            <h1 className="font-display text-[21px] font-extrabold leading-snug text-[#7A0918]">
              {title}
            </h1>
            <p className="whitespace-pre-line text-[13px] leading-relaxed text-[#5E5552]">
              {message}
            </p>
          </div>

          <div className="rounded-xl border border-[#E9D3A1] bg-[#FAF5EA] px-4 py-3 text-[12px] text-[#6E511B]">
            Your Points, Tickets, and orders are safely saved while we restock.
          </div>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void onRefresh()}
              className="btn-shimmer-gold press-tactile flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-5 text-[14px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{refreshing ? 'Checking…' : 'Check Store Status'}</span>
            </button>

            <button
              type="button"
              onClick={() => void onLogout()}
              className="press-tactile flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[#E9D3A1] bg-[#FFF9EE] px-4 text-[13px] font-semibold text-[#8E0E22] hover:bg-[#FDF2F3] cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
