import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ExternalLink, Headset, Send } from 'lucide-react';
import {
  PROMO_ESTIMATED_DELIVERY,
  PROMO_ORIGIN,
  PROMO_PRICE_LABEL,
  REWARD_ESTIMATED_DELIVERY,
  REWARD_ORIGIN,
} from '../../config/categoryMeta';
import { resolveDisplayNameWithLeadership } from '../../config/leadership';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { playNotificationSound } from '../../lib/soundEffects';
import { fetchVerifiedProfile } from '../../services/authService';
import { fetchLeaderboardTop5, fetchMyLeaderboardRank } from '../../services/memberService';
import {
  type LeaderboardEntry,
  type MembershipRank,
  type MyLeaderboardRank,
  type OrderWithItems,
  type UserProfile,
} from '../../types/domain';

const MESSENGER_GROUP_URL =
  'https://www.messenger.com/j/I-k73-0jRI5vkR-Q/?send_source=gc%3Acopy_invite_link_t';

const AGENT_NAME = 'Samantha';
const AGENT_SUBTITLE = 'Customer Service Support';
const TYPING_MIN_MS = 10000;
const TYPING_MAX_EXTRA_MS = 5000;

interface ChatMessage {
  id: string;
  sender: 'bot' | 'member';
  text: string;
  timestamp: string;
  showMessengerCta?: boolean;
}

export interface CustomerServiceTrigger {
  id: number;
  message: string;
}

export interface CustomerServiceContext {
  profile: UserProfile;
  currentRank: MembershipRank | null;
  ranks: MembershipRank[];
  myRank: MyLeaderboardRank | null;
  leaderboard?: LeaderboardEntry[];
  orders: OrderWithItems[];
  activeActivitiesCount: number;
  savedAddressesCount: number;
  unreadNotifications: number;
  checkInLocked: boolean;
  checkInState?: 'open' | 'checked_in' | 'overnight';
  lastCheckInPoints: number | null;
  checkInCountdown: string;
}

const QUICK_TOPICS = [
  'My Points & Tickets',
  'Top 5 Leaderboard',
  'Promo (₱45)',
  'Pilikart Store',
  'Rewards (100 pts)',
  'Reviews Tab',
  'Delivery Alerts',
  'Video Tab',
  'Daily Check-In',
  'Welcome Voucher',
  'Gift Codes',
  'Invite a Friend',
  'Track My Order',
  'Who are the Founders?',
  'Forgot Password',
];

const GUEST_QUICK_TOPICS = [
  'Promo (₱45)',
  'Pilikart Store',
  'Rewards (100 pts)',
  'Reviews Tab',
  'Delivery Alerts',
  'Video Tab',
  'Daily Check-In',
  'Welcome Voucher',
  'Gift Codes',
  'Invite a Friend',
  'Who are the Founders?',
  'How to Register',
  'Forgot Password',
];

/**
 * Lightweight high-DPI circular cartoon/anime-style SVG avatar for Samantha.
 * Zero external image dependencies so it always renders crisply on every device.
 */
function SamanthaAvatar({ sizeClass = 'h-9 w-9', ringClass = 'ring-2 ring-[#FFE59B]' }: {
  sizeClass?: string;
  ringClass?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#FFF4D6] via-[#FFE9DC] to-[#FFD6C2] ${sizeClass} ${ringClass} shadow-xs`}
    >
      <svg
        viewBox="0 0 80 80"
        className="h-full w-full"
        role="img"
        aria-label="Samantha Customer Service avatar"
      >
        <defs>
          <radialGradient id="samBg" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#FFFDF5" />
            <stop offset="65%" stopColor="#FFEBD9" />
            <stop offset="100%" stopColor="#F9CFC2" />
          </radialGradient>
          <linearGradient id="samHair" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3B2322" />
            <stop offset="55%" stopColor="#2A1718" />
            <stop offset="100%" stopColor="#1D0F10" />
          </linearGradient>
          <linearGradient id="samBlouse" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#F4EBE4" />
          </linearGradient>
        </defs>

        {/* Backdrop */}
        <circle cx="40" cy="40" r="40" fill="url(#samBg)" />

        {/* Back hair silhouette */}
        <path
          d="M17 44 C15 24, 24 12, 40 12 C56 12, 65 24, 63 44 C64 56, 61 65, 57 67 L23 67 C19 65, 16 56, 17 44 Z"
          fill="url(#samHair)"
        />

        {/* Shoulders & crisp collared blouse */}
        <path
          d="M16 80 C18 65, 27 59, 40 59 C53 59, 62 65, 64 80 Z"
          fill="url(#samBlouse)"
        />
        {/* Crimson scarf / collar tie */}
        <path d="M35 61 L40 70 L45 61 L42.5 59.5 L40 63.5 L37.5 59.5 Z" fill="#B8142C" />
        <path d="M37.5 64 L40 76 L42.5 64 Z" fill="#990F23" />
        {/* Tiny gold pin */}
        <circle cx="40" cy="63.5" r="1.4" fill="#E6C782" />

        {/* Neck */}
        <rect x="35" y="51" width="10" height="11" rx="4" fill="#FAD7C3" />
        <path d="M35 53 C38 56, 42 56, 45 53 L45 51 L35 51 Z" fill="#EABBA4" />

        {/* Face */}
        <path
          d="M23 36 C23 23, 30 18, 40 18 C50 18, 57 23, 57 36 C57 48, 49 55, 40 55 C31 55, 23 48, 23 36 Z"
          fill="#FFE2CF"
        />

        {/* Rosy cheeks */}
        <ellipse cx="29.5" cy="43.5" rx="4.2" ry="2.4" fill="#F49A9A" opacity="0.45" />
        <ellipse cx="50.5" cy="43.5" rx="4.2" ry="2.4" fill="#F49A9A" opacity="0.45" />

        {/* Anime eyes */}
        <g>
          {/* Left eye */}
          <ellipse cx="32" cy="38" rx="4.2" ry="4.9" fill="#2A1718" />
          <ellipse cx="32" cy="39.2" rx="3.4" ry="2.9" fill="#6F3733" />
          <circle cx="30.6" cy="36.3" r="1.6" fill="#FFFFFF" />
          <circle cx="33.5" cy="40.4" r="0.85" fill="#FFF7E2" />
          <path d="M26.8 34.4 C29 31.8, 34.6 31.8, 36.8 34.5" fill="none" stroke="#1D0F10" strokeWidth="1.9" strokeLinecap="round" />

          {/* Right eye */}
          <ellipse cx="48" cy="38" rx="4.2" ry="4.9" fill="#2A1718" />
          <ellipse cx="48" cy="39.2" rx="3.4" ry="2.9" fill="#6F3733" />
          <circle cx="46.6" cy="36.3" r="1.6" fill="#FFFFFF" />
          <circle cx="49.5" cy="40.4" r="0.85" fill="#FFF7E2" />
          <path d="M43.2 34.5 C45.4 31.8, 51 31.8, 53.2 34.4" fill="none" stroke="#1D0F10" strokeWidth="1.9" strokeLinecap="round" />
        </g>

        {/* Soft eyebrows */}
        <path d="M27.5 30.2 C30 28.8, 33.5 29, 35.5 30.2" fill="none" stroke="#3B2322" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M44.5 30.2 C46.5 29, 50 28.8, 52.5 30.2" fill="none" stroke="#3B2322" strokeWidth="1.2" strokeLinecap="round" />

        {/* Subtle nose */}
        <path d="M39.5 42.2 L40.5 43.3" stroke="#E0A990" strokeWidth="1.1" strokeLinecap="round" />

        {/* Warm gentle smile */}
        <path
          d="M35 46.8 C37.2 50, 42.8 50, 45 46.8"
          fill="none"
          stroke="#B84B55"
          strokeWidth="1.9"
          strokeLinecap="round"
        />

        {/* Hair bangs & glossy shine */}
        <path
          d="M21 34 C21 20, 29 14, 40 14 C51 14, 59 20, 59 34 C56 26, 52 24, 49 28 C47 22, 41 21, 38 28 C35 23, 30 23, 27 29 C24.5 26, 22.5 28, 21 34 Z"
          fill="url(#samHair)"
        />
        <path
          d="M29 20.5 C34 17.5, 44 17.5, 50 20.5"
          fill="none"
          stroke="#7A4C47"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity="0.6"
        />

        {/* Side hair strands framing cheeks */}
        <path d="M21.5 32 C20 42, 21 52, 25 58 C23.5 50, 23.5 41, 24.5 33 Z" fill="url(#samHair)" />
        <path d="M58.5 32 C60 42, 59 52, 55 58 C56.5 50, 56.5 41, 55.5 33 Z" fill="url(#samHair)" />

        {/* Customer Service Headset headband */}
        <path
          d="M19 37 C19 18, 28 11, 40 11 C52 11, 61 18, 61 37"
          fill="none"
          stroke="#8E0E22"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M21.5 29 C24 17, 31 12.5, 40 12.5 C49 12.5, 56 17, 58.5 29"
          fill="none"
          stroke="#FFE59B"
          strokeWidth="0.9"
          strokeLinecap="round"
          opacity="0.85"
        />

        {/* Headset earcups */}
        <rect x="14.5" y="33.5" width="7.2" height="12.5" rx="3.6" fill="#B8142C" stroke="#FFE59B" strokeWidth="1.2" />
        <rect x="58.3" y="33.5" width="7.2" height="12.5" rx="3.6" fill="#B8142C" stroke="#FFE59B" strokeWidth="1.2" />

        {/* Microphone boom */}
        <path
          d="M18.5 45 C19.5 51, 25 52.5, 31.5 50.8"
          fill="none"
          stroke="#4A3C3B"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <ellipse cx="32.5" cy="50.6" rx="2.4" ry="1.6" fill="#7A0918" stroke="#FFE59B" strokeWidth="0.7" />
      </svg>
    </span>
  );
}

function nowTimeLabel(): string {
  try {
    return new Date().toLocaleTimeString('en-PH', {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

type ReplyLanguage = 'bis' | 'tl' | 'en';

function hasWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(text);
}

function detectLanguage(query: string): ReplyLanguage {
  const q = query.toLowerCase();

  const strongBisayaWords = [
    'unsa',
    'unsay',
    'unsaon',
    'asa',
    'kanus-a',
    'kanusa',
    'pila',
    'akoa',
    'moabot',
    'muabot',
    'palihog',
    'palihug',
    'maayong',
    'naa',
    'gani',
    'bitaw',
    'dili',
    'nako',
    'gyud',
    'jud',
    'ngano',
    'diin',
    'kaayo',
    'pud',
    'pod',
    'nimo',
    'bai',
    'inday',
    'dong',
    'dugay',
    'padala',
    'adlaw',
    'ginoo',
    'nakalimot',
    'kalimot',
    'akong',
    'tabangi',
    'kinsa',
    'tag-iya',
    'tagiya',
    'amping',
    'ampig',
    'ok ra',
    'kumusta ka',
    'musta',
  ];

  const sharedBisayaWords = [
    'abot',
    'puntos',
    'salamat',
    'tabang',
    'kumusta',
    'kamusta',
    'wala',
    'kuya',
    'ate',
    'boss',
    'libre',
    'palit',
  ];

  const strongTagalogWords = [
    'ano',
    'saan',
    'kailan',
    'magkano',
    'paano',
    'bakit',
    'darating',
    'dumating',
    'nasaan',
    'meron',
    'mayroon',
    'po',
    'opo',
    'hindi',
    'akin',
    'aking',
    'iyong',
    'namin',
    'tulong',
    'pakisuyo',
    'magandang',
    'matagal',
    'pwede',
    'puwede',
    'kailangan',
    'araw',
    'ilang',
    'naman',
    'talaga',
    'nakalimtan',
    'sino',
    'may-ari',
    'mayari',
    'ingat',
    'bili',
    'libre',
  ];

  if (strongBisayaWords.some((w) => hasWord(q, w))) return 'bis';
  if (strongTagalogWords.some((w) => hasWord(q, w))) return 'tl';
  if (sharedBisayaWords.some((w) => hasWord(q, w))) return 'bis';
  return 'en';
}

function isPasswordRecoveryQuery(q: string): boolean {
  return (
    q.includes('login') ||
    q.includes('password') ||
    q.includes('recover') ||
    q.includes('forgot') ||
    q.includes('nakalimot') ||
    q.includes('kalimot') ||
    q.includes('nakalimtan') ||
    q.includes('sign in') ||
    q.includes("can't log") ||
    q.includes('cant log') ||
    q.includes('locked out')
  );
}

function isLeadershipQuery(q: string): boolean {
  return (
    q.includes('owner') ||
    q.includes('owns') ||
    q.includes('ceo') ||
    q.includes('founder') ||
    q.includes('director') ||
    q.includes('managing') ||
    q.includes('boss') ||
    q.includes('tag-iya') ||
    q.includes('tagiya') ||
    q.includes('may-ari') ||
    q.includes('mayari') ||
    q.includes('nagdagan') ||
    q.includes('nagpadagan') ||
    q.includes('namamahala') ||
    q.includes('hwang') ||
    q.includes('ji-hoon') ||
    q.includes('jihoon') ||
    q.includes('mellibo') ||
    q.includes('james') ||
    q.includes('who runs') ||
    q.includes('kinsa nag') ||
    q.includes('sino ang') ||
    q.includes('who is behind') ||
    q.includes('leader')
  );
}

function isPromoQuery(q: string): boolean {
  return (
    q.includes('promo') ||
    q.includes('ticket') ||
    q.includes('45') ||
    q.includes('₱45') ||
    q.includes('peso') ||
    q.includes('manila') ||
    q.includes('5-7') ||
    q.includes('5–7') ||
    q.includes('flash express')
  );
}

function isPilikartQuery(q: string): boolean {
  return (
    q.includes('pilikart') ||
    q.includes('piligayon') ||
    q.includes('balubal') ||
    q.includes('kibaga') ||
    q.includes('gcash') ||
    q.includes('09618768471') ||
    q.includes('my cart') ||
    q.includes('cart') ||
    q.includes('reorder') ||
    q.includes('local delivery') ||
    q.includes('local store') ||
    q.includes('near delivery') ||
    q.includes('nearby') ||
    q.includes('same day') ||
    q.includes('same-day') ||
    q.includes('today - tomorrow') ||
    q.includes('today-tomorrow') ||
    q.includes('physical store') ||
    q.includes('physical shop') ||
    q.includes('malapit') ||
    q.includes('duol')
  );
}

function isWelcomeVoucherQuery(q: string): boolean {
  return (
    q.includes('welcome voucher') ||
    q.includes('welcome bonus') ||
    q.includes('welcome gift') ||
    q.includes('voucher') ||
    q.includes('new member bonus') ||
    q.includes('sign up bonus') ||
    q.includes('signup bonus')
  );
}

function isGiftCodeQuery(q: string): boolean {
  return (
    q.includes('gift code') ||
    q.includes('giftcode') ||
    q.includes('promo code') ||
    q.includes('promocode') ||
    q.includes('coupon') ||
    q.includes('code')
  );
}

function isInviteQuery(q: string): boolean {
  return (
    q.includes('invite') ||
    q.includes('referral') ||
    q.includes('refer') ||
    q.includes('friend') ||
    q.includes('amigo') ||
    q.includes('amiga') ||
    q.includes('kaibigan') ||
    q.includes('higala')
  );
}

function getLiveTickets(profile: UserProfile): number {
  const n = Number(profile?.ticket_balance ?? 0);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

function getLivePoints(profile: UserProfile): number {
  const n = Number(profile?.available_points ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function buildPasswordRecoveryReply(
  lang: ReplyLanguage,
  displayName?: string,
): { text: string; showMessengerCta: boolean } {
  const hi = displayName ? `, ${displayName}` : '';

  if (lang === 'bis') {
    return {
      showMessengerCta: true,
      text: `Maayong adlaw${hi} ug God bless! Ako si Samantha. 🙏\n\nAyaw gyud kabalaka kung nakalimot ka sa imong password—tabangan ka namo nga luwas. Palihog i-message ang atoang Admin sa Messenger pinaagi sa button sa ubos ug ihatag ang:\n• Imong registered full name\n• Imong registered mobile number\n\n🔒 Pahinumdom: Ayaw gyud i-post ang imong bag-ong password sa public chat. Ang atoang Admin ang mo-verify sa imong account ug motabang nimo sa luwas nga password reset.`,
    };
  }

  if (lang === 'tl') {
    return {
      showMessengerCta: true,
      text: `Magandang araw${hi} at God bless! Ako si Samantha. 🙏\n\nHuwag po mag-alala kung nakalimutan mo ang iyong password. Pakisuyong i-message ang ating Admin sa Messenger sa ibaba at ibigay ang:\n• Iyong registered full name\n• Iyong registered mobile number\n\n🔒 Seguridad: Huwag i-post ang iyong bagong password sa public chat. Ive-verify ng Admin ang iyong account at tutulungan ka sa ligtas na password reset.`,
    };
  }

  return {
    showMessengerCta: true,
    text: `God bless you${hi}! This is Samantha. 🙏\n\nNo worries at all if you forgot your password—we're happy to help safely! Please message our Admin on Messenger using the button below and share:\n• Your registered full name\n• Your registered mobile number\n\n🔒 Safety reminder: Please never post your password publicly. Our Admin will verify your account first and assist with your password reset.`,
  };
}

function buildLeadershipReply(
  lang: ReplyLanguage,
  displayName?: string,
): { text: string; showMessengerCta?: boolean } {
  const hi = displayName ? `, ${displayName}` : '';

  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi} ug God bless! Ako si Samantha. 🙏\n\nAng PINDUODUO PH gipangulohan sa atoang opisyal nga mga founders:\n• Hwang Ji-hoon — Founder & CEO\n• James Mellibo — Founder & Managing Director\n\nSila ang matinud-anon nga nagdumala sa atoang komunidad aron magpadayon ang tinuod nga Promo (${PROMO_PRICE_LABEL} + 1 Ticket, Free Delivery), Freebies, Rewards (100 pts), ug Pilikart Store para sa tanan. Panalanginan ka sa Ginoo!`,
    };
  }

  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi} at God bless! Ako si Samantha. 🙏\n\nAng PINDUODUO PH ay pinamumunuan ng ating opisyal na mga founders:\n• Hwang Ji-hoon — Founder & CEO\n• James Mellibo — Founder & Managing Director\n\nTapat silang nangangalaga sa ating komunidad para maghatid ng Promo (${PROMO_PRICE_LABEL} + 1 Ticket, Free Delivery), Freebies, Rewards (100 pts), at Pilikart Store para sa lahat. God bless!`,
    };
  }

  return {
    text: `God bless you${hi}! This is Samantha. 🙏\n\nPINDUODUO PH is faithfully led by our official founders:\n• Hwang Ji-hoon — Founder & CEO\n• James Mellibo — Founder & Managing Director\n\nThey lead our community so everyone can enjoy genuine Promo items (${PROMO_PRICE_LABEL} + 1 Ticket, Free Delivery), Freebies, Rewards (100 pts), and Pilikart Store with honest service.`,
  };
}

function buildPromoReply(
  lang: ReplyLanguage,
  displayName?: string,
  ctx?: CustomerServiceContext,
): { text: string; showMessengerCta?: boolean } {
  const hi = displayName ? `, ${displayName}` : '';
  const tickets = ctx ? getLiveTickets(ctx.profile) : 0;
  const ticketLabel = tickets === 1 ? 'Ticket' : 'Tickets';
  const ticketsLine = ctx
    ? lang === 'bis'
      ? `\n\nImong live Tickets balance karon: ${tickets.toLocaleString()} ${ticketLabel}.`
      : lang === 'tl'
        ? `\n\nLive Tickets balance mo ngayon: ${tickets.toLocaleString()} ${ticketLabel}.`
        : `\n\nYour live Tickets balance right now: ${tickets.toLocaleString()} ${ticketLabel}.`
    : '';

  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi} ug God bless! Nia ang klaro nga details sa atoang Promo category ug Tickets: 🎟️\n• Presyo: ${PROMO_PRICE_LABEL} lang uban ang Free Delivery\n• Ticket unlock: Ang paghupot og 1 Ticket maka-unlock sa tanang Promo items (1 Ticket ang ma-deduct pagka-place sa order)\n• Unsaon pagkuha og Tickets: Makuha ang Tickets gikan sa Photo & Video Tasks nga i-review ug ipadala sa atoang Admin\n• Courier: J&T Express o Flash Express (ang Seller ang mo-assign — dili mopili ang member sa checkout)\n• Gikan sa: ${PROMO_ORIGIN}\n• Estimated delivery: ${PROMO_ESTIMATED_DELIVERY}\n\nAblihi lang ang Rewards tab → pilia ang "Promo", pilia ang Color/Size, ug tap Proceed!${ticketsLine} 🙏`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi} at God bless! Narito ang malinaw na details ng ating Promo category at Tickets: 🎟️\n• Presyo: ${PROMO_PRICE_LABEL} lang na may Free Delivery\n• Ticket unlock: Ang pagkakaroon ng 1 Ticket ay nag-u-unlock ng lahat ng Promo items (1 Ticket ang ibinabawas pagka-place ng order)\n• Paano kumita ng Tickets: Makakakuha ng Tickets mula sa Photo & Video Tasks na ire-review at ipapadala ng ating Admin\n• Courier: J&T Express o Flash Express (ang Seller ang mag-a-assign — hindi pumipili ang member sa checkout)\n• Pinagmulan: ${PROMO_ORIGIN}\n• Tinatayang pagdating: ${PROMO_ESTIMATED_DELIVERY}\n\nBuksan ang Rewards tab → piliin ang "Promo", at tap Proceed!${ticketsLine} 🙏`,
    };
  }
  return {
    text: `God bless you${hi}! Here's the clear breakdown for our Promo category and Tickets: 🎟️\n• Price: ${PROMO_PRICE_LABEL} with Free Delivery\n• Ticket requirement: Holding 1 Ticket unlocks all Promo items (1 Ticket is deducted when you place an order)\n• How to earn Tickets: Tickets are earned from Photo & Video Tasks reviewed and sent by our Admin\n• Courier: J&T Express or Flash Express (assigned by the Seller — members do not pick the courier at checkout)\n• Origin: ${PROMO_ORIGIN}\n• Estimated delivery: ${PROMO_ESTIMATED_DELIVERY}\n\nOpen the Rewards tab → select "Promo", choose your Color/Size, and tap Proceed!${ticketsLine} 🙏`,
  };
}

function buildPilikartReply(
  lang: ReplyLanguage,
  displayName?: string,
): { text: string; showMessengerCta?: boolean } {
  const hi = displayName ? `, ${displayName}` : '';

  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi} ug God bless! Nalipay kaayo ko nga mo-share bahin sa Pilikart Store! 🛒\n\n• Makit-an ubos sa Daily Check-In sa Home tab (walay Points o Tickets nga kinahanglan!)\n• Delivery: Pilikart Express — Free Delivery para sa Piligayon, Balubal, ug Kibaga lamang\n• 6:00 PM same-day cutoff: Orders before 6:00 PM i-schedule para same-day / next delivery run; human sa 6:00 PM i-apil sa sunod adlaw\n• Option Sheet & Full-screen My Cart: Naa kay Color/Size picker ("Default" pre-selected), stock-capped quantity stepper (+ / -), Add to Cart, ug Proceed / Buy Now\n• Reorder: Sa Delivered o Cancelled nga Pilikart orders sa Orders tab, pwede ka mag-one-tap Reorder\n• Payment: Cash on Delivery (COD) o GCash (09618768471 - JM) uban ang required receipt proof upload (+ Preview / Change Photo sa checkout)\n\nI-tap lang ang Pilikart Store card sa Home aron makapalit dayon! Panalanginan ka sa Ginoo! 🙏`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi} at God bless! Masaya akong ibahagi ang tungkol sa Pilikart Store! 🛒\n\n• Makikita sa ilalim ng Daily Check-In sa Home tab (walang Points o Tickets na kailangan!)\n• Delivery: Pilikart Express — Free Delivery eksklusibo para sa Piligayon, Balubal, at Kibaga\n• 6:00 PM same-day cutoff: Ang orders bago mag-6:00 PM ay kasama sa same-day / susunod na biyahe; pagkatapos ng 6:00 PM ay susunod na araw na\n• Option Sheet at Full-screen My Cart: May Color/Size picker ("Default" pre-selected), stock-capped quantity stepper (+ / -), Add to Cart, at Proceed / Buy Now\n• Reorder: Sa Delivered o Cancelled na Pilikart orders sa Orders tab, may one-tap Reorder button\n• Payment: Cash on Delivery (COD) o GCash (09618768471 - JM) na may required receipt proof upload (+ Preview / Change Photo sa checkout)\n\nI-tap lang ang Pilikart Store card sa Home para mag-order agad! God bless! 🙏`,
    };
  }
  return {
    text: `God bless you${hi}! Here's everything you need to know about Pilikart Store! 🛒\n\n• Located right below Daily Check-In on your Home tab (no Points or Tickets required!)\n• Delivery: Pilikart Express — Free Delivery exclusively for Piligayon, Balubal, and Kibaga\n• 6:00 PM same-day cutoff: Orders placed before 6:00 PM qualify for same-day delivery; orders after 6:00 PM are delivered the next day\n• Option Sheet & Full-screen My Cart: Color/Size picker ("Default" pre-selected), stock-capped quantity stepper (+ / -), Add to Cart, and Proceed / Buy Now\n• Reorder: Delivered and Cancelled Pilikart orders in your Orders tab include a one-tap Reorder button\n• Payment: Cash on Delivery (COD) or GCash (09618768471 - JM) with required receipt proof upload (+ Preview / Change Photo at checkout)\n\nJust tap the Pilikart Store card on Home to browse and order locally! 🙏`,
  };
}

function isReviewsQuery(q: string): boolean {
  return (
    q.includes('review') ||
    q.includes('rate') ||
    q.includes('rating') ||
    q.includes('star') ||
    q.includes('feedback') ||
    q.includes('comment')
  );
}

function isDeliveryAlertQuery(q: string): boolean {
  return (
    q.includes('alarm') ||
    q.includes('chime') ||
    q.includes('pop-up') ||
    q.includes('popup') ||
    q.includes('delivery alert') ||
    q.includes('out for delivery') ||
    q.includes('sound')
  );
}

function isNavigationQuery(q: string): boolean {
  return (
    q.includes('back button') ||
    q.includes('← back') ||
    q.includes('step-by-step') ||
    q.includes('jump to home') ||
    q.includes('navigate')
  );
}

function buildReviewsReply(lang: ReplyLanguage, displayName?: string): { text: string } {
  const hi = displayName ? `, ${displayName}` : '';
  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi} ug God bless! Sa Reviews tab sulod sa My Orders, pwede ka mag-rate sa imong Delivered orders gikan sa Pinduoduo Store, Lazada Piligayon, ug Pilikart Store! ⭐\n\n• 1–5 stars rating + comment\n• Pwede ka mag-upload og hangtod 3 ka photos (auto-WebP) O 1 ka video\n• Makita dayon ang imong review sa Reviews tab, ug kung ma-approve na sa Admin, mogawas pud kini sa Product Detail page aron makatabang sa ubang members! 🙏`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi} at God bless! Sa Reviews tab sa loob ng My Orders, pwede kang mag-rate ng iyong Delivered orders mula sa Pinduoduo Store, Lazada Piligayon, at Pilikart Store! ⭐\n\n• 1–5 stars rating + comment\n• Pwede kang mag-upload ng hanggang 3 photos (auto-WebP) O 1 video\n• Makikita agad ang iyong review sa Reviews tab, at kapag na-approve ng Admin ay lalabas din ito sa Product Detail page! 🙏`,
    };
  }
  return {
    text: `God bless you${hi}! Inside the Orders → Reviews tab, you can rate any Delivered order across Pinduoduo Store, Lazada Piligayon, and Pilikart Store! ⭐\n\n• 1–5 star rating + written comment\n• Attach up to 3 photos (auto-compressed WebP) OR 1 video\n• Your submitted review appears in the Reviews tab immediately, and once approved by our Admin it shows on the product page for fellow members! 🙏`,
  };
}

function buildDeliveryAlertsReply(lang: ReplyLanguage, displayName?: string): { text: string } {
  const hi = displayName ? `, ${displayName}` : '';
  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi} ug God bless! Naa tay live Delivery Status Alert pop-up para sa tanang orders (Pinduoduo Store, Lazada Piligayon, ug Pilikart Store)! 🔔\n\n• Kung ang status mahimong "Out for Delivery" o "Delivered", naay high-visibility pop-up ug repeating gentle alarm chime aron dili gyud ka masipyat\n• Para sa ubang status updates, usa ka gentle chime ang motingog\n• I-tap lang ang bell / sound toggle sa top header kung gusto nimo i-mute o i-unmute! 🙏`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi} at God bless! May live Delivery Status Alert pop-up tayo para sa lahat ng orders (Pinduoduo Store, Lazada Piligayon, at Pilikart Store)! 🔔\n\n• Kapag naging "Out for Delivery" o "Delivered" ang order, lalabas ang malinaw na pop-up na may repeating gentle alarm chime\n• Para sa ibang status updates, isang gentle chime ang tutunog\n• Sumusunod ito sa sound toggle sa top header! 🙏`,
    };
  }
  return {
    text: `God bless you${hi}! We have live Delivery Status Alert pop-ups across all 3 stores (Pinduoduo Store, Lazada Piligayon, and Pilikart Store)! 🔔\n\n• "Out for Delivery" and "Delivered" trigger a high-visibility pop-up with a repeating gentle alarm chime so you never miss your rider\n• Other status updates play a single gentle chime\n• All chimes respect the sound toggle right in your top header! 🙏`,
  };
}

function buildNavigationReply(lang: ReplyLanguage, displayName?: string): { text: string } {
  const hi = displayName ? `, ${displayName}` : '';
  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi} ug God bless! Step-by-step na ang atoang ← Back button ug Android Back: 🔙\n• Gikan sa Product Detail → mobalik diretso sa Rewards Shop list (o Pilikart Store list)\n• Gikan sa Order Detail / Tracking / Review → mobalik diretso sa My Orders sa imong current tab (Processing, Shipped, Delivered, Cancelled, o Reviews)\n• Gikan sa Pilikart Option Sheet / Checkout / Cart → mobalik og usa ka step lang, dili mo-jump diretso sa Home! 🙏`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi} at God bless! Step-by-step na ang ating ← Back button at Android Back: 🔙\n• Mula sa Product Detail → babalik agad sa Rewards Shop list (o Pilikart Store list)\n• Mula sa Order Detail / Tracking / Review → babalik agad sa My Orders sa iyong active tab (Processing, Shipped, Delivered, Cancelled, o Reviews)\n• Mula sa Pilikart Option Sheet / Checkout / Cart → isang step pabalik lang at hindi tatalon agad sa Home! 🙏`,
    };
  }
  return {
    text: `God bless you${hi}! Our ← Back button and Android hardware Back now work strictly step-by-step: 🔙\n• Product Detail → returns straight to the Rewards Shop or Pilikart Store list (preserving your category & scroll)\n• Order Detail / Tracking / Review → returns to My Orders on your current sub-tab (Processing, Shipped, Delivered, Cancelled, or Reviews)\n• Pilikart Option Sheet / Checkout / Cart → steps back one level at a time instead of jumping straight to Home! 🙏`,
  };
}

function buildRewardsOverviewReply(
  lang: ReplyLanguage,
  displayName?: string,
  ctx?: CustomerServiceContext,
): { text: string; showMessengerCta?: boolean } {
  const hi = displayName ? `, ${displayName}` : '';
  const tickets = ctx ? getLiveTickets(ctx.profile) : 0;
  const ticketLabel = tickets === 1 ? 'Ticket' : 'Tickets';
  const balLine = ctx
    ? lang === 'bis'
      ? `\n\nImong live wallets karon:\n• Available Points: ${getLivePoints(ctx.profile).toLocaleString()} pts\n• Tickets Balance: ${tickets.toLocaleString()} ${ticketLabel}`
      : lang === 'tl'
        ? `\n\nLive wallets mo ngayon:\n• Available Points: ${getLivePoints(ctx.profile).toLocaleString()} pts\n• Tickets Balance: ${tickets.toLocaleString()} ${ticketLabel}`
        : `\n\nYour live wallets right now:\n• Available Points: ${getLivePoints(ctx.profile).toLocaleString()} pts\n• Tickets Balance: ${tickets.toLocaleString()} ${ticketLabel}`
    : '';
  const addrLine = ctx
    ? ctx.savedAddressesCount > 0
      ? ''
      : lang === 'bis'
        ? '\nTip: Palihog pag-add una og shipping address sa imong Profile.'
        : lang === 'tl'
          ? '\nTip: Magdagdag muna ng shipping address sa iyong Profile.'
          : '\nTip: Please add a shipping address in your Profile first.'
    : '';

  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi} ug God bless! Nia ang kalainan sa atoang mga items ug wallets: 🎁\n• Rewards: 100 pts (Points balance) · ${REWARD_ORIGIN} · ${REWARD_ESTIMATED_DELIVERY}\n• Promo: ${PROMO_PRICE_LABEL} + Free Delivery · 1 Ticket ang ma-deduct (makuha sa Photo & Video Tasks gikan sa Admin) · J&T Express o Flash Express (assigned by Seller) · ${PROMO_ORIGIN} · ${PROMO_ESTIMATED_DELIVERY}\n• Pilikart Store: Separate physical store ubos sa Daily Check-In (no Points/Tickets needed) · Pilikart Express Free Delivery Today - Tomorrow para sa Piligayon, Balubal, ug Kibaga · GCash & COD\n\nI-tap lang ang item, pilia ang Color/Size sa confirmation sheet, ug tap Proceed.${balLine}${addrLine} 🙏`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi} at God bless! Narito ang malinaw na pagkakaiba ng ating items: 🎁\n• Rewards: 100 pts (Points balance) · ${REWARD_ORIGIN} · ${REWARD_ESTIMATED_DELIVERY}\n• Promo: ${PROMO_PRICE_LABEL} + Free Delivery · 1 Ticket ang ibinabawas (mula sa Photo & Video Tasks na ipinadala ng Admin) · J&T Express o Flash Express (assigned by Seller) · ${PROMO_ORIGIN} · ${PROMO_ESTIMATED_DELIVERY}\n• Pilikart Store: Hiwalay na physical store sa ilalim ng Daily Check-In (walang Points/Tickets na kailangan) · Pilikart Express Free Delivery Today - Tomorrow para sa Piligayon, Balubal, at Kibaga · GCash & COD\n\nI-tap lang ang item, piliin ang Color/Size, at tap Proceed.${balLine}${addrLine} 🙏`,
    };
  }
  return {
    text: `God bless you${hi}! Here's how our catalog and wallets work: 🎁\n• Rewards: 100 pts (from your Points wallet) · ${REWARD_ORIGIN} · ${REWARD_ESTIMATED_DELIVERY}\n• Promo: ${PROMO_PRICE_LABEL} with Free Delivery · holding 1 Ticket unlocks all Promo items (1 Ticket deducted on order, earned from Photo & Video Tasks reviewed & sent by Admin) · J&T Express or Flash Express (assigned by Seller) · ${PROMO_ORIGIN} · ${PROMO_ESTIMATED_DELIVERY}\n• Pilikart Store: Separate physical store below Daily Check-In (no Points/Tickets needed) · Pilikart Express Free Delivery Today - Tomorrow for Piligayon, Balubal, and Kibaga · GCash & COD\n\nTap any item, confirm your Color/Size, and tap Proceed to complete checkout.${balLine}${addrLine} 🙏`,
  };
}

function buildWelcomeVoucherReply(
  lang: ReplyLanguage,
  displayName?: string,
  ctx?: CustomerServiceContext,
): { text: string } {
  const hi = displayName ? `, ${displayName}` : '';
  const statusLine = ctx
    ? ctx.profile.welcome_voucher_claimed
      ? lang === 'bis'
        ? '\n\nNakita nako nga na-claim na nimo ang imong one-time Welcome Voucher. Enjoy sa imong live Points balance! 😊'
        : lang === 'tl'
          ? '\n\nNakita ko na na-claim mo na ang iyong one-time Welcome Voucher. Enjoy sa iyong live Points balance! 😊'
          : "\n\nI can see you've already claimed your one-time Welcome Voucher! Your bonus is already inside your live Points balance."
      : lang === 'bis'
        ? '\n\nKung visible pa ang Welcome Voucher card ubos sa Daily Check-In sa Home tab, i-tap lang ang "Claim Voucher" aron madugangan dayon ang imong live Points!'
        : lang === 'tl'
          ? '\n\nKung nakikita mo pa ang Welcome Voucher card sa ilalim ng Daily Check-In sa Home tab, i-tap ang "Claim Voucher" para agad madagdagan ang iyong live Points!'
          : '\n\nIf the Welcome Voucher ticket is showing below Daily Check-In on your Home tab, just tap "Claim Voucher" to credit your bonus straight to your live Points wallet!'
    : '';

  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi} ug God bless! Ang Welcome Voucher kay usa ka one-time blessing gift para sa bag-ong members—mohatag kini og bonus Points nga diretso mosulod sa imong live balance. Once ma-claim na nimo, permanente na kini mawala sa Home screen.${statusLine} 🙏`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi} at God bless! Ang Welcome Voucher ay one-time gift para sa bagong members na direktang nagdadagdag ng bonus Points sa iyong live balance. Kapag na-claim na, permanente itong mawawala sa Home screen.${statusLine} 🙏`,
    };
  }
  return {
    text: `God bless you${hi}! The Welcome Voucher is a one-time starter gift for new members that credits bonus Points straight into your live wallet. Once claimed, it stays permanently hidden.${statusLine} 🙏`,
  };
}

function buildGiftCodeReply(lang: ReplyLanguage, displayName?: string): { text: string } {
  const hi = displayName ? `, ${displayName}` : '';
  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi} ug God bless! Para maka-claim og Gift Code, adto lang sa Home tab ug pangitaa ang "Gift Code" card ubos sa Top 5 Leaderboard. I-type ang active code gikan sa atoang Admin ug i-tap ang Claim aron madugangan dayon ang imong points! 🎁\n\nTip: Ang matag Gift Code naay expiry date ug limited claims, busa bantay lang sa atoang Messenger Group Chat para sa bag-ong drops.`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi} at God bless! Para mag-claim ng Gift Code, pumunta sa Home tab at hanapin ang "Gift Code" card sa ilalim ng Top 5 Leaderboard. I-type ang code mula sa ating Admin at i-tap ang Claim! 🎁\n\nTip: Ang bawat Gift Code ay may expiry date at limited claims, kaya abangan ang Messenger Group Chat para sa mga bagong drops.`,
    };
  }
  return {
    text: `God bless you${hi}! To claim a Gift Code, scroll to the Gift Code card on your Home tab (right below Top 5 Leaderboard), enter a valid code shared by our Admin, and tap Claim to receive instant bonus points! 🎁\n\nNote: Each Gift Code has an expiry date and limited claims, so keep an eye on our Messenger Group Chat for fresh drops.`,
  };
}

function buildInviteReply(lang: ReplyLanguage, displayName?: string): { text: string } {
  const hi = displayName ? `, ${displayName}` : '';
  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi} ug God bless! Sa "Invite a Friend" card (Home / Profile), pwede nimo i-copy ug i-share ang imong personal referral link o code sa imong pamilya ug mga higala. Kada valid new member nga mo-register gamit imong invite, makadawat ka og bonus Points sa imong live wallet! 🎉🙏`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi} at God bless! Sa "Invite a Friend" card (Home / Profile), pwede mong i-copy at i-share ang iyong personal referral link o code sa pamilya at mga kaibigan. Sa bawat valid new member na mag-register gamit ang invite mo, makakatanggap ka ng bonus Points sa iyong live wallet! 🎉🙏`,
    };
  }
  return {
    text: `God bless you${hi}! With "Invite a Friend" (on Home / Profile), you can copy and share your personal referral link or code with family and friends. Each valid new member who registers using your invite earns you bonus Points straight into your live wallet! 🎉🙏`,
  };
}

function formatTop5List(entries: LeaderboardEntry[]): string {
  const top5 = entries.slice(0, 5);
  if (top5.length === 0) return '';
  const rows = top5.map((entry) => {
    const cleanName = resolveDisplayNameWithLeadership({
      phoneNumber: entry.phone_number,
      rawName: entry.display_name,
    });
    return `${entry.rank_position}. ${cleanName} (${entry.rank_name}) — ${entry.available_points.toLocaleString()} pts`;
  });
  return `\n\n🏆 Live Top 5 Leaderboard:\n${rows.join('\n')}`;
}

function isCasualChatOrGreeting(q: string): boolean {
  const trimmed = q.trim().toLowerCase();
  if (!trimmed) return false;
  return (
    /^(hi|hello|hey|yo|uy|oy|sup|hola|good morning|good afternoon|good evening|good day|gm|ga|ge|kumusta|kamusta|musta|maayong|magandang|how are you|who are you|what can you do|ok|okay|noted|nice|cool|awesome|great|haha+|hehe+|bye|goodbye|ingat|amping|ampig|god bless|bless you|thanks|thank you|ty|salamat|tyvm)/i.test(
      trimmed,
    ) ||
    hasWord(q, 'kumusta') ||
    hasWord(q, 'kamusta') ||
    hasWord(q, 'salamat') ||
    hasWord(q, 'thank') ||
    hasWord(q, 'thanks') ||
    hasWord(q, 'maayong') ||
    hasWord(q, 'magandang') ||
    hasWord(q, 'how are you') ||
    hasWord(q, 'who are you')
  );
}

function buildCasualReply(
  query: string,
  lang: ReplyLanguage,
  displayName?: string,
  ctx?: CustomerServiceContext,
): { text: string; showMessengerCta?: boolean } {
  const q = query.toLowerCase();
  const hi = displayName ? `, ${displayName}` : '';

  if (q.includes('who are you') || q.includes('what can you do')) {
    if (lang === 'bis') {
      return {
        text: `Maayong adlaw${hi} ug God bless! Ako si Samantha, imong friendly Customer Service agent sa PINDUODUO PH. 🙏\nMakatabang ko nimo sa live Points ug Tickets balance (+ Ticket History tupad sa Points History sa Profile), Top 5 Leaderboard, Promo (${PROMO_PRICE_LABEL} + 1 Ticket, Free Delivery · Lazada Piligayon), Pilikart Store (Piligayon, Balubal, Kibaga · 6:00 PM same-day cutoff · My Cart, Reorder, GCash 09618768471 - JM & COD), Rewards (100 pts · Pinduoduo Store), Reviews tab (1–5 stars + hangtod 3 photos o 1 video), delivery alarm pop-ups, step-by-step ← Back navigation, Video tab (30s watch reward + 6 reactions), Daily Check-In (6:00 AM–11:59 PM PH time), Welcome Voucher, Gift Codes (with expiry), Invite a Friend, ug Forgot Password help!`,
      };
    }
    return {
      text: `God bless you${hi}! I'm Samantha, your friendly Customer Service agent at PINDUODUO PH. 🙏\nI can help with your live Points & Tickets balances (+ Ticket History beside Points History on Profile), Top 5 Leaderboard, Promo (${PROMO_PRICE_LABEL} + 1 Ticket, Free Delivery · Lazada Piligayon), Pilikart Store (Piligayon, Balubal, Kibaga · 6:00 PM same-day cutoff · My Cart, Reorder, GCash 09618768471 - JM & COD), Rewards (100 pts · Pinduoduo Store), Reviews tab (1–5 stars + up to 3 photos or 1 video), delivery alarm pop-ups, step-by-step ← Back navigation, Video tab (30s watch reward + 6 reactions), Daily Check-In (6:00 AM–11:59 PM PH time), Welcome Voucher, Gift Codes (with expiry), Invite a Friend, and Forgot Password help.`,
    };
  }

  if (q.includes('salamat') || q.includes('thank') || q.includes('ty')) {
    if (lang === 'bis') {
      return {
        text: `Walay sapayan${hi}! Panalanginan ka sa Ginoo! 🙏 Naa ra ko diri anytime kung naa pa kay pangutana. Amping ug maayong adlaw! — Samantha`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Walang anuman${hi}! God bless you! 🙏 Nandito lang ako anytime kung may kailangan ka pang itanong. Ingat at magandang araw! — Samantha`,
      };
    }
    return {
      text: `You're very welcome${hi}! God bless you! 🙏 I'm right here anytime you need help. Have a blessed day! — Samantha`,
    };
  }

  if (q.includes('bye') || q.includes('ingat') || q.includes('amping') || q.includes('ampig')) {
    if (lang === 'bis') {
      return {
        text: `Amping kanunay${hi}! Panalanginan ka sa Ginoo! 🙏 Balik lang diri kay Samantha kung naa kay pangutana.`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Ingat ka palagi${hi}! God bless you! 🙏 Balik ka lang kay Samantha kung may kailangan ka.`,
      };
    }
    return {
      text: `Take care and have a blessed day${hi}! 🙏 Feel free to chat with Samantha anytime.`,
    };
  }

  const liveTickets = ctx ? getLiveTickets(ctx.profile) : 0;
  const ticketLabel = liveTickets === 1 ? 'Ticket' : 'Tickets';
  const quickStatus = ctx
    ? lang === 'bis'
      ? ` Naa kay ${getLivePoints(ctx.profile).toLocaleString()} pts ug ${liveTickets.toLocaleString()} ${ticketLabel} karon.`
      : lang === 'tl'
        ? ` Mayroon kang ${getLivePoints(ctx.profile).toLocaleString()} pts at ${liveTickets.toLocaleString()} ${ticketLabel} ngayon.`
        : ` You currently have ${getLivePoints(ctx.profile).toLocaleString()} pts and ${liveTickets.toLocaleString()} ${ticketLabel}.`
    : '';

  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi} ug God bless! OK ra kaayo ko ug malipayon nga motabang nimo. Ako si Samantha! 🙏${quickStatus}\n\nUnsa akong ikatabang karon? Pwede ta mag-storya bahin sa imong Points/Tickets, Top 5 Leaderboard, Promo (${PROMO_PRICE_LABEL} + 1 Ticket), Pilikart Store, Rewards (100 pts), Video tab (30s watch reward), Daily Check-In, Welcome Voucher, o Gift Codes.`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi} at God bless! Mabuti naman ako at masayang tumulong. Ako si Samantha! 🙏${quickStatus}\n\nPaano kita matutulungan ngayon? Pwede mong itanong ang tungkol sa Points/Tickets, Top 5 Leaderboard, Promo (${PROMO_PRICE_LABEL} + 1 Ticket), Pilikart Store, Rewards (100 pts), Video tab (30s watch reward), Daily Check-In, Welcome Voucher, o Gift Codes.`,
    };
  }
  return {
    text: `Hello${hi} and God bless! I'm Samantha and I'm happy to help! 🙏${quickStatus}\n\nWhat can I assist you with today? Feel free to ask about your Points & Tickets, Top 5 Leaderboard, Promo (${PROMO_PRICE_LABEL} + 1 Ticket), Pilikart Store, Rewards (100 pts), Video tab (30s watch reward), Daily Check-In, Welcome Voucher, or Gift Codes.`,
  };
}

function buildGuestReply(query: string): { text: string; showMessengerCta?: boolean } {
  const q = query.toLowerCase();
  const lang = detectLanguage(query);

  if (isLeadershipQuery(q)) {
    return buildLeadershipReply(lang);
  }

  if (isPasswordRecoveryQuery(q) || q.includes('reset') || q.includes('account')) {
    return buildPasswordRecoveryReply(lang);
  }

  if (q.includes('register') || q.includes('sign up') || q.includes('join')) {
    if (lang === 'bis') {
      return {
        text: `Maayong adlaw ug God bless! Ako si Samantha. 🙏\n\nAron maka-register, i-tap lang ang "Register as a Member" sa Sign In screen, ibutang ang imong full name, active Philippine mobile number, ug password (minimum 6 characters). Human nimo maka-register, makita nimo ang imong Welcome Voucher ug makasugod dayon ka sa Daily Check-In (6:00 AM–11:59 PM PH time)!`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Magandang araw at God bless! Ako si Samantha. 🙏\n\nPara mag-register, i-tap ang "Register as a Member" sa Sign In screen, ilagay ang buong pangalan, active mobile number, at password (minimum 6 characters). Pagkatapos, pwede mo nang i-claim ang iyong Welcome Voucher at mag-Daily Check-In (6:00 AM–11:59 PM PH time)!`,
      };
    }
    return {
      text: `God bless you! This is Samantha. 🙏 To create an account, tap "Register as a Member" on the Sign In screen and enter your full name, active Philippine mobile number, and a password (at least 6 characters). You'll also unlock your one-time Welcome Voucher and Daily Check-In!`,
    };
  }

  if (isPilikartQuery(q)) {
    return buildPilikartReply(lang);
  }

  if (isWelcomeVoucherQuery(q)) {
    return buildWelcomeVoucherReply(lang);
  }

  if (isGiftCodeQuery(q)) {
    return buildGiftCodeReply(lang);
  }

  if (isInviteQuery(q)) {
    return buildInviteReply(lang);
  }

  if (isPromoQuery(q)) {
    return buildPromoReply(lang);
  }

  if (q.includes('video') || q.includes('watch') || q.includes('30s') || q.includes('30 sec') || q.includes('react')) {
    if (lang === 'bis') {
      return {
        text: `Maayong adlaw ug God bless! 🙏 Sa Video tab, pwede ka motan-aw og reels sulod sa 30 seconds aron makadaog og Points reward ug mo-react gamit ang 6 reactions. Naa pud tay Photo & Video Tasks nga mohatag og Tickets (para sa Promo) human ma-review ug ipadala sa atoang Admin!`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Magandang araw at God bless! 🙏 Sa Video tab, pwede kang manood ng reels nang 30 seconds para makakuha ng Points reward at mag-react gamit ang 6 reactions. May Photo & Video Tasks din na nagbibigay ng Tickets (para sa Promo) pagkatapos ma-review at ipadala ng Admin!`,
      };
    }
    return {
      text: `God bless you! 🙏 On the Video tab, watching reels for 30 seconds earns a Points reward, and you can engage with 6 reactions. We also have Photo & Video Tasks where you can earn Tickets (for Promo items) once reviewed and sent by our Admin!`,
    };
  }

  if (q.includes('check') || q.includes('daily') || q.includes('2-10') || q.includes('2–10')) {
    if (lang === 'bis') {
      return {
        text: `Maayong adlaw ug God bless! 🙏 Human ka maka-Sign In, pwede ka mo-claim sa Daily Check-In (2–10 random pts) kausa matag adlaw sulod sa 6:00 AM–11:59 PM PH time. Kung 12:00 AM–5:59 AM pa, naa siyay live countdown paingon sa 6:00 AM PH time!`,
      };
    }
    return {
      text: `God bless you! 🙏 Once signed in, you can claim Daily Check-In (2–10 random pts) once per day from 6:00 AM–11:59 PM PH time. Between 12:00 AM–5:59 AM PH time, a live countdown shows when it opens at 6:00 AM!`,
    };
  }

  if (
    q.includes('redeem') ||
    q.includes('reward') ||
    q.includes('freebie') ||
    q.includes('ship') ||
    q.includes('deliver') ||
    q.includes('j&t') ||
    q.includes('jnt')
  ) {
    return buildRewardsOverviewReply(lang);
  }

  if (isReviewsQuery(q)) {
    return buildReviewsReply(lang);
  }

  if (isDeliveryAlertQuery(q)) {
    return buildDeliveryAlertsReply(lang);
  }

  if (isNavigationQuery(q)) {
    return buildNavigationReply(lang);
  }

  if (isCasualChatOrGreeting(q)) {
    return buildCasualReply(query, lang);
  }

  return {
    showMessengerCta: true,
    text:
      lang === 'bis'
        ? `Maayong adlaw ug God bless! Ako si Samantha. 🙏\n\nMakatabang ko sa password recovery, registration, Daily Check-In (6:00 AM–11:59 PM PH time), Welcome Voucher, Promo (${PROMO_PRICE_LABEL} + 1 Ticket, Free Delivery · Lazada Piligayon), Pilikart Store (6:00 PM same-day cutoff · My Cart, Reorder, GCash 09618768471 - JM & COD), Rewards (100 pts · Pinduoduo Store), Reviews tab (1–5 stars + hangtod 3 photos o 1 video), delivery alarm pop-ups, step-by-step ← Back navigation, Video tab (30s watch reward + 6 reactions), Gift Codes, Invite a Friend, ug founder info. Para sa account check o diretso nga tabang gikan sa Admin, i-tap lang ang "Message Admin on Messenger" sa ubos (ayaw i-post ang imong password sa public chat).`
        : lang === 'tl'
          ? `Magandang araw at God bless! Ako si Samantha. 🙏\n\nMakakatulong ako sa password recovery, registration, Daily Check-In (6:00 AM–11:59 PM PH time), Welcome Voucher, Promo (${PROMO_PRICE_LABEL} + 1 Ticket, Free Delivery · Lazada Piligayon), Pilikart Store (6:00 PM same-day cutoff · My Cart, Reorder, GCash 09618768471 - JM & COD), Rewards (100 pts · Pinduoduo Store), Reviews tab (1–5 stars + hanggang 3 photos o 1 video), delivery alarm pop-ups, step-by-step ← Back navigation, Video tab (30s watch reward + 6 reactions), Gift Codes, Invite a Friend, at founder info. Para sa direktang tulong mula sa Admin, i-tap ang "Message Admin on Messenger" sa ibaba (huwag i-post ang password sa public chat).`
          : `God bless you! This is Samantha. 🙏 I can help with password recovery, registration, Daily Check-In (6:00 AM–11:59 PM PH time), Welcome Voucher, Promo (${PROMO_PRICE_LABEL} + 1 Ticket, Free Delivery · Lazada Piligayon), Pilikart Store (6:00 PM same-day cutoff · My Cart, Reorder, GCash 09618768471 - JM & COD), Rewards (100 pts · Pinduoduo Store), Reviews tab (1–5 stars + up to 3 photos or 1 video), delivery alarm pop-ups, step-by-step ← Back navigation, Video tab (30s watch reward + 6 reactions), Gift Codes, Invite a Friend, and founder info. For account checks or direct help from our Admin, tap "Message Admin on Messenger" below (never post your password publicly).`,
  };
}

function buildVerifiedReply(
  query: string,
  ctx: CustomerServiceContext,
): { text: string; showMessengerCta?: boolean } {
  const q = query.toLowerCase();
  const lang = detectLanguage(query);
  const displayName =
    [ctx.profile.first_name, ctx.profile.last_name].filter(Boolean).join(' ').trim() || 'Friend';
  const livePoints = getLivePoints(ctx.profile);
  const liveTickets = getLiveTickets(ctx.profile);
  const ticketLabel = liveTickets === 1 ? 'Ticket' : 'Tickets';
  const sortedRanks = [...ctx.ranks].sort((a, b) => a.min_points - b.min_points);
  const nextRank = sortedRanks.find((r) => r.min_points > ctx.profile.lifetime_points) ?? null;

  // Leadership / Owners / Founders
  if (isLeadershipQuery(q)) {
    return buildLeadershipReply(lang, displayName);
  }

  // Pilikart Store Local Delivery (Piligayon, Balubal, Kibaga; 6:00 PM cutoff; GCash & COD)
  if (isPilikartQuery(q)) {
    return buildPilikartReply(lang, displayName);
  }

  // Verified Order Reviews Tab
  if (isReviewsQuery(q)) {
    return buildReviewsReply(lang, displayName);
  }

  // Delivery Status Alert Pop-ups & Repeating Alarm Chime
  if (isDeliveryAlertQuery(q)) {
    return buildDeliveryAlertsReply(lang, displayName);
  }

  // Step-by-step Back Navigation
  if (isNavigationQuery(q)) {
    return buildNavigationReply(lang, displayName);
  }

  // Welcome Voucher
  if (isWelcomeVoucherQuery(q)) {
    return buildWelcomeVoucherReply(lang, displayName, ctx);
  }

  // Gift Codes (checked before Promo so "promo code" maps here)
  if (isGiftCodeQuery(q)) {
    return buildGiftCodeReply(lang, displayName);
  }

  // Invite a Friend (referral link & bonus Points)
  if (isInviteQuery(q)) {
    return buildInviteReply(lang, displayName);
  }

  // Promo (₱45 + 1 Ticket, Free Delivery, Seller-assigned J&T / Flash Express)
  if (
    isPromoQuery(q) &&
    !q.includes('order') &&
    !q.includes('my points') &&
    !q.includes('balance') &&
    !q.includes('wallet') &&
    !q.includes('balanse')
  ) {
    return buildPromoReply(lang, displayName, ctx);
  }

  // Daily Check-In (6:00 AM–11:59 PM PH time + 12:00 AM–5:59 AM countdown)
  if (
    q.includes('check') ||
    q.includes('daily') ||
    q.includes('2-10') ||
    q.includes('2–10') ||
    q.includes('6:00') ||
    q.includes('6am') ||
    q.includes('countdown') ||
    (q.includes('reset') && !q.includes('password') && !q.includes('login') && !q.includes('account'))
  ) {
    const state = ctx.checkInState ?? (ctx.checkInLocked ? 'checked_in' : 'open');

    if (state === 'overnight') {
      if (lang === 'bis') {
        return {
          text: `Maayong kadlawon, ${displayName} ug God bless! 🙏\n\nSirado pa ang Daily Check-In gikan 12:00 AM–5:59 AM PH time. Mo-open kini sa 6:00 AM PH time!\nLive countdown: ${ctx.checkInCountdown} na lang.`,
        };
      }
      if (lang === 'tl') {
        return {
          text: `Magandang madaling araw, ${displayName} at God bless! 🙏\n\nSarado pa ang Daily Check-In mula 12:00 AM–5:59 AM PH time. Magbubukas ito ng 6:00 AM PH time!\nLive countdown: ${ctx.checkInCountdown} na lang.`,
        };
      }
      return {
        text: `Hi ${displayName}, God bless you! 🙏 Daily Check-In is closed overnight (12:00 AM–5:59 AM PH time) and opens automatically at 6:00 AM PH time.\nLive countdown: ${ctx.checkInCountdown} remaining.`,
      };
    }

    if (state === 'checked_in') {
      const rewardNote = ctx.lastCheckInPoints !== null ? ` (+${ctx.lastCheckInPoints} pts)` : '';
      if (lang === 'bis') {
        return {
          text: `Maayong adlaw, ${displayName} ug God bless! 🙏\n\nChecked In Today na ka${rewardNote}! Kausa matag adlaw ra ang Daily Check-In (6:00 AM–11:59 PM PH time). Mo-open na pud kini ugma sa 6:00 AM PH time!`,
        };
      }
      if (lang === 'tl') {
        return {
          text: `Magandang araw, ${displayName} at God bless! 🙏\n\nChecked In Today ka na${rewardNote}! Isang beses lang bawat araw ang Daily Check-In (6:00 AM–11:59 PM PH time). Magbubukas muli ito bukas ng 6:00 AM PH time!`,
        };
      }
      return {
        text: `Hi ${displayName}, God bless you! 🙏 You've already Checked In Today${rewardNote}! Daily Check-In is open once per day from 6:00 AM–11:59 PM PH time and unlocks again tomorrow at 6:00 AM PH time.`,
      };
    }

    if (lang === 'bis') {
      return {
        text: `Maayong adlaw, ${displayName} ug God bless! 🙏\n\nBukas na ang imong Daily Check-In karon (6:00 AM–11:59 PM PH time)! I-tap lang ang "Daily Check-In (2–10 random pts)" sa Home tab aron makakuha og surprise bonus points!`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Magandang araw, ${displayName} at God bless! 🙏\n\nBukas na ang iyong Daily Check-In ngayon (6:00 AM–11:59 PM PH time)! I-tap lang ang "Daily Check-In (2–10 random pts)" sa Home tab para makakuha ng surprise bonus points!`,
      };
    }
    return {
      text: `Hi ${displayName}, God bless you! 🙏 Your Daily Check-In is OPEN right now (6:00 AM–11:59 PM PH time)! Tap "Daily Check-In (2–10 random pts)" on your Home tab to claim your surprise bonus!`,
    };
  }

  // Orders, Tracking, J&T / Flash Express & Delivery ETA
  if (
    q.includes('order') ||
    q.includes('track') ||
    q.includes('ship') ||
    q.includes('deliver') ||
    q.includes('courier') ||
    q.includes('j&t') ||
    q.includes('jnt') ||
    q.includes('flash') ||
    q.includes('cancel') ||
    q.includes('refund') ||
    q.includes('abot') ||
    q.includes('moabot') ||
    q.includes('muabot') ||
    q.includes('kanus-a') ||
    q.includes('kanusa') ||
    q.includes('darating') ||
    q.includes('dumating') ||
    q.includes('kailan') ||
    q.includes('arrive') ||
    q.includes('eta') ||
    q.includes('dugay') ||
    q.includes('tagal') ||
    q.includes('parcel') ||
    q.includes('waybill') ||
    q.includes('padala') ||
    q.includes('days') ||
    q.includes('adlaw') ||
    q.includes('araw') ||
    q.includes('seller') ||
    q.includes('badge') ||
    q.includes('lazada piligayon') ||
    q.includes('pinduoduo store')
  ) {
    const etaGuide = `• Unified Orders tab seller badges: Pinduoduo Store, Lazada Piligayon, and Pilikart Store\n• Promo (${PROMO_PRICE_LABEL} + 1 Ticket, Free Delivery): ${PROMO_ORIGIN}, ${PROMO_ESTIMATED_DELIVERY} via J&T Express / Flash Express (assigned by Seller)\n• Rewards (100 pts): ${REWARD_ORIGIN}, ${REWARD_ESTIMATED_DELIVERY}\n• Pilikart Store (no Points/Tickets needed): Pilikart Express Free Delivery · Today - Tomorrow exclusively for Piligayon, Balubal, and Kibaga (GCash & COD · Reorder button on Delivered/Cancelled orders)`;

    if (ctx.orders.length === 0) {
      if (lang === 'bis') {
        return {
          text: `Maayong adlaw, ${displayName} ug God bless! Wala pa kay order nga narekord karon.\n\nDelivery guide:\n${etaGuide}\n\nKung maka-redeem na ka, makita nimo ang live tracking ug Admin-verified waybill sulod sa My Orders! 🙏`,
        };
      }
      if (lang === 'tl') {
        return {
          text: `Magandang araw, ${displayName} at God bless! Wala ka pang order na naitala ngayon.\n\nDelivery guide:\n${etaGuide}\n\nKapag nag-redeem ka na, makikita mo ang live tracking at order verification sa My Orders! 🙏`,
        };
      }
      return {
        text: `God bless you, ${displayName}! You have 0 orders recorded right now.\n\nDelivery guide:\n${etaGuide}\n\nOnce you place an order, you can follow live tracking inside My Orders (and reach our Admin on Messenger for verification anytime).`,
      };
    }

    const latest = ctx.orders[0];
    const latestStep =
      Array.isArray(latest.tracking_timeline) && latest.tracking_timeline.length > 0
        ? latest.tracking_timeline[0].status
        : latest.status;
    const trackingInfo = latest.tracking_number
      ? `${latest.courier || 'J&T Express'} · ${latest.tracking_number}`
      : lang === 'bis'
        ? 'Naghuwat pa sa Admin/order verification waybill update.'
        : lang === 'tl'
          ? 'Naghihintay pa ng order verification waybill update mula sa Admin.'
          : 'Waiting for Admin order verification and waybill update.';

    if (lang === 'bis') {
      return {
        showMessengerCta: !latest.tracking_number,
        text: `Panalanginan ka sa Ginoo, ${displayName}! Naa kay ${ctx.orders.length} ka order.\n\nPinakabag-ong order: ${latest.order_number}\nStatus: ${latest.status} (${latestStep})\nTracking: ${trackingInfo}\n\n${etaGuide}\n\nI-tap lang ang order card sa "My Orders" para sa full live Parcel Tracking timeline! Pwede pud nimo i-message ang Admin sa ubos para sa order verification. 🙏`,
      };
    }
    if (lang === 'tl') {
      return {
        showMessengerCta: !latest.tracking_number,
        text: `God bless you, ${displayName}! Mayroon kang ${ctx.orders.length} order.\n\nPinakabagong order: ${latest.order_number}\nStatus: ${latest.status} (${latestStep})\nTracking: ${trackingInfo}\n\n${etaGuide}\n\nI-tap ang order card sa "My Orders" para sa live tracking, o i-message ang Admin sa ibaba para sa verification! 🙏`,
      };
    }
    return {
      showMessengerCta: !latest.tracking_number,
      text: `God bless you, ${displayName}! You have ${ctx.orders.length} order${ctx.orders.length === 1 ? '' : 's'}.\n\nLatest order: ${latest.order_number}\nStatus: ${latest.status} (${latestStep})\nTracking: ${trackingInfo}\n\n${etaGuide}\n\nTap your order inside "My Orders" anytime to follow live tracking, or message our Admin below for order verification.`,
    };
  }

  // Points, Tickets & Top 5 Leaderboard
  if (
    q.includes('point') ||
    q.includes('ticket') ||
    q.includes('wallet') ||
    q.includes('puntos') ||
    q.includes('balance') ||
    q.includes('balanse') ||
    q.includes('available') ||
    q.includes('history') ||
    q.includes('ledger') ||
    q.includes('earned') ||
    q.includes('top 5') ||
    q.includes('top5') ||
    q.includes('leaderboard') ||
    q.includes('standing') ||
    q.includes('rank') ||
    q.includes('tier') ||
    q.includes('bronze') ||
    q.includes('silver') ||
    q.includes('gold') ||
    q.includes('platinum') ||
    q.includes('emerald') ||
    q.includes('diamond') ||
    q.includes('mythic') ||
    q.includes('score') ||
    q.includes('puesto') ||
    q.includes('puwesto') ||
    q.includes('pwesto')
  ) {
    const progressText = nextRank
      ? lang === 'bis'
        ? `Kinahanglan na lang og ${(nextRank.min_points - ctx.profile.lifetime_points).toLocaleString()} lifetime pts aron makaabot sa ${nextRank.name}.`
        : lang === 'tl'
          ? `Kailangan mo na lang ng ${(nextRank.min_points - ctx.profile.lifetime_points).toLocaleString()} lifetime pts para maabot ang ${nextRank.name}.`
          : `${(nextRank.min_points - ctx.profile.lifetime_points).toLocaleString()} more lifetime pts to reach ${nextRank.name}.`
      : lang === 'bis'
        ? 'Naa na ka sa pinakataas nga rank tier!'
        : lang === 'tl'
          ? 'Nasa pinakamataas na rank tier ka na!'
          : 'You are at the highest membership tier!';

    const lbPosLine = ctx.myRank
      ? `\n• Leaderboard rank: #${ctx.myRank.rank_position} of ${ctx.myRank.total_ranked_members}`
      : '';
    const top5Block = formatTop5List(ctx.leaderboard ?? []);

    if (lang === 'bis') {
      return {
        text: `Maayong adlaw, ${displayName} ug God bless! Nia ang imong live wallet summary:\n• Available Points: ${livePoints.toLocaleString()} pts (para sa Rewards · 100 pts)\n• Tickets Balance: ${liveTickets.toLocaleString()} ${ticketLabel} (1 Ticket maka-unlock sa tanang ${PROMO_PRICE_LABEL} Promo items; makuha sa Photo & Video Tasks gikan sa Admin)\n• Lifetime earned: ${Number(ctx.profile.lifetime_points ?? 0).toLocaleString()} pts (${ctx.currentRank?.name ?? 'Bronze'} tier)\n• Total redeemed: ${Number(ctx.profile.redeemed_points ?? 0).toLocaleString()} pts${lbPosLine}\n\nTip: Makita nimo ang imong Ticket History tupad sa Points History sa Profile tab.\n${progressText}${top5Block} 🙏`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Magandang araw, ${displayName} at God bless! Narito ang iyong live wallet summary:\n• Available Points: ${livePoints.toLocaleString()} pts (para sa Rewards · 100 pts)\n• Tickets Balance: ${liveTickets.toLocaleString()} ${ticketLabel} (1 Ticket ang nag-u-unlock ng lahat ng ${PROMO_PRICE_LABEL} Promo items; nakukuha sa Photo & Video Tasks mula sa Admin)\n• Lifetime earned: ${Number(ctx.profile.lifetime_points ?? 0).toLocaleString()} pts (${ctx.currentRank?.name ?? 'Bronze'} tier)\n• Total redeemed: ${Number(ctx.profile.redeemed_points ?? 0).toLocaleString()} pts${lbPosLine}\n\nTip: Makikita mo ang iyong Ticket History katabi ng Points History sa Profile tab.\n${progressText}${top5Block} 🙏`,
      };
    }
    return {
      text: `God bless you, ${displayName}! Here's your live wallet summary:\n• Available Points: ${livePoints.toLocaleString()} pts (for Rewards · 100 pts)\n• Tickets Balance: ${liveTickets.toLocaleString()} ${ticketLabel} (1 Ticket unlocks all ${PROMO_PRICE_LABEL} Promo items; earned from Photo & Video Tasks reviewed & sent by Admin)\n• Lifetime earned: ${Number(ctx.profile.lifetime_points ?? 0).toLocaleString()} pts (${ctx.currentRank?.name ?? 'Bronze'} tier)\n• Redeemed total: ${Number(ctx.profile.redeemed_points ?? 0).toLocaleString()} pts${lbPosLine}\n\nTip: View your Ticket History right beside Points History on your Profile tab.\n${progressText}${top5Block}`,
    };
  }

  // Rewards & Catalog Overview
  if (
    q.includes('redeem') ||
    q.includes('reward') ||
    q.includes('shop') ||
    q.includes('freebie') ||
    q.includes('address') ||
    q.includes('palit') ||
    q.includes('bili') ||
    q.includes('how to')
  ) {
    return buildRewardsOverviewReply(lang, displayName, ctx);
  }

  // Photo & Video Activities + Video Tab 30s Watch Reward & 6 Reactions
  if (
    q.includes('activity') ||
    q.includes('activities') ||
    q.includes('task') ||
    q.includes('photo') ||
    q.includes('video') ||
    q.includes('watch') ||
    q.includes('30s') ||
    q.includes('30 sec') ||
    q.includes('react') ||
    q.includes('upload') ||
    q.includes('gallery')
  ) {
    if (lang === 'bis') {
      return {
        text: `Panalanginan ka sa Ginoo, ${displayName}! Naa tay ${ctx.activeActivitiesCount} ka active Photo & Video Task karon. Pagpili lang og litrato o video gikan sa imong gallery (max 1 MB photo; max 15 MB video). Ang Tickets (para sa ${PROMO_PRICE_LABEL} Promo items) madawat human ma-review ug ipadala sa atoang Admin!\n\nSa Video tab, pwede ka motan-aw og reels sulod sa 30 seconds aron makadaog og Points reward ug mo-react gamit ang 6 reactions. 🙏`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `God bless you, ${displayName}! Mayroon tayong ${ctx.activeActivitiesCount} active Photo & Video Task ngayon. Pumili lang ng larawan o video mula sa gallery (max 1 MB photo; max 15 MB video). Ang Tickets (para sa ${PROMO_PRICE_LABEL} Promo items) ay ibinibigay pagkatapos ma-review at ipadala ng ating Admin!\n\nSa Video tab, pwede kang manood ng reels nang 30 seconds para makakuha ng Points reward at mag-react gamit ang 6 reactions. 🙏`,
      };
    }
    return {
      text: `God bless you, ${displayName}! There ${ctx.activeActivitiesCount === 1 ? 'is' : 'are'} currently ${ctx.activeActivitiesCount} active Photo & Video Task${
        ctx.activeActivitiesCount === 1 ? '' : 's'
      }. Pick a photo or video from your gallery (1 MB max photo; 15 MB max video). Tickets (used to unlock ${PROMO_PRICE_LABEL} Promo items) are earned after Admin review and sent by the Admin!\n\nOn the Video tab, watch reels for 30 seconds to earn Points rewards and engage with 6 reactions.`,
    };
  }

  // Login / Password / Account Recovery
  if (isPasswordRecoveryQuery(q) || q.includes('account')) {
    return buildPasswordRecoveryReply(lang, displayName);
  }

  // Notifications
  if (q.includes('notif') || q.includes('bell') || q.includes('alert') || q.includes('message')) {
    if (lang === 'bis') {
      return {
        text: `Naa kay ${ctx.unreadNotifications} ka unread notification karon, ${displayName}. I-tap lang ang bell icon sa taas nga tuo aron makita ang mga updates gikan sa atoang Admin. God bless you! 🙏`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Mayroon kang ${ctx.unreadNotifications} unread notification ngayon, ${displayName}. I-tap ang bell icon sa itaas na kanan para makita ang mga updates mula sa Admin. God bless you! 🙏`,
      };
    }
    return {
      text: `You currently have ${ctx.unreadNotifications} unread notification${
        ctx.unreadNotifications === 1 ? '' : 's'
      }, ${displayName}. Tap the bell icon in the top-right header to view Admin updates and announcements. God bless you!`,
    };
  }

  // Natural Greetings / Casual Chat
  if (isCasualChatOrGreeting(q)) {
    return buildCasualReply(query, lang, displayName, ctx);
  }

  // Warm helpful fallback with Admin Messenger CTA
  if (lang === 'bis') {
    return {
      showMessengerCta: true,
      text: `Salamat kaayo sa imong mensahe, ${displayName}! God bless! Ako si Samantha. 🙏\n\nMakatabang ko sa:\n• Live wallets (${livePoints.toLocaleString()} pts · ${liveTickets.toLocaleString()} ${ticketLabel}, Ticket History tupad sa Points History) & Top 5 Leaderboard\n• Promo (${PROMO_PRICE_LABEL} + 1 Ticket, Free Delivery · ${PROMO_ORIGIN} · ${PROMO_ESTIMATED_DELIVERY})\n• Pilikart Store (Piligayon, Balubal, Kibaga · 6:00 PM same-day cutoff · My Cart, Reorder, GCash 09618768471 - JM & COD)\n• Rewards (100 pts · ${REWARD_ORIGIN} · ${REWARD_ESTIMATED_DELIVERY})\n• Reviews tab (1–5 stars + hangtod 3 photos o 1 video), live delivery alarm pop-ups (Out for Delivery / Delivered), ug step-by-step ← Back navigation\n• Video tab (30s watch reward + 6 reactions), Daily Check-In (6:00 AM–11:59 PM PH time), Welcome Voucher, Gift Codes, Invite a Friend, & Forgot Password\n\nPara sa account check, password reset, o order verification, i-tap lang ang "Message Admin on Messenger" sa ubos!`,
    };
  }
  if (lang === 'tl') {
    return {
      showMessengerCta: true,
      text: `Maraming salamat sa iyong mensahe, ${displayName}! God bless! Ako si Samantha. 🙏\n\nMakakatulong ako sa:\n• Live wallets (${livePoints.toLocaleString()} pts · ${liveTickets.toLocaleString()} ${ticketLabel}, Ticket History katabi ng Points History) at Top 5 Leaderboard\n• Promo (${PROMO_PRICE_LABEL} + 1 Ticket, Free Delivery · ${PROMO_ORIGIN} · ${PROMO_ESTIMATED_DELIVERY})\n• Pilikart Store (Piligayon, Balubal, Kibaga · 6:00 PM same-day cutoff · My Cart, Reorder, GCash 09618768471 - JM & COD)\n• Rewards (100 pts · ${REWARD_ORIGIN} · ${REWARD_ESTIMATED_DELIVERY})\n• Reviews tab (1–5 stars + hanggang 3 photos o 1 video), live delivery alarm pop-ups (Out for Delivery / Delivered), at step-by-step ← Back navigation\n• Video tab (30s watch reward + 6 reactions), Daily Check-In (6:00 AM–11:59 PM PH time), Welcome Voucher, Gift Codes, Invite a Friend, at Forgot Password\n\nPara sa account check, password reset, o order verification, i-tap ang "Message Admin on Messenger" sa ibaba!`,
    };
  }
  return {
    showMessengerCta: true,
    text: `Thank you for reaching out, ${displayName}! God bless! This is Samantha. 🙏\n\nI can help with:\n• Live wallets (${livePoints.toLocaleString()} pts · ${liveTickets.toLocaleString()} ${ticketLabel}, Ticket History beside Points History) & Top 5 Leaderboard\n• Promo (${PROMO_PRICE_LABEL} + 1 Ticket, Free Delivery · ${PROMO_ORIGIN} · ${PROMO_ESTIMATED_DELIVERY})\n• Pilikart Store (Piligayon, Balubal, Kibaga · 6:00 PM same-day cutoff · My Cart, Reorder, GCash 09618768471 - JM & COD)\n• Rewards (100 pts · ${REWARD_ORIGIN} · ${REWARD_ESTIMATED_DELIVERY})\n• Reviews tab (1–5 stars + up to 3 photos or 1 video), live delivery alarm pop-ups (Out for Delivery / Delivered), & step-by-step ← Back navigation\n• Video tab (30s watch reward + 6 reactions), Daily Check-In (6:00 AM–11:59 PM PH time), Welcome Voucher, Gift Codes, Invite a Friend, & Forgot Password\n\nFor account checks, password resets, or order verification, tap "Message Admin on Messenger" below!`,
  };
}

interface CustomerServiceWidgetProps {
  context?: CustomerServiceContext | null;
  triggerRequest?: CustomerServiceTrigger | null;
  variant?: 'member' | 'auth';
  onOpenChange?: (open: boolean) => void;
  onLiveProfileSynced?: (profile: UserProfile) => void;
  onLiveRankSynced?: (rank: MyLeaderboardRank | null) => void;
}

export function CustomerServiceWidget({
  context = null,
  triggerRequest = null,
  variant = 'member',
  onOpenChange,
  onLiveProfileSynced,
  onLiveRankSynced,
}: CustomerServiceWidgetProps) {
  const isGuest = !context;
  const quickTopics = isGuest ? GUEST_QUICK_TOPICS : QUICK_TOPICS;
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');

  useBackNavigation(open, () => setOpen(false));

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  useEffect(() => {
    return () => {
      onOpenChange?.(false);
    };
  }, [onOpenChange]);

  const [typing, setTyping] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      sender: 'bot',
      text: isGuest
        ? `Maayong adlaw ug God bless! Ako si Samantha, imong Customer Service agent sa PINDUODUO PH. Unsa akong ikatabang nimo karon? Pwede ka mangutana bahin sa Promo (${PROMO_PRICE_LABEL} + 1 Ticket, Free Delivery), Pilikart Store (Piligayon, Balubal, Kibaga), Rewards (100 pts), Daily Check-In, o Forgot Password!`
        : 'Maayong adlaw ug God bless! Ako si Samantha, imong Customer Service agent sa PINDUODUO PH. Unsa akong ikatabang nimo karon?',
      timestamp: nowTimeLabel(),
    },
  ]);

  const replyTimerRef = useRef<number | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const contextRef = useRef<CustomerServiceContext | null>(context);
  const typingRef = useRef(false);
  const lastTriggerIdRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const onLiveProfileSyncedRef = useRef(onLiveProfileSynced);
  const onLiveRankSyncedRef = useRef(onLiveRankSynced);

  useEffect(() => {
    contextRef.current = context;
  }, [context]);

  useEffect(() => {
    onLiveProfileSyncedRef.current = onLiveProfileSynced;
  }, [onLiveProfileSynced]);

  useEffect(() => {
    onLiveRankSyncedRef.current = onLiveRankSynced;
  }, [onLiveRankSynced]);

  useEffect(() => {
    typingRef.current = typing;
  }, [typing]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (replyTimerRef.current !== null) {
        window.clearTimeout(replyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, typing]);

  const sendQuestion = (rawText: string) => {
    const text = rawText.trim();
    if (!text || typingRef.current) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'member',
      text,
      timestamp: nowTimeLabel(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setTyping(true);
    typingRef.current = true;

    // Realistic human typing indicator: randomized 10–15 seconds (10000–15000 ms)
    const delayMs = TYPING_MIN_MS + Math.floor(Math.random() * (TYPING_MAX_EXTRA_MS + 1));
    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
    }

    replyTimerRef.current = window.setTimeout(() => {
      void (async () => {
        let reply: { text: string; showMessengerCta?: boolean };
        const baseCtx = contextRef.current;

        try {
          if (baseCtx) {
            let liveCtx: CustomerServiceContext = baseCtx;
            try {
              const [profileRes, rankRes, lbRes] = await Promise.all([
                fetchVerifiedProfile(baseCtx.profile.id),
                fetchMyLeaderboardRank(),
                fetchLeaderboardTop5(),
              ]);

              if (!mountedRef.current) return;

              const latestBase = contextRef.current ?? baseCtx;
              const liveProfile =
                profileRes.status === 'success' && profileRes.data
                  ? profileRes.data
                  : latestBase.profile;
              const liveRank = rankRes.status === 'success' ? rankRes.data : latestBase.myRank;
              const liveLeaderboard =
                lbRes.status === 'success' ? lbRes.data ?? latestBase.leaderboard : latestBase.leaderboard;
              const liveCurrentRank =
                [...latestBase.ranks]
                  .sort((a, b) => b.min_points - a.min_points)
                  .find((r) => liveProfile.lifetime_points >= r.min_points) ??
                latestBase.currentRank;

              if (profileRes.status === 'success' && profileRes.data) {
                onLiveProfileSyncedRef.current?.(profileRes.data);
              }
              if (rankRes.status === 'success') {
                onLiveRankSyncedRef.current?.(rankRes.data);
              }

              liveCtx = {
                ...latestBase,
                profile: liveProfile,
                myRank: liveRank,
                leaderboard: liveLeaderboard,
                currentRank: liveCurrentRank,
              };
            } catch {
              if (!mountedRef.current) return;
              liveCtx = contextRef.current ?? baseCtx;
            }
            reply = buildVerifiedReply(text, liveCtx);
          } else {
            reply = buildGuestReply(text);
          }
        } catch {
          reply = {
            showMessengerCta: true,
            text: 'Pasensya na ug God bless! Naa lay gamay nga problema pag-prepare sa reply. Palihog sulayi pag-usab o i-tap ang "Message Admin on Messenger" sa ubos para makatabang ang atoang Admin diretso. 🙏',
          };
        }

        if (!mountedRef.current) return;

        setMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            sender: 'bot',
            text: reply.text,
            showMessengerCta: reply.showMessengerCta,
            timestamp: nowTimeLabel(),
          },
        ]);
        setTyping(false);
        typingRef.current = false;
        playNotificationSound();
        replyTimerRef.current = null;
      })();
    }, delayMs);
  };

  useEffect(() => {
    if (!triggerRequest || triggerRequest.id === lastTriggerIdRef.current) return;
    lastTriggerIdRef.current = triggerRequest.id;
    setOpen(true);
    if (triggerRequest.message.trim()) {
      sendQuestion(triggerRequest.message);
    }
  }, [triggerRequest]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendQuestion(input);
  };

  const fabBottomClass = variant === 'auth' ? 'bottom-5' : 'bottom-[78px]';

  return (
    <>
      {/* Floating Crimson-and-Gold Customer Service Button pinned inside 430px frame — hidden when open */}
      {!open ? (
        <div
          className={`pointer-events-none fixed ${fabBottomClass} left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2 px-4 flex justify-end`}
        >
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open Customer Service chat with Samantha"
            aria-expanded={open}
            className="pointer-events-auto press-tactile inline-flex h-13 w-13 items-center justify-center rounded-full border-2 border-[#E6C782] bg-gradient-to-br from-[#C71A34] via-[#990F23] to-[#6B0816] text-white shadow-[0_12px_28px_-8px_rgba(122,9,24,0.65)] hover:brightness-105 cursor-pointer"
          >
            <Headset className="h-5 w-5 text-[#FFE59B]" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Full-Screen Customer Service View constrained inside 430px mobile frame */}
      {open ? (
        <section
          role="dialog"
          aria-modal="true"
          aria-label="Samantha — Customer Service Support"
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
        >
          {/* Sticky Crimson Header with Samantha's Avatar on the LEFT */}
          <div
            className="sticky top-0 z-10 flex items-center gap-2.5 px-3.5 py-3 text-white border-b border-[#D4AF37]/40 shrink-0"
            style={{
              background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 65%, #6E0816 100%)',
            }}
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <SamanthaAvatar sizeClass="h-10 w-10" ringClass="ring-2 ring-[#FFE59B]" />
            <div className="min-w-0 flex-1">
              <p className="font-display text-[15px] font-bold leading-tight text-white truncate">
                {AGENT_NAME}
              </p>
              <p className="text-[11px] text-[#FFF5E4]/85 truncate">
                {AGENT_SUBTITLE}
              </p>
            </div>
          </div>

          {/* Scrollable Messages Area */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-3.5 py-3.5 space-y-3 bg-[#FFF9F2]">
            {messages.map((msg) =>
              msg.sender === 'member' ? (
                <div key={msg.id} className="flex flex-col items-end">
                  <div className="max-w-[84%] whitespace-pre-line rounded-2xl rounded-br-md bg-[#B8142C] px-3.5 py-2.5 text-[13px] leading-relaxed text-white">
                    <p>{msg.text}</p>
                  </div>
                  {msg.timestamp ? (
                    <span className="mt-1 px-1 text-[10px] text-[#827874]">{msg.timestamp}</span>
                  ) : null}
                </div>
              ) : (
                <div key={msg.id} className="flex items-start gap-2">
                  <SamanthaAvatar
                    sizeClass="h-8 w-8 mt-4"
                    ringClass="ring-1 ring-[#D4AF37]"
                  />
                  <div className="flex min-w-0 flex-1 flex-col items-start">
                    <span className="mb-1 px-1 text-[10px] font-semibold text-[#7A0918]">
                      {AGENT_NAME}
                    </span>
                    <div className="max-w-[92%] whitespace-pre-line rounded-2xl rounded-bl-md border border-[#E9D3A1] bg-white px-3.5 py-2.5 text-[13px] leading-relaxed text-[#1A1615] shadow-xs">
                      <p>{msg.text}</p>
                      {msg.showMessengerCta ? (
                        <a
                          href={MESSENGER_GROUP_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="press-tactile mt-2.5 flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#D4AF37] bg-[#FFF9EE] px-2.5 text-[11px] font-semibold text-[#7A0918] hover:bg-[#FDF2E0] transition-colors"
                        >
                          <ExternalLink className="h-3.5 w-3.5 text-[#A97E2F]" aria-hidden="true" />
                          <span>Message Admin on Messenger</span>
                        </a>
                      ) : null}
                    </div>
                    {msg.timestamp ? (
                      <span className="mt-1 px-1 text-[10px] text-[#827874]">{msg.timestamp}</span>
                    ) : null}
                  </div>
                </div>
              ),
            )}

            {typing ? (
              <div className="flex items-start gap-2" aria-live="polite">
                <SamanthaAvatar
                  sizeClass="h-8 w-8"
                  ringClass="ring-1 ring-[#D4AF37]"
                />
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-[#E9D3A1] bg-white px-3.5 py-2.5 text-[12px] text-[#5E5552] shadow-xs">
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#B8142C] animate-bounce"
                      style={{ animationDelay: '0ms' }}
                    />
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#D4AF37] animate-bounce"
                      style={{ animationDelay: '150ms' }}
                    />
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#B8142C] animate-bounce"
                      style={{ animationDelay: '300ms' }}
                    />
                  </span>
                  <span>{AGENT_NAME} is typing…</span>
                </div>
              </div>
            ) : null}

            {/* Quick topic chips */}
            {!typing ? (
              <div className="flex flex-wrap gap-1.5 pt-1 pl-10">
                {quickTopics.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => sendQuestion(topic)}
                    className="press-tactile rounded-full border border-[#E9D3A1] bg-[#FFFDF9] px-2.5 py-1 text-[11px] font-medium text-[#7A0918] hover:bg-[#FDF2F3] cursor-pointer"
                  >
                    {topic}
                  </button>
                ))}
              </div>
            ) : null}

            <div ref={endRef} />
          </div>

          {/* Sticky Bottom Input & Admin Messenger Handoff CTA */}
          <div className="shrink-0 border-t border-[#E9DFD5] bg-white px-3.5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] space-y-2.5">
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={typing}
                placeholder={
                  typing
                    ? `${AGENT_NAME} is typing…`
                    : 'Ask Samantha (Bisaya, Tagalog, English)…'
                }
                className="h-10 min-w-0 flex-1 rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3 text-[13px] text-[#1A1615] placeholder:text-[#9A908C] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={typing || !input.trim()}
                aria-label="Send message"
                className="press-tactile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#B8142C] text-white hover:bg-[#990F23] disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>

            <a
              href={MESSENGER_GROUP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="press-tactile flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#D4AF37] bg-[#FFF9EE] px-3 text-[12px] font-semibold text-[#7A0918] hover:bg-[#FDF2E0] transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#A97E2F]" aria-hidden="true" />
              <span>Message Admin on Messenger</span>
            </a>
          </div>
        </section>
      ) : null}
    </>
  );
}
