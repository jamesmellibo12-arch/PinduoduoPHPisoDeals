import { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import {
  fetchPilikartPromoShowcase,
  fetchRewardsPromoShowcase,
} from '../../services/rewardsShowcaseService';
import {
  type PilikartPromoShowcase as PilikartPromoShowcaseData,
  type RewardsPromoShowcase as RewardsPromoShowcaseData,
} from '../../types/domain';

interface PromoShowcasePairProps {
  leftVideoUrl?: string | null;
  leftFallbackPhotoUrl?: string | null;
  rightPhotoUrl?: string | null;
  ariaLabel?: string;
  containerClassName?: string;
}

/**
 * Shared 2-column promotional showcase:
 * - Left: auto-fitting looping <video> with tiny corner mute/unmute toggle
 *   (falls back gracefully to leftFallbackPhotoUrl if video is empty or fails).
 * - Right: clean static photo-only card.
 */
export function PromoShowcasePair({
  leftVideoUrl,
  leftFallbackPhotoUrl,
  rightPhotoUrl,
  ariaLabel = 'Promotional showcase',
  containerClassName = 'grid grid-cols-2 gap-2.5 px-3 mb-3',
}: PromoShowcasePairProps) {
  const [muted, setMuted] = useState(true);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    setVideoFailed(false);
    setMuted(true);
  }, [leftVideoUrl]);

  const activeVideoUrl = leftVideoUrl && !videoFailed ? leftVideoUrl : null;
  const fallbackPhoto = !activeVideoUrl ? leftFallbackPhotoUrl ?? null : null;

  if (!activeVideoUrl && !fallbackPhoto && !rightPhotoUrl) {
    return null;
  }

  return (
    <div className={containerClassName} aria-label={ariaLabel}>
      {/* Left column: Auto-fitting looping video (with image fallback) */}
      <div
        className={`relative aspect-[4/4.2] w-full overflow-hidden rounded-2xl border border-[#E9D3A1]/85 shadow-sm select-none ${
          activeVideoUrl ? 'bg-black' : 'bg-[#F6EFE4]'
        }`}
      >
        {activeVideoUrl ? (
          <>
            <video
              key={activeVideoUrl}
              src={activeVideoUrl}
              autoPlay
              muted={muted}
              loop
              playsInline
              preload="metadata"
              onError={() => setVideoFailed(true)}
              className="h-full w-full bg-black object-contain object-center"
            />
            <button
              type="button"
              onClick={() => setMuted((prev) => !prev)}
              aria-label={muted ? 'Unmute showcase video' : 'Mute showcase video'}
              className="press-tactile absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full border border-white/40 bg-black/55 text-white backdrop-blur-xs hover:bg-black/75 cursor-pointer"
            >
              {muted ? (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </>
        ) : fallbackPhoto ? (
          <img
            src={fallbackPhoto}
            alt="Featured promo"
            loading="eager"
            draggable={false}
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <div className="h-full w-full bg-[#F6EFE4]" aria-hidden="true" />
        )}
      </div>

      {/* Right column: Clean single static photo-only card */}
      <div className="relative aspect-[4/4.2] w-full overflow-hidden rounded-2xl border border-[#E9D3A1]/80 bg-[#F6EFE4] shadow-sm">
        {rightPhotoUrl ? (
          <img
            src={rightPhotoUrl}
            alt="Featured promotion"
            loading="eager"
            draggable={false}
            className="h-full w-full object-cover object-center"
          />
        ) : (
          <div className="h-full w-full bg-[#F6EFE4]" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}

interface RewardsPromoShowcaseProps {
  previewData?: RewardsPromoShowcaseData | null;
}

export function RewardsPromoShowcase({ previewData }: RewardsPromoShowcaseProps) {
  const [showcase, setShowcase] = useState<RewardsPromoShowcaseData | null>(previewData ?? null);
  const isControlled = previewData !== undefined;

  useEffect(() => {
    if (isControlled) {
      setShowcase(previewData ?? null);
      return;
    }
    let mounted = true;
    const loadShowcase = () => {
      void fetchRewardsPromoShowcase().then((res) => {
        if (!mounted) return;
        if (res.status === 'success' && res.data) {
          setShowcase(res.data);
        }
      });
    };
    loadShowcase();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') loadShowcase();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', loadShowcase);
    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', loadShowcase);
    };
  }, [isControlled, previewData]);

  return (
    <PromoShowcasePair
      leftVideoUrl={showcase?.left_video_url ?? null}
      leftFallbackPhotoUrl={showcase?.left_photo_urls?.[0] ?? null}
      rightPhotoUrl={showcase?.right_photo_url ?? null}
      ariaLabel="Rewards promotional showcase"
      containerClassName="grid grid-cols-2 gap-2.5 px-3 mb-3"
    />
  );
}

interface PilikartPromoShowcaseProps {
  previewData?: PilikartPromoShowcaseData | null;
  containerClassName?: string;
}

export function PilikartPromoShowcase({
  previewData,
  containerClassName = 'grid grid-cols-2 gap-2.5 px-3 mb-3',
}: PilikartPromoShowcaseProps) {
  const [showcase, setShowcase] = useState<PilikartPromoShowcaseData | null>(previewData ?? null);
  const isControlled = previewData !== undefined;

  useEffect(() => {
    if (isControlled) {
      setShowcase(previewData ?? null);
      return;
    }
    let mounted = true;
    const loadShowcase = () => {
      void fetchPilikartPromoShowcase().then((res) => {
        if (!mounted) return;
        if (res.status === 'success' && res.data) {
          setShowcase(res.data);
        }
      });
    };
    loadShowcase();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') loadShowcase();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', loadShowcase);
    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', loadShowcase);
    };
  }, [isControlled, previewData]);

  return (
    <PromoShowcasePair
      leftVideoUrl={showcase?.left_video_url ?? null}
      rightPhotoUrl={showcase?.right_photo_url ?? null}
      ariaLabel="Pilikart Store promotional showcase"
      containerClassName={containerClassName}
    />
  );
}
