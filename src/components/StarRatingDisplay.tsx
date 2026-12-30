import { Star } from 'lucide-react';

interface StarRatingDisplayProps {
  rating?: number | null;
  emoji?: string | null;
  size?: 'sm' | 'md';
  showNumeric?: boolean;
  className?: string;
}

/**
 * Renders 1–5 gold stars (#F5B301, supporting whole and .5 values) + numeric score + optional emoji.
 * Returns null whenever `rating` is unset so no fake ratings are ever invented.
 */
export function StarRatingDisplay({
  rating,
  emoji,
  size = 'sm',
  showNumeric = true,
  className = '',
}: StarRatingDisplayProps) {
  if (typeof rating !== 'number' || !Number.isFinite(rating) || rating < 1) {
    return null;
  }

  const clamped = Math.min(5, Math.max(1, Math.round(rating * 2) / 2));
  const iconClass = size === 'sm' ? 'h-3 w-3' : 'h-4 w-4';
  const textClass = size === 'sm' ? 'text-[10px]' : 'text-[12px]';
  const emojiClass = size === 'sm' ? 'text-[11px]' : 'text-[14px]';
  const formatted = Number.isInteger(clamped) ? `${clamped}.0` : clamped.toFixed(1);

  return (
    <span
      className={`inline-flex items-center gap-1 ${className}`}
      aria-label={`Rated ${formatted} out of 5 stars`}
    >
      <span className="inline-flex items-center gap-[1px]" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((index) => {
          const isFull = clamped >= index;
          const isHalf = !isFull && clamped >= index - 0.5;

          return (
            <span key={index} className={`relative inline-flex ${iconClass}`}>
              <Star className={`${iconClass} text-[#E2D9D0] fill-[#EFE9E2]`} />
              {isFull ? (
                <Star
                  className={`${iconClass} absolute inset-0 text-[#F5B301] fill-[#F5B301]`}
                />
              ) : isHalf ? (
                <span className="absolute inset-y-0 left-0 w-1/2 overflow-hidden">
                  <Star className={`${iconClass} text-[#F5B301] fill-[#F5B301]`} />
                </span>
              ) : null}
            </span>
          );
        })}
      </span>

      {showNumeric ? (
        <span className={`font-bold text-[#6B4F14] tabular-nums leading-none ${textClass}`}>
          {formatted}
        </span>
      ) : null}

      {emoji?.trim() ? (
        <span className={`leading-none ${emojiClass}`} aria-hidden="true">
          {emoji.trim()}
        </span>
      ) : null}
    </span>
  );
}
