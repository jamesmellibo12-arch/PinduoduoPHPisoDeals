import { useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

const INSTALL_DISMISSED_KEY = 'pdd_install_prompt_dismissed';

function hasDismissedInstallModal(): boolean {
  try {
    return window.sessionStorage.getItem(INSTALL_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function saveDismissedInstallModal(): void {
  try {
    window.sessionStorage.setItem(INSTALL_DISMISSED_KEY, '1');
  } catch {
    // Ignore storage restrictions in sandboxed WebViews
  }
}

interface PwaInstallModalProps {
  /** Only show after the 5-second splash screen has completed */
  ready: boolean;
}

/**
 * Clean, minimalist white confirmation dialog and floating top completion banner
 * inspired by Android system dialogs. Shown once per session after the splash screen
 * finishes when not yet running in standalone mode.
 *
 * Uses the real browser beforeinstallprompt API when available; never fakes an .apk
 * download and never displays "Open in Chrome" instructions.
 */
export function PwaInstallModal({ ready }: PwaInstallModalProps) {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? hasDismissedInstallModal() : false,
  );
  const [bannerOpen, setBannerOpen] = useState(false);
  const bannerTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!bannerOpen) return;
    bannerTimerRef.current = window.setTimeout(() => {
      setBannerOpen(false);
      bannerTimerRef.current = null;
    }, 5000);
    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = null;
      }
    };
  }, [bannerOpen]);

  const handleCancel = () => {
    saveDismissedInstallModal();
    setDismissed(true);
  };

  const handleInstall = async () => {
    if (isInstallable) {
      await install();
    }
    saveDismissedInstallModal();
    setDismissed(true);
    setBannerOpen(true);
  };

  const handleDismissBanner = () => {
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    setBannerOpen(false);
  };

  const showDialog = ready && !isInstalled && !dismissed;

  return (
    <>
      {showDialog ? (
        <div
          className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-[65] flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-dialog-title"
        >
          <div className="w-full max-w-[320px] rounded-3xl bg-white p-6 text-slate-900 shadow-2xl">
            <h2
              id="pwa-install-dialog-title"
              className="text-[19px] font-semibold tracking-tight text-slate-900"
            >
              Install PINDUODUO PH?
            </h2>
            <p className="mt-2.5 text-[14px] leading-relaxed text-slate-600">
              Add PINDUODUO PH – Piso Deals &amp; Freebies to your home screen for quick access
              and live updates.
            </p>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCancel}
                className="min-h-[40px] rounded-full px-4 text-[14px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleInstall()}
                className="min-h-[40px] rounded-full px-5 text-[14px] font-semibold text-[#B8142C] hover:bg-rose-50 cursor-pointer"
              >
                Install
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {bannerOpen ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[406px] z-[75] animate-fade-up"
        >
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-lg">
            <div className="flex items-center gap-3 min-w-0">
              <CheckCircle2
                className="h-5 w-5 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[14px] font-semibold leading-tight text-slate-900">
                  App ready
                </p>
                <p className="text-[12px] leading-tight text-slate-500 truncate">
                  PINDUODUO PH
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDismissBanner}
              className="shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold text-[#B8142C] hover:bg-rose-50 cursor-pointer"
            >
              Open
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
