import { normalizePhilippinePhone } from './phoneAuth';

export interface LeadershipInfo {
  roleTitle: string;
  displayNameFallback: string;
  normalizedPhone: string;
  isCeo: boolean;
}

const LEADERSHIP_BY_PHONE: Record<string, LeadershipInfo> = {
  '+639618768471': {
    roleTitle: 'Founder & CEO',
    displayNameFallback: 'Hwang Ji-hoon',
    normalizedPhone: '+639618768471',
    isCeo: true,
  },
  '+639916127800': {
    roleTitle: 'Founder & Managing Director',
    displayNameFallback: 'James Mellibo',
    normalizedPhone: '+639916127800',
    isCeo: false,
  },
};

const LEADERSHIP_BY_NAME: Record<string, LeadershipInfo> = {
  'hwang ji-hoon': LEADERSHIP_BY_PHONE['+639618768471'],
  'hwang jihoon': LEADERSHIP_BY_PHONE['+639618768471'],
  'james mellibo': LEADERSHIP_BY_PHONE['+639916127800'],
};

/**
 * Resolves official PINDUODUO PH leadership role metadata strictly from
 * normalized Philippine mobile numbers, with an exact full-name fallback
 * for public views (like Freedom Chat & Leaderboard) where phone numbers
 * are intentionally omitted for privacy.
 */
export function resolveLeadershipInfo(params: {
  phoneNumber?: string | null;
  fullName?: string | null;
}): LeadershipInfo | null {
  if (params.phoneNumber) {
    const normalized = normalizePhilippinePhone(params.phoneNumber);
    if (normalized && LEADERSHIP_BY_PHONE[normalized]) {
      return LEADERSHIP_BY_PHONE[normalized];
    }
  }

  if (params.fullName) {
    const cleaned = params.fullName.trim().toLowerCase().replace(/\s+/g, ' ');
    if (LEADERSHIP_BY_NAME[cleaned]) {
      return LEADERSHIP_BY_NAME[cleaned];
    }
  }

  return null;
}

/**
 * Ensures Hwang Ji-hoon's display name renders cleanly if his profile row
 * has an empty or generic "Member" display name.
 */
export function resolveDisplayNameWithLeadership(params: {
  phoneNumber?: string | null;
  rawName?: string | null;
}): string {
  const trimmed = (params.rawName ?? '').trim();
  const info = resolveLeadershipInfo({ phoneNumber: params.phoneNumber, fullName: trimmed });
  if (info && (!trimmed || trimmed.toLowerCase() === 'member')) {
    return info.displayNameFallback;
  }
  return trimmed || 'Member';
}
