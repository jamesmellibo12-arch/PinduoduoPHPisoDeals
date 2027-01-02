import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bell,
  BookOpen,
  CheckCircle2,
  Gift,
  Image as ImageIcon,
  LayoutGrid,
  LogOut,
  Menu,
  MessageCircle,
  Music,
  Package,
  PlaySquare,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  Tag,
  Ticket,
  User,
  UserPlus,
  Users,
  Wrench,
} from 'lucide-react';
import { AvatarDisplay } from '../components/AvatarDisplay';
import { FreedomChatView } from '../components/FreedomChatView';
import { LeadershipBadge } from '../components/LeadershipBadge';
import { ProfileIdentityEditor } from '../components/ProfileIdentityEditor';
import { SoundToggleButton } from '../components/SoundToggleButton';
import { StatusNotice } from '../components/StatusNotice';
import { AdminActivitiesView } from '../components/admin/AdminActivitiesView';
import { AdminAudioSettingsView } from '../components/admin/AdminAudioSettingsView';
import { AdminFreedomReactionsView } from '../components/admin/AdminFreedomReactionsView';
import { AdminGiftCodesView } from '../components/admin/AdminGiftCodesView';
import { AdminMaintenanceView } from '../components/admin/AdminMaintenanceView';
import { AdminMembersView } from '../components/admin/AdminMembersView';
import { AdminOrdersView } from '../components/admin/AdminOrdersView';
import { AdminPopupAnnouncementView } from '../components/admin/AdminPopupAnnouncementView';
import {
  AdminOverviewView,
  type AdminSection,
} from '../components/admin/AdminOverviewView';
import { AdminPilikartView } from '../components/admin/AdminPilikartView';
import { AdminProductsView } from '../components/admin/AdminProductsView';
import { AdminReferralsView } from '../components/admin/AdminReferralsView';
import { AdminReviewsView } from '../components/admin/AdminReviewsView';
import { AdminRewardsShowcaseView } from '../components/admin/AdminRewardsShowcaseView';
import { AdminWelcomeVoucherView } from '../components/admin/AdminWelcomeVoucherView';
import {
  AdminAnnouncementsView,
  AdminBannersView,
  AdminDailyVerseView,
  AdminLogsView,
  AdminRanksView,
} from '../components/admin/AdminSettingsView';
import { VideoRewardSettingsCard } from '../components/video/VideoRewardSettingsCard';
import { BRAND_CONFIG } from '../config/brand';
import { isFeedPublisherProfile } from '../config/feedPublisher';
import {
  resolveDisplayNameWithLeadership,
  resolveLeadershipInfo,
} from '../config/leadership';
import { useBackNavigation } from '../hooks/useBackNavigation';
import {
  checkSupabaseConnection,
  type SupabaseConnectionStatus,
} from '../lib/supabase/client';
import { getSupabaseConfig, PLANNED_SUPABASE_TABLES } from '../lib/supabase/config';
import {
  type AdminDashboardBundle,
  fetchAdminDashboardBundle,
} from '../services/adminService';
import { adminFetchPilikartOrders } from '../services/pilikartService';
import { type AppRoute, type PilikartOrder, type UserProfile } from '../types/domain';

interface AdminDashboardProps {
  profile: UserProfile;
  onProfileChange: (profile: UserProfile) => void;
  onNavigate: (route: AppRoute) => void;
  onLogout: () => Promise<void>;
}

const ADMIN_NAV_ITEMS: Array<{
  id: AdminSection;
  label: string;
  icon: typeof LayoutGrid;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'chat', label: 'Freedom Chat', icon: MessageCircle },
  { id: 'chat_reactions', label: 'Freedom Chat Reactions', icon: SlidersHorizontal },
  { id: 'members', label: 'Members', icon: Users },
  { id: 'referrals', label: 'Referrals', icon: UserPlus },
  { id: 'products', label: 'Products & Stock', icon: Tag },
  { id: 'pilikart', label: 'Pilikart Store', icon: Store },
  { id: 'orders', label: 'Orders', icon: Package },
  { id: 'reviews', label: 'Buyer Reviews', icon: Star },
  { id: 'activities', label: 'Activities', icon: CheckCircle2 },
  { id: 'video_feed', label: 'Video Watch Reward', icon: PlaySquare },
  { id: 'gift_codes', label: 'Gift Codes', icon: Ticket },
  { id: 'welcome_voucher', label: 'Welcome Voucher', icon: Gift },
  { id: 'maintenance', label: 'Store Maintenance / Pause', icon: Wrench },
  { id: 'popup', label: 'Pop-Up Announcement', icon: Sparkles },
  { id: 'audio', label: 'Background Music', icon: Music },
  { id: 'banners', label: '5-Slot Banners', icon: ImageIcon },
  { id: 'rewards_showcase', label: 'Rewards Promo Showcase', icon: ImageIcon },
  { id: 'verse', label: 'Daily Verse', icon: BookOpen },
  { id: 'ranks', label: 'Membership Ranks', icon: Award },
  { id: 'announcements', label: 'Announcements', icon: Bell },
  { id: 'logs', label: 'Audit Logs', icon: ScrollText },
  { id: 'profile', label: 'My Profile', icon: User },
  { id: 'access', label: 'Access & Connection', icon: ShieldCheck },
];

const ADMIN_HEADER_COPY: Record<
  AdminSection,
  { eyebrow: string; title: string; subtitle: string }
> = {
  overview: {
    eyebrow: 'ADMIN CONSOLE',
    title: 'Overview',
    subtitle: 'Live member counts, points totals, inventory alerts, and pending queues.',
  },
  chat: {
    eyebrow: 'COMMUNITY MODERATION',
    title: 'Freedom Chat',
    subtitle: 'Send messages with your crimson-and-gold ADMIN badge, pin announcements, or remove messages.',
  },
  chat_reactions: {
    eyebrow: 'REACTION BOOSTS',
    title: 'Freedom Chat Reactions',
    subtitle: 'Edit Like, Heart, Care, Wow, Sad, and Angry boost counts for Freedom Chat messages.',
  },
  members: {
    eyebrow: 'MEMBER DIRECTORY',
    title: 'Members',
    subtitle: 'Search profiles, adjust points or tickets with audit reasons, and review account status.',
  },
  referrals: {
    eyebrow: 'REFERRAL REVIEWS',
    title: 'Referral Invites',
    subtitle: 'Approve or reject friend invites and send bonus Points to referrers.',
  },
  products: {
    eyebrow: 'CATALOG & INVENTORY',
    title: 'Products & Stock',
    subtitle: 'Add, edit, or archive rewards, variants, pricing, and low-stock levels.',
  },
  pilikart: {
    eyebrow: 'PHYSICAL SHOP',
    title: 'Pilikart Store',
    subtitle: 'Manage Pilikart Express Peso items (up to 5 WebP photos) and local delivery orders.',
  },
  orders: {
    eyebrow: 'FULFILLMENT QUEUE',
    title: 'Orders',
    subtitle: 'Update order statuses across all 11 delivery steps, couriers, and refunds.',
  },
  reviews: {
    eyebrow: 'BUYER FEEDBACK',
    title: 'Buyer Reviews',
    subtitle: 'Approve or reject verified buyer ratings, comments, photos, and videos.',
  },
  activities: {
    eyebrow: 'TASK MANAGEMENT',
    title: 'Activities',
    subtitle: 'Publish photo and video tasks and review member gallery submissions.',
  },
  video_feed: {
    eyebrow: 'VIDEO FEED REWARDS',
    title: 'Video Watch Reward',
    subtitle: 'Set the Points awarded when a member watches a feed video for 30 seconds (Points only).',
  },
  gift_codes: {
    eyebrow: 'PROMO REWARDS',
    title: 'Gift Codes',
    subtitle: 'Create up to 6 active secret gift codes with reward points and claim caps.',
  },
  welcome_voucher: {
    eyebrow: 'NEW MEMBER BONUS',
    title: 'Welcome Voucher',
    subtitle: 'Edit the one-time Welcome Bonus Points & Tickets voucher shown to unclaimed members.',
  },
  maintenance: {
    eyebrow: 'STORE AVAILABILITY',
    title: 'Store Maintenance / Pause',
    subtitle: 'Pause member access with a custom message while restocking; Admin stays open.',
  },
  popup: {
    eyebrow: 'FESTIVE GREETING',
    title: 'Pop-Up Announcement',
    subtitle: 'Edit and toggle the celebratory pop-up shown after the 5-second splash screen.',
  },
  audio: {
    eyebrow: 'SOUNDTRACK & AMBIENCE',
    title: 'Background Music',
    subtitle: 'Choose a built-in ambient soundtrack or paste a direct HTTPS audio URL.',
  },
  banners: {
    eyebrow: 'HOME CAROUSEL',
    title: '5-Slot Banners',
    subtitle: 'Manage all 5 home carousel slots with auto-WebP compression (max 1280px).',
  },
  rewards_showcase: {
    eyebrow: 'REWARDS TAB SHOWCASE',
    title: 'Rewards Promo Showcase',
    subtitle: 'Edit the 2-column promo showcase (5-photo auto-swipe left card + clean right photo).',
  },
  verse: {
    eyebrow: 'INSPIRATION',
    title: 'Daily Verse',
    subtitle: 'Publish or clear the Bible Verse of the Day card shown on the Member Dashboard.',
  },
  ranks: {
    eyebrow: 'TIER CONFIGURATION',
    title: 'Membership Ranks',
    subtitle: 'Edit tier thresholds. Validation prevents overlapping or out-of-order point ranges.',
  },
  announcements: {
    eyebrow: 'MESSAGING',
    title: 'Announcements',
    subtitle: 'Send targeted notifications to all members, specific ranks, or selected accounts.',
  },
  logs: {
    eyebrow: 'AUDIT TRAIL',
    title: 'Audit Logs',
    subtitle: 'Read-only immutable trail of Admin actions recorded in public.admin_logs.',
  },
  profile: {
    eyebrow: 'ADMIN IDENTITY',
    title: 'My Profile',
    subtitle: 'Upload your photo or choose a cartoon avatar, and edit your bio and favorite Bible verse.',
  },
  access: {
    eyebrow: 'SECURITY & DATABASE',
    title: 'Access & Connection',
    subtitle: "Admin access is strictly verified server-side via public.profiles.role = 'admin' and RLS.",
  },
};

const EMPTY_STATS = {
  totalMembers: 0,
  activeMembers: 0,
  suspendedMembers: 0,
  totalAvailablePoints: 0,
  totalLifetimePoints: 0,
  totalRedeemedPoints: 0,
  totalProducts: 0,
  lowStockProducts: 0,
  outOfStockProducts: 0,
  totalOrders: 0,
  pendingOrders: 0,
  pendingSubmissions: 0,
  activeGiftCodes: 0,
};

export function AdminDashboard({ profile, onProfileChange, onLogout }: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [bundle, setBundle] = useState<AdminDashboardBundle | null>(null);
  const [pilikartOrders, setPilikartOrders] = useState<PilikartOrder[]>([]);
  const [checkingConnection, setCheckingConnection] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<SupabaseConnectionStatus | null>(null);

  const supabaseConfig = getSupabaseConfig();

  useBackNavigation(section !== 'overview', () => setSection('overview'), 0);
  useBackNavigation(drawerOpen, () => setDrawerOpen(false), 20);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [res, pkRes] = await Promise.all([
        fetchAdminDashboardBundle(),
        adminFetchPilikartOrders(),
      ]);
      if (res.status === 'success' && res.data) {
        setBundle(res.data);
        const ownFreshRow = res.data.profiles.find((p) => p.id === profile.id);
        if (ownFreshRow) {
          onProfileChange({
            ...ownFreshRow,
            available_points: Number(ownFreshRow.available_points ?? 0),
            coins_balance: Number(ownFreshRow.coins_balance ?? 0),
            ticket_balance: Number(ownFreshRow.ticket_balance ?? 0),
            lifetime_points: Number(ownFreshRow.lifetime_points ?? 0),
            redeemed_points: Number(ownFreshRow.redeemed_points ?? 0),
          });
        }
      }
      if (pkRes.status === 'success') {
        setPilikartOrders(pkRes.data ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [onProfileChange, profile.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCheckConnection = async () => {
    setCheckingConnection(true);
    try {
      const result = await checkSupabaseConnection();
      setConnectionStatus(result);
    } finally {
      setCheckingConnection(false);
    }
  };

  const handleSelectSection = (next: AdminSection) => {
    setSection(next);
    setDrawerOpen(false);
    try {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch {
      // ignore in restricted WebViews
    }
  };

  const currentNav = ADMIN_NAV_ITEMS.find((i) => i.id === section) ?? ADMIN_NAV_ITEMS[0];
  const rawAdminName = [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim();
  const adminName = resolveDisplayNameWithLeadership({
    phoneNumber: profile.phone_number,
    rawName: rawAdminName || 'Admin',
  });
  const adminLeadership = resolveLeadershipInfo({
    phoneNumber: profile.phone_number,
    fullName: rawAdminName,
  });

  return (
    <div className="min-h-dvh w-full overflow-x-clip app-canvas-texture text-[#1A1615] flex flex-col">
      {/* Full-Screen Admin Navigation Drawer */}
      {drawerOpen ? (
        <aside
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#191615] text-white shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-label="Admin navigation"
        >
          <div className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-3 border-b border-white/10 px-3.5">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#191615] hover:bg-[#FAF6F0] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="font-display text-[16px] font-bold text-white truncate">
              Admin Menu
            </span>
          </div>
          <nav aria-label="Admin navigation" className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-3 py-3 space-y-0.5">
              {ADMIN_NAV_ITEMS.filter(
                (item) => item.id !== 'chat_reactions' || isFeedPublisherProfile(profile),
              ).map((item) => {
                const Icon = item.icon;
                const isActive = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectSection(item.id)}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-[14px] font-medium cursor-pointer ${
                      isActive
                        ? 'bg-[#B8142C] text-white font-semibold'
                        : 'text-white/80 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          <div className="shrink-0 border-t border-white/10 px-4 pt-4 pb-[max(16px,env(safe-area-inset-bottom))] space-y-2">
            <div className="flex items-center gap-2.5 px-2 text-[12px]">
              <AvatarDisplay
                name={adminName}
                avatarUrl={profile.avatar_url}
                avatarPreset={profile.avatar_preset}
                avatarVersion={profile.updated_at}
                sizeClass="h-8 w-8"
                textClass="text-[11px]"
                ringClass="ring-2 ring-[#D4AF37]"
              />
              <div className="min-w-0">
                <p className="font-semibold text-white truncate">{adminName}</p>
                {adminLeadership ? (
                  <div className="mt-1">
                    <LeadershipBadge info={adminLeadership} size="xs" />
                  </div>
                ) : (
                  <p className="text-[11px] text-[#C59B47]">Verified Admin</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="flex min-h-[42px] w-full items-center gap-2 rounded-lg px-2 text-[13px] font-medium text-white/80 hover:bg-white/10 cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>
      ) : null}

      {/* Main Content Area (Strictly Mobile-Only Layout) */}
      <div className="relative flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 border-b border-white/15 bg-[#7A0918]/95 backdrop-blur-md text-white">
          <div className="flex h-full items-center justify-between gap-2 px-3">
            <div className="flex items-center gap-2 min-w-0">
              {section !== 'overview' ? (
                <button
                  type="button"
                  onClick={() => setSection('overview')}
                  aria-label="Back to Overview"
                  className="press-tactile inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center gap-1 rounded-full border border-white/85 bg-white px-3 text-[13px] font-bold text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Back</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="Open admin menu"
                  className="press-tactile inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white hover:bg-white/15 cursor-pointer"
                >
                  <Menu className="h-5 w-5" />
                </button>
              )}
              <span className="font-display text-[15px] font-bold text-white truncate">
                {currentNav.label}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <SoundToggleButton tone="light" />
              <button
                type="button"
                onClick={() => void loadData()}
                aria-label="Refresh admin data"
                className="press-tactile flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/15 cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => void onLogout()}
                aria-label="Sign Out"
                className="press-tactile inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6C782]/45 bg-[#191615] text-white hover:bg-[#2F2927] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        {/* Dedicated Curved Crimson Header Hero Band */}
        <section
          className="relative overflow-hidden rounded-b-[28px] text-white"
          style={{
            background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 62%, #6E0816 100%)',
            boxShadow: '0 10px 26px -14px rgba(122, 9, 24, 0.5)',
          }}
        >
          <div className="relative z-10 px-4 pt-3.5 pb-9">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#F5D487]">
              {ADMIN_HEADER_COPY[section].eyebrow}
            </p>
            <h1 className="mt-1 font-display text-[21px] font-bold leading-tight text-white">
              {ADMIN_HEADER_COPY[section].title}
            </h1>
            <p className="mt-1 text-[12px] leading-relaxed text-[#FFF5E4]/90">
              {ADMIN_HEADER_COPY[section].subtitle}
            </p>
          </div>
          <div
            className="h-[3px] w-full"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, #D4AF37 22%, #FFE59B 50%, #D4AF37 78%, transparent 100%)',
            }}
            aria-hidden="true"
          />
        </section>

        <main className="relative z-10 -mt-4 w-full flex-1 px-3.5 pb-28 touch-pan-y">
          {bundle?.warnings && bundle.warnings.length > 0 ? (
            <div className="mb-4 space-y-2">
              {bundle.warnings.map((w, i) => (
                <StatusNotice key={i} tone="warning" message={w} />
              ))}
            </div>
          ) : null}

          {section === 'overview' ? (
            <AdminOverviewView
              stats={bundle?.stats ?? EMPTY_STATS}
              loading={loading}
              onJump={handleSelectSection}
            />
          ) : null}

          {section === 'chat' ? (
            <FreedomChatView
              currentUser={profile}
              isAdmin
              onBack={() => setSection('overview')}
            />
          ) : null}

          {section === 'chat_reactions' && isFeedPublisherProfile(profile) ? (
            <AdminFreedomReactionsView adminId={profile.id} />
          ) : null}

          {section === 'members' ? (
            <AdminMembersView
              adminId={profile.id}
              profiles={bundle?.profiles ?? []}
              ranks={bundle?.ranks ?? []}
              onChanged={loadData}
            />
          ) : null}

          {section === 'referrals' ? (
            <AdminReferralsView
              profiles={bundle?.profiles ?? []}
              onChanged={loadData}
            />
          ) : null}

          {section === 'products' ? (
            <AdminProductsView
              adminId={profile.id}
              products={bundle?.products ?? []}
              onChanged={loadData}
            />
          ) : null}

          {section === 'pilikart' ? (
            <AdminPilikartView adminId={profile.id} />
          ) : null}

          {section === 'orders' ? (
            <AdminOrdersView
              orders={bundle?.orders ?? []}
              pilikartOrders={pilikartOrders}
              products={bundle?.products ?? []}
              onChanged={loadData}
            />
          ) : null}

          {section === 'reviews' ? (
            <AdminReviewsView
              adminId={profile.id}
              profiles={bundle?.profiles ?? []}
              products={bundle?.products ?? []}
              onChanged={loadData}
            />
          ) : null}

          {section === 'activities' ? (
            <AdminActivitiesView
              adminId={profile.id}
              activities={bundle?.activities ?? []}
              submissions={bundle?.submissions ?? []}
              onChanged={loadData}
            />
          ) : null}

          {section === 'video_feed' ? (
            <VideoRewardSettingsCard userId={profile.id} />
          ) : null}

          {section === 'gift_codes' ? (
            <AdminGiftCodesView
              adminId={profile.id}
              giftCodes={bundle?.giftCodes ?? []}
              onChanged={loadData}
            />
          ) : null}

          {section === 'welcome_voucher' ? (
            <AdminWelcomeVoucherView adminId={profile.id} />
          ) : null}

          {section === 'maintenance' ? (
            <AdminMaintenanceView adminId={profile.id} />
          ) : null}

          {section === 'popup' ? <AdminPopupAnnouncementView adminId={profile.id} /> : null}

          {section === 'audio' ? <AdminAudioSettingsView adminId={profile.id} /> : null}

          {section === 'banners' ? (
            <AdminBannersView
              adminId={profile.id}
              banners={bundle?.banners ?? []}
              onChanged={loadData}
            />
          ) : null}

          {section === 'rewards_showcase' ? (
            <AdminRewardsShowcaseView adminId={profile.id} />
          ) : null}

          {section === 'verse' ? <AdminDailyVerseView adminId={profile.id} /> : null}

          {section === 'ranks' ? (
            <AdminRanksView
              adminId={profile.id}
              ranks={bundle?.ranks ?? []}
              onChanged={loadData}
            />
          ) : null}

          {section === 'announcements' ? (
            <AdminAnnouncementsView
              adminId={profile.id}
              profiles={bundle?.profiles ?? []}
              ranks={bundle?.ranks ?? []}
            />
          ) : null}

          {section === 'logs' ? <AdminLogsView logs={bundle?.auditLogs ?? []} /> : null}

          {section === 'profile' ? (
            <div className="max-w-3xl">
              <ProfileIdentityEditor
                profile={profile}
                onProfileUpdated={onProfileChange}
                heading="Admin Avatar & Public Profile Card"
                fetchFreshOnMount
              />
            </div>
          ) : null}

          {section === 'access' ? (
            <section className="space-y-5 max-w-4xl">
              <div className="rounded-2xl border border-[#E9D3A1] bg-white card-featured-gold divide-y divide-[#E9DFD5]">
                <div className="flex flex-col gap-1 px-4 py-3.5">
                  <div>
                    <p className="text-[13px] font-semibold text-[#1A1615]">Environment Variables</p>
                    <p className="text-[12px] text-[#827874] font-mono break-all">
                      VITE_SUPABASE_URL · VITE_SUPABASE_ANON_KEY
                    </p>
                  </div>
                  <span className="text-[12px] font-semibold text-[#70531E]">
                    {supabaseConfig.configurationError
                      ? 'Invalid config'
                      : supabaseConfig.isConfigured
                        ? 'Configured'
                        : 'Not configured'}
                  </span>
                </div>

                <div className="flex flex-col gap-3 px-4 py-3.5">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-[#1A1615]">Safe Connection Check</p>
                    <p className="text-[12px] text-[#5E5552]">
                      {connectionStatus
                        ? connectionStatus.message
                        : supabaseConfig.configurationError ??
                          'Verify Supabase reachability safely without exposing keys.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCheckConnection()}
                    disabled={checkingConnection}
                    className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#DDD6D2] bg-white px-3.5 text-[12px] font-semibold text-[#1A1615] hover:border-[#1A1615] disabled:opacity-60 cursor-pointer whitespace-nowrap self-start"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${checkingConnection ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{checkingConnection ? 'Checking…' : 'Check Connection'}</span>
                  </button>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-[#E3DDD9] bg-white">
                <div className="border-b border-[#E3DDD9] px-4 py-3">
                  <h3 className="font-display text-[14px] font-semibold text-[#1A1615]">
                    Core Schema Tables
                  </h3>
                </div>
                <div className="divide-y divide-[#E3DDD9]">
                  {PLANNED_SUPABASE_TABLES.map((table) => (
                    <div
                      key={table.name}
                      className="flex flex-col gap-1 px-4 py-3"
                    >
                      <span className="font-mono text-[12px] font-medium text-[#1A1615] break-all">
                        public.{table.name}
                      </span>
                      <span className="text-[12px] text-[#5E5552]">
                        {table.purpose}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ) : null}
        </main>
      </div>
    </div>
  );
}
