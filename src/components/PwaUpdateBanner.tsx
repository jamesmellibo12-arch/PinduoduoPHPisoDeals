import { useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';

/**
 * Registers the network-first service worker (/sw.js) with updateViaCache: 'none'
 * so members never stay stuck on stale deployments.
 *
 * When a new SW version is installed or takes control after initial registration,
 * displays a subtle dismissible gold bar:
 * "Bag-ong update andam na — Tap to refresh"
 */
export function PwaUpdateBanner() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const hasReloadedRef = useRef(false);
  const hadInitialControllerRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let cancelled = false;
    let updateIntervalId: number | null = null;
    let registrationRef: ServiceWorkerRegistration | null = null;

    hadInitialControllerRef.current = Boolean(navigator.serviceWorker.controller);

    const markUpdateReady = (waiting?: ServiceWorker | null) => {
      if (cancelled) return;
      if (waiting) {
        waitingWorkerRef.current = waiting;
      }
      setDismissed(false);
      setUpdateAvailable(true);
    };

    const handleControllerChange = () => {
      // Skip the very first claim on initial install so users don't see a spurious banner
      if (!hadInitialControllerRef.current) {
        hadInitialControllerRef.current = true;
        return;
      }
      markUpdateReady(null);
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    const checkForUpdates = () => {
      registrationRef?.update().catch(() => {
        // Ignore offline/network errors during background update check
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
      }
    };

    const registerWorker = async () => {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js', {
          scope: '/',
          updateViaCache: 'none',
        });
        if (cancelled) return;
        registrationRef = reg;

        if (reg.waiting && hadInitialControllerRef.current) {
          markUpdateReady(reg.waiting);
        }

        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (
              installing.state === 'installed' &&
              navigator.serviceWorker.controller &&
              hadInitialControllerRef.current
            ) {
              markUpdateReady(installing);
            }
          });
        });

        // Immediately check for updates on load and periodically while open
        checkForUpdates();
        updateIntervalId = window.setInterval(checkForUpdates, 5 * 60 * 1000);
        document.addEventListener('visibilitychange', handleVisibilityChange);
      } catch {
        // Ignore registration errors in restricted WebViews / unsupported contexts
      }
    };

    if (document.readyState === 'complete') {
      void registerWorker();
    } else {
      window.addEventListener('load', () => void registerWorker(), { once: true });
    }

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (updateIntervalId !== null) {
        window.clearInterval(updateIntervalId);
      }
    };
  }, []);

  const handleRefresh = () => {
    if (hasReloadedRef.current) return;
    hasReloadedRef.current = true;

    const waiting = waitingWorkerRef.current;
    if (waiting) {
      try {
        waiting.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        // Ignore messaging error and reload directly
      }
    }

    // Clean single reload
    window.location.reload();
  };

  if (!updateAvailable || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-3 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[406px] z-[70] animate-fade-up"
    >
      <div className="flex items-center gap-2 rounded-2xl border border-[#C99B3B] bg-gradient-to-r from-[#FFF6DF] via-[#FBECC4] to-[#FFF6DF] px-3.5 py-2.5 shadow-[0_12px_28px_-10px_rgba(90,6,18,0.35)]">
        <button
          type="button"
          onClick={handleRefresh}
          className="flex flex-1 items-center gap-2 text-left text-[12px] font-bold text-[#5C1219] hover:text-[#8F0E21] cursor-pointer"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#B8142C] text-[#FFF5E4]">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="leading-tight">Bag-ong update andam na — Tap to refresh</span>
        </button>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss update notice"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#7A5922] hover:bg-black/5 cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
