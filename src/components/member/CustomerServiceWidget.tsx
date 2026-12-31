import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ExternalLink, Headset, Send } from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { playNotificationSound } from '../../lib/soundEffects';
import { fetchVerifiedProfile } from '../../services/authService';
import { fetchMyLeaderboardRank } from '../../services/memberService';
import {
  type MembershipRank,
  type MyLeaderboardRank,
  type OrderWithItems,
  type UserProfile,
} from '../../types/domain';

const MESSENGER_GROUP_URL =
  'https://www.messenger.com/j/I-k73-0jRI5vkR-Q/?send_source=gc%3Acopy_invite_link_t';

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
  orders: OrderWithItems[];
  activeActivitiesCount: number;
  savedAddressesCount: number;
  unreadNotifications: number;
  checkInLocked: boolean;
  lastCheckInPoints: number | null;
  checkInCountdown: string;
}

const QUICK_TOPICS = [
  'Daily Check-In',
  'My Points Balance',
  'My Orders',
  'Bronze–Mythic Ranks',
  'How to Redeem',
  'Photo & Video Tasks',
  'Login & Password',
];

const GUEST_QUICK_TOPICS = [
  'Forgot Password',
  'How to Register',
  'Daily Check-In',
  'How to Redeem',
];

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
    'password ko',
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
  ];

  const hasStrongBisaya = strongBisayaWords.some((w) => hasWord(q, w));
  const hasStrongTagalog = strongTagalogWords.some((w) => hasWord(q, w));
  const hasSharedBisaya = sharedBisayaWords.some((w) => hasWord(q, w));

  if (hasStrongBisaya) return 'bis';
  if (hasStrongTagalog) return 'tl';
  if (hasSharedBisaya) return 'bis';
  return 'en';
}

function isPasswordRecoveryQuery(query: string): boolean {
  const q = query.toLowerCase();
  return (
    q.includes('login') ||
    q.includes('password') ||
    q.includes('recover') ||
    q.includes('forgot') ||
    q.includes('nakalimot') ||
    q.includes('kalimot') ||
    q.includes('nakalimtan') ||
    q.includes('sign in')
  );
}

function buildPasswordRecoveryReply(
  lang: ReplyLanguage,
  displayName?: string,
): { text: string; showMessengerCta: boolean } {
  const greetingName = displayName ? `, ${displayName}` : '';

  if (lang === 'bis') {
    return {
      showMessengerCta: true,
      text: `Maayong adlaw${greetingName}! God bless you ug panalanginan ka sa Ginoo! 🙏\n\nAyaw kabalaka kung nakalimot ka sa imong password. Para matabangan ka namo og luwas nga password reset, palihog ipadala sa atoang Admin sa Messenger Group Chat sa ubos ang:\n• Imong registered full name\n• Imong registered mobile number\n\n🔒 Importanteng pahinumdom: Ayaw gyud i-post o ishare ang bag-o nimong password sa public chat. Ang atoang Admin ang mo-verify sa imong account ug motabang nimo sa luwas nga pag-reset sa imong password.\n\nI-tap lang ang button sa ubos para mo-open diretso sa atoang Messenger Group Chat!`,
    };
  }

  if (lang === 'tl') {
    return {
      showMessengerCta: true,
      text: `Magandang araw${greetingName}! God bless you! 🙏\n\nHuwag po mag-alala kung nakalimutan mo ang iyong password. Para matulungan ka namin sa ligtas na pag-reset, pakisuyong i-message sa aming Admin sa Messenger Group Chat sa ibaba ang:\n• Iyong registered full name\n• Iyong registered mobile number\n\n🔒 Seguridad: Huwag kailanman i-post ang bago mong password sa public chat. Ive-verify ng Admin ang iyong account at tutulungan ka sa ligtas na pag-reset ng password.\n\nI-tap ang button sa ibaba para direktang buksan ang aming Messenger Group Chat!`,
    };
  }

  return {
    showMessengerCta: true,
    text: `God bless you${greetingName}! 🙏\n\nNo worries if you forgot your password—we're happy to help! Please kindly message our Admin in the Messenger Group Chat below with your:\n• Registered full name\n• Registered mobile number\n\n🔒 Safety reminder: Please never post a new password publicly. Our Admin will verify your account first and assist you with resetting your password safely.\n\nTap the button below to go straight to our Messenger Group Chat.`,
  };
}

function isLeadershipQuery(query: string): boolean {
  const q = query.toLowerCase();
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
    q.includes('who is behind')
  );
}

function buildLeadershipReply(
  lang: ReplyLanguage,
  displayName?: string,
): { text: string; showMessengerCta?: boolean } {
  const greetingName = displayName ? `, ${displayName}` : '';

  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${greetingName}! Panalanginan ka sa Ginoo! 🙏\n\nAng PINDUODUO PH – Piso Deals & Freebies gipangulohan sa atoang opisyal nga mga lider:\n• Hwang Ji-hoon (09618768471) — Founder & CEO\n• James Mellibo (09916127800) — Founder & Managing Director\n\nSila ang nagdumala ug nag-atiman sa atoang komunidad aron magpadayon ang tinuod nga Piso Deals, Freebies, ug rewards para sa tanan. God bless!`,
    };
  }

  if (lang === 'tl') {
    return {
      text: `Magandang araw${greetingName}! God bless you! 🙏\n\nAng PINDUODUO PH – Piso Deals & Freebies ay pinamumunuan ng aming opisyal na mga lider:\n• Hwang Ji-hoon (09618768471) — Founder & CEO\n• James Mellibo (09916127800) — Founder & Managing Director\n\nSila ang nangangalaga at nagpapatakbo ng ating komunidad para patuloy na makapaghatid ng Piso Deals, Freebies, at rewards para sa lahat. God bless!`,
    };
  }

  return {
    text: `God bless you${greetingName}! 🙏\n\nPINDUODUO PH – Piso Deals & Freebies is led by our official founders:\n• Hwang Ji-hoon (09618768471) — Founder & CEO\n• James Mellibo (09916127800) — Founder & Managing Director\n\nThey manage and care for our community to keep bringing genuine Piso Deals, Freebies, and rewards to every member.`,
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
        text: `Maayong adlaw! Panalanginan ka sa Ginoo! 🙏\n\nAron maka-register, i-tap lang ang "Register as a Member" sa Sign In screen, ibutang ang imong full name, active mobile number, ug password (minimum 6 characters). Pwede na dayon ka mag-Daily Check-In ug mo-redeem og rewards!`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Magandang araw! God bless you! 🙏\n\nPara mag-register, i-tap lang ang "Register as a Member" sa Sign In screen, ilagay ang iyong buong pangalan, active mobile number, at password (minimum 6 characters).`,
      };
    }
    return {
      text: `God bless you! 🙏 To create an account, tap "Register as a Member" on the Sign In screen and enter your full name, active Philippine mobile number, and a password (at least 6 characters).`,
    };
  }

  if (q.includes('check') || q.includes('daily') || q.includes('2-10') || q.includes('2–10')) {
    if (lang === 'bis') {
      return {
        text: `Panalanginan ka sa Ginoo! 🙏 Human ka maka-Sign In, pwede ka mo-claim sa Daily Check-In aron makakuha og 2–10 random points matag 24 oras (rolling reset).`,
      };
    }
    return {
      text: `God bless you! 🙏 Once you sign in, you can claim Daily Check-In for 2–10 random points every 24 hours (rolling reset).`,
    };
  }

  if (q.includes('redeem') || q.includes('reward') || q.includes('piso') || q.includes('freebie')) {
    if (lang === 'bis') {
      return {
        text: `Panalanginan ka sa Ginoo! 🙏 Maka-redeem ka og Piso Deals, Freebies, ug Rewards gamit ang imong earned points (free delivery via J&T Express, gibanabana nga 30 ka adlaw ang pag-abot). Sign in lang aron makita ang Rewards Shop!`,
      };
    }
    return {
      text: `God bless you! 🙏 Once signed in, you can redeem Piso Deals, Freebies, and Rewards with your earned points—with Free Delivery via J&T Express (estimated 30 days).`,
    };
  }

  return {
    showMessengerCta: true,
    text:
      lang === 'bis'
        ? `Maayong adlaw! Panalanginan ka sa Ginoo! 🙏\n\nMakatabang ko sa password recovery, pag-register, Daily Check-In, ug Rewards info. Kung nakalimot ka sa imong password o kinahanglan og tabang sa imong account, i-tap ang Messenger Group Chat sa ubos aron matabangan ka sa atoang Admin (ayaw lang i-post ang imong password sa public chat).`
        : `God bless you! 🙏 I can help with password recovery, registration, Daily Check-In, and Rewards info. If you need direct assistance from our Admin, please tap the Messenger Group Chat button below (and never post your password publicly).`,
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
  const sortedRanks = [...ctx.ranks].sort((a, b) => a.min_points - b.min_points);
  const nextRank =
    sortedRanks.find((r) => r.min_points > ctx.profile.lifetime_points) ?? null;

  // Leadership / Owners / Founders
  if (isLeadershipQuery(q)) {
    return buildLeadershipReply(lang, displayName);
  }

  // Daily Check-In
  if (
    q.includes('check') ||
    q.includes('daily') ||
    q.includes('2-10') ||
    q.includes('2–10') ||
    q.includes('24') ||
    q.includes('countdown') ||
    (q.includes('reset') && !q.includes('password') && !q.includes('login') && !q.includes('account'))
  ) {
    if (lang === 'bis') {
      if (ctx.checkInLocked) {
        return {
          text: `Maayong adlaw, ${displayName}! Panalanginan ka sa Ginoo! 🙏\n\nNakuha na nimo ang imong pinakabag-ong Daily Check-In${
            ctx.lastCheckInPoints !== null ? ` (+${ctx.lastCheckInPoints} pts)` : ''
          }. Ang atoang Daily Check-In kay 24-hour rolling reset ug mohatag og 2–10 random points matag claim. Mo-unlock na pud ang sunod nimong check-in sulod sa ${ctx.checkInCountdown}.`,
        };
      }
      return {
        text: `Maayong adlaw, ${displayName}! Panalanginan ka sa Ginoo! 🙏\n\nBukas na ang imong Daily Check-In karon! I-tap lang ang "Daily Check-In (2–10 random pts)" sa Home tab aron makakuha og 2–10 random points. Human og claim, mo-reset kini sulod sa 24 ka oras.`,
      };
    }
    if (lang === 'tl') {
      if (ctx.checkInLocked) {
        return {
          text: `Magandang araw, ${displayName}! God bless you! 🙏\n\nNakuha mo na ang iyong pinakabagong Daily Check-In${
            ctx.lastCheckInPoints !== null ? ` (+${ctx.lastCheckInPoints} pts)` : ''
          }. Ang Daily Check-In ay may 24-hour rolling reset at nagbibigay ng 2–10 random points. Magbubukas muli ang susunod mong check-in sa loob ng ${ctx.checkInCountdown}.`,
        };
      }
      return {
        text: `Magandang araw, ${displayName}! God bless you! 🙏\n\nBukas na ang iyong Daily Check-In ngayon! I-tap lang ang "Daily Check-In (2–10 random pts)" sa Home tab para makakuha ng 2–10 random points. Pagkatapos mag-claim, magre-reset ito pagkalipas ng 24 oras.`,
      };
    }
    if (ctx.checkInLocked) {
      return {
        text: `Hi ${displayName}, God bless you! 🙏 You have already claimed your latest Daily Check-In${
          ctx.lastCheckInPoints !== null ? ` (+${ctx.lastCheckInPoints} pts)` : ''
        }. Daily Check-In uses a 24-hour rolling reset and awards 2–10 random points each time. Your next check-in unlocks in ${ctx.checkInCountdown}.`,
      };
    }
    return {
      text: `Hi ${displayName}, God bless you! 🙏 Your Daily Check-In is unlocked right now. Tap "Daily Check-In (2–10 random pts)" on your Home tab to claim 2–10 random points. After claiming, the next check-in unlocks 24 hours later (rolling reset).`,
    };
  }

  // Orders, Tracking & 30-Day Delivery Estimate
  if (
    q.includes('order') ||
    q.includes('track') ||
    q.includes('ship') ||
    q.includes('deliver') ||
    q.includes('courier') ||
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
    q.includes('arrival') ||
    q.includes('eta') ||
    q.includes('dugay') ||
    q.includes('tagal') ||
    q.includes('parcel') ||
    q.includes('waybill') ||
    q.includes('padala') ||
    q.includes('days') ||
    q.includes('adlaw') ||
    q.includes('araw')
  ) {
    if (lang === 'bis') {
      const estimateBis =
        'Ang gibanabana nga pag-abot sa mga order kay mga 30 ka adlaw (estimated arrival time ra kini ug dili garantisadong eksaktong petsa). Palihog lang og pasensya samtang gi-proseso kini sa atoang team. 🙏';
      if (ctx.orders.length === 0) {
        return {
          text: `Panalanginan ka sa Ginoo, ${displayName}! Sa pagkakaron, wala pa kay redemption order nga narekord sa imong account.\n\n${estimateBis}\n\nKung maka-redeem na ka sa Rewards Shop, makita nimo ang imong Order ID, status, ug tracking number sa "My Orders".`,
        };
      }
      const latest = ctx.orders[0];
      const trackingBis = latest.tracking_number
        ? `Tracking number: ${latest.courier ? `${latest.courier} · ` : ''}${latest.tracking_number}.`
        : 'Wala pay gi-enter nga tracking number ang Admin sa pagkakaron.';
      const cancelBis =
        latest.status === 'Pending'
          ? ' Kay Pending pa man kini, pwede pa nimo i-cancel ug ma-refund dayon ang imong puntos sulod sa My Orders.'
          : '';
      return {
        text: `Panalanginan ka sa Ginoo, ${displayName}! Naa kay ${ctx.orders.length} ka order nga narekord.\n\nPinakabag-ong order: ${latest.order_number} (${latest.total_points.toLocaleString()} pts)\nStatus: ${latest.status}\n${trackingBis}${cancelBis}\n\n${estimateBis}`,
      };
    }

    if (lang === 'tl') {
      const estimateTl =
        'Ang tinatayang pagdating ng mga order ay humigit-kumulang 30 araw (estimate lamang ito at hindi garantisadong eksaktong petsa). Maraming salamat sa iyong pasensya habang pinoproseso ito ng aming team. 🙏';
      if (ctx.orders.length === 0) {
        return {
          text: `God bless you, ${displayName}! Sa ngayon, wala ka pang redemption order na naitala sa iyong account.\n\n${estimateTl}\n\nKapag nag-redeem ka sa Rewards Shop, makikita mo ang iyong Order ID, status, at tracking number sa "My Orders".`,
        };
      }
      const latest = ctx.orders[0];
      const trackingTl = latest.tracking_number
        ? `Tracking number: ${latest.courier ? `${latest.courier} · ` : ''}${latest.tracking_number}.`
        : 'Wala pang nailalagay na tracking number ang Admin sa ngayon.';
      const cancelTl =
        latest.status === 'Pending'
          ? ' Dahil Pending pa ito, maaari mo pa itong i-cancel at awtomatikong mare-refund ang iyong puntos sa My Orders.'
          : '';
      return {
        text: `God bless you, ${displayName}! Mayroon kang ${ctx.orders.length} order na naitala.\n\nPinakabagong order: ${latest.order_number} (${latest.total_points.toLocaleString()} pts)\nStatus: ${latest.status}\n${trackingTl}${cancelTl}\n\n${estimateTl}`,
      };
    }

    const estimateEn =
      'Estimated delivery time is around 30 days—please note this is an estimate and not a guaranteed exact arrival date. Thank you so much for your patience and kindness! 🙏';
    if (ctx.orders.length === 0) {
      return {
        text: `God bless you, ${displayName}! You currently have 0 redemption orders recorded on your account.\n\n${estimateEn}\n\nOnce you redeem an item in the Rewards Shop, your Order ID, live status, and Admin-entered tracking number will appear under My Orders.`,
      };
    }
    const latest = ctx.orders[0];
    const trackingLine = latest.tracking_number
      ? `Tracking: ${latest.courier ? `${latest.courier} · ` : ''}${latest.tracking_number}.`
      : 'Courier tracking details have not been added by the Admin yet.';
    const cancelNote =
      latest.status === 'Pending'
        ? ' Because it is still Pending, you can cancel and request an automatic points refund inside My Orders.'
        : '';
    return {
      text: `God bless you, ${displayName}! You have ${ctx.orders.length} order${ctx.orders.length === 1 ? '' : 's'} recorded.\n\nLatest order: ${latest.order_number} (${latest.total_points.toLocaleString()} pts)\nStatus: ${latest.status}\n${trackingLine}${cancelNote}\n\n${estimateEn}`,
    };
  }

  // Points Balance & History
  if (
    q.includes('point') ||
    q.includes('puntos') ||
    q.includes('balance') ||
    q.includes('balanse') ||
    q.includes('available') ||
    q.includes('history') ||
    q.includes('ledger') ||
    q.includes('earned')
  ) {
    if (lang === 'bis') {
      const lbBis = ctx.myRank
        ? `\n• Top 5 Leaderboard standing: #${ctx.myRank.rank_position} sa ${ctx.myRank.total_ranked_members} (${ctx.profile.available_points.toLocaleString()} available pts)`
        : '';
      return {
        text: `Panalanginan ka sa Ginoo, ${displayName}! Nia ang imong pinakabag-ong live points summary:\n• Available points: ${ctx.profile.available_points.toLocaleString()} pts\n• Lifetime earned: ${ctx.profile.lifetime_points.toLocaleString()} pts\n• Total redeemed: ${ctx.profile.redeemed_points.toLocaleString()} pts${lbBis}\n\nPahinumdom: Kada redemption kay ibanan gikan sa imong available points ug diretso pud nga ma-update ang imong Top 5 Leaderboard score. Ang imong Membership Tier (Bronze–Mythic) kay base gihapon sa lifetime points.\n\nAblihi lang ang "Points & Ranks" → History aron makita ang imong kumpletong points ledger. Padayon lang sa pag-earn! 🙏`,
      };
    }
    if (lang === 'tl') {
      const lbTl = ctx.myRank
        ? `\n• Top 5 Leaderboard standing: #${ctx.myRank.rank_position} sa ${ctx.myRank.total_ranked_members} (${ctx.profile.available_points.toLocaleString()} available pts)`
        : '';
      return {
        text: `God bless you, ${displayName}! Narito ang iyong pinakabagong live at verified na points summary:\n• Available points: ${ctx.profile.available_points.toLocaleString()} pts\n• Lifetime earned: ${ctx.profile.lifetime_points.toLocaleString()} pts\n• Total redeemed: ${ctx.profile.redeemed_points.toLocaleString()} pts${lbTl}\n\nPaalala: Ang bawat redemption ay ibinabawas sa iyong available points at agad nitong ina-update ang iyong Top 5 Leaderboard score. Ang Membership Tier (Bronze–Mythic) naman ay nakabase sa lifetime points.\n\nBuksan ang "Points & Ranks" → History para makita ang buong points ledger mo. 🙏`,
      };
    }
    const lbLine = ctx.myRank
      ? `\n• Top 5 Leaderboard standing: #${ctx.myRank.rank_position} of ${ctx.myRank.total_ranked_members} (${ctx.profile.available_points.toLocaleString()} available pts)`
      : '';
    return {
      text: `God bless you, ${displayName}! Here is your latest live verified points summary:\n• Available points: ${ctx.profile.available_points.toLocaleString()} pts\n• Lifetime earned: ${ctx.profile.lifetime_points.toLocaleString()} pts\n• Redeemed total: ${ctx.profile.redeemed_points.toLocaleString()} pts${lbLine}\n\nNote: Redemptions deduct from your available points and immediately update your Top 5 Leaderboard score accordingly. Your Bronze–Mythic membership tier continues to track lifetime points.\n\nOpen "Points & Ranks" → History anytime to view your append-only points ledger.`,
    };
  }

  // Membership Ranks & Leaderboard
  if (
    q.includes('rank') ||
    q.includes('tier') ||
    q.includes('bronze') ||
    q.includes('silver') ||
    q.includes('gold') ||
    q.includes('platinum') ||
    q.includes('emerald') ||
    q.includes('diamond') ||
    q.includes('mythic') ||
    q.includes('leader') ||
    q.includes('top 5') ||
    q.includes('top5') ||
    q.includes('standing') ||
    q.includes('score') ||
    q.includes('puesto') ||
    q.includes('puwesto') ||
    q.includes('pwesto')
  ) {
    const rankList =
      sortedRanks.length > 0
        ? sortedRanks
            .map(
              (r) =>
                `${r.name}: ${r.min_points.toLocaleString()}${
                  r.max_points !== null ? `–${r.max_points.toLocaleString()}` : '+'
                } pts`,
            )
            .join(', ')
        : 'Bronze, Silver, Gold, Platinum, Emerald, Diamond, and Mythic';
    const remainingPts = nextRank ? nextRank.min_points - ctx.profile.lifetime_points : 0;

    if (lang === 'bis') {
      const progressBis = nextRank
        ? `Kinahanglan na lang og ${remainingPts.toLocaleString()} ka lifetime pts aron makaabot sa ${nextRank.name}.`
        : 'Naa na ka sa pinakataas nga rank tier! Congratulations ug God bless!';
      const lbBis = ctx.myRank
        ? ` Ang imong live leaderboard standing kay #${ctx.myRank.rank_position} sa ${ctx.myRank.total_ranked_members} (${ctx.profile.available_points.toLocaleString()} available pts).`
        : ` Ang imong live available points score kay ${ctx.profile.available_points.toLocaleString()} pts.`;
      return {
        text: `Maayong adlaw, ${displayName}! Ang imong current membership tier kay ${ctx.currentRank?.name ?? 'Bronze'} (${ctx.profile.lifetime_points.toLocaleString()} lifetime pts). ${progressBis}${lbBis}\n\n• Top 5 Leaderboard: base sa imong available points (kung mo-redeem ka, maibanan kini ug ma-update dayon ang imong leaderboard score ug position).\n• Membership Tier guide (lifetime pts): ${rankList}. 🙏`,
      };
    }
    if (lang === 'tl') {
      const progressTl = nextRank
        ? `Kailangan mo na lang ng ${remainingPts.toLocaleString()} lifetime pts para maabot ang ${nextRank.name}.`
        : 'Nasa pinakamataas na rank tier ka na! God bless you!';
      const lbTl = ctx.myRank
        ? ` Ang live leaderboard standing mo ay #${ctx.myRank.rank_position} sa ${ctx.myRank.total_ranked_members} (${ctx.profile.available_points.toLocaleString()} available pts).`
        : ` Ang live available points score mo ay ${ctx.profile.available_points.toLocaleString()} pts.`;
      return {
        text: `God bless you, ${displayName}! Ang current membership tier mo ay ${ctx.currentRank?.name ?? 'Bronze'} (${ctx.profile.lifetime_points.toLocaleString()} lifetime pts). ${progressTl}${lbTl}\n\n• Top 5 Leaderboard: nakabase sa available points (kapag nag-redeem ka, ibinabawas ito at agad naa-update ang leaderboard score at posisyon mo).\n• Membership Tier guide (lifetime pts): ${rankList}. 🙏`,
      };
    }
    const progressLine = nextRank
      ? `You need ${remainingPts.toLocaleString()} more lifetime pts to reach ${nextRank.name}.`
      : 'You are at the highest available rank tier—keep shining!';
    const lbLine = ctx.myRank
      ? ` Your live leaderboard standing is #${ctx.myRank.rank_position} of ${ctx.myRank.total_ranked_members} (${ctx.profile.available_points.toLocaleString()} available pts).`
      : ` Your live available points score is ${ctx.profile.available_points.toLocaleString()} pts.`;
    return {
      text: `God bless you, ${displayName}! Your current membership tier is ${ctx.currentRank?.name ?? 'Bronze'} (${ctx.profile.lifetime_points.toLocaleString()} lifetime pts). ${progressLine}${lbLine}\n\n• Top 5 Leaderboard: ranked by available points—redemptions deduct from available points and update your leaderboard score and position immediately.\n• Membership Tier thresholds (lifetime pts): ${rankList}.`,
    };
  }

  // Rewards & Redemption
  if (
    q.includes('redeem') ||
    q.includes('reward') ||
    q.includes('shop') ||
    q.includes('piso') ||
    q.includes('freebie') ||
    q.includes('address') ||
    q.includes('palit')
  ) {
    if (lang === 'bis') {
      const addrBis =
        ctx.savedAddressesCount > 0
          ? `Naa kay ${ctx.savedAddressesCount} ka saved shipping address.`
          : 'Wala pa kay saved shipping address—palihog pag-add una sa Profile & Addresses sa dili pa mo-redeem.';
      return {
        text: `Panalanginan ka sa Ginoo, ${displayName}! Aron maka-redeem, ablihi ang Rewards tab, pilia ang gusto nimo nga Piso Deal, Freebie, o Reward, i-tap aron makita ang full details, pilia ang variant kung naa, ug pilia ang imong shipping address. Ang redemption ibanan sa imong available points ug diretso pud nga ma-update ang imong Top 5 Leaderboard score. Ang imong live balance karon kay ${ctx.profile.available_points.toLocaleString()} pts. ${addrBis} 🙏`,
      };
    }
    if (lang === 'tl') {
      const addrTl =
        ctx.savedAddressesCount > 0
          ? `Mayroon kang ${ctx.savedAddressesCount} saved shipping address.`
          : 'Wala ka pang saved shipping address—magdagdag muna sa Profile & Addresses bago mag-redeem.';
      return {
        text: `God bless you, ${displayName}! Para mag-redeem, buksan ang Rewards tab, pumili ng Piso Deal, Freebie, o Reward, i-tap ito para makita ang full details, pumili ng variant kung meron, at piliin ang iyong shipping address. Ang redemption ay ibinabawas sa iyong available points at agad ina-update ang iyong Top 5 Leaderboard score. Ang live balance mo ngayon ay ${ctx.profile.available_points.toLocaleString()} pts. ${addrTl} 🙏`,
      };
    }
    const addrLine =
      ctx.savedAddressesCount > 0
        ? `You have ${ctx.savedAddressesCount} saved shipping address${ctx.savedAddressesCount === 1 ? '' : 'es'}.`
        : 'You have 0 saved shipping addresses right now—please add one in Profile & Addresses before redeeming.';
    return {
      text: `God bless you, ${displayName}! To redeem a reward, open the Rewards tab, tap any Piso Deal, Freebie, or Reward to open its full Product Detail page, select a variant if offered, and choose your shipping address. Redemptions deduct atomically from your available points and immediately update your Top 5 Leaderboard score. Your live balance is ${ctx.profile.available_points.toLocaleString()} pts. ${addrLine}`,
    };
  }

  // Photo & Video Activities
  if (
    q.includes('activity') ||
    q.includes('activities') ||
    q.includes('task') ||
    q.includes('photo') ||
    q.includes('video') ||
    q.includes('upload') ||
    q.includes('gallery')
  ) {
    if (lang === 'bis') {
      return {
        text: `Panalanginan ka sa Ginoo, ${displayName}! Naa tay ${ctx.activeActivitiesCount} ka active photo/video task karon. Pagpili lang og litrato o video gikan sa imong device gallery (max 1 MB ang compressed photo; max 15 MB ang video). Ang reward points madawat kausa human i-review ug i-approve sa Admin. 🙏`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `God bless you, ${displayName}! Mayroon tayong ${ctx.activeActivitiesCount} active photo/video task ngayon. Pumili lang ng larawan o video mula sa iyong device gallery (max 1 MB ang compressed photo; max 15 MB ang video). Ibinibigay ang reward points isang beses pagkatapos i-review at i-approve ng Admin. 🙏`,
      };
    }
    return {
      text: `God bless you, ${displayName}! There ${ctx.activeActivitiesCount === 1 ? 'is' : 'are'} currently ${ctx.activeActivitiesCount} active photo/video task${
        ctx.activeActivitiesCount === 1 ? '' : 's'
      }. Pick a photo or video directly from your device gallery (photos are compressed to 1 MB max; videos are capped at 15 MB). Rewards are paid once after an Admin reviews and approves your submission.`,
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
        text: `Naa kay ${ctx.unreadNotifications} ka unread notification karon, ${displayName}. I-tap lang ang bell icon sa taas nga tuo aron makita ang mga updates ug announcements. God bless you! 🙏`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Mayroon kang ${ctx.unreadNotifications} unread notification ngayon, ${displayName}. I-tap lang ang bell icon sa itaas na kanan para makita ang mga updates at announcements. God bless you! 🙏`,
      };
    }
    return {
      text: `You currently have ${ctx.unreadNotifications} unread notification${
        ctx.unreadNotifications === 1 ? '' : 's'
      }, ${displayName}. Tap the bell icon in the top-right header to review announcements and updates. God bless you!`,
    };
  }

  // Warm Greetings / Thanks
  if (
    q.includes('salamat') ||
    q.includes('thank') ||
    q.includes('kumusta') ||
    q.includes('kamusta') ||
    q.includes('maayong') ||
    q.includes('hello') ||
    q.includes('hi ') ||
    q.trim() === 'hi' ||
    q.includes('good morning') ||
    q.includes('good afternoon') ||
    q.includes('good evening') ||
    q.includes('god bless')
  ) {
    if (lang === 'bis') {
      return {
        text: `Walay sapayan ug maayong adlaw, ${displayName}! Panalanginan ka sa Ginoo! 🙏 Naa ra ko diri kung naa pa kay pangutana bahin sa imong points (${ctx.profile.available_points.toLocaleString()} pts), Daily Check-In, orders (${ctx.orders.length}), ranks, o rewards. Pwede pud ka mo-chat sa atoang team sa Messenger Group Chat sa ubos.`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Walang anuman at magandang araw, ${displayName}! God bless you! 🙏 Nandito lang ako kung may iba ka pang tanong tungkol sa iyong points (${ctx.profile.available_points.toLocaleString()} pts), Daily Check-In, orders (${ctx.orders.length}), ranks, o rewards. Maaari ka ring mag-chat sa aming team sa Messenger Group Chat sa ibaba.`,
      };
    }
    return {
      text: `You're very welcome and have a blessed day, ${displayName}! God bless you! 🙏 I'm right here anytime you need help checking your points (${ctx.profile.available_points.toLocaleString()} pts), Daily Check-In, orders (${ctx.orders.length}), ranks, or rewards.`,
    };
  }

  // Default honest fallback
  if (lang === 'bis') {
    return {
      showMessengerCta: true,
      text: `Salamat sa pag-message, ${displayName}! Panalanginan ka sa Ginoo! 🙏\n\nMakatabang ko pagtan-aw sa imong live Daily Check-In (2–10 random pts / 24h reset), available points (${ctx.profile.available_points.toLocaleString()} pts), orders (${ctx.orders.length} — gibanabana nga 30 ka adlaw ang pag-abot), ranks, rewards redemption, photo/video tasks, ug login help.\n\nRead-only helper ra ko ug dili ko maka-edit og points o order—kung kinahanglan nimo og tabang gikan sa Admin, i-tap lang ang "Open Messenger Group Chat" sa ubos.`,
    };
  }
  if (lang === 'tl') {
    return {
      showMessengerCta: true,
      text: `Salamat sa pag-message, ${displayName}! God bless you! 🙏\n\nMakakatulong akong tingnan ang iyong live Daily Check-In (2–10 random pts / 24h reset), available points (${ctx.profile.available_points.toLocaleString()} pts), orders (${ctx.orders.length} — tinatayang 30 araw ang pagdating), ranks, rewards redemption, photo/video tasks, at login help.\n\nRead-only helper lamang ako at hindi makapag-edit ng points o order—para sa tulong mula sa Admin, i-tap ang "Open Messenger Group Chat" sa ibaba.`,
    };
  }
  return {
    showMessengerCta: true,
    text: `Thank you for reaching out, ${displayName}! God bless you! 🙏\n\nI can kindly help check your live Daily Check-In status (2–10 random pts / 24h reset), points balance (${ctx.profile.available_points.toLocaleString()} pts), orders (${ctx.orders.length} — estimated 30-day delivery), ranks, rewards redemption, photo/video tasks, and login recovery.\n\nNote: I am a read-only helper and cannot modify points or orders—for account changes or extra assistance, please tap "Open Messenger Group Chat" below.`,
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
        ? `God bless you! Welcome to PINDUODUO PH Customer Service. 🙏\nPanalanginan ka sa Ginoo! Pwede ka mangutana sa Bisaya, Tagalog, or English—especially kung nakalimot ka sa imong password, registration, or rewards questions.`
        : `God bless you! Welcome to PINDUODUO PH Customer Service. 🙏\nPanalanginan ka sa Ginoo! Pwede ka mangutana sa Bisaya, Tagalog, or English about your Daily Check-In (2–10 random pts / 24h reset), points balance, ranks, rewards, orders, photo/video tasks, or login help.`,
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

    // Realistic 10 to 20 second typing delay (10000 + Math.random() * 10000 ms)
    const delayMs = 10000 + Math.random() * 10000;
    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
    }

    replyTimerRef.current = window.setTimeout(() => {
      void (async () => {
        let reply: { text: string; showMessengerCta?: boolean };
        const baseCtx = contextRef.current;

        if (baseCtx) {
          let liveCtx: CustomerServiceContext = baseCtx;
          try {
            const [profileRes, rankRes] = await Promise.all([
              fetchVerifiedProfile(baseCtx.profile.id),
              fetchMyLeaderboardRank(),
            ]);

            if (!mountedRef.current) return;

            const latestBase = contextRef.current ?? baseCtx;
            const liveProfile =
              profileRes.status === 'success' && profileRes.data
                ? profileRes.data
                : latestBase.profile;
            const liveRank =
              rankRes.status === 'success' ? rankRes.data : latestBase.myRank;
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
            aria-label="Open Customer Service chat"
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
          aria-label="PINDUODUO PH Customer Service"
          className="fixed inset-0 z-50 mx-auto flex h-dvh w-full max-w-[430px] flex-col overflow-hidden bg-[#FFFDF9] shadow-2xl"
        >
          {/* Sticky Crimson Header (High-Contrast White Text) */}
          <div
            className="sticky top-0 z-10 flex items-center gap-3 px-3.5 py-3 text-white border-b border-[#D4AF37]/40 shrink-0"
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
            <div className="min-w-0 flex-1">
              <p className="font-display text-[15px] font-bold leading-tight text-white truncate">
                Customer Service
              </p>
              <p className="text-[11px] text-[#FFF5E4]/85 truncate">
                {isGuest ? 'Password & sign-in help · Free support' : 'Live account helper · Free support'}
              </p>
            </div>
          </div>

          {/* Scrollable Messages Area */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-3.5 py-3.5 space-y-3 bg-[#FFF9F2]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.sender === 'member' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[86%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                    msg.sender === 'member'
                      ? 'bg-[#B8142C] text-white rounded-br-md'
                      : 'border border-[#E9D3A1] bg-white text-[#1A1615] rounded-bl-md shadow-xs'
                  }`}
                >
                  <p>{msg.text}</p>
                  {msg.sender === 'bot' && msg.showMessengerCta ? (
                    <a
                      href={MESSENGER_GROUP_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="press-tactile mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0084FF] to-[#0066CC] px-3 text-[12px] font-bold text-white shadow-xs hover:brightness-105 transition-all"
                    >
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Open Messenger Group Chat</span>
                    </a>
                  ) : null}
                </div>
                {msg.timestamp ? (
                  <span className="mt-1 px-1 text-[10px] text-[#827874]">{msg.timestamp}</span>
                ) : null}
              </div>
            ))}

            {typing ? (
              <div className="flex items-start" aria-live="polite">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-[#E9D3A1] bg-white px-3.5 py-2.5 text-[12px] text-[#5E5552]">
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#B8142C] animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#D4AF37] animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#B8142C] animate-bounce" style={{ animationDelay: '300ms' }} />
                  </span>
                  <span>Customer Service is typing…</span>
                </div>
              </div>
            ) : null}

            {/* Quick topic chips */}
            {!typing ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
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

          {/* Sticky Bottom Input & Messenger Group Chat CTA */}
          <div className="shrink-0 border-t border-[#E9DFD5] bg-white px-3.5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] space-y-2.5">
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={typing}
                placeholder={typing ? 'Waiting for reply…' : 'Ask a question…'}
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
              <span>Open Messenger Group Chat</span>
            </a>
          </div>
        </section>
      ) : null}
    </>
  );
}
