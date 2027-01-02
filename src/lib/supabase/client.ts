import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseConfig } from './config';

export type SupabaseConnectionState =
  | 'not_configured'
  | 'invalid_config'
  | 'connected'
  | 'unauthorized'
  | 'unreachable';

export interface SupabaseConnectionStatus {
  state: SupabaseConnectionState;
  configured: boolean;
  reachable: boolean;
  message: string;
  checkedAt: string;
  httpStatus?: number;
}

/**
 * WebView-safe storage wrapper for Facebook Lite / Messenger in-app browsers,
 * which can block or throw on `window.localStorage` access.
 */
const memoryStorage = new Map<string, string>();

const safeAuthStorage = {
  getItem(key: string): string | null {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const val = window.localStorage.getItem(key);
        if (val !== null) return val;
      }
    } catch {
      // Fallback to sessionStorage in restricted WebViews
    }
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const val = window.sessionStorage.getItem(key);
        if (val !== null) return val;
      }
    } catch {
      // Fallback to memory storage
    }
    return memoryStorage.get(key) ?? null;
  },
  setItem(key: string, value: string): void {
    let persisted = false;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
        persisted = true;
      }
    } catch {
      // Fallback below
    }
    if (!persisted) {
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          window.sessionStorage.setItem(key, value);
          persisted = true;
        }
      } catch {
        // Fallback below
      }
    }
    memoryStorage.set(key, value);
  },
  removeItem(key: string): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore
    }
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.removeItem(key);
      }
    } catch {
      // Ignore
    }
    memoryStorage.delete(key);
  },
};

let cachedClient: SupabaseClient | null = null;
let cachedConfigFingerprint = '';
let initializationError: string | null = null;

/**
 * Lazily initializes and returns the singleton Supabase browser client.
 * Safely returns `null` when credentials are missing or invalid so the
 * application never crashes on boot.
 */
export function getSupabaseClient(): SupabaseClient | null {
  const config = getSupabaseConfig();

  if (!config.isConfigured) {
    cachedClient = null;
    cachedConfigFingerprint = '';
    initializationError = config.configurationError;
    return null;
  }

  const fingerprint = `${config.url}::${config.anonKey.length}`;
  if (cachedClient && cachedConfigFingerprint === fingerprint) {
    return cachedClient;
  }

  try {
    const monitoredFetch: typeof fetch = async (input, init) => {
      try {
        const res = await fetch(input, init);
        if (typeof window !== 'undefined' && navigator.onLine) {
          window.dispatchEvent(new Event('pdd:network-ok'));
        }
        return res;
      } catch (err) {
        const isAbort =
          (err instanceof DOMException && err.name === 'AbortError') ||
          (typeof err === 'object' &&
            err !== null &&
            'name' in err &&
            (err as { name?: string }).name === 'AbortError');
        if (!isAbort && typeof window !== 'undefined') {
          window.dispatchEvent(new Event('pdd:network-error'));
        }
        throw err;
      }
    };

    cachedClient = createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: safeAuthStorage,
      },
      global: {
        fetch: monitoredFetch,
      },
    });
    cachedConfigFingerprint = fingerprint;
    initializationError = null;
    return cachedClient;
  } catch (error) {
    cachedClient = null;
    cachedConfigFingerprint = '';
    initializationError =
      error instanceof Error && error.message
        ? 'Supabase client could not be initialized due to invalid configuration.'
        : 'Supabase client initialization failed.';
    return null;
  }
}

export function getSupabaseInitError(): string | null {
  return initializationError;
}

export function isSupabaseReady(): boolean {
  return getSupabaseClient() !== null;
}

/**
 * Performs a safe, read-only reachability check against the configured
 * Supabase project without querying application tables or exposing keys.
 */
export async function checkSupabaseConnection(): Promise<SupabaseConnectionStatus> {
  const checkedAt = new Date().toISOString();
  const config = getSupabaseConfig();

  if (!config.hasUrl && !config.hasAnonKey) {
    return {
      state: 'not_configured',
      configured: false,
      reachable: false,
      message:
        'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment.',
      checkedAt,
    };
  }

  if (!config.isConfigured) {
    return {
      state: 'invalid_config',
      configured: false,
      reachable: false,
      message: config.configurationError ?? 'Supabase configuration is incomplete or invalid.',
      checkedAt,
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      state: 'invalid_config',
      configured: false,
      reachable: false,
      message: initializationError ?? 'Supabase client failed to initialize safely.',
      checkedAt,
    };
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch(`${config.url}/auth/v1/health`, {
      method: 'GET',
      headers: {
        apikey: config.anonKey,
      },
      signal: controller.signal,
    });

    if (response.ok) {
      return {
        state: 'connected',
        configured: true,
        reachable: true,
        httpStatus: response.status,
        message: 'Supabase is configured and reachable.',
        checkedAt,
      };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        state: 'unauthorized',
        configured: true,
        reachable: true,
        httpStatus: response.status,
        message:
          'Supabase responded, but the provided anon/publishable key was rejected. Verify VITE_SUPABASE_ANON_KEY.',
        checkedAt,
      };
    }

    return {
      state: 'unreachable',
      configured: true,
      reachable: false,
      httpStatus: response.status,
      message: `Supabase health check returned HTTP ${response.status}. Verify the project status and URL.`,
      checkedAt,
    };
  } catch (error) {
    const isTimeout = error instanceof DOMException && error.name === 'AbortError';
    return {
      state: 'unreachable',
      configured: true,
      reachable: false,
      message: isTimeout
        ? 'Connection timed out while reaching Supabase. Verify your network and project URL.'
        : 'Unable to reach Supabase from the browser. Verify VITE_SUPABASE_URL and network access.',
      checkedAt,
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}
