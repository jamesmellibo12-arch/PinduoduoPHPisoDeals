import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-react';
import { type BannerSlot } from '../../types/domain';
import { sanitizeExternalUrl } from '../../utils/urlSafety';

interface BannerCarouselProps {
  banners: BannerSlot[];
  loading: boolean;
}

export function BannerCarousel({ banners, loading }: BannerCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const touchStartX = useRef<number | null>(null);

  const slots = banners.filter((b) => b.is_active).slice(0, 5);

  useEffect(() => {
    if (activeIndex >= slots.length && slots.length > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, slots.length]);

  useEffect(() => {
    if (slots.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slots.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [slots.length]);

  if (loading) {
    return (
      <div className="h-[210px] aspect-[16/9.5] w-full animate-pulse rounded-2xl bg-[#EFEBE8]" />
    );
  }

  if (slots.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E9E4E1] bg-white px-6 py-8 text-center">
        <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-[#FAF5EA] text-[#A97E2F] border border-[#E8DAC0]">
          <ImageIcon className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="font-display text-[14px] font-semibold text-[#1A1615]">
          Promotional Banners (5 Slots)
        </p>
        <p className="mt-1 max-w-md text-[12px] text-[#827874]">
          No active banners are published yet. The Seller can configure up to 5 carousel slots in
          the Seller Console.
        </p>
      </div>
    );
  }

  const current = slots[activeIndex] ?? slots[0];
  const safeImageUrl = sanitizeExternalUrl(current.image_url);
  const safeTargetUrl = sanitizeExternalUrl(current.target_url);
  const imgBroken = !safeImageUrl || failedUrls[safeImageUrl];

  const handlePrev = () => setActiveIndex((prev) => (prev - 1 + slots.length) % slots.length);
  const handleNext = () => setActiveIndex((prev) => (prev + 1) % slots.length);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || slots.length <= 1) return;
    const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
    if (delta > 40) handlePrev();
    if (delta < -40) handleNext();
    touchStartX.current = null;
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative overflow-hidden rounded-2xl border border-[#E9E4E1] bg-[#7A0D1E] h-[210px] aspect-[16/9.5] w-full"
    >
      {!imgBroken && safeImageUrl ? (
        <img
          src={safeImageUrl}
          alt={current.title || `Promotion banner ${current.slot_number}`}
          referrerPolicy="no-referrer"
          onError={() => setFailedUrls((prev) => ({ ...prev, [safeImageUrl]: true }))}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <div className="h-full w-full bg-gradient-to-br from-[#8F0E21] via-[#B8142C] to-[#590814]" />
      )}

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />

      <div className="absolute inset-x-0 bottom-0 p-4 text-white">
        <p className="text-[11px] font-semibold tracking-[0.12em] text-[#E6C782]">
          Featured · Slot {current.slot_number}
        </p>
        {current.title ? (
          <h3 className="mt-1 font-display text-[18px] font-bold leading-tight">
            {current.title}
          </h3>
        ) : null}
        {current.subtitle ? (
          <p className="mt-1 line-clamp-2 text-[12px] text-white/85">
            {current.subtitle}
          </p>
        ) : null}
        {safeTargetUrl ? (
          <a
            href={safeTargetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pointer-events-auto mt-2.5 inline-flex min-h-[34px] items-center rounded-lg bg-white px-3 text-[12px] font-semibold text-[#990F23] hover:bg-[#FAF5EA] transition-colors"
          >
            Open offer
          </a>
        ) : null}
      </div>

      {slots.length > 1 ? (
        <>
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous banner"
            className="absolute left-2.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-black/35 text-white hover:bg-black/55 transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next banner"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full bg-black/35 text-white hover:bg-black/55 transition-colors cursor-pointer"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <div className="absolute bottom-3 right-4 flex items-center gap-1.5">
            {slots.map((slot, index) => (
              <button
                key={slot.slot_number}
                type="button"
                aria-label={`View banner slot ${slot.slot_number}`}
                onClick={() => setActiveIndex(index)}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  index === activeIndex ? 'w-5 bg-[#E6C782]' : 'w-2 bg-white/50 hover:bg-white/80'
                }`}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
