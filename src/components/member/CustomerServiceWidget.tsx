import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ExternalLink, Headset, Send } from 'lucide-react';
import {
  PISO_DEAL_ESTIMATED_DELIVERY,
  PISO_DEAL_ORIGIN,
  PISO_DEAL_PRICE_LABEL,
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
  'Piso Deals (₱40)',
  'Rewards (100 pts)',
  'Daily Check-In',
  'My Points & Top 5',
  'Gift Codes',
  'Track My Order',
  'Who are the Founders?',
  'Forgot Password',
];

const GUEST_QUICK_TOPICS = [
  'Piso Deals (₱40)',
  'Rewards (100 pts)',
  'Daily Check-In',
  'Who are the Founders?',
  'How to Register',
  'Forgot Password',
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

function isPisoDealQuery(q: string): boolean {
  return (
    q.includes('piso') ||
    q.includes('40') ||
    q.includes('₱40') ||
    q.includes('peso') ||
    q.includes('manila') ||
    q.includes('5-7') ||
    q.includes('5–7')
  );
}

function isGiftCodeQuery(q: string): boolean {
  return (
    q.includes('gift code') ||
    q.includes('giftcode') ||
    q.includes('promo') ||
    q.includes('voucher') ||
    q.includes('coupon') ||
    q.includes('code')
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
      text: `Maayong adlaw${greetingName}! Panalanginan ka sa Ginoo! 🙏\n\nAyaw kabalaka kung nakalimot ka sa imong password. Para matabangan ka namo og luwas nga password reset, palihog i-message ang atoang Seller sa Messenger Group Chat sa ubos ug ihatag ang:\n• Imong registered full name\n• Imong registered mobile number\n\n🔒 Pahinumdom sa seguridad: Ayaw gyud i-post ang imong bag-ong password sa public chat. Ang atoang Seller ang mo-verify sa imong account ug motabang nimo sa luwas nga pag-reset.\n\nI-tap lang ang button sa ubos aron mo-open diretso sa atoang Messenger Group Chat!`,
    };
  }

  if (lang === 'tl') {
    return {
      showMessengerCta: true,
      text: `Magandang araw${greetingName}! God bless you! 🙏\n\nHuwag po mag-alala kung nakalimutan mo ang iyong password. Para matulungan ka sa ligtas na pag-reset, pakisuyong i-message ang aming Seller sa Messenger Group Chat sa ibaba at ibigay ang:\n• Iyong registered full name\n• Iyong registered mobile number\n\n🔒 Seguridad: Huwag kailanman i-post ang bago mong password sa public chat. Ive-verify ng Seller ang iyong account at tutulungan ka sa ligtas na pag-reset.\n\nI-tap ang button sa ibaba para direktang buksan ang aming Messenger Group Chat!`,
    };
  }

  return {
    showMessengerCta: true,
    text: `God bless you${greetingName}! 🙏\n\nNo worries if you forgot your password—we're happy to help! Please kindly message our Seller in the Messenger Group Chat below with your:\n• Registered full name\n• Registered mobile number\n\n🔒 Safety reminder: Please never post a new password publicly. Our Seller will verify your account first and assist you with resetting your password safely.\n\nTap the button below to open our Messenger Group Chat!`,
  };
}

function buildLeadershipReply(
  lang: ReplyLanguage,
  displayName?: string,
): { text: string; showMessengerCta?: boolean } {
  const greetingName = displayName ? `, ${displayName}` : '';

  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${greetingName}! Panalanginan ka sa Ginoo! 🙏\n\nAng PINDUODUO PH – Piso Deals & Freebies gipangulohan sa atoang opisyal nga mga founders:\n• Hwang Ji-hoon — Founder & CEO\n• James Mellibo — Founder & Managing Director\n\nSila ang nagdumala ug nag-atiman sa atoang komunidad aron magpadayon ang tinuod nga Piso Deals (${PISO_DEAL_PRICE_LABEL}), Freebies, ug Rewards para sa tanan. God bless!`,
    };
  }

  if (lang === 'tl') {
    return {
      text: `Magandang araw${greetingName}! God bless you! 🙏\n\nAng PINDUODUO PH – Piso Deals & Freebies ay pinamumunuan ng ating opisyal na mga founders:\n• Hwang Ji-hoon — Founder & CEO\n• James Mellibo — Founder & Managing Director\n\nSila ang nangangalaga at nagpapatakbo ng ating komunidad para patuloy na makapaghatid ng Piso Deals (${PISO_DEAL_PRICE_LABEL}), Freebies, at Rewards para sa lahat. God bless!`,
    };
  }

  return {
    text: `God bless you${greetingName}! 🙏\n\nPINDUODUO PH – Piso Deals & Freebies is led by our official founders:\n• Hwang Ji-hoon — Founder & CEO\n• James Mellibo — Founder & Managing Director\n\nThey lead and care for our community so everyone can enjoy genuine Piso Deals (${PISO_DEAL_PRICE_LABEL}), Freebies, and Rewards with Free Delivery via J&T Express.`,
  };
}

function buildPisoDealsReply(
  lang: ReplyLanguage,
  displayName?: string,
): { text: string; showMessengerCta?: boolean } {
  const hi = displayName ? `, ${displayName}` : '';
  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi}! Nia ang details sa atoang Piso Deals: 🛍️\n• Presyo: ${PISO_DEAL_PRICE_LABEL} lang\n• Shipping: Free Delivery via J&T Express\n• Gikan sa: ${PISO_DEAL_ORIGIN}\n• Gibanabana nga pag-abot: ${PISO_DEAL_ESTIMATED_DELIVERY}\n\nAblihi lang ang Rewards tab → pilia ang "Piso Deals" aron makita ang mga available items. Pwede ra pud ka mag-search! 🙏`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi}! Narito ang details ng aming Piso Deals: 🛍️\n• Presyo: ${PISO_DEAL_PRICE_LABEL} lang\n• Shipping: Free Delivery via J&T Express\n• Pinagmulan: ${PISO_DEAL_ORIGIN}\n• Tinatayang pagdating: ${PISO_DEAL_ESTIMATED_DELIVERY}\n\nBuksan lang ang Rewards tab → piliin ang "Piso Deals" para makita ang mga available na items. 🙏`,
    };
  }
  return {
    text: `Hi${hi}! Here's everything about our Piso Deals: 🛍️\n• Price: ${PISO_DEAL_PRICE_LABEL}\n• Shipping: Free Delivery via J&T Express\n• Origin: ${PISO_DEAL_ORIGIN}\n• Delivery ETA: ${PISO_DEAL_ESTIMATED_DELIVERY}\n\nOpen the Rewards tab and tap "Piso Deals" to browse items—and your list order stays locked in place when you tap Back! 🙏`,
  };
}

function buildRewardsOverviewReply(
  lang: ReplyLanguage,
  displayName?: string,
  ctx?: CustomerServiceContext,
): { text: string; showMessengerCta?: boolean } {
  const hi = displayName ? `, ${displayName}` : '';
  const balLine = ctx
    ? lang === 'bis'
      ? `\n\nAng imong live balance karon kay ${ctx.profile.available_points.toLocaleString()} pts.`
      : lang === 'tl'
        ? `\n\nAng live balance mo ngayon ay ${ctx.profile.available_points.toLocaleString()} pts.`
        : `\n\nYour live balance right now is ${ctx.profile.available_points.toLocaleString()} pts.`
    : '';
  const addrLine = ctx
    ? ctx.savedAddressesCount > 0
      ? ''
      : lang === 'bis'
        ? ' Pahinumdom: pag-add una og shipping address sa Profile.'
        : lang === 'tl'
          ? ' Paalala: magdagdag muna ng shipping address sa Profile.'
          : ' Tip: please add a shipping address in Profile first.'
    : '';

  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi}! Nia ang comparison sa atoang mga items: 🎁\n• Rewards: 100 pts (o ang nakabutang nga puntos) · Free Delivery via J&T Express · ${REWARD_ORIGIN} · ${REWARD_ESTIMATED_DELIVERY}\n• Piso Deals: ${PISO_DEAL_PRICE_LABEL} · Free Delivery via J&T Express · ${PISO_DEAL_ORIGIN} · ${PISO_DEAL_ESTIMATED_DELIVERY}\n\nI-tap lang ang item, pilia ang Color/Size sa bottom sheet, ug i-tap ang Proceed.${balLine}${addrLine} 🙏`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi}! Narito ang details ng aming items: 🎁\n• Rewards: 100 pts (o ang nakalistang points) · Free Delivery via J&T Express · ${REWARD_ORIGIN} · ${REWARD_ESTIMATED_DELIVERY}\n• Piso Deals: ${PISO_DEAL_PRICE_LABEL} · Free Delivery via J&T Express · ${PISO_DEAL_ORIGIN} · ${PISO_DEAL_ESTIMATED_DELIVERY}\n\nI-tap lang ang item, piliin ang Color/Size sa bottom sheet, at i-tap ang Proceed.${balLine}${addrLine} 🙏`,
    };
  }
  return {
    text: `Hi${hi}! Here's how our catalog works: 🎁\n• Rewards: 100 pts (or the item's listed points) · Free Delivery via J&T Express · ${REWARD_ORIGIN} · ${REWARD_ESTIMATED_DELIVERY}\n• Piso Deals: ${PISO_DEAL_PRICE_LABEL} · Free Delivery via J&T Express · ${PISO_DEAL_ORIGIN} · ${PISO_DEAL_ESTIMATED_DELIVERY}\n\nTap any item, choose your Color/Size in the confirmation sheet, and tap Proceed to confirm your delivery details.${balLine}${addrLine}`,
  };
}

function buildGiftCodeReply(lang: ReplyLanguage, displayName?: string): { text: string } {
  const hi = displayName ? `, ${displayName}` : '';
  if (lang === 'bis') {
    return {
      text: `Panalanginan ka sa Ginoo${hi}! Para maka-claim og Gift Code, adto lang sa Home tab ug pangitaa ang "Gift Code" card. I-type ang code nga gihatag sa atoang Seller sa community ug i-tap ang Claim aron madugangan dayon ang imong points! 🎁\n\nTip: Bantay lang sa atoang Messenger Group Chat para sa bag-ong Gift Codes.`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `God bless you${hi}! Para mag-claim ng Gift Code, pumunta sa Home tab at hanapin ang "Gift Code" card. I-type ang code mula sa ating Seller at i-tap ang Claim para agad madagdagan ang iyong points! 🎁\n\nTip: Abangan ang Messenger Group Chat para sa bagong Gift Codes.`,
    };
  }
  return {
    text: `Hi${hi}! To claim a Gift Code, scroll to the Gift Code card on your Home tab, enter a valid code shared by our Seller, and tap Claim to earn instant bonus points! 🎁\n\nKeep an eye on our Messenger Group Chat for fresh drops (each code has limited claims).`,
  };
}

function formatTop5List(entries: LeaderboardEntry[], lang: ReplyLanguage): string {
  const top5 = entries.slice(0, 5);
  if (top5.length === 0) return '';
  const heading =
    lang === 'bis'
      ? '\n\n🏆 Live Top 5 Leaderboard:'
      : lang === 'tl'
        ? '\n\n🏆 Live Top 5 Leaderboard:'
        : '\n\n🏆 Live Top 5 Leaderboard:';
  const rows = top5.map((entry) => {
    const cleanName = resolveDisplayNameWithLeadership({
      phoneNumber: entry.phone_number,
      rawName: entry.display_name,
    });
    return `${entry.rank_position}. ${cleanName} (${entry.rank_name}) — ${entry.available_points.toLocaleString()} pts`;
  });
  return `${heading}\n${rows.join('\n')}`;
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
        text: `Ako ang PINDUODUO PH Customer Service helper${hi}! 🙏 Makatabang ko sa imong live points & Top 5 Leaderboard, Piso Deals (${PISO_DEAL_PRICE_LABEL}), Rewards (100 pts), Daily Check-In (6:00 AM–11:59 PM PH time), Gift Codes, J&T Express order tracking, password reset help, ug info sa atoang founders. Pangutana lang bisan unsa!`,
      };
    }
    return {
      text: `I'm your friendly PINDUODUO PH Customer Service assistant${hi}! 🙏 I can help with your live points & Top 5 Leaderboard, Piso Deals (${PISO_DEAL_PRICE_LABEL} / Manila ${PISO_DEAL_ESTIMATED_DELIVERY}), Rewards (100 pts / China & Korea ${REWARD_ESTIMATED_DELIVERY}), Daily Check-In (6:00 AM–11:59 PM PH time), Gift Codes, J&T Express tracking, password recovery, and our founders.`,
    };
  }

  if (q.includes('salamat') || q.includes('thank') || q.includes('ty')) {
    if (lang === 'bis') {
      return {
        text: `Walay sapayan${hi}! Panalanginan ka sa Ginoo! 🙏 Naa ra ko diri anytime kung naa pa kay pangutana. Amping ug maayong adlaw!`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Walang anuman${hi}! God bless you! 🙏 Nandito lang ako anytime kung may kailangan ka pang itanong. Ingat at magandang araw!`,
      };
    }
    return {
      text: `You're very welcome${hi}! God bless you! 🙏 I'm right here anytime you need help with Piso Deals, Rewards, Daily Check-In, or your orders.`,
    };
  }

  if (q.includes('bye') || q.includes('ingat') || q.includes('amping') || q.includes('ampig')) {
    if (lang === 'bis') {
      return {
        text: `Amping kanunay${hi}! Panalanginan ka sa Ginoo! 🙏 Balik lang kung naa kay pangutana.`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Ingat ka palagi${hi}! God bless you! 🙏 Balik ka lang kung may kailangan ka.`,
      };
    }
    return {
      text: `Take care and have a blessed day${hi}! 🙏 Feel free to message anytime you need help.`,
    };
  }

  const quickStatus = ctx
    ? lang === 'bis'
      ? ` Naa kay ${ctx.profile.available_points.toLocaleString()} available pts karon.`
      : lang === 'tl'
        ? ` Mayroon kang ${ctx.profile.available_points.toLocaleString()} available pts ngayon.`
        : ` You currently have ${ctx.profile.available_points.toLocaleString()} available pts.`
    : '';

  if (lang === 'bis') {
    return {
      text: `Maayong adlaw${hi}! OK ra kaayo ko ug andam motabang nimo! Panalanginan ka sa Ginoo! 🙏${quickStatus}\n\nUnsay imong pangutana karon? Pwede ka mangutana bahin sa Piso Deals (${PISO_DEAL_PRICE_LABEL}), Rewards (100 pts), Daily Check-In, Gift Codes, orders, o Top 5 Leaderboard.`,
    };
  }
  if (lang === 'tl') {
    return {
      text: `Magandang araw${hi}! Mabuti naman ako at handang tumulong! God bless you! 🙏${quickStatus}\n\nPaano kita matutulungan ngayon? Pwede mong itanong ang tungkol sa Piso Deals (${PISO_DEAL_PRICE_LABEL}), Rewards (100 pts), Daily Check-In, Gift Codes, orders, o Top 5 Leaderboard.`,
    };
  }
  return {
    text: `Hello${hi}! I'm doing great and happy to help! God bless you! 🙏${quickStatus}\n\nHow can I assist you today? Feel free to ask about Piso Deals (${PISO_DEAL_PRICE_LABEL}), Rewards (100 pts), Daily Check-In, Gift Codes, order tracking, or the Top 5 Leaderboard!`,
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
        text: `Maayong adlaw! Panalanginan ka sa Ginoo! 🙏\n\nAron maka-register, i-tap lang ang "Register as a Member" sa Sign In screen, ibutang ang imong full name, active mobile number, ug password (minimum 6 characters). Pwede na dayon ka mag-Daily Check-In (6:00 AM–11:59 PM PH time) ug mo-redeem og rewards!`,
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

  if (isPisoDealQuery(q)) {
    return buildPisoDealsReply(lang);
  }

  if (isGiftCodeQuery(q)) {
    return buildGiftCodeReply(lang);
  }

  if (q.includes('check') || q.includes('daily') || q.includes('2-10') || q.includes('2–10')) {
    if (lang === 'bis') {
      return {
        text: `Panalanginan ka sa Ginoo! 🙏 Human ka maka-Sign In, pwede ka mo-claim sa Daily Check-In (2–10 random pts) kausa matag adlaw sulod sa 6:00 AM–11:59 PM PH time. Kung 12:00 AM–5:59 AM pa, naa siyay live countdown paingon sa 6:00 AM!`,
      };
    }
    return {
      text: `God bless you! 🙏 Once signed in, you can claim Daily Check-In (2–10 random pts) once per day during the 6:00 AM–11:59 PM PH time window. Between 12:00 AM–5:59 AM PH time, a live countdown shows when it opens at 6:00 AM!`,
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

  if (isCasualChatOrGreeting(q)) {
    return buildCasualReply(query, lang);
  }

  return {
    showMessengerCta: true,
    text:
      lang === 'bis'
        ? `Maayong adlaw! Panalanginan ka sa Ginoo! 🙏\n\nMakatabang ko sa password recovery, pag-register, Daily Check-In (6:00 AM–11:59 PM PH time), Piso Deals (${PISO_DEAL_PRICE_LABEL}), Rewards (100 pts), Gift Codes, ug founder info. Kung kinahanglan nimo og tabang gikan sa Seller, i-tap lang ang Messenger Group Chat sa ubos (ayaw i-post ang imong password sa public chat).`
        : lang === 'tl'
          ? `Magandang araw! God bless you! 🙏\n\nMakakatulong ako sa password recovery, registration, Daily Check-In (6:00 AM–11:59 PM PH time), Piso Deals (${PISO_DEAL_PRICE_LABEL}), Rewards (100 pts), Gift Codes, at founder info. Kung kailangan mo ng tulong mula sa Seller, i-tap ang Messenger Group Chat sa ibaba (huwag i-post ang password sa public chat).`
          : `God bless you! 🙏 I can help with password recovery, registration, Daily Check-In (6:00 AM–11:59 PM PH time), Piso Deals (${PISO_DEAL_PRICE_LABEL}), Rewards (100 pts), Gift Codes, and founder info. For direct assistance from our Seller, tap the Messenger Group Chat button below (never post your password publicly).`,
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
  const nextRank = sortedRanks.find((r) => r.min_points > ctx.profile.lifetime_points) ?? null;

  // Leadership / Owners / Founders
  if (isLeadershipQuery(q)) {
    return buildLeadershipReply(lang, displayName);
  }

  // Gift Codes
  if (isGiftCodeQuery(q)) {
    return buildGiftCodeReply(lang, displayName);
  }

  // Piso Deals (₱40 / Ships from Manila / Estimated 5–7 days)
  if (isPisoDealQuery(q) && !q.includes('order')) {
    return buildPisoDealsReply(lang, displayName);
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
          text: `Maayong kadlawon, ${displayName}! Panalanginan ka sa Ginoo! 🙏\n\nSirado pa ang Daily Check-In gikan 12:00 AM–5:59 AM PH time. Mo-open kini sa 6:00 AM PH time!\nLive countdown: ${ctx.checkInCountdown} na lang.`,
        };
      }
      if (lang === 'tl') {
        return {
          text: `Magandang madaling araw, ${displayName}! God bless you! 🙏\n\nSarado pa ang Daily Check-In mula 12:00 AM–5:59 AM PH time. Magbubukas ito ng 6:00 AM PH time!\nLive countdown: ${ctx.checkInCountdown} na lang.`,
        };
      }
      return {
        text: `Hi ${displayName}, God bless you! 🙏 Daily Check-In is closed during the overnight window (12:00 AM–5:59 AM PH time). It automatically opens at 6:00 AM PH time!\nLive countdown: ${ctx.checkInCountdown} remaining.`,
      };
    }

    if (state === 'checked_in') {
      const rewardNote = ctx.lastCheckInPoints !== null ? ` (+${ctx.lastCheckInPoints} pts)` : '';
      if (lang === 'bis') {
        return {
          text: `Maayong adlaw, ${displayName}! Panalanginan ka sa Ginoo! 🙏\n\nChecked In Today na ka${rewardNote}! Kausa matag adlaw ra ang Daily Check-In (6:00 AM–11:59 PM PH time). Mo-open na pud kini ugma sa 6:00 AM PH time!`,
        };
      }
      if (lang === 'tl') {
        return {
          text: `Magandang araw, ${displayName}! God bless you! 🙏\n\nChecked In Today ka na${rewardNote}! Isang beses lang bawat araw ang Daily Check-In (6:00 AM–11:59 PM PH time). Magbubukas muli ito bukas ng 6:00 AM PH time!`,
        };
      }
      return {
        text: `Hi ${displayName}, God bless you! 🙏 You've already Checked In Today${rewardNote}! Daily Check-In is open once per day from 6:00 AM–11:59 PM PH time, and unlocks again tomorrow at 6:00 AM PH time.`,
      };
    }

    if (lang === 'bis') {
      return {
        text: `Maayong adlaw, ${displayName}! Panalanginan ka sa Ginoo! 🙏\n\nBukas na ang imong Daily Check-In karon (6:00 AM–11:59 PM PH time)! I-tap lang ang "Daily Check-In (2–10 random pts)" sa Home tab aron makakuha og surprise bonus points! 🎉`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Magandang araw, ${displayName}! God bless you! 🙏\n\nBukas na ang iyong Daily Check-In ngayon (6:00 AM–11:59 PM PH time)! I-tap lang ang "Daily Check-In (2–10 random pts)" sa Home tab para makakuha ng surprise bonus points! 🎉`,
      };
    }
    return {
      text: `Hi ${displayName}, God bless you! 🙏 Your Daily Check-In is OPEN right now (6:00 AM–11:59 PM PH time)! Tap "Daily Check-In (2–10 random pts)" on your Home tab to claim your surprise bonus! 🎉`,
    };
  }

  // Orders, Tracking, J&T Express & Delivery ETA
  if (
    q.includes('order') ||
    q.includes('track') ||
    q.includes('ship') ||
    q.includes('deliver') ||
    q.includes('courier') ||
    q.includes('j&t') ||
    q.includes('jnt') ||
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
    q.includes('araw')
  ) {
    const etaGuideEn = `• Piso Deals (${PISO_DEAL_PRICE_LABEL}): ${PISO_DEAL_ORIGIN}, ${PISO_DEAL_ESTIMATED_DELIVERY} (Free Delivery via J&T Express)\n• Rewards: ${REWARD_ORIGIN}, ${REWARD_ESTIMATED_DELIVERY} (Free Delivery via J&T Express)`;

    if (ctx.orders.length === 0) {
      if (lang === 'bis') {
        return {
          text: `Panalanginan ka sa Ginoo, ${displayName}! Wala pa kay order nga narekord karon.\n\nDelivery guide:\n${etaGuideEn}\n\nKung maka-redeem na ka, makita nimo ang live tracking ug Seller-entered waybill sulod sa My Orders! 🙏`,
        };
      }
      if (lang === 'tl') {
        return {
          text: `God bless you, ${displayName}! Wala ka pang order na naitala sa ngayon.\n\nDelivery guide:\n${etaGuideEn}\n\nKapag nag-order ka na, makikita mo ang live tracking at Seller-entered waybill sa My Orders! 🙏`,
        };
      }
      return {
        text: `God bless you, ${displayName}! You have 0 orders recorded right now.\n\nDelivery guide:\n${etaGuideEn}\n\nOnce you place an order, you can follow live J&T Express tracking updates from our Seller inside My Orders.`,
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
        ? 'Wala pay gi-enter nga tracking number ang Seller.'
        : lang === 'tl'
          ? 'Wala pang nailalagay na tracking number ang Seller.'
          : 'Waiting for Seller update on the waybill number.';

    if (lang === 'bis') {
      return {
        showMessengerCta: !latest.tracking_number,
        text: `Panalanginan ka sa Ginoo, ${displayName}! Naa kay ${ctx.orders.length} ka order.\n\nPinakabag-ong order: ${latest.order_number}\nStatus: ${latest.status} (${latestStep})\nTracking: ${trackingInfo}\n\n${etaGuideEn}\n\nI-tap lang ang order card sa "My Orders" para makita ang full live Parcel Tracking timeline! 🙏`,
      };
    }
    if (lang === 'tl') {
      return {
        showMessengerCta: !latest.tracking_number,
        text: `God bless you, ${displayName}! Mayroon kang ${ctx.orders.length} order.\n\nPinakabagong order: ${latest.order_number}\nStatus: ${latest.status} (${latestStep})\nTracking: ${trackingInfo}\n\n${etaGuideEn}\n\nI-tap lang ang order card sa "My Orders" para makita ang buong live Parcel Tracking timeline! 🙏`,
      };
    }
    return {
      showMessengerCta: !latest.tracking_number,
      text: `God bless you, ${displayName}! You have ${ctx.orders.length} order${ctx.orders.length === 1 ? '' : 's'}.\n\nLatest order: ${latest.order_number}\nStatus: ${latest.status} (${latestStep})\nTracking: ${trackingInfo}\n\n${etaGuideEn}\n\nTap your order inside "My Orders" anytime to view the full live Parcel Tracking timeline!`,
    };
  }

  // Points Balance & Top 5 Leaderboard
  if (
    q.includes('point') ||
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
      ? `\n• Your leaderboard rank: #${ctx.myRank.rank_position} of ${ctx.myRank.total_ranked_members}`
      : '';
    const top5Block = formatTop5List(ctx.leaderboard ?? [], lang);

    if (lang === 'bis') {
      return {
        text: `Panalanginan ka sa Ginoo, ${displayName}! Nia ang imong live points summary:\n• Available points: ${ctx.profile.available_points.toLocaleString()} pts\n• Lifetime earned: ${ctx.profile.lifetime_points.toLocaleString()} pts (${ctx.currentRank?.name ?? 'Bronze'} tier)\n• Total redeemed: ${ctx.profile.redeemed_points.toLocaleString()} pts${lbPosLine}\n\n${progressText}${top5Block} 🙏`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `God bless you, ${displayName}! Narito ang iyong live points summary:\n• Available points: ${ctx.profile.available_points.toLocaleString()} pts\n• Lifetime earned: ${ctx.profile.lifetime_points.toLocaleString()} pts (${ctx.currentRank?.name ?? 'Bronze'} tier)\n• Total redeemed: ${ctx.profile.redeemed_points.toLocaleString()} pts${lbPosLine}\n\n${progressText}${top5Block} 🙏`,
      };
    }
    return {
      text: `God bless you, ${displayName}! Here's your live points summary:\n• Available points: ${ctx.profile.available_points.toLocaleString()} pts\n• Lifetime earned: ${ctx.profile.lifetime_points.toLocaleString()} pts (${ctx.currentRank?.name ?? 'Bronze'} tier)\n• Redeemed total: ${ctx.profile.redeemed_points.toLocaleString()} pts${lbPosLine}\n\n${progressText}${top5Block}`,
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
        text: `Panalanginan ka sa Ginoo, ${displayName}! Naa tay ${ctx.activeActivitiesCount} ka active photo/video task karon. Pagpili lang og litrato o video gikan sa imong device gallery (max 1 MB photo; max 15 MB video). Ang reward points madawat kausa human i-review ug i-approve sa Seller. 🙏`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `God bless you, ${displayName}! Mayroon tayong ${ctx.activeActivitiesCount} active photo/video task ngayon. Pumili lang ng larawan o video mula sa iyong device gallery (max 1 MB photo; max 15 MB video). Ibinibigay ang reward points isang beses pagkatapos i-review at i-approve ng Seller. 🙏`,
      };
    }
    return {
      text: `God bless you, ${displayName}! There ${ctx.activeActivitiesCount === 1 ? 'is' : 'are'} currently ${ctx.activeActivitiesCount} active photo/video task${
        ctx.activeActivitiesCount === 1 ? '' : 's'
      }. Pick a photo or video from your gallery (1 MB max photo; 15 MB max video). Rewards are paid once after Seller Review and approval.`,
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
        text: `Naa kay ${ctx.unreadNotifications} ka unread notification karon, ${displayName}. I-tap lang ang bell icon sa taas nga tuo aron makita ang mga updates gikan sa Seller. God bless you! 🙏`,
      };
    }
    if (lang === 'tl') {
      return {
        text: `Mayroon kang ${ctx.unreadNotifications} unread notification ngayon, ${displayName}. I-tap lang ang bell icon sa itaas na kanan para makita ang mga updates mula sa Seller. God bless you! 🙏`,
      };
    }
    return {
      text: `You currently have ${ctx.unreadNotifications} unread notification${
        ctx.unreadNotifications === 1 ? '' : 's'
      }, ${displayName}. Tap the bell icon in the top-right header to view Seller updates and announcements. God bless you!`,
    };
  }

  // Natural Greetings / Casual Chat
  if (isCasualChatOrGreeting(q)) {
    return buildCasualReply(query, lang, displayName, ctx);
  }

  // Warm helpful fallback with Messenger Group Chat link
  if (lang === 'bis') {
    return {
      showMessengerCta: true,
      text: `Salamat sa imong mensahe, ${displayName}! Panalanginan ka sa Ginoo! 🙏\n\nMakatabang ko sa:\n• Piso Deals (${PISO_DEAL_PRICE_LABEL} · ${PISO_DEAL_ORIGIN} · ${PISO_DEAL_ESTIMATED_DELIVERY})\n• Rewards (100 pts · ${REWARD_ORIGIN} · ${REWARD_ESTIMATED_DELIVERY})\n• Daily Check-In (6:00 AM–11:59 PM PH time)\n• Gift Codes, live points (${ctx.profile.available_points.toLocaleString()} pts), Top 5 Leaderboard, & order tracking\n\nKung kinahanglan nimo og diretso nga tabang gikan sa Seller, i-tap lang ang "Open Messenger Group Chat" sa ubos!`,
    };
  }
  if (lang === 'tl') {
    return {
      showMessengerCta: true,
      text: `Salamat sa iyong mensahe, ${displayName}! God bless you! 🙏\n\nMakakatulong ako sa:\n• Piso Deals (${PISO_DEAL_PRICE_LABEL} · ${PISO_DEAL_ORIGIN} · ${PISO_DEAL_ESTIMATED_DELIVERY})\n• Rewards (100 pts · ${REWARD_ORIGIN} · ${REWARD_ESTIMATED_DELIVERY})\n• Daily Check-In (6:00 AM–11:59 PM PH time)\n• Gift Codes, live points (${ctx.profile.available_points.toLocaleString()} pts), Top 5 Leaderboard, at order tracking\n\nKung kailangan mo ng direktang tulong mula sa Seller, i-tap lang ang "Open Messenger Group Chat" sa ibaba!`,
    };
  }
  return {
    showMessengerCta: true,
    text: `Thank you for reaching out, ${displayName}! God bless you! 🙏\n\nI can help with:\n• Piso Deals (${PISO_DEAL_PRICE_LABEL} · ${PISO_DEAL_ORIGIN} · ${PISO_DEAL_ESTIMATED_DELIVERY})\n• Rewards (100 pts · ${REWARD_ORIGIN} · ${REWARD_ESTIMATED_DELIVERY})\n• Daily Check-In (6:00 AM–11:59 PM PH time)\n• Gift Codes, live points (${ctx.profile.available_points.toLocaleString()} pts), Top 5 Leaderboard, & J&T Express tracking\n\nFor account changes or direct assistance from our Seller, tap "Open Messenger Group Chat" below!`,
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
        ? `God bless you! Welcome to PINDUODUO PH Customer Service. 🙏\nPwede ka mangutana sa Bisaya, Tagalog, or English about Piso Deals (${PISO_DEAL_PRICE_LABEL}), Rewards (100 pts), Daily Check-In (6:00 AM–11:59 PM PH time), registration, or password recovery.`
        : `God bless you! Welcome to PINDUODUO PH Customer Service. 🙏\nAsk me anything in Bisaya, Tagalog, or English—Piso Deals (${PISO_DEAL_PRICE_LABEL}), Rewards (100 pts), Daily Check-In (6:00 AM–11:59 PM PH time), Gift Codes, live points & Top 5 Leaderboard, order tracking, or Seller support!`,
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

    // Snappy natural typing indicator (900ms–1400ms)
    const delayMs = 900 + Math.random() * 500;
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
            text: 'Sorry, something went wrong while preparing a reply. Please try again or tap "Open Messenger Group Chat" below to reach our Seller directly. 🙏',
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
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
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
                {isGuest ? 'Password & store helper · Free support' : 'Live Seller helper · Free support'}
              </p>
            </div>
          </div>

          {/* Scrollable Messages Area */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-3.5 py-3.5 space-y-3 bg-[#FFF9F2]">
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
                placeholder={typing ? 'Waiting for reply…' : 'Ask anything (Bisaya, Tagalog, English)…'}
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
