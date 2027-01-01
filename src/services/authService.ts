import {
  type AppRoute,
  type LoginPayload,
  type RegisterMemberPayload,
  type ServiceResult,
  type UserProfile,
  type UserRole,
} from '../types/domain';
import {
  normalizePhilippinePhone,
  phoneToAuthEmail,
  resolveLoginIdentifier,
} from '../config/phoneAuth';
import { getSupabaseClient } from '../lib/supabase/client';

/**
 * Resolves the post-authentication dashboard route from a
 * server-verified profile role. Never infer `admin` from a phone number.
 */
export function resolveDashboardRouteForRole(role: UserRole): AppRoute {
  return role === 'admin' ? '/admin' : '/member';
}

export async function fetchVerifiedProfile(userId: string): Promise<ServiceResult<UserProfile>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      status: 'not_configured',
      data: null,
      message: 'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
    };
  }

  const fullSelect =
    '*, coins_balance, available_points, lifetime_points, welcome_voucher_claimed';
  const legacySelect =
    'id, phone_number, first_name, last_name, role, status, available_points, lifetime_points, redeemed_points, avatar_url, avatar_preset, bio, favorite_verse, created_at, updated_at';

  let { data, error } = await supabase
    .from('profiles')
    .select(fullSelect)
    .eq('id', userId)
    .maybeSingle();

  if (error && (error.code === '42703' || error.message.toLowerCase().includes('column'))) {
    const midSelect =
      'id, phone_number, first_name, last_name, role, status, available_points, coins_balance, referral_code, lifetime_points, redeemed_points, avatar_url, avatar_preset, bio, favorite_verse, created_at, updated_at';
    const midRetry = await supabase
      .from('profiles')
      .select(midSelect)
      .eq('id', userId)
      .maybeSingle();
    if (!midRetry.error) {
      data = midRetry.data ? { ...midRetry.data, welcome_voucher_claimed: false } : null;
      error = null;
    } else {
      const retry = await supabase
        .from('profiles')
        .select(legacySelect)
        .eq('id', userId)
        .maybeSingle();
      data = retry.data
        ? { ...retry.data, coins_balance: 0, referral_code: null, welcome_voucher_claimed: false }
        : null;
      error = retry.error;
    }
  }

  if (error) {
    const code = error.code ? `[${error.code}] ` : '';
    return {
      status: 'error',
      data: null,
      message:
        error.code === '42501'
          ? '[42501] Database permission error reading your profile. Run the latest table GRANT SQL snippet in Supabase.'
          : `${code}${error.message || 'Unable to load your verified account profile.'}`,
    };
  }

  if (!data) {
    return {
      status: 'error',
      data: null,
      message: 'Account profile was not found. Please contact support or verify the signup trigger.',
    };
  }

  const normalized = data as unknown as UserProfile;
  const coercedCoins = Number(normalized.coins_balance ?? 0);
  const coercedTickets = Number(normalized.ticket_balance ?? 0);
  const coercedAvailable = Number(normalized.available_points ?? 0);
  const coercedLifetime = Number(normalized.lifetime_points ?? 0);
  const coercedRedeemed = Number(normalized.redeemed_points ?? 0);
  return {
    status: 'success',
    data: {
      ...normalized,
      available_points: Number.isFinite(coercedAvailable) ? coercedAvailable : 0,
      coins_balance: Number.isFinite(coercedCoins) ? coercedCoins : 0,
      ticket_balance: Number.isFinite(coercedTickets) ? coercedTickets : 0,
      lifetime_points: Number.isFinite(coercedLifetime) ? coercedLifetime : 0,
      redeemed_points: Number.isFinite(coercedRedeemed) ? coercedRedeemed : 0,
      referral_code: normalized.referral_code ?? null,
      welcome_voucher_claimed: Boolean(normalized.welcome_voucher_claimed),
    },
  };
}

export async function loadCurrentSessionProfile(): Promise<{
  profile: UserProfile | null;
  errorMessage: string | null;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { profile: null, errorMessage: null };
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session?.user) {
    return { profile: null, errorMessage: null };
  }

  const profileResult = await fetchVerifiedProfile(sessionData.session.user.id);
  if (profileResult.status !== 'success' || !profileResult.data) {
    return { profile: null, errorMessage: profileResult.message ?? null };
  }

  if (profileResult.data.status !== 'active') {
    await supabase.auth.signOut();
    return {
      profile: null,
      errorMessage:
        profileResult.data.status === 'suspended'
          ? 'Your account is currently suspended. Contact program support for assistance.'
          : 'Your account is not active yet. Please contact program support for assistance.',
    };
  }

  return { profile: profileResult.data, errorMessage: null };
}

export async function signInWithCredentials(
  payload: LoginPayload,
): Promise<ServiceResult<{ profile: UserProfile; destination: AppRoute }>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      status: 'not_configured',
      data: null,
      message:
        'Supabase is not configured in this environment yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
    };
  }

  const resolved = resolveLoginIdentifier(payload.identifier);
  if (!resolved.authEmail) {
    return {
      status: 'error',
      data: null,
      message: resolved.isEmail
        ? 'Enter a valid email address.'
        : 'Enter a valid Philippine mobile number (e.g. 09XX XXX XXXX or +639XXXXXXXXX).',
    };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: resolved.authEmail,
    password: payload.password,
  });

  if (error || !data.user) {
    return {
      status: 'error',
      data: null,
      message:
        error?.message === 'Email not confirmed'
          ? 'Please disable "Confirm email" in Supabase Auth Settings so phone + password accounts can sign in immediately.'
          : error?.message || 'Invalid mobile number or password.',
    };
  }

  const profileResult = await fetchVerifiedProfile(data.user.id);
  if (profileResult.status !== 'success' || !profileResult.data) {
    await supabase.auth.signOut();
    return {
      status: 'error',
      data: null,
      message: profileResult.message ?? 'Could not verify your account role.',
    };
  }

  if (profileResult.data.status !== 'active') {
    await supabase.auth.signOut();
    return {
      status: 'error',
      data: null,
      message:
        profileResult.data.status === 'suspended'
          ? 'Your account has been suspended. Please contact support to review your access.'
          : 'Your account is not active yet. Please contact support to review your access.',
    };
  }

  return {
    status: 'success',
    data: {
      profile: profileResult.data,
      destination: resolveDashboardRouteForRole(profileResult.data.role),
    },
  };
}

export async function registerMemberAccount(
  payload: RegisterMemberPayload,
): Promise<ServiceResult<{ profile: UserProfile | null; needsConfirmation: boolean }>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      status: 'not_configured',
      data: null,
      message:
        'Supabase is not configured in this environment yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
    };
  }

  const normalizedPhone = normalizePhilippinePhone(payload.phoneNumber);
  if (!normalizedPhone) {
    return {
      status: 'error',
      data: null,
      message: 'Enter a valid Philippine mobile number (e.g. 0917 123 4567).',
    };
  }

  const authEmail = phoneToAuthEmail(normalizedPhone);

  // Never pass a `role` field from client registration; DB trigger enforces `member`.
  const { data, error } = await supabase.auth.signUp({
    email: authEmail,
    password: payload.password,
    options: {
      data: {
        first_name: payload.firstName.trim(),
        last_name: payload.lastName.trim(),
        phone_number: normalizedPhone,
      },
    },
  });

  if (error) {
    const friendlyMessage = error.message.toLowerCase().includes('already registered')
      ? 'This mobile number is already registered. Please sign in instead.'
      : error.message;
    return {
      status: 'error',
      data: null,
      message: friendlyMessage,
    };
  }

  if (!data.session || !data.user) {
    return {
      status: 'success',
      data: { profile: null, needsConfirmation: true },
      message:
        'Account created. In Supabase Auth → Providers → Email, turn OFF "Confirm email" so phone + password members can log in immediately.',
    };
  }

  const profileResult = await fetchVerifiedProfile(data.user.id);
  if (profileResult.status !== 'success' || !profileResult.data) {
    return {
      status: 'error',
      data: null,
      message:
        profileResult.message ??
        'Account created, but your profile could not be loaded yet. Please try signing in.',
    };
  }

  return {
    status: 'success',
    data: { profile: profileResult.data, needsConfirmation: false },
  };
}

export async function signOutSession(): Promise<ServiceResult<null>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { status: 'not_configured', data: null };
  }

  const { error } = await supabase.auth.signOut();
  if (error) {
    return { status: 'error', data: null, message: error.message };
  }

  return { status: 'success', data: null };
}
