/**
 * Public client-side environment configuration for Supabase integration.
 * Only anon/publishable credentials belong here; never expose service_role keys.
 */
export interface SupabaseEnvConfig {
  url: string;
  anonKey: string;
  hasUrl: boolean;
  hasAnonKey: boolean;
  isConfigured: boolean;
  configurationError: string | null;
}

function isValidSupabaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      return Boolean(parsed.hostname);
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Checks whether a JWT-formatted key carries a privileged `service_role` claim
 * strictly in memory without logging or exposing the key value.
 */
function isServiceRoleKey(rawKey: string): boolean {
  if (rawKey.startsWith('sb_secret_')) {
    return true;
  }

  const segments = rawKey.split('.');
  if (segments.length !== 3) {
    return false;
  }

  try {
    const base64 = segments[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const decoded = atob(padded);
    const payload = JSON.parse(decoded) as { role?: unknown };
    return payload.role === 'service_role';
  } catch {
    return false;
  }
}

export function getSupabaseConfig(): SupabaseEnvConfig {
  const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  const hasUrl = Boolean(url);
  const hasAnonKey = Boolean(anonKey);

  if (!hasUrl && !hasAnonKey) {
    return {
      url: '',
      anonKey: '',
      hasUrl: false,
      hasAnonKey: false,
      isConfigured: false,
      configurationError: null,
    };
  }

  if (!hasUrl) {
    return {
      url: '',
      anonKey,
      hasUrl: false,
      hasAnonKey: true,
      isConfigured: false,
      configurationError: 'VITE_SUPABASE_URL is missing. Set both URL and anon key to connect.',
    };
  }

  if (!hasAnonKey) {
    return {
      url,
      anonKey: '',
      hasUrl: true,
      hasAnonKey: false,
      isConfigured: false,
      configurationError:
        'VITE_SUPABASE_ANON_KEY is missing. Set both URL and anon key to connect.',
    };
  }

  if (!isValidSupabaseUrl(url)) {
    return {
      url,
      anonKey,
      hasUrl: true,
      hasAnonKey: true,
      isConfigured: false,
      configurationError:
        'VITE_SUPABASE_URL is invalid. Use a valid https:// Supabase project URL.',
    };
  }

  if (isServiceRoleKey(anonKey)) {
    return {
      url: '',
      anonKey: '',
      hasUrl: true,
      hasAnonKey: true,
      isConfigured: false,
      configurationError:
        'Security error: a privileged service_role or secret key was detected in VITE_SUPABASE_ANON_KEY. Replace it with the public anon/publishable key only.',
    };
  }

  return {
    url,
    anonKey,
    hasUrl: true,
    hasAnonKey: true,
    isConfigured: true,
    configurationError: null,
  };
}

export const PLANNED_SUPABASE_TABLES = [
  {
    name: 'profiles',
    purpose: 'Accounts, verified role (member | admin), points, avatar, bio, and favorite verse.',
  },
  {
    name: 'membership_ranks',
    purpose: 'Bronze–Mythic tier thresholds and badge colors.',
  },
  {
    name: 'points_ledger',
    purpose: 'Append-only points earnings, redemptions, refunds, and Admin adjustments.',
  },
  {
    name: 'daily_check_ins',
    purpose: '24-hour rolling check-in logs awarding 2–10 random points.',
  },
  {
    name: 'products',
    purpose: 'Piso Deals, Freebies, and Rewards catalog with badge_label and sold_display.',
  },
  {
    name: 'product_images',
    purpose: 'Up to 5 ordered gallery photos per product with cover image flag.',
  },
  {
    name: 'product_variants',
    purpose: 'Optional size/color/SKU options and stock overrides per product.',
  },
  {
    name: 'orders',
    purpose: 'Redeemed orders, snapshots, tracking numbers, and delivery timeline.',
  },
  {
    name: 'shipping_addresses',
    purpose: 'Member Philippine delivery addresses used at checkout.',
  },
  {
    name: 'activities',
    purpose: 'Admin-published Photo & Video proof tasks.',
  },
  {
    name: 'activity_submissions',
    purpose: 'Member gallery proof entries and one-time payout review status.',
  },
  {
    name: 'freedom_messages',
    purpose: 'Realtime Freedom Chat messages (body, is_admin_badge, is_pinned).',
  },
  {
    name: 'daily_verse',
    purpose: 'Bible Verse of the Day card content (id = 1).',
  },
  {
    name: 'banners',
    purpose: '5-slot home carousel banners managed by Admins.',
  },
  {
    name: 'notifications',
    purpose: 'Member announcements and activity/order updates.',
  },
  {
    name: 'gift_codes',
    purpose: 'Admin-only gift codes (max 6 active) with reward points and claim caps.',
  },
  {
    name: 'gift_code_claims',
    purpose: 'Per-member atomic gift code claim records preventing duplicate redemptions.',
  },
  {
    name: 'popup_announcement',
    purpose: 'Festive Admin-editable pop-up announcement modal shown after the splash screen (id = 1).',
  },
  {
    name: 'app_audio_settings',
    purpose: 'Admin-editable background music settings, preset key, custom audio URL, and volume (id = 1).',
  },
  {
    name: 'admin_logs',
    purpose: 'Immutable audit trail of Admin actions.',
  },
] as const;

