import { useEffect, useRef, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';

/**
 * Slim non-blocking gold-and-crimson banner at the very top of the mobile shell
 * shown when the device goes offline or a Supabase fetch fails.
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

    const handleNetworkOk = () => {
      if (navigator.onLine) {
        setIsOffline(false);
        setWeakConnection(false);
        clearRecoveryTimer();
      }
    };

    const handleNetworkError = () => {
      if (!navigator.onLine) {
        setIsOffline(true);
      } else {
        setWeakConnection(true);
        scheduleAutoClear();
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('pdd:network-ok', handleNetworkOk);
    window.addEventListener('pdd:network-error', handleNetworkError);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pdd:network-ok', handleNetworkOk);
      window.removeEventListener('pdd:network-error', handleNetworkError);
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
