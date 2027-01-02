import { ArrowRight } from 'lucide-react';
import { type AdminOverviewStats } from '../../services/adminService';

export type AdminSection =
  | 'overview'
  | 'chat'
  | 'chat_reactions'
  | 'members'
  | 'referrals'
  | 'products'
  | 'pilikart'
  | 'orders'
  | 'reviews'
  | 'activities'
  | 'video_feed'
  | 'gift_codes'
  | 'welcome_voucher'
  | 'maintenance'
  | 'banners'
  | 'rewards_showcase'
  | 'popup'
  | 'audio'
  | 'verse'
  | 'ranks'
  | 'announcements'
  | 'logs'
  | 'profile'
  | 'access';

interface AdminOverviewViewProps {
  stats: AdminOverviewStats;
  loading: boolean;
  onJump: (section: AdminSection) => void;
}

export function AdminOverviewView({ stats, loading, onJump }: AdminOverviewViewProps) {
  const show = (n: number) => (loading ? '—' : n.toLocaleString());

  return (
    <div className="space-y-6">
      {/* Members & Points */}
      <section className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onJump('members')}
          className="press-tactile rounded-2xl border border-[#E9D3A1] bg-white p-4 text-left hover:border-[#B8142C]/50 card-featured-gold cursor-pointer"
        >
          <p className="text-[12px] font-medium text-[#5E5552]">Total Members</p>
          <p className="mt-1.5 font-display text-[28px] font-bold text-[#1A1615] tabular-nums">
            {show(stats.totalMembers)}
          </p>
          <p className="mt-1 text-[11px] text-[#827874] tabular-nums">
            {show(stats.activeMembers)} active · {show(stats.suspendedMembers)} suspended
          </p>
        </button>

        <button
          type="button"
          onClick={() => onJump('members')}
          className="press-tactile rounded-2xl border border-[#E9D3A1] bg-white p-4 text-left hover:border-[#A97E2F]/70 card-featured-gold cursor-pointer"
        >
          <p className="text-[12px] font-medium text-[#5E5552]">Available Points</p>
          <p className="mt-1.5 font-display text-[28px] font-bold text-[#B8142C] tabular-nums">
            {show(stats.totalAvailablePoints)}
          </p>
          <p className="mt-1 text-[11px] text-[#827874] tabular-nums">
            Lifetime: {show(stats.totalLifetimePoints)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onJump('orders')}
          className="press-tactile rounded-2xl border border-[#E9D3A1] bg-white p-4 text-left hover:border-[#B8142C]/50 card-featured-gold cursor-pointer"
        >
          <p className="text-[12px] font-medium text-[#5E5552]">Redeemed Points</p>
          <p className="mt-1.5 font-display text-[28px] font-bold text-[#1A1615] tabular-nums">
            {show(stats.totalRedeemedPoints)}
          </p>
          <p className="mt-1 text-[11px] text-[#827874] tabular-nums">
            Across {show(stats.totalOrders)} total orders
          </p>
        </button>

        <button
          type="button"
          onClick={() => onJump('products')}
          className="press-tactile rounded-2xl border border-[#E9D3A1] bg-white p-4 text-left hover:border-[#B8142C]/50 card-featured-gold cursor-pointer"
        >
          <p className="text-[12px] font-medium text-[#5E5552]">Products Catalog</p>
          <p className="mt-1.5 font-display text-[28px] font-bold text-[#1A1615] tabular-nums">
            {show(stats.totalProducts)}
          </p>
          <p className="mt-1 text-[11px] text-[#827874] tabular-nums">
            {show(stats.lowStockProducts)} low stock · {show(stats.outOfStockProducts)} out of stock
          </p>
        </button>
      </section>

      {/* Action Queues */}
      <section className="grid grid-cols-1 gap-3">
        <div className="rounded-xl border border-[#E3DDD9] bg-white p-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-[#A97E2F]">Orders Queue</p>
            <p className="mt-1 font-display text-[26px] font-bold text-[#1A1615] tabular-nums">
              {show(stats.pendingOrders)} pending
            </p>
            <p className="mt-0.5 text-[12px] text-[#5E5552]">
              Orders awaiting confirmation, packing, or tracking update.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onJump('orders')}
            className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-[#191615] px-4 text-[12px] font-semibold text-white hover:bg-[#2F2927] cursor-pointer whitespace-nowrap"
          >
            <span>Open</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-xl border border-[#E3DDD9] bg-white p-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-[#B8142C]">Activity Submissions</p>
            <p className="mt-1 font-display text-[26px] font-bold text-[#1A1615] tabular-nums">
              {show(stats.pendingSubmissions)} pending
            </p>
            <p className="mt-0.5 text-[12px] text-[#5E5552]">
              Photo and video gallery entries awaiting review and payout.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onJump('activities')}
            className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-[#B8142C] px-4 text-[12px] font-semibold text-white hover:bg-[#990F23] cursor-pointer whitespace-nowrap"
          >
            <span>Review</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        <div className="rounded-xl border border-[#E9D3A1] bg-gradient-to-br from-[#FFFDF7] to-[#FAF0DA] p-5 flex items-center justify-between gap-4 card-featured-gold">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-[#A97E2F]">Gift Codes</p>
            <p className="mt-1 font-display text-[26px] font-bold text-[#7A0918] tabular-nums">
              {loading ? '—' : `${stats.activeGiftCodes} / 6`}
            </p>
            <p className="mt-0.5 text-[12px] text-[#5E5552]">
              Active secret codes with claim caps ready to share.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onJump('gift_codes')}
            className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#8E0E22] px-4 text-[12px] font-semibold text-white hover:brightness-105 cursor-pointer whitespace-nowrap"
          >
            <span>Manage</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Quick Admin Shortcuts */}
      <section className="rounded-xl border border-[#E3DDD9] bg-white p-5">
        <h2 className="font-display text-[14px] font-bold text-[#1A1615]">Quick Management</h2>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          {(
            [
              { id: 'products', label: 'Products & Stock' },
              { id: 'pilikart', label: 'Pilikart Store' },
              { id: 'orders', label: 'Orders & Refunds' },
              { id: 'reviews', label: 'Buyer Reviews' },
              { id: 'members', label: 'Members Wallet' },
              { id: 'activities', label: 'Activities Review' },
              { id: 'video_feed', label: 'Video Watch Reward' },
              { id: 'referrals', label: 'Referral Invites' },
              { id: 'gift_codes', label: 'Gift Codes (6)' },
              { id: 'welcome_voucher', label: 'Welcome Voucher' },
              { id: 'maintenance', label: 'Store Maintenance / Pause' },
              { id: 'banners', label: 'Banners (5)' },
              { id: 'popup', label: 'Pop-Up Notice' },
              { id: 'audio', label: 'Background Music' },
              { id: 'verse', label: 'Daily Verse' },
              { id: 'chat', label: 'Freedom Chat' },
              { id: 'ranks', label: 'Rank Thresholds' },
              { id: 'announcements', label: 'Announcements' },
              { id: 'logs', label: 'Audit Logs' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onJump(item.id)}
              className="min-h-[44px] rounded-xl border border-[#DDD6D2] bg-[#FAF7F5] px-3 text-[13px] font-medium text-[#1A1615] hover:border-[#B8142C]/50 hover:text-[#B8142C] transition-colors cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
