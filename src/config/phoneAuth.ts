/**
 * Phone-number normalization and auth-alias mapping for Philippine numbers.
 *
 * Allows free-tier phone + password authentication using Supabase's
 * Email/Password Auth provider without requiring a paid SMS OTP service.
 * The real normalized phone number (+639XXXXXXXXX) is stored separately in
 * `raw_user_meta_data.phone_number` and `public.profiles.phone_number`.
 */
const PHONE_AUTH_DOMAIN = 'phone.pinduoduo.ph';

export function normalizePhilippinePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');

  // 09XXXXXXXXX (11 digits)
  if (/^09\d{9}$/.test(digits)) {
    return `+63${digits.slice(1)}`;
  }

  // 9XXXXXXXXX (10 digits)
  if (/^9\d{9}$/.test(digits)) {
    return `+63${digits}`;
  }

  // 639XXXXXXXXX (12 digits)
  if (/^639\d{9}$/.test(digits)) {
    return `+${digits}`;
  }

  return null;
}

export function formatPhoneDisplay(phone: string | null | undefined): string {
  if (!phone) return 'Not set';
  const normalized = normalizePhilippinePhone(phone);
  if (!normalized) return phone;
  // +639171234567 -> +63 917 123 4567
  const local = normalized.slice(3);
  return `+63 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
}

export function phoneToAuthEmail(normalizedPhone: string): string {
  const digits = normalizedPhone.replace(/\D/g, '');
  return `${digits}@${PHONE_AUTH_DOMAIN}`;
}

/**
 * Resolves a Login identifier into an Auth email:
 * - If it contains "@", treats it as a direct email (supports SQL-promoted Admin accounts).
 * - Otherwise normalizes it as a Philippine mobile number and maps to its phone alias.
 */
export function resolveLoginIdentifier(identifier: string): {
  authEmail: string | null;
  normalizedPhone: string | null;
  isEmail: boolean;
} {
  const trimmed = identifier.trim();
  if (!trimmed) {
    return { authEmail: null, normalizedPhone: null, isEmail: false };
  }

  if (trimmed.includes('@')) {
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
    return {
      authEmail: validEmail ? trimmed.toLowerCase() : null,
      normalizedPhone: null,
      isEmail: true,
    };
  }

  const normalizedPhone = normalizePhilippinePhone(trimmed);
  return {
    authEmail: normalizedPhone ? phoneToAuthEmail(normalizedPhone) : null,
    normalizedPhone,
    isEmail: false,
  };
}
