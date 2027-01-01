import { useEffect, useRef, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';

function isMonitoredUrl(input: RequestInfo | URL): boolean {
  try {
    const raw =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    if (!raw) return false;
    if (raw.startsWith('/')) return true;
    const url = new URL(raw, window.location.origin);
    if (url.origin === window.location.origin) return true;
    return url.hostname.endsWith('supabase.co');
  } catch {
    return false;
  }
}

function isNetworkFetchError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DOMException && err.name === 'AbortError') return false;
  if (typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError') {
    return false;
  }
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed')
  );
}

/**
 * Slim non-blocking gold-and-crimson banner at the very top of the mobile shell
 * shown when the device goes offline or a same-origin / Supabase fetch fails.
 */
export function NetworkStatusBanner() {
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [weakConnection, setWeakConnection] = useState(false);
  const recoveryTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const clearRecoveryTimer = () => {
      if (recoveryTimerRef.current !== null) {
        window.clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
    };

    const scheduleAutoClear = () => {
      clearRecoveryTimer();
      recoveryTimerRef.current = window.setTimeout(() => {
        if (navigator.onLine) {
          setWeakConnection(false);
        }
        recoveryTimerRef.current = null;
      }, 6500);
    };

    const handleOffline = () => {
      clearRecoveryTimer();
      setIsOffline(true);
    };

    const handleOnline = () => {
      setIsOffline(false);
      setWeakConnection(false);
      clearRecoveryTimer();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    const originalFetch = window.fetch.bind(window);
    const wrappedFetch: typeof window.fetch = async (input, init) => {
      const monitored = isMonitoredUrl(input);
      try {
        const res = await originalFetch(input, init);
        if (monitored && navigator.onLine) {
          setIsOffline(false);
          setWeakConnection(false);
          clearRecoveryTimer();
        }
        return res;
      } catch (err) {
        if (monitored && isNetworkFetchError(err)) {
          if (!navigator.onLine) {
            setIsOffline(true);
          } else {
            setWeakConnection(true);
            scheduleAutoClear();
          }
        }
        throw err;
      }
    };

    window.fetch = wrappedFetch;

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.fetch = originalFetch;
      clearRecoveryTimer();
    };
  }, []);

  const visible = isOffline || weakConnection;
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed top-0 left-1/2 z-[90] w-full max-w-[430px] -translate-x-1/2 px-2.5 pt-[max(6px,env(safe-area-inset-top))]"
    >
      <div className="flex items-center justify-center gap-2 rounded-full border border-[#FFE59B]/80 bg-gradient-to-r from-[#7A0918] via-[#B8142C] to-[#7A0918] px-3.5 py-1.5 text-[11px] font-bold text-[#FFF7E6] shadow-[0_8px_20px_-6px_rgba(90,6,18,0.5)]">
        {isOffline ? (
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#FFE59B]" aria-hidden="true" />
        ) : (
          <RefreshCw
            className="h-3.5 w-3.5 shrink-0 animate-spin text-[#FFE59B]"
            aria-hidden="true"
          />
        )}
        <span className="truncate">Weak connection — retrying…</span>
      </div>
    </div>
  );
}
