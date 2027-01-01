import { useEffect, useRef, useState } from 'react';
import { fetchRewardsPromoShowcase } from '../../services/rewardsShowcaseService';
import { type RewardsPromoShowcase as RewardsPromoShowcaseData } from '../../types/domain';

const AUTO_SWIPE_INTERVAL_MS = 3500;
const SWIPE_THRESHOLD_PX = 36;

interface RewardsPromoShowcaseProps {
  previewData?: RewardsPromoShowcaseData | null;
}

export function RewardsPromoShowcase({ previewData }: RewardsPromoShowcaseProps) {
  const [showcase, setShowcase] = useState<RewardsPromoShowcaseData | null>(previewData ?? null);
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartXRef = useRef<number | null>(null);
  const isControlled = previewData !== undefined;

  useEffect(() => {
    if (isControlled) {
      setShowcase(previewData ?? null);
      return;
    }
    let mounted = true;
    void fetchRewardsPromoShowcase().then((res) => {
      if (!mounted) return;
      if (res.status === 'success' && res.data) {
        setShowcase(res.data);
      }
    });
    return () => {
      mounted = false;
    };
  }, [isControlled, previewData]);

  const leftPhotos = showcase?.left_photo_urls ?? [];
  const rightPhoto = showcase?.right_photo_url ?? null;

  useEffect(() => {
    if (activeIndex >= leftPhotos.length) {
      setActiveIndex(0);
    }
  }, [activeIndex, leftPhotos.length]);

  useEffect(() => {
    if (leftPhotos.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % leftPhotos.length);
    }, AUTO_SWIPE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [leftPhotos.length]);

  if (leftPhotos.length === 0 && !rightPhoto) {
    return null;
  }

  const handleTouchStart = (clientX: number) => {
    touchStartXRef.current = clientX;
  };

  const handleTouchEnd = (clientX: number) => {
    if (touchStartXRef.current === null || leftPhotos.length <= 1) {
      touchStartXRef.current = null;
      return;
    }
    const deltaX = clientX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(deltaX) < SWIPE_THRESHOLD_PX) return;
    if (deltaX < 0) {
      setActiveIndex((prev) => (prev + 1) % leftPhotos.length);
    } else {
      setActiveIndex((prev) => (prev - 1 + leftPhotos.length) % leftPhotos.length);
    }
  };

  return (
    <div
      className="grid grid-cols-2 gap-2.5 px-3 mb-3"
      aria-label="Promotional showcase"
    >
      {/* Left column: Auto-swiping carousel (up to 5 photos, 3.5s interval) */}
      <div
        className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-[#E9D3A1]/80 bg-[#FAF4EB] shadow-sm select-none touch-pan-y"
        onTouchStart={(e) => {
          if (e.touches.length === 1) handleTouchStart(e.touches[0].clientX);
        }}
        onTouchEnd={(e) => {
          if (e.changedTouches.length === 1) handleTouchEnd(e.changedTouches[0].clientX);
        }}
      >
        {leftPhotos.length > 0 ? (
          <>
            <div
              className="flex h-full w-full transition-transform duration-500 ease-out"
              style={{ transform: `translateX(-${activeIndex * 100}%)` }}
            >
              {leftPhotos.map((url, idx) => (
                <div key={`${url}-${idx}`} className="h-full w-full shrink-0">
                  <img
                    src={url}
                    alt={`Featured promo ${idx + 1}`}
                    loading={idx === 0 ? 'eager' : 'lazy'}
                    draggable={false}
                    className="h-full w-full object-cover"
                  />
                </div>
              ))}
            </div>

            {leftPhotos.length > 1 ? (
              <div
                className="pointer-events-auto absolute inset-x-0 bottom-2 flex items-center justify-center gap-1.5"
                role="tablist"
                aria-label="Promo slides"
              >
                {leftPhotos.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    role="tab"
                    aria-selected={idx === activeIndex}
                    aria-label={`Slide ${idx + 1}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      idx === activeIndex
                        ? 'w-4 bg-white shadow-sm'
                        : 'w-1.5 bg-white/55 hover:bg-white/80'
                    }`}
                  />
                ))}
              </div>
            ) : null}
          </>
        ) : (
          <div className="h-full w-full bg-[#F5EFE6]" aria-hidden="true" />
        )}
      </div>

      {/* Right column: Clean single static photo-only card (zero text overlay) */}
      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-[#E9D3A1]/80 bg-[#FAF4EB] shadow-sm">
        {rightPhoto ? (
          <img
            src={rightPhoto}
            alt="Featured promotion"
            loading="eager"
            draggable={false}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="h-full w-full bg-[#F5EFE6]" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}
