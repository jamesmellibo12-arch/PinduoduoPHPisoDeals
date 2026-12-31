import { type UserProfile } from '../types/domain';
import { resolveLeadershipInfo, type LeadershipInfo } from './leadership';

const ALLOWED_PUBLISHER_DIGITS = new Set([
  '09916127800',
  '639916127800',
  '09618768471',
  '639618768471',
]);

function digitsOnly(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw).replace(/\D/g, '');
}

/**
 * Extracts normalized digits from `profile.mobile_number`, falling back across
 * `phone_number`, `mobile`, `phone`, and `contact_number`.
 */
export function extractProfilePhoneDigits(profile: UserProfile | null | undefined): string {
  if (!profile) return '';
  const record = profile as unknown as Record<string, unknown>;
  const candidates = [
    record.mobile_number,
    record.phone_number,
    record.mobile,
    record.phone,
    record.contact_number,
  ];
  for (const c of candidates) {
    const d = digitsOnly(c);
    if (d) return d;
  }
  return '';
}

export function isAllowedPublisherPhone(raw?: string | null): boolean {
  const digits = digitsOnly(raw);
  if (!digits) return false;
  if (ALLOWED_PUBLISHER_DIGITS.has(digits)) return true;
  if (digits.length === 10 && digits.startsWith('9')) {
    return ALLOWED_PUBLISHER_DIGITS.has(`0${digits}`);
  }
  return false;
}

export function isFeedPublisherProfile(profile: UserProfile | null | undefined): boolean {
  const digits = extractProfilePhoneDigits(profile);
  return isAllowedPublisherPhone(digits);
}

export function getPublisherLeadershipInfo(
  phone?: string | null,
  fullName?: string | null,
): LeadershipInfo | null {
  const digits = digitsOnly(phone);
  if (digits === '09618768471' || digits === '639618768471' || digits === '9618768471') {
    return {
      roleTitle: 'Founder & CEO',
      displayNameFallback: 'Hwang Ji-hoon',
      normalizedPhone: '+639618768471',
      isCeo: true,
    };
  }
  if (digits === '09916127800' || digits === '639916127800' || digits === '9916127800') {
    return {
      roleTitle: 'Founder & Managing Director',
      displayNameFallback: 'James Mellibo',
      normalizedPhone: '+639916127800',
      isCeo: false,
    };
  }
  return resolveLeadershipInfo({ phoneNumber: phone, fullName });
}

export function getPublisherDisplayName(
  phone?: string | null,
  rawName?: string | null,
): string {
  const digits = digitsOnly(phone);
  const trimmed = (rawName ?? '').trim();
  if (digits === '09618768471' || digits === '639618768471' || digits === '9618768471') {
    return trimmed && trimmed.toLowerCase() !== 'member' ? trimmed : 'Hwang Ji-hoon';
  }
  if (digits === '09916127800' || digits === '639916127800' || digits === '9916127800') {
    return trimmed && trimmed.toLowerCase() !== 'member' ? trimmed : 'James Mellibo';
  }
  return trimmed || 'Founder';
}
