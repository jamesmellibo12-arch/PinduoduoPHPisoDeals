import { useState } from 'react';
import { CheckCircle2, Download, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

export function PwaInstallCard() {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [infoOpen, setInfoOpen] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setJustInstalled(true);
        return;
      }
      setInfoOpen(true);
      return;
    }
    setInfoOpen(true);
  };

  if (isInstalled || justInstalled) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-[#CBE6DA] bg-[#F1FAF5] px-4 py-3 text-[13px] text-[#1B664B]">
        <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-display font-bold leading-tight">App Installed</p>
          <p className="text-[12px] text-[#2B7A5D]">
            PINDUODUO PH is ready on your home screen and always pulls live updates.
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <section className="rounded-2xl border border-[#E9D3A1] bg-gradient-to-br from-[#FFFDF9] via-[#FFF8EB] to-[#FFFDF9] p-4 card-featured-gold">
        <div className="flex flex-col gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E8C56E] bg-black shadow-xs overflow-hidden">
              <img
                src="/assets/pinduoduo-logo.png"
                alt="Pinduoduo PH"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <p className="font-display text-[15px] font-bold text-[#1A1615] leading-snug">
                Install PINDUODUO PH
              </p>
              <p className="text-[12px] text-[#6B5A47]">
                Optional home screen shortcut for faster access. Always updates live automatically.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleInstallClick()}
            className="press-tactile inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#B8142C] px-4 text-[13px] font-semibold text-white shadow-sm hover:bg-[#990F23] cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Install / Download App</span>
          </button>
        </div>
      </section>

      {/* Friendly confirmation dialog when browser doesn't expose beforeinstallprompt */}
      {infoOpen ? (
        <div
          className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-ready-title"
        >
          <div className="relative w-full max-w-[360px] rounded-2xl border border-[#E9D3A1] bg-white p-5 text-center space-y-4 shadow-xl">
            <button
              type="button"
              onClick={() => setInfoOpen(false)}
              aria-label="Close"
              className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg text-[#5E5552] hover:bg-[#F5F1EE] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#F1FAF5] text-[#1B664B]">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h3 id="pwa-ready-title" className="font-display text-[17px] font-bold text-[#1A1615]">
                Ready to Use Right Here
              </h3>
              <p className="text-[13px] text-[#5E5552] leading-relaxed">
                PINDUODUO PH is already ready to use right here and automatically updates live
                whenever new deals, banners, or rewards are posted.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setInfoOpen(false)}
              className="min-h-[42px] w-full rounded-xl bg-[#B8142C] text-[13px] font-semibold text-white hover:bg-[#990F23] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
