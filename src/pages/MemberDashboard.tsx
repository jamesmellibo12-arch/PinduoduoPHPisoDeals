import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  Gift,
  Home,
  LogOut,
  MessageCircle,
  Package,
  PlaySquare,
  RefreshCw,
  ShoppingBag,
  Store,
  Trophy,
  User,
} from 'lucide-react';
import { AvatarDisplay } from '../components/AvatarDisplay';
import { BrandLogo } from '../components/BrandLogo';
import { FreedomChatView } from '../components/FreedomChatView';
import { LeadershipBadge } from '../components/LeadershipBadge';
import { MemberCardModal } from '../components/MemberCardModal';
import { PilikartExpressBadge } from '../components/PilikartExpressBadge';
import { SoundToggleButton } from '../components/SoundToggleButton';
import { StatusNotice } from '../components/StatusNotice';
import { TicketBadge } from '../components/TicketBadge';
import { ActivitiesView } from '../components/member/ActivitiesView';
import { ActivityAwardModal } from '../components/member/ActivityAwardModal';
import { AdminAnnouncementModal } from '../components/member/AdminAnnouncementModal';
import { BannerCarousel } from '../components/member/BannerCarousel';
import { CheckInBurst } from '../components/member/CheckInBurst';
import { CustomerServiceWidget } from '../components/member/CustomerServiceWidget';
import { DailyVerseCard } from '../components/member/DailyVerseCard';
import { DeliveryAlertModal } from '../components/member/DeliveryAlertModal';
import {
  GiftCodeCelebrationModal,
  type GiftCodeCelebrationData,
} from '../components/member/GiftCodeCelebrationModal';
import { GiftCodeClaimCard } from '../components/member/GiftCodeClaimCard';
import { InviteFriendCard } from '../components/member/InviteFriendCard';
import { MemberProfileView } from '../components/member/MemberProfileView';
import { NotificationsSheet } from '../components/member/NotificationsSheet';
import { OrdersView } from '../components/member/OrdersView';
import { PilikartLocationModal } from '../components/member/PilikartLocationModal';
import { PilikartStoreView } from '../components/member/PilikartStoreView';
import { PointsAndRanksView } from '../components/member/PointsAndRanksView';
import { RewardsShopView } from '../components/member/RewardsShopView';
import { SharePointsCard } from '../components/member/SharePointsCard';
import { StorePausedScreen } from '../components/member/StorePausedScreen';
import { VideoFeedView } from '../components/member/VideoFeedView';
import {
  WELCOME_VOUCHER_POPUP_KEY,
  WelcomeVoucherPopupModal,
  WelcomeVoucherTicket,
} from '../components/member/WelcomeVoucherCard';
import { BRAND_CONFIG } from '../config/brand';
import {
  resolveDisplayNameWithLeadership,
  resolveLeadershipInfo,
} from '../config/leadership';
import { useBackNavigation } from '../hooks/useBackNavigation';
import { playCheckInSound, playNotificationSound, stopDeliveryAlarm } from '../lib/soundEffects';
import { getSupabaseClient } from '../lib/supabase/client';
import { fetchVerifiedProfile } from '../services/authService';
import { subscribeToAllProfileUpdates } from '../services/freedomChatService';
import {
  claimWelcomeVoucher,
  fetchActivitiesAndSubmissions,
  fetchBanners,
  fetchCoinsLedger,
  fetchDailyVerse,
  fetchLeaderboardTop5,
  fetchMembershipRanks,
  fetchMyLeaderboardRank,
  fetchMyOrders,
  fetchMyReferralInvites,
  fetchNotifications,
  fetchPointsLedger,
  fetchProductsWithDetails,
  fetchShippingAddresses,
  fetchStoreMaintenanceSettings,
  fetchTicketLedger,
  fetchTodayCheckIn,
  fetchWelcomeVoucherSettings,
  markAllNotificationsRead,
  markNotificationRead,
  performDailyCheckIn,
  syncProfileLastDeviceId,
} from '../services/memberService';
import { fetchMyPilikartOrders, fetchPilikartProducts } from '../services/pilikartService';
import { getOrCreateDeviceId } from '../utils/deviceId';
import {
  type Activity,
  type ActivitySubmission,
  type BannerSlot,
  type CoinsLedgerRow,
  type DailyCheckInRow,
  type DailyVerse,
  type LeaderboardEntry,
  type MembershipRank,
  type MyLeaderboardRank,
  type NotificationItem,
  PILIKART_CART_STORAGE_KEY,
  PILIKART_LOCATIONS,
  type OrderWithItems,
  type PilikartCartItem,
  type PilikartLocation,
  type PilikartOrder,
  type PilikartProduct,
  type PointsLedgerRow,
  type ProductWithDetails,
  type PublicMemberCard,
  type ReferralInvite,
  type ShippingAddress,
  type StoreMaintenanceSettings,
  type TicketLedgerRow,
  type UserProfile,
  type WelcomeVoucherSettings,
} from '../types/domain';

type MemberTab = 'home' | 'chat' | 'rewards' | 'video' | 'orders' | 'activities' | 'points' | 'profile';

interface MemberDashboardProps {
  profile: UserProfile;
  onProfileChange: (profile: UserProfile) => void;
  onLogout: () => Promise<void>;
}

const DESKTOP_NAV: Array<{ id: MemberTab; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'chat', label: 'Freedom Chat', icon: MessageCircle },
  { id: 'rewards', label: 'Rewards Shop', icon: ShoppingBag },
  { id: 'video', label: 'Video', icon: PlaySquare },
  { id: 'orders', label: 'My Orders', icon: Package },
  { id: 'activities', label: 'Photo & Video Tasks', icon: CheckCircle2 },
  { id: 'points', label: 'Points & Ranks', icon: Award },
  { id: 'profile', label: 'Profile & Addresses', icon: User },
];

// Strictly fixed 5-tab mobile bottom nav (Home | Rewards | Video | Orders | Profile)
const MOBILE_BOTTOM_NAV: Array<{ id: MemberTab; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'rewards', label: 'Rewards', icon: ShoppingBag },
  { id: 'video', label: 'Video', icon: PlaySquare },
  { id: 'orders', label: 'Orders', icon: Package },
  { id: 'profile', label: 'Profile', icon: User },
];

const MEMBER_HEADER_COPY: Record<
  MemberTab,
  { eyebrow: string; title: string; subtitle: string }
> = {
  home: {
    eyebrow: 'PINDUODUO PH',
    title: 'Member Home',
    subtitle: 'Daily check-ins, Promo, Rewards, and your live points & ticket balance.',
  },
  chat: {
    eyebrow: 'COMMUNITY LOUNGE',
    title: 'Freedom Chat',
    subtitle: 'Connect with fellow members, share blessings, and tap any profile to view their card.',
  },
  rewards: {
    eyebrow: 'REWARDS MARKETPLACE',
    title: 'Rewards Shop',
    subtitle: 'Redeem your points and Tickets for Promo, Rewards, and Freebies.',
  },
  video: {
    eyebrow: 'COMMUNITY REELS & POSTS',
    title: 'Video Feed',
    subtitle: 'Watch short updates for 30 seconds to earn bonus Points directly into your wallet.',
  },
  orders: {
    eyebrow: 'ORDER TRACKING',
    title: 'My Orders',
    subtitle:
      'Follow every shipment step from Pending through Delivered, with historical points prices preserved.',
  },
  activities: {
    eyebrow: 'EARN BONUS POINTS',
    title: 'Photo & Video Tasks',
    subtitle:
      'Upload proof directly from your device gallery to earn one-time points upon Seller approval.',
  },
  points: {
    eyebrow: 'LOYALTY & RANKINGS',
    title: 'Points & Ranks',
    subtitle: 'Review your points history, Bronze-to-Mythic tier ladder, and live leaderboard.',
  },
  profile: {
    eyebrow: 'ACCOUNT & DELIVERY',
    title: 'Member Profile',
    subtitle: 'Manage your personal details and Philippine shipping addresses.',
  },
};

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

type CheckInWindowState = 'open' | 'checked_in' | 'overnight';

function formatCountdownHms(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

function getManilaCheckInStatus(
  nowMs: number,
  lastCheckInIso: string | null,
): {
  state: CheckInWindowState;
  countdownLabel: string;
} {
  const manilaClock = new Date(nowMs + MANILA_OFFSET_MS);
  const year = manilaClock.getUTCFullYear();
  const month = manilaClock.getUTCMonth();
  const day = manilaClock.getUTCDate();
  const manilaHour = manilaClock.getUTCHours();

  const todaySixAmMs = Date.UTC(year, month, day, 6, 0, 0, 0) - MANILA_OFFSET_MS;

  // Overnight window: 12:00 AM to 5:59 AM PH time -> disabled with live countdown to 6:00 AM PH
  if (manilaHour < 6) {
    return {
      state: 'overnight',
      countdownLabel: formatCountdownHms(Math.max(0, todaySixAmMs - nowMs)),
    };
  }

  // Open window: 6:00 AM to 11:59 PM PH time -> once per day
  const lastMs = lastCheckInIso ? new Date(lastCheckInIso).getTime() : 0;
  if (lastMs >= todaySixAmMs) {
    const tomorrowSixAmMs = todaySixAmMs + DAY_MS;
    return {
      state: 'checked_in',
      countdownLabel: formatCountdownHms(Math.max(0, tomorrowSixAmMs - nowMs)),
    };
  }

  return { state: 'open', countdownLabel: '00:00:00' };
}

export function MemberDashboard({
  profile,
  onProfileChange,
  onLogout,
}: MemberDashboardProps) {
  const [activeTab, setActiveTab] = useState<MemberTab>('home');
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const [banners, setBanners] = useState<BannerSlot[]>([]);
  const [ranks, setRanks] = useState<MembershipRank[]>([]);
  const [todayCheckIn, setTodayCheckIn] = useState<DailyCheckInRow | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkInFeedback, setCheckInFeedback] = useState<{
    tone: 'neutral' | 'warning';
    message: string;
  } | null>(null);

  const [products, setProducts] = useState<ProductWithDetails[]>([]);
  const [orders, setOrders] = useState<OrderWithItems[]>([]);
  const [pilikartOrders, setPilikartOrders] = useState<PilikartOrder[]>([]);
  const [ledger, setLedger] = useState<PointsLedgerRow[]>([]);
  const [coinsLedger, setCoinsLedger] = useState<CoinsLedgerRow[]>([]);
  const [ticketLedger, setTicketLedger] = useState<TicketLedgerRow[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myRank, setMyRank] = useState<MyLeaderboardRank | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [submissions, setSubmissions] = useState<ActivitySubmission[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [referralInvites, setReferralInvites] = useState<ReferralInvite[]>([]);
  const [addresses, setAddresses] = useState<ShippingAddress[]>([]);
  const [dailyVerse, setDailyVerse] = useState<DailyVerse | null>(null);
  const [welcomeVoucher, setWelcomeVoucher] = useState<WelcomeVoucherSettings | null>(null);
  const [maintenance, setMaintenance] = useState<StoreMaintenanceSettings | null>(null);
  const [voucherPopupOpen, setVoucherPopupOpen] = useState(false);
  const [claimingVoucher, setClaimingVoucher] = useState(false);
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [voucherNotice, setVoucherNotice] = useState<string | null>(null);
  const [checkInPopup, setCheckInPopup] = useState<{
    points: number;
    newBalance: number;
  } | null>(null);
  const [selectedMemberCard, setSelectedMemberCard] = useState<{
    userId: string;
    name: string;
    initialCard?: Partial<PublicMemberCard>;
    openNonce: number;
  } | null>(null);
  const [rewardsOverlayOpen, setRewardsOverlayOpen] = useState(false);
  const [videoOverlayOpen, setVideoOverlayOpen] = useState(false);
  const [ordersOverlayOpen, setOrdersOverlayOpen] = useState(false);
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  const [csOpen, setCsOpen] = useState(false);
  const [pilikartProducts, setPilikartProducts] = useState<PilikartProduct[]>([]);
  const [homePilikartPreviewIds, setHomePilikartPreviewIds] = useState<string[]>([]);
  const [pilikartError, setPilikartError] = useState<string | null>(null);
  const [pilikartLocationModalOpen, setPilikartLocationModalOpen] = useState(false);
  const [pilikartSelectedLocation, setPilikartSelectedLocation] = useState<PilikartLocation | null>(
    null,
  );
  const [pilikartStoreOpen, setPilikartStoreOpen] = useState(false);
  const [returnTab, setReturnTab] = useState<'rewards' | 'pilikart' | null>(null);
  const [pilikartInitialStep, setPilikartInitialStep] = useState<'grid' | 'cart'>('grid');
  const [pilikartCartSyncNonce, setPilikartCartSyncNonce] = useState(0);
  const [activeAwardModal, setActiveAwardModal] = useState<NotificationItem | null>(null);
  const [acknowledgingAward, setAcknowledgingAward] = useState(false);
  const [activeDeliveryAlert, setActiveDeliveryAlert] = useState<NotificationItem | null>(null);
  const [acknowledgingDelivery, setAcknowledgingDelivery] = useState(false);
  const [activeAnnouncement, setActiveAnnouncement] = useState<NotificationItem | null>(null);
  const [acknowledgingAnnouncement, setAcknowledgingAnnouncement] = useState(false);

  const shuffleHomePilikartPreview = useCallback((items: PilikartProduct[]) => {
    const inStock = items.filter((p) => (p.stock ?? 0) > 0);
    const pool = [...inStock];
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    setHomePilikartPreviewIds(pool.slice(0, 3).map((p) => p.id));
  }, []);

  useEffect(() => {
    if (pilikartProducts.length === 0) return;
    setHomePilikartPreviewIds((prev) => {
      if (prev.length > 0) return prev;
      const pool = [...pilikartProducts.filter((p) => (p.stock ?? 0) > 0)];
      for (let i = pool.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      return pool.slice(0, 3).map((p) => p.id);
    });
  }, [pilikartProducts]);

  const homePilikartPreviews = homePilikartPreviewIds
    .map((id) => pilikartProducts.find((p) => p.id === id && (p.stock ?? 0) > 0))
    .filter((p): p is PilikartProduct => Boolean(p))
    .slice(0, 3);
  const [giftCodeCelebration, setGiftCodeCelebration] =
    useState<GiftCodeCelebrationData | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [profilesSyncNonce, setProfilesSyncNonce] = useState(0);
  const prevUnreadRef = useRef<number | null>(null);
  const shownAwardIdsRef = useRef<Set<string>>(new Set());
  const shownVideoAwardPostIdsRef = useRef<Set<string>>(new Set());
  const activeAwardModalRef = useRef<NotificationItem | null>(null);
  const dismissedDeliveryIdsRef = useRef<Set<string>>(new Set());
  const activeDeliveryAlertRef = useRef<NotificationItem | null>(null);
  const dismissedAnnouncementIdsRef = useRef<Set<string>>(new Set());
  const activeAnnouncementRef = useRef<NotificationItem | null>(null);
  const hasMountedTabRef = useRef(false);

  useEffect(() => {
    activeAwardModalRef.current = activeAwardModal;
  }, [activeAwardModal]);

  useEffect(() => {
    activeDeliveryAlertRef.current = activeDeliveryAlert;
  }, [activeDeliveryAlert]);

  useEffect(() => {
    activeAnnouncementRef.current = activeAnnouncement;
  }, [activeAnnouncement]);

  const hasInnerOverlay =
    rewardsOverlayOpen ||
    videoOverlayOpen ||
    ordersOverlayOpen ||
    pilikartStoreOpen ||
    pilikartLocationModalOpen ||
    addressFormOpen ||
    notificationsOpen ||
    Boolean(selectedMemberCard) ||
    Boolean(activeAwardModal) ||
    Boolean(activeDeliveryAlert) ||
    Boolean(activeAnnouncement) ||
    Boolean(giftCodeCelebration) ||
    Boolean(checkInPopup) ||
    voucherPopupOpen ||
    csOpen;

  const hasInnerOverlayRef = useRef(hasInnerOverlay);
  hasInnerOverlayRef.current = hasInnerOverlay;
  const returnTabRef = useRef(returnTab);
  returnTabRef.current = returnTab;

  useBackNavigation(
    activeTab !== 'home' && !hasInnerOverlay && !returnTab,
    () => {
      if (hasInnerOverlayRef.current || returnTabRef.current) return;
      setActiveTab('home');
    },
    0,
  );

  const returnTabClearTimerRef = useRef<number | null>(null);
  const updateReturnTab = useCallback((next: 'rewards' | 'pilikart' | null) => {
    if (returnTabClearTimerRef.current !== null) {
      window.clearTimeout(returnTabClearTimerRef.current);
      returnTabClearTimerRef.current = null;
    }
    if (next) {
      setReturnTab(next);
    } else {
      // Delay clearing slightly so closing an inner overlay never double-pops straight to Home
      returnTabClearTimerRef.current = window.setTimeout(() => {
        setReturnTab(null);
        returnTabClearTimerRef.current = null;
      }, 120);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (returnTabClearTimerRef.current !== null) {
        window.clearTimeout(returnTabClearTimerRef.current);
      }
    };
  }, []);

  const inspectDeliveryAlerts = useCallback((list: NotificationItem[]): boolean => {
    const nextUnreadDelivery = list.find(
      (n) =>
        n.type === 'delivery_alert' &&
        !n.is_read &&
        !dismissedDeliveryIdsRef.current.has(n.id),
    );
    if (!nextUnreadDelivery) {
      return false;
    }
    if (activeDeliveryAlertRef.current) {
      return true;
    }
    activeDeliveryAlertRef.current = nextUnreadDelivery;
    setActiveDeliveryAlert(nextUnreadDelivery);
    return true;
  }, []);

  const isAdminAnnouncementNotification = useCallback((n: NotificationItem): boolean => {
    if (n.is_read) return false;
    const t = (n.type ?? '').trim().toLowerCase();
    const excluded = new Set([
      'delivery_alert',
      'wallet_award',
      'activity_award',
      'video_reward',
      'gift_code',
      'referral',
      'checkin',
      'check_in',
      'order_update',
      'order_status',
    ]);
    if (excluded.has(t)) return false;
    const explicit = new Set([
      'announcement',
      'admin_announcement',
      'broadcast',
      'admin_message',
      'general',
      'system',
      'notice',
    ]);
    if (!t || explicit.has(t)) return true;
    return !t.includes('delivery') && !t.includes('award') && !t.includes('reward') && !t.includes('order');
  }, []);

  const inspectAnnouncements = useCallback(
    (list: NotificationItem[]): boolean => {
      const nextUnreadAnnouncement = list.find(
        (n) =>
          isAdminAnnouncementNotification(n) &&
          !dismissedAnnouncementIdsRef.current.has(n.id),
      );
      if (!nextUnreadAnnouncement) {
        return false;
      }
      if (activeAnnouncementRef.current) {
        return true;
      }
      activeAnnouncementRef.current = nextUnreadAnnouncement;
      setActiveAnnouncement(nextUnreadAnnouncement);
      return true;
    },
    [isAdminAnnouncementNotification],
  );

  const inspectActivityAwards = useCallback((list: NotificationItem[]): boolean => {
    const nextUnreadAward = list.find(
      (n) =>
        (n.type === 'activity_award' || n.type === 'wallet_award') &&
        !n.is_read &&
        !shownAwardIdsRef.current.has(n.id) &&
        !(n.type === 'wallet_award' && n.ref_id && shownVideoAwardPostIdsRef.current.has(n.ref_id)),
    );
    if (!nextUnreadAward || activeAwardModalRef.current) {
      return false;
    }
    shownAwardIdsRef.current.add(nextUnreadAward.id);
    setActiveAwardModal(nextUnreadAward);
    return true;
  }, []);

  const loadMemberData = useCallback(async () => {
    setLoading(true);
    setDataError(null);
    try {
      const [
        profileRes,
        bannersRes,
        ranksRes,
        checkInRes,
        productsRes,
        ordersRes,
        pilikartOrdersRes,
        ledgerRes,
        coinsLedgerRes,
        ticketLedgerRes,
        lbRes,
        myRankRes,
        actRes,
        notifRes,
        invitesRes,
        addrRes,
        verseRes,
        voucherRes,
        maintenanceRes,
        pilikartRes,
      ] = await Promise.all([
        fetchVerifiedProfile(profile.id),
        fetchBanners(),
        fetchMembershipRanks(),
        fetchTodayCheckIn(profile.id),
        fetchProductsWithDetails(),
        fetchMyOrders(profile.id),
        fetchMyPilikartOrders(profile.id),
        fetchPointsLedger(profile.id),
        fetchCoinsLedger(profile.id),
        fetchTicketLedger(profile.id),
        fetchLeaderboardTop5(),
        fetchMyLeaderboardRank(),
        fetchActivitiesAndSubmissions(profile.id),
        fetchNotifications(profile.id),
        fetchMyReferralInvites(profile.id),
        fetchShippingAddresses(profile.id),
        fetchDailyVerse(),
        fetchWelcomeVoucherSettings(),
        fetchStoreMaintenanceSettings(),
        fetchPilikartProducts(),
      ]);

      const resolvedProfile =
        profileRes.status === 'success' && profileRes.data ? profileRes.data : profile;
      if (profileRes.status === 'success' && profileRes.data) {
        onProfileChange(profileRes.data);
      }

      setBanners(bannersRes.data ?? []);
      setRanks(ranksRes.data ?? []);
      setTodayCheckIn(checkInRes.data ?? null);
      setProducts(productsRes.data ?? []);
      setOrders(ordersRes.data ?? []);
      setPilikartOrders(pilikartOrdersRes.data ?? []);
      setLedger(ledgerRes.data ?? []);
      setCoinsLedger(coinsLedgerRes.data ?? []);
      setTicketLedger(ticketLedgerRes.data ?? []);
      setLeaderboard(lbRes.data ?? []);
      setMyRank(myRankRes.status === 'success' ? myRankRes.data : null);
      setActivities(actRes.data?.activities ?? []);
      setSubmissions(actRes.data?.submissions ?? []);
      const nextNotifs = notifRes.data ?? [];
      const showedDeliveryPopup = inspectDeliveryAlerts(nextNotifs);
      const showedAnnouncementPopup = showedDeliveryPopup
        ? false
        : inspectAnnouncements(nextNotifs);
      const showedAwardPopup =
        showedDeliveryPopup || showedAnnouncementPopup
          ? false
          : inspectActivityAwards(nextNotifs);
      const nextUnread = nextNotifs.filter((n) => !n.is_read).length;
      if (
        !showedDeliveryPopup &&
        !showedAnnouncementPopup &&
        !showedAwardPopup &&
        prevUnreadRef.current !== null &&
        nextUnread > prevUnreadRef.current
      ) {
        playNotificationSound();
      }
      prevUnreadRef.current = nextUnread;

      setNotifications(nextNotifs);
      setReferralInvites(invitesRes.data ?? []);
      setAddresses(addrRes.data ?? []);
      setDailyVerse(verseRes.data ?? null);
      const loadedVoucher = voucherRes.data ?? null;
      setWelcomeVoucher(loadedVoucher);
      setMaintenance(maintenanceRes.data ?? null);
      if (pilikartRes.status === 'success') {
        setPilikartProducts(pilikartRes.data ?? []);
        setPilikartError(null);
      } else {
        setPilikartError(pilikartRes.message ?? null);
      }

      // Show post-registration surprise pop-up once if enabled & not yet claimed
      try {
        const shouldShow =
          window.sessionStorage.getItem(WELCOME_VOUCHER_POPUP_KEY) === '1';
        if (
          shouldShow &&
          loadedVoucher?.is_enabled &&
          resolvedProfile.welcome_voucher_claimed !== true
        ) {
          setVoucherPopupOpen(true);
        } else if (resolvedProfile.welcome_voucher_claimed === true) {
          window.sessionStorage.removeItem(WELCOME_VOUCHER_POPUP_KEY);
          setVoucherPopupOpen(false);
        }
      } catch {
        // Ignore storage restrictions
      }

      const firstCriticalError = [
        bannersRes,
        ranksRes,
        productsRes,
        ordersRes,
        ledgerRes,
      ].find((r) => r.status === 'error');
      if (firstCriticalError?.message) {
        setDataError(firstCriticalError.message);
      }
    } finally {
      setLoading(false);
    }
  }, [inspectActivityAwards, inspectDeliveryAlerts, onProfileChange, profile.id]);

  const refreshLeaderboardOnly = useCallback(async () => {
    const [profileRes, lbRes, myRankRes] = await Promise.all([
      fetchVerifiedProfile(profile.id),
      fetchLeaderboardTop5(),
      fetchMyLeaderboardRank(),
    ]);
    if (profileRes.status === 'success' && profileRes.data) {
      onProfileChange(profileRes.data);
    }
    if (lbRes.status === 'success') setLeaderboard(lbRes.data ?? []);
    if (myRankRes.status === 'success') setMyRank(myRankRes.data);
    setProfilesSyncNonce((n) => n + 1);
  }, [onProfileChange, profile.id]);

  const refreshOrdersOnly = useCallback(async () => {
    const [ordersRes, pkOrdersRes] = await Promise.all([
      fetchMyOrders(profile.id),
      fetchMyPilikartOrders(profile.id),
    ]);
    if (ordersRes.status === 'success') setOrders(ordersRes.data ?? []);
    if (pkOrdersRes.status === 'success') setPilikartOrders(pkOrdersRes.data ?? []);
  }, [profile.id]);

  useEffect(() => {
    void loadMemberData();
    void syncProfileLastDeviceId(profile.id, getOrCreateDeviceId());
  }, [loadMemberData, profile.id]);

  const refreshCatalogOnly = useCallback(async () => {
    const [productsRes, pilikartRes, ordersRes, pkOrdersRes] = await Promise.all([
      fetchProductsWithDetails(),
      fetchPilikartProducts(),
      fetchMyOrders(profile.id),
      fetchMyPilikartOrders(profile.id),
    ]);
    if (productsRes.status === 'success') {
      setProducts(productsRes.data ?? []);
    }
    if (pilikartRes.status === 'success') {
      setPilikartProducts(pilikartRes.data ?? []);
      setPilikartError(null);
    }
    if (ordersRes.status === 'success') {
      setOrders(ordersRes.data ?? []);
    }
    if (pkOrdersRes.status === 'success') {
      setPilikartOrders(pkOrdersRes.data ?? []);
    }
  }, [profile.id]);

  useEffect(() => {
    if (!hasMountedTabRef.current) {
      hasMountedTabRef.current = true;
      return;
    }
    if (activeTab === 'home' || activeTab === 'points' || activeTab === 'profile') {
      void refreshLeaderboardOnly();
    }
    if (activeTab === 'rewards' || activeTab === 'orders') {
      void refreshCatalogOnly();
    }
  }, [activeTab, refreshCatalogOnly, refreshLeaderboardOnly]);

  useEffect(() => {
    if (pilikartStoreOpen) {
      void refreshCatalogOnly();
    }
  }, [pilikartStoreOpen, refreshCatalogOnly]);

  // Live Supabase Realtime sync for products, pilikart_products, orders, and pilikart_orders
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let debounceTimer: number | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        void refreshCatalogOnly();
      }, 250);
    };

    const channel = supabase
      .channel(`member-catalog-live-${profile.id}-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products' },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pilikart_products' },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `user_id=eq.${profile.id}`,
        },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'pilikart_orders',
          filter: `user_id=eq.${profile.id}`,
        },
        scheduleRefresh,
      )
      .subscribe();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshCatalogOnly();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      document.removeEventListener('visibilitychange', handleVisibility);
      void supabase.removeChannel(channel);
    };
  }, [profile.id, refreshCatalogOnly]);

  // Live Supabase Realtime sync on any public.profiles change (manual edits, check-ins, redemptions)
  useEffect(() => {
    let debounceTimer: number | null = null;
    const unsubscribe = subscribeToAllProfileUpdates(() => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        void refreshLeaderboardOnly();
      }, 150);
    }, `member-dashboard-profiles-${profile.id}`);

    return () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      unsubscribe();
    };
  }, [profile.id, refreshLeaderboardOnly]);

  // Listen for new notifications (including delivery_alert & activity_award) via Supabase Realtime,
  // foreground resume (visibilitychange), and gentle fallback poll
  useEffect(() => {
    let active = true;

    const checkNotificationsAndBalance = async () => {
      try {
        const notifRes = await fetchNotifications(profile.id);
        if (!active || notifRes.status !== 'success') return;
        const nextNotifs = notifRes.data ?? [];
        const showedDelivery = inspectDeliveryAlerts(nextNotifs);
        const showedAnnouncement = showedDelivery ? false : inspectAnnouncements(nextNotifs);
        const showedAward =
          showedDelivery || showedAnnouncement ? false : inspectActivityAwards(nextNotifs);
        const nextUnread = nextNotifs.filter((n) => !n.is_read).length;
        if (
          !showedDelivery &&
          !showedAnnouncement &&
          !showedAward &&
          prevUnreadRef.current !== null &&
          nextUnread > prevUnreadRef.current
        ) {
          playNotificationSound();
        }
        prevUnreadRef.current = nextUnread;
        setNotifications(nextNotifs);

        if (showedDelivery) {
          const [ordersRes, pkOrdersRes] = await Promise.all([
            fetchMyOrders(profile.id),
            fetchMyPilikartOrders(profile.id),
          ]);
          if (active) {
            if (ordersRes.status === 'success') setOrders(ordersRes.data ?? []);
            if (pkOrdersRes.status === 'success') setPilikartOrders(pkOrdersRes.data ?? []);
          }
        }

        if (showedAward) {
          const profileRes = await fetchVerifiedProfile(profile.id);
          if (active && profileRes.status === 'success' && profileRes.data) {
            onProfileChange(profileRes.data);
          }
        }
      } catch (err) {
        console.warn('Notification refresh skipped:', err);
      }
    };

    const supabase = getSupabaseClient();
    const channel = supabase
      ? supabase
          .channel(`member-notifs-${profile.id}-${Date.now()}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'notifications',
              filter: `user_id=eq.${profile.id}`,
            },
            () => {
              void checkNotificationsAndBalance();
            },
          )
          .subscribe()
      : null;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkNotificationsAndBalance();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    const pollInterval = window.setInterval(() => {
      void checkNotificationsAndBalance();
    }, 30000);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(pollInterval);
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [
    inspectActivityAwards,
    inspectAnnouncements,
    inspectDeliveryAlerts,
    onProfileChange,
    profile.id,
  ]);

  const checkInStatus = getManilaCheckInStatus(nowMs, todayCheckIn?.created_at ?? null);
  const isCheckInLocked = checkInStatus.state !== 'open';
  const checkInCountdown = checkInStatus.countdownLabel;

  // Tick every second so overnight countdown updates live and unlocks automatically at 6:00 AM PH
  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  const handleDailyCheckIn = async () => {
    if (checkInStatus.state !== 'open' || checkingIn) return;
    setCheckingIn(true);
    setCheckInFeedback(null);
    try {
      const result = await performDailyCheckIn();
      if (result.status !== 'success' || !result.data) {
        setCheckInFeedback({
          tone: 'warning',
          message: result.message ?? 'Daily check-in could not be completed.',
        });
        return;
      }
      setNowMs(Date.now());
      playCheckInSound();
      setCheckInPopup({
        points: result.data.points_awarded,
        newBalance: result.data.new_balance,
      });
      await loadMemberData();
    } catch (err) {
      setCheckInFeedback({
        tone: 'warning',
        message:
          err instanceof Error ? err.message : 'Daily check-in could not be completed.',
      });
    } finally {
      setCheckingIn(false);
    }
  };

  const handleCloseVoucherPopup = () => {
    setVoucherPopupOpen(false);
    setVoucherError(null);
    try {
      window.sessionStorage.removeItem(WELCOME_VOUCHER_POPUP_KEY);
    } catch {
      // Ignore storage restrictions
    }
  };

  const handleClaimWelcomeVoucher = async () => {
    if (claimingVoucher) return;
    setClaimingVoucher(true);
    setVoucherError(null);
    try {
      const res = await claimWelcomeVoucher();
      if (res.status !== 'success' || !res.data) {
        setVoucherError(res.message ?? 'Could not claim your welcome voucher.');
        return;
      }

      try {
        window.sessionStorage.removeItem(WELCOME_VOUCHER_POPUP_KEY);
      } catch {
        // Ignore storage restrictions
      }
      playCheckInSound();
      setVoucherPopupOpen(false);

      const pts = Number(res.data.points_awarded ?? 0);
      const coins = Number(res.data.coins_awarded ?? 0);
      const currentAvailable = Number(profile?.available_points ?? 0);
      const currentCoins = Number(profile?.coins_balance ?? 0);
      const nextAvailable = Number(res.data.new_balance);
      const nextCoins = Number(res.data.new_coins_balance);
      const updatedProfile: UserProfile = {
        ...profile,
        welcome_voucher_claimed: true,
        available_points: Number.isFinite(nextAvailable) && nextAvailable >= currentAvailable
          ? nextAvailable
          : currentAvailable + pts,
        coins_balance: Number.isFinite(nextCoins) && nextCoins >= currentCoins
          ? nextCoins
          : currentCoins + coins,
      };
      onProfileChange(updatedProfile);

      if (!res.data.already_claimed) {
        setVoucherNotice(
          `Welcome Voucher claimed! +${pts.toLocaleString()} Points and +${coins.toLocaleString()} Tickets added to your wallet.`,
        );
      }
      await refreshLeaderboardOnly();
    } catch (err) {
      setVoucherError(
        err instanceof Error ? err.message : 'Could not claim your welcome voucher.',
      );
    } finally {
      setClaimingVoucher(false);
    }
  };

  const handleMarkNotificationRead = async (id: string) => {
    const res = await markNotificationRead(id);
    if (res.status === 'success') {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      if (activeAwardModal?.id === id) {
        setActiveAwardModal(null);
      }
      if (activeDeliveryAlert?.id === id) {
        stopDeliveryAlarm();
        dismissedDeliveryIdsRef.current.add(id);
        activeDeliveryAlertRef.current = null;
        setActiveDeliveryAlert(null);
      }
    }
  };

  const handleAcknowledgeDeliveryAlert = useCallback(
    async (notif: NotificationItem) => {
      stopDeliveryAlarm();
      dismissedDeliveryIdsRef.current.add(notif.id);
      activeDeliveryAlertRef.current = null;
      setActiveDeliveryAlert(null);
      setAcknowledgingDelivery(true);

      const remaining = notifications.map((n) =>
        n.id === notif.id ? { ...n, is_read: true } : n,
      );
      setNotifications(remaining);
      prevUnreadRef.current = remaining.filter((n) => !n.is_read).length;

      try {
        await markNotificationRead(notif.id);

        // If another unread delivery_alert is queued, present it next
        const nextQueuedDelivery = remaining.find(
          (n) =>
            n.type === 'delivery_alert' &&
            !n.is_read &&
            !dismissedDeliveryIdsRef.current.has(n.id),
        );
        if (nextQueuedDelivery) {
          activeDeliveryAlertRef.current = nextQueuedDelivery;
          setActiveDeliveryAlert(nextQueuedDelivery);
        } else if (!inspectAnnouncements(remaining)) {
          inspectActivityAwards(remaining);
        }

        // Refresh orders quietly so Orders tab reflects latest status immediately
        const [ordersRes, pkOrdersRes] = await Promise.all([
          fetchMyOrders(profile.id),
          fetchMyPilikartOrders(profile.id),
        ]);
        if (ordersRes.status === 'success') setOrders(ordersRes.data ?? []);
        if (pkOrdersRes.status === 'success') setPilikartOrders(pkOrdersRes.data ?? []);
      } finally {
        setAcknowledgingDelivery(false);
      }
    },
    [inspectActivityAwards, inspectAnnouncements, notifications, profile.id],
  );

  const handleAcknowledgeAnnouncement = useCallback(
    async (notif: NotificationItem) => {
      dismissedAnnouncementIdsRef.current.add(notif.id);
      activeAnnouncementRef.current = null;
      setActiveAnnouncement(null);
      setAcknowledgingAnnouncement(true);

      const remaining = notifications.map((n) =>
        n.id === notif.id ? { ...n, is_read: true } : n,
      );
      setNotifications(remaining);
      prevUnreadRef.current = remaining.filter((n) => !n.is_read).length;

      try {
        await markNotificationRead(notif.id);

        // Queue next unread Admin announcement if one exists
        const nextQueuedAnnouncement = remaining.find(
          (n) =>
            isAdminAnnouncementNotification(n) &&
            !dismissedAnnouncementIdsRef.current.has(n.id),
        );
        if (nextQueuedAnnouncement) {
          activeAnnouncementRef.current = nextQueuedAnnouncement;
          setActiveAnnouncement(nextQueuedAnnouncement);
        } else {
          inspectActivityAwards(remaining);
        }
      } finally {
        setAcknowledgingAnnouncement(false);
      }
    },
    [inspectActivityAwards, isAdminAnnouncementNotification, notifications],
  );

  const handleAcknowledgeAward = async (notif: NotificationItem) => {
    setAcknowledgingAward(true);
    try {
      if (!notif.id.startsWith('video-watch-')) {
        await markNotificationRead(notif.id);
      }
      const remaining = notifications.map((n) =>
        n.id === notif.id ? { ...n, is_read: true } : n,
      );
      setNotifications(remaining);
      prevUnreadRef.current = remaining.filter((n) => !n.is_read).length;
      setActiveAwardModal(null);
      activeAwardModalRef.current = null;

      // Refresh points balance so newly awarded points appear immediately
      const profileRes = await fetchVerifiedProfile(profile.id);
      if (profileRes.status === 'success' && profileRes.data) {
        onProfileChange(profileRes.data);
      }

      // If another unread activity_award or wallet_award is queued, display it next
      const nextQueued = remaining.find(
        (n) =>
          (n.type === 'activity_award' || n.type === 'wallet_award') &&
          !n.is_read &&
          !shownAwardIdsRef.current.has(n.id) &&
          !(n.type === 'wallet_award' && n.ref_id && shownVideoAwardPostIdsRef.current.has(n.ref_id)),
      );
      if (nextQueued) {
        shownAwardIdsRef.current.add(nextQueued.id);
        setActiveAwardModal(nextQueued);
      }
    } finally {
      setAcknowledgingAward(false);
    }
  };

  const handleVideoRewardClaimed = useCallback(
    async ({
      postId,
      pointsAwarded,
      newBalance,
    }: {
      postId: string;
      pointsAwarded: number;
      newBalance: number;
    }) => {
      shownVideoAwardPostIdsRef.current.add(postId);

      // Update live available_points immediately (never touch coins_balance)
      const currentAvailable = Number(profile?.available_points ?? 0);
      const safeNewBalance = Number(newBalance);
      const resolvedBalance =
        Number.isFinite(safeNewBalance) && safeNewBalance >= currentAvailable
          ? safeNewBalance
          : currentAvailable + Math.max(0, pointsAwarded);
      onProfileChange({
        ...profile,
        available_points: resolvedBalance,
      });

      playCheckInSound();

      // Fetch real DB notification if available so acknowledging marks it read cleanly
      let awardNotif: NotificationItem | null = null;
      const notifRes = await fetchNotifications(profile.id);
      if (notifRes.status === 'success' && notifRes.data) {
        setNotifications(notifRes.data);
        prevUnreadRef.current = notifRes.data.filter((n) => !n.is_read).length;
        awardNotif =
          notifRes.data.find(
            (n) => n.type === 'wallet_award' && n.ref_id === postId && !n.is_read,
          ) ?? null;
      }

      if (!activeAwardModalRef.current) {
        const modalItem: NotificationItem = awardNotif ?? {
          id: `video-watch-${postId}-${Date.now()}`,
          user_id: profile.id,
          title: 'Video Watch Reward!',
          body: `You earned +${pointsAwarded} Points for watching a video for 30 seconds.`,
          type: 'wallet_award',
          ref_id: postId,
          is_read: false,
          read_at: null,
          created_at: new Date().toISOString(),
        };
        shownAwardIdsRef.current.add(modalItem.id);
        setActiveAwardModal(modalItem);
      }

      await refreshLeaderboardOnly();
    },
    [onProfileChange, profile, refreshLeaderboardOnly],
  );

  const handleMarkAllRead = async () => {
    const res = await markAllNotificationsRead(profile.id);
    if (res.status === 'success') {
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const currentRank =
    [...ranks]
      .sort((a, b) => b.min_points - a.min_points)
      .find((r) => profile.lifetime_points >= r.min_points) ?? null;

  const rawDisplayName = [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim();
  const displayName = resolveDisplayNameWithLeadership({
    phoneNumber: profile.phone_number,
    rawName: rawDisplayName,
  });
  const myLeadership = resolveLeadershipInfo({
    phoneNumber: profile.phone_number,
    fullName: rawDisplayName,
  });

  const currentTitle =
    DESKTOP_NAV.find((i) => i.id === activeTab)?.label ?? 'Home';

  if (maintenance?.is_paused === true) {
    return (
      <StorePausedScreen
        settings={maintenance}
        refreshing={loading}
        onRefresh={loadMemberData}
        onLogout={onLogout}
      />
    );
  }

  return (
    <div
      className={`min-h-dvh w-full overflow-x-clip flex flex-col ${
        activeTab === 'video' ? 'bg-black text-white' : 'app-canvas-texture text-[#1A1615]'
      }`}
    >
      {/* Main Content (Strictly Mobile-Only Layout) */}
      <div className="relative flex flex-1 flex-col min-w-0">
        {activeTab !== 'video' ? (
          <>
            {/* Compact Sticky Top App Bar */}
            <header className="sticky top-0 z-30 h-14 border-b border-white/15 bg-[#7A0918]/95 backdrop-blur-md text-white">
              <div className="flex h-full items-center justify-between gap-2 px-3">
                <div className="flex items-center gap-2 min-w-0">
                  {activeTab !== 'home' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveTab('home')}
                        aria-label="Back to Home"
                        className="press-tactile inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center gap-1 rounded-full border border-white/85 bg-white px-3 text-[13px] font-bold text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Back</span>
                      </button>
                      <span className="font-display text-[15px] font-bold text-white truncate">
                        {currentTitle}
                      </span>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveTab('home')}
                      className="shrink-0 cursor-pointer rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFE59B]"
                      aria-label={BRAND_CONFIG.fullName}
                    >
                      <BrandLogo tone="light" size="sm" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <SoundToggleButton tone="light" />
                  <button
                    type="button"
                    onClick={() => {
                      shuffleHomePilikartPreview(pilikartProducts);
                      void loadMemberData();
                    }}
                    aria-label="Refresh member data"
                    className="press-tactile flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/15 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotificationsOpen(true)}
                    aria-label="Open notifications"
                    className="press-tactile relative flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/15 transition-colors cursor-pointer"
                  >
                    <Bell className="h-5 w-5" aria-hidden="true" />
                    {unreadCount > 0 ? (
                      <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-[#7A0918] bg-[#FFE59B] px-1 text-[10px] font-bold text-[#7A0918] tabular-nums">
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </span>
                    ) : null}
                  </button>
                </div>
              </div>
            </header>

            {/* Dedicated Curved Crimson Header Hero Band (high-contrast white/ivory text) */}
            <section
              className="relative overflow-hidden rounded-b-[28px] text-white"
              style={{
                background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 60%, #8C0C1F 100%)',
                boxShadow: '0 10px 26px -14px rgba(122, 9, 24, 0.5)',
              }}
            >
              <div
                className="pointer-events-none absolute -right-14 -top-12 h-44 w-44 rounded-full"
                style={{
                  background:
                    'radial-gradient(circle, rgba(255,229,155,0.22) 0%, rgba(212,175,55,0.06) 50%, transparent 72%)',
                }}
                aria-hidden="true"
              />
              <div className="relative z-10 px-4 pt-3.5 pb-9">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#F5D487]">
                  {activeTab === 'home' && myLeadership?.isCeo
                    ? 'Official Leadership'
                    : activeTab === 'home' && currentRank
                      ? `${currentRank.name} Member`
                      : MEMBER_HEADER_COPY[activeTab].eyebrow}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-[21px] font-bold leading-tight text-white">
                    {activeTab === 'home'
                      ? `Hello, ${displayName}`
                      : MEMBER_HEADER_COPY[activeTab].title}
                  </h1>
                  {activeTab === 'home' && myLeadership ? (
                    <LeadershipBadge info={myLeadership} size="xs" />
                  ) : null}
                </div>
                <p className="mt-1 text-[12px] leading-relaxed text-[#FFF5E4]/90">
                  {MEMBER_HEADER_COPY[activeTab].subtitle}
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
          </>
        ) : null}

        <main
          className={
            activeTab === 'video'
              ? 'relative z-10 w-full flex-1 p-0 m-0'
              : 'relative z-10 -mt-4 w-full flex-1 px-3.5 pb-32 touch-pan-y'
          }
        >
          {dataError && activeTab !== 'video' ? (
            <div className="mb-4">
              <StatusNotice tone="warning" title="Database notice" message={dataError} />
            </div>
          ) : null}

          {activeTab === 'home' ? (
            <div className="space-y-4">
              {/* 5-Slot Banner Carousel */}
              <BannerCarousel banners={banners} loading={loading} />

              {/* Hero Balance & Daily Check-In with soft radial gold ambient glow */}
              <section className="animate-fade-up relative overflow-hidden rounded-2xl border border-[#E9D3A1] bg-gradient-to-br from-[#A61127] via-[#990F23] to-[#6B0816] p-4.5 text-white card-featured-gold">
                <div
                  className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(255,229,155,0.28) 0%, rgba(212,175,55,0.08) 50%, transparent 72%)',
                  }}
                  aria-hidden="true"
                />
                <div className="relative z-10 flex flex-col gap-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-white/15 bg-white/10 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#F2D58A]">
                        Points
                      </p>
                      <p className="mt-1 font-display text-[28px] font-bold leading-none tabular-nums text-[#FFF9EE] drop-shadow-[0_2px_10px_rgba(212,175,55,0.25)]">
                        {Number(profile?.available_points ?? 0).toLocaleString()}
                      </p>
                      <p className="mt-1 text-[10px] text-white/80">
                        For Rewards (100 pts)
                      </p>
                    </div>
                    <TicketBadge
                      variant="hero"
                      count={Number(profile?.ticket_balance ?? 0)}
                    />
                  </div>
                  <p className="text-[12px] text-white/75 tabular-nums">
                    Lifetime: {profile.lifetime_points.toLocaleString()} pts · Redeemed:{' '}
                    {profile.redeemed_points.toLocaleString()} pts
                  </p>

                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={isCheckInLocked || checkingIn}
                      onClick={() => void handleDailyCheckIn()}
                      className={`press-tactile inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-bold transition-all tabular-nums ${
                        isCheckInLocked
                          ? 'border border-white/25 bg-white/20 text-white/85 cursor-not-allowed'
                          : 'border border-[#F2D58A]/70 bg-gradient-to-b from-[#FFFDF7] to-[#FCEFCC] text-[#8E0E22] shadow-[0_6px_18px_-8px_rgba(0,0,0,0.4)] hover:brightness-105 cursor-pointer'
                      }`}
                    >
                      <CalendarCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {checkInStatus.state === 'overnight'
                          ? `Opens at 6:00 AM PH • ${checkInCountdown}`
                          : checkInStatus.state === 'checked_in'
                            ? 'Checked In Today'
                            : checkingIn
                              ? 'Checking in…'
                              : 'Daily Check-In (2–10 random pts)'}
                      </span>
                    </button>
                    <p className="text-center text-[11px] text-[#FFF5E4]/85 tabular-nums">
                      {checkInStatus.state === 'checked_in' && todayCheckIn
                        ? `Last reward: +${todayCheckIn.points_awarded} pts · Open 6:00 AM–11:59 PM PH time`
                        : checkInStatus.state === 'overnight'
                          ? 'Daily Check-In window: 6:00 AM–11:59 PM PH time'
                          : 'Open daily 6:00 AM–11:59 PM PH time'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('rewards')}
                      className="press-tactile inline-flex min-h-[42px] w-full items-center justify-center rounded-xl border border-[#E6C782]/45 bg-white/10 px-4 text-[13px] font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
                    >
                      Open Rewards Shop
                    </button>
                  </div>
                </div>
              </section>

              {checkInFeedback ? (
                <StatusNotice tone={checkInFeedback.tone} message={checkInFeedback.message} />
              ) : null}

              {/* Pilikart Store Physical Shop Preview (separate from Rewards & Promo) */}
              <section className="animate-fade-up overflow-hidden rounded-2xl border border-[#E9D3A1] bg-white card-featured-gold">
                <div className="flex items-center justify-between gap-2 border-b border-[#EFE6DC] bg-gradient-to-r from-[#FFFDF7] to-[#FAF0DA] px-4 py-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Store className="h-4 w-4 shrink-0 text-[#B8142C]" aria-hidden="true" />
                      <h3 className="font-display text-[15px] font-extrabold text-[#1A1615] truncate">
                        Pilikart Store
                      </h3>
                    </div>
                    <PilikartExpressBadge compact />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPilikartLocationModalOpen(true)}
                    className="press-tactile inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full bg-gradient-to-r from-[#B8142C] to-[#8E0E22] px-3.5 text-[12px] font-bold text-white shadow-xs hover:brightness-105 cursor-pointer whitespace-nowrap"
                  >
                    <span>More</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                {homePilikartPreviews.length > 0 ? (
                  <div className="grid grid-cols-3 gap-2 p-3">
                    {homePilikartPreviews.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setPilikartLocationModalOpen(true)}
                        className="group flex flex-col overflow-hidden rounded-xl border border-[#EFE6DC] bg-[#FFFDF9] text-left hover:border-[#0F7B55] transition-colors cursor-pointer"
                      >
                        <div className="aspect-square w-full overflow-hidden bg-[#F5F1EE]">
                          {item.photo_urls[0] ? (
                            <img
                              src={item.photo_urls[0]}
                              alt={item.name}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#B9AEA9]">
                              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
                            </div>
                          )}
                        </div>
                        <div className="p-1.5">
                          <p className="text-[10px] font-semibold text-[#1A1615] truncate">
                            {item.name}
                          </p>
                          <p className="font-display text-[12px] font-extrabold text-[#B8142C] tabular-nums">
                            ₱{item.price_php.toLocaleString('en-PH')}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 px-4 py-3.5 text-[12px] text-[#5E5552]">
                    <p className="leading-snug">
                      Local physical shop · GCash or COD · No Points or Tickets required.
                    </p>
                  </div>
                )}
              </section>

              {voucherNotice ? (
                <StatusNotice tone="neutral" message={voucherNotice} />
              ) : null}

              {/* One-Time Welcome Voucher Ticket Card (permanently hidden once claimed) */}
              {welcomeVoucher?.is_enabled && profile.welcome_voucher_claimed !== true ? (
                <WelcomeVoucherTicket
                  settings={welcomeVoucher}
                  claiming={claimingVoucher}
                  error={voucherError}
                  onClaim={() => void handleClaimWelcomeVoucher()}
                />
              ) : null}

              {/* Top 5 Leaderboard Preview (above Gift Code and Invite a Friend) */}
              <section className="animate-fade-up overflow-hidden rounded-2xl border border-[#E9D3A1] bg-white/95 card-featured-gold">
                <div className="flex items-center justify-between border-b border-[#E9E4E1] px-5 py-4">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-[#A97E2F]" aria-hidden="true" />
                    <h3 className="font-display text-[15px] font-bold text-[#1A1615]">
                      Top 5 Leaderboard
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('points')}
                    className="text-[12px] font-semibold text-[#B8142C] hover:underline cursor-pointer"
                  >
                    See full view
                  </button>
                </div>

                {myRank && !myLeadership?.isCeo ? (
                  <div className="flex items-center justify-between border-b border-[#E9E4E1] bg-[#FAF5EA] px-5 py-3 text-[13px]">
                    <span className="font-medium text-[#4C3E26] tabular-nums">
                      Your rank: <strong className="text-[#1A1615]">#{myRank.rank_position}</strong>{' '}
                      of {myRank.total_ranked_members}
                    </span>
                    <div className="text-right leading-tight">
                      <span className="block font-display font-bold text-[#1A1615] tabular-nums">
                        {profile.available_points.toLocaleString()} pts
                      </span>
                      <span className="block text-[10px] font-medium text-[#827874]">
                        available
                      </span>
                    </div>
                  </div>
                ) : null}

                {leaderboard.length === 0 ? (
                  <p className="px-5 py-6 text-center text-[13px] text-[#827874]">
                    No ranked members yet. Earn points to claim the #1 spot!
                  </p>
                ) : (
                  <div className="divide-y divide-[#F0EBE8]">
                    {leaderboard.map((entry) => {
                      const isClickable = Boolean(entry.user_id);
                      const entryDisplayName = resolveDisplayNameWithLeadership({
                        phoneNumber: entry.phone_number,
                        rawName: entry.display_name,
                      });
                      const entryLeadership = resolveLeadershipInfo({
                        phoneNumber: entry.phone_number,
                        fullName: entryDisplayName,
                      });
                      const isCeo = Boolean(entryLeadership?.isCeo);
                      const rowBody = (
                        <>
                          <div className="flex items-center gap-2.5 min-w-0">
                            {!isCeo ? (
                              <span
                                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-display text-[11px] font-bold tabular-nums ${
                                  entry.rank_position === 1
                                    ? 'bg-gradient-to-br from-[#D4AF37] to-[#A97E2F] text-white'
                                    : 'bg-[#F5F1EE] text-[#5E5552]'
                                }`}
                              >
                                {entry.rank_position}
                              </span>
                            ) : null}
                            <AvatarDisplay
                              name={entryDisplayName}
                              avatarUrl={entry.avatar_url}
                              avatarPreset={entry.avatar_preset}
                              avatarVersion={entry.updated_at}
                              sizeClass="h-8 w-8"
                              textClass="text-[11px]"
                              ringClass={
                                isCeo || entry.rank_position === 1
                                  ? 'ring-2 ring-[#D4AF37]'
                                  : 'ring-1 ring-[#E9E4E1]'
                              }
                            />
                            <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-[#1A1615] truncate">
                                {entryDisplayName}
                              </span>
                              {!isCeo ? (
                                <span
                                  className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold text-white leading-none"
                                  style={{ backgroundColor: entry.badge_color || '#B07D56' }}
                                >
                                  {entry.rank_name}
                                </span>
                              ) : null}
                              {entryLeadership ? (
                                <LeadershipBadge info={entryLeadership} size="xs" />
                              ) : null}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <div className="text-right leading-tight">
                              <span className="block font-display font-bold text-[#1A1615] tabular-nums">
                                {entry.available_points.toLocaleString()} pts
                              </span>
                              <span className="block text-[10px] font-medium text-[#827874]">
                                available
                              </span>
                            </div>
                            {isClickable ? (
                              <ChevronRight className="h-4 w-4 text-[#A99E9A]" aria-hidden="true" />
                            ) : null}
                          </div>
                        </>
                      );

                      return isClickable ? (
                        <button
                          key={entry.rank_position}
                          type="button"
                          onClick={() =>
                            setSelectedMemberCard({
                              userId: entry.user_id as string,
                              name: entryDisplayName,
                              initialCard: {
                                user_id: entry.user_id as string,
                                full_name: entryDisplayName,
                                avatar_url: entry.avatar_url ?? null,
                                avatar_preset: entry.avatar_preset ?? null,
                                rank_name: entry.rank_name,
                                badge_color: entry.badge_color,
                                leaderboard_rank: entry.rank_position,
                                available_points: entry.available_points,
                                lifetime_points: entry.lifetime_points,
                                coins_balance: entry.coins_balance ?? null,
                                ticket_balance: entry.ticket_balance ?? null,
                                phone_number: entry.phone_number ?? null,
                                birthday: entry.birthday ?? null,
                                hobbies: entry.hobbies ?? null,
                                updated_at: entry.updated_at ?? null,
                              },
                              openNonce: Date.now(),
                            })
                          }
                          className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-[13px] hover:bg-[#FFF9EE] transition-colors cursor-pointer"
                        >
                          {rowBody}
                        </button>
                      ) : (
                        <div
                          key={entry.rank_position}
                          className="flex items-center justify-between gap-3 px-5 py-3 text-[13px]"
                        >
                          {rowBody}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Festive Gift Code Claim Ticket Card (never exposes secret active codes) */}
              <GiftCodeClaimCard
                onClaimed={async (claimResult) => {
                  setGiftCodeCelebration({
                    code: claimResult.code,
                    pointsAwarded: claimResult.points_awarded,
                    newBalance: claimResult.new_balance,
                  });
                  if (Number.isFinite(claimResult.new_balance) && claimResult.new_balance >= 0) {
                    onProfileChange({
                      ...profile,
                      available_points: claimResult.new_balance,
                    });
                  }
                  await Promise.all([refreshLeaderboardOnly(), loadMemberData()]);
                }}
              />

              {/* Invite a Friend Referral Card (below Gift Code) */}
              <InviteFriendCard
                referralCode={profile.referral_code}
                invites={referralInvites}
              />

              {/* Bible Verse of the Day (hidden automatically if verse_text is empty) */}
              <DailyVerseCard verse={dailyVerse} />

              {/* Quick Access 2x2 Mobile Grid */}
              <section className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('chat')}
                  className="press-tactile card-featured-gold animate-fade-up flex flex-col rounded-2xl border border-[#E9D3A1] bg-gradient-to-br from-[#FFFDF7] to-[#FFF4E0] p-4 text-left hover:border-[#B8142C]/60 cursor-pointer"
                >
                  <MessageCircle className="h-5 w-5 text-[#B8142C]" aria-hidden="true" />
                  <p className="mt-2.5 font-display text-[14px] font-bold text-[#1A1615]">
                    Freedom Chat
                  </p>
                  <p className="mt-1 text-[11px] text-[#5E5552]">
                    Live community chat room
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('activities')}
                  className="press-tactile card-elevated animate-fade-up flex flex-col rounded-2xl border border-[#E9D3A1]/75 bg-white/95 p-4 text-left hover:border-[#B8142C]/50 cursor-pointer"
                  style={{ animationDelay: '0.04s' }}
                >
                  <CheckCircle2 className="h-5 w-5 text-[#A97E2F]" aria-hidden="true" />
                  <p className="mt-2.5 font-display text-[14px] font-bold text-[#1A1615]">
                    Photo &amp; Video Tasks
                  </p>
                  <p className="mt-1 text-[11px] text-[#5E5552] tabular-nums">
                    {activities.length} active {activities.length === 1 ? 'task' : 'tasks'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('points')}
                  className="press-tactile card-elevated animate-fade-up flex flex-col rounded-2xl border border-[#E9D3A1]/75 bg-white/95 p-4 text-left hover:border-[#B8142C]/50 cursor-pointer"
                  style={{ animationDelay: '0.08s' }}
                >
                  <Award className="h-5 w-5 text-[#B8142C]" aria-hidden="true" />
                  <p className="mt-2.5 font-display text-[14px] font-bold text-[#1A1615]">
                    Points &amp; Ranks
                  </p>
                  <p className="mt-1 text-[11px] text-[#5E5552]">
                    {currentRank ? `${currentRank.name} tier` : 'Bronze–Mythic'} · {ledger.length} logs
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="press-tactile card-elevated animate-fade-up flex flex-col rounded-2xl border border-[#E9D3A1]/75 bg-white/95 p-4 text-left hover:border-[#B8142C]/50 cursor-pointer"
                  style={{ animationDelay: '0.12s' }}
                >
                  <Gift className="h-5 w-5 text-[#A97E2F]" aria-hidden="true" />
                  <p className="mt-2.5 font-display text-[14px] font-bold text-[#1A1615]">
                    My Orders
                  </p>
                  <p className="mt-1 text-[11px] text-[#5E5552] tabular-nums">
                    {orders.length + pilikartOrders.length}{' '}
                    {orders.length + pilikartOrders.length === 1 ? 'order' : 'orders'} recorded
                  </p>
                </button>
              </section>

              {/* Share Points to Friend Card at bottom of Home tab */}
              <SharePointsCard
                currentUserId={profile.id}
                availablePoints={profile.available_points}
                onSent={async (shareRes) => {
                  const nextBalance =
                    shareRes.sender_new_balance !== null &&
                    Number.isFinite(shareRes.sender_new_balance)
                      ? Math.max(0, shareRes.sender_new_balance)
                      : Math.max(0, profile.available_points - shareRes.amount);
                  onProfileChange({
                    ...profile,
                    available_points: nextBalance,
                  });
                  await Promise.all([refreshLeaderboardOnly(), loadMemberData()]);
                }}
              />
            </div>
          ) : null}

          {activeTab === 'chat' ? (
            <FreedomChatView currentUser={profile} onBack={() => setActiveTab('home')} />
          ) : null}

          {activeTab === 'rewards' ? (
            <RewardsShopView
              profile={profile}
              products={products}
              addresses={addresses}
              availablePoints={profile.available_points}
              loading={loading}
              onOverlayChange={setRewardsOverlayOpen}
              onReturnTabChange={updateReturnTab}
              onRedeemed={loadMemberData}
              onViewOrders={async () => {
                updateReturnTab(null);
                await loadMemberData();
                setActiveTab('orders');
              }}
            />
          ) : null}

          {activeTab === 'video' ? (
            <VideoFeedView
              profile={profile}
              onBack={() => setActiveTab('home')}
              onOverlayChange={setVideoOverlayOpen}
              onRewardClaimed={handleVideoRewardClaimed}
            />
          ) : null}

          {activeTab === 'orders' ? (
            <OrdersView
              userId={profile.id}
              orders={orders}
              pilikartOrders={pilikartOrders}
              products={products}
              loading={loading}
              onOrderChanged={loadMemberData}
              onSilentRefreshOrders={refreshOrdersOnly}
              onBrowseRewards={() => setActiveTab('rewards')}
              onReorderPilikart={(order) => {
                const liveMap = new Map(pilikartProducts.map((p) => [p.id, p]));
                const lineItems =
                  Array.isArray(order.cart_items) && order.cart_items.length > 0
                    ? order.cart_items
                    : order.product_id
                      ? [
                          {
                            product_id: order.product_id,
                            name: order.product_name,
                            price_php: order.unit_price_php,
                            quantity: order.quantity,
                            color: order.color,
                            size: order.size,
                            image_url: order.product_image ?? null,
                          },
                        ]
                      : [];

                if (lineItems.length > 0) {
                  try {
                    const raw = window.localStorage.getItem(PILIKART_CART_STORAGE_KEY);
                    const parsed = raw ? JSON.parse(raw) : [];
                    const existing: PilikartCartItem[] = Array.isArray(parsed) ? parsed : [];
                    const nextCart = [...existing];

                    for (const line of lineItems) {
                      const productId = String(line.product_id);
                      const color = line.color?.trim() || null;
                      const size = line.size?.trim() || null;
                      const key = `${productId}__${color ?? ''}__${size ?? ''}`;
                      const live = liveMap.get(productId);
                      const stock = live ? Math.max(0, live.stock) : 0;
                      const requestedQty = Math.max(1, Math.floor(Number(line.quantity) || 1));
                      const idx = nextCart.findIndex((c) => c.key === key);

                      if (idx !== -1) {
                        const current = nextCart[idx];
                        const combinedQty =
                          stock > 0
                            ? Math.min(stock, Math.max(1, current.quantity + requestedQty))
                            : Math.max(1, current.quantity);
                        nextCart[idx] = {
                          ...current,
                          name: live?.name ?? line.name,
                          price_php: live?.price_php ?? line.price_php,
                          stock,
                          quantity: combinedQty,
                          image_url: live?.photo_urls[0] ?? line.image_url ?? current.image_url,
                          selected: stock > 0,
                        };
                      } else {
                        nextCart.unshift({
                          key,
                          product_id: productId,
                          name: live?.name ?? line.name,
                          price_php: live?.price_php ?? line.price_php,
                          stock,
                          quantity: stock > 0 ? Math.min(requestedQty, stock) : 1,
                          color,
                          size,
                          image_url: live?.photo_urls[0] ?? line.image_url ?? null,
                          selected: stock > 0,
                        });
                      }
                    }

                    window.localStorage.setItem(PILIKART_CART_STORAGE_KEY, JSON.stringify(nextCart));
                  } catch {
                    // Ignore storage quota or sandbox restrictions
                  }
                }

                const validLoc = PILIKART_LOCATIONS.find((loc) => loc === order.location);
                setPilikartSelectedLocation(
                  validLoc ?? pilikartSelectedLocation ?? PILIKART_LOCATIONS[0],
                );
                setPilikartInitialStep('cart');
                setPilikartCartSyncNonce((n) => n + 1);
                updateReturnTab('pilikart');
                setPilikartStoreOpen(true);
              }}
              onOverlayChange={setOrdersOverlayOpen}
            />
          ) : null}

          {activeTab === 'activities' ? (
            <ActivitiesView
              userId={profile.id}
              activities={activities}
              submissions={submissions}
              loading={loading}
              onSubmitted={loadMemberData}
            />
          ) : null}

          {activeTab === 'points' ? (
            <PointsAndRanksView
              availablePoints={profile.available_points}
              lifetimePoints={profile.lifetime_points}
              ranks={ranks}
              ledger={ledger}
              coinsLedger={coinsLedger}
              ticketLedger={ticketLedger}
              leaderboard={leaderboard}
              myRank={myRank}
              loading={loading}
              leaderboardRefreshNonce={profilesSyncNonce}
              hideOwnRank={Boolean(myLeadership?.isCeo)}
              onRefreshLeaderboard={refreshLeaderboardOnly}
            />
          ) : null}

          {activeTab === 'profile' ? (
            <MemberProfileView
              profile={profile}
              addresses={addresses}
              ledger={ledger}
              coinsLedger={coinsLedger}
              ticketLedger={ticketLedger}
              loadingLedger={loading}
              onProfileSynced={onProfileChange}
              onProfileUpdated={(updated) => {
                onProfileChange(updated);
                void refreshLeaderboardOnly();
              }}
              onAddressesChanged={loadMemberData}
              onLogout={onLogout}
              onAddressFormOpenChange={setAddressFormOpen}
            />
          ) : null}
        </main>
      </div>

      {/* Fixed 5-Tab Mobile Bottom Navigation — hidden during full-screen chats, modals, address form, or checkout */}
      {!(
        activeTab === 'chat' ||
        rewardsOverlayOpen ||
        videoOverlayOpen ||
        ordersOverlayOpen ||
        addressFormOpen ||
        notificationsOpen ||
        Boolean(selectedMemberCard) ||
        csOpen
      ) ? (
        <nav
          aria-label="Member mobile navigation"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-40 border-t border-[#E9D3A1]/80 bg-[#FFFDF9]/92 backdrop-blur-lg shadow-[0_-6px_24px_-12px_rgba(90,20,28,0.18)] pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid h-16 grid-cols-5 items-center">
            {MOBILE_BOTTOM_NAV.map((item) => {
              const Icon = item.icon;
              const isActive =
                activeTab === item.id ||
                (item.id === 'home' &&
                  (activeTab === 'activities' || activeTab === 'points'));
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`press-tactile flex min-h-[48px] flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors cursor-pointer ${
                    isActive ? 'text-[#B8142C] font-semibold' : 'text-[#6D6360]'
                  }`}
                >
                  <Icon className="h-5 w-5" strokeWidth={isActive ? 2.25 : 1.75} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      ) : null}

      <NotificationsSheet
        open={notificationsOpen}
        notifications={notifications}
        onClose={() => setNotificationsOpen(false)}
        onMarkRead={handleMarkNotificationRead}
        onMarkAllRead={handleMarkAllRead}
        onNavigateTarget={(target) => {
          setNotificationsOpen(false);
          setActiveTab(target);
        }}
      />

      <MemberCardModal
        userId={selectedMemberCard?.userId ?? null}
        fallbackName={selectedMemberCard?.name}
        initialCard={selectedMemberCard?.initialCard ?? null}
        openNonce={selectedMemberCard?.openNonce}
        refreshNonce={profilesSyncNonce}
        onClose={() => setSelectedMemberCard(null)}
      />

      <CheckInBurst
        points={checkInPopup?.points ?? null}
        newBalance={checkInPopup?.newBalance ?? null}
        onDone={() => setCheckInPopup(null)}
      />

      <ActivityAwardModal
        notification={activeAwardModal}
        busy={acknowledgingAward}
        onAcknowledge={handleAcknowledgeAward}
      />

      <DeliveryAlertModal
        notification={activeDeliveryAlert}
        busy={acknowledgingDelivery}
        orders={orders}
        pilikartOrders={pilikartOrders}
        products={products}
        pilikartProducts={pilikartProducts}
        onAcknowledge={handleAcknowledgeDeliveryAlert}
      />

      <AdminAnnouncementModal
        notification={activeAnnouncement}
        busy={acknowledgingAnnouncement}
        onAcknowledge={handleAcknowledgeAnnouncement}
      />

      <GiftCodeCelebrationModal
        data={giftCodeCelebration}
        onClose={() => setGiftCodeCelebration(null)}
      />

      <WelcomeVoucherPopupModal
        open={voucherPopupOpen && profile.welcome_voucher_claimed !== true}
        settings={welcomeVoucher}
        claiming={claimingVoucher}
        error={voucherError}
        onClaim={() => void handleClaimWelcomeVoucher()}
        onClose={handleCloseVoucherPopup}
      />

      <PilikartLocationModal
        open={pilikartLocationModalOpen}
        currentLocation={pilikartSelectedLocation}
        onSelectLocation={(loc) => {
          setPilikartSelectedLocation(loc);
          setPilikartLocationModalOpen(false);
          setPilikartInitialStep('grid');
          updateReturnTab('pilikart');
          setPilikartStoreOpen(true);
        }}
        onClose={() => setPilikartLocationModalOpen(false)}
      />

      {pilikartStoreOpen && pilikartSelectedLocation ? (
        <PilikartStoreView
          profile={profile}
          products={pilikartProducts}
          loading={loading}
          error={pilikartError}
          location={pilikartSelectedLocation}
          initialStep={pilikartInitialStep}
          cartSyncNonce={pilikartCartSyncNonce}
          onChangeLocation={() => {
            setPilikartLocationModalOpen(true);
          }}
          onRefreshProducts={refreshCatalogOnly}
          onOrderPlaced={loadMemberData}
          onViewOrders={async () => {
            setPilikartStoreOpen(false);
            updateReturnTab(null);
            setPilikartInitialStep('grid');
            await loadMemberData();
            setActiveTab('orders');
          }}
          onClose={() => {
            setPilikartStoreOpen(false);
            updateReturnTab(null);
            setPilikartInitialStep('grid');
          }}
        />
      ) : null}

      {!(
        activeTab === 'chat' ||
        activeTab === 'video' ||
        rewardsOverlayOpen ||
        videoOverlayOpen ||
        ordersOverlayOpen ||
        addressFormOpen ||
        pilikartStoreOpen ||
        pilikartLocationModalOpen ||
        notificationsOpen ||
        Boolean(selectedMemberCard) ||
        Boolean(checkInPopup) ||
        Boolean(activeDeliveryAlert) ||
        Boolean(activeAnnouncement) ||
        Boolean(giftCodeCelebration)
      ) ? (
        <CustomerServiceWidget
          onOpenChange={setCsOpen}
          context={{
            profile,
            currentRank,
            ranks,
            myRank,
            leaderboard,
            orders,
            activeActivitiesCount: activities.filter(
              (a) => a.activity_type === 'photo' || a.activity_type === 'video',
            ).length,
            savedAddressesCount: addresses.length,
            unreadNotifications: unreadCount,
            checkInLocked: isCheckInLocked,
            checkInState: checkInStatus.state,
            lastCheckInPoints: todayCheckIn?.points_awarded ?? null,
            checkInCountdown,
          }}
          onLiveProfileSynced={onProfileChange}
          onLiveRankSynced={setMyRank}
        />
      ) : null}
    </div>
  );
}
