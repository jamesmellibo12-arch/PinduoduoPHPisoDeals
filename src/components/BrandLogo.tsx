import { useState } from 'react';
import { BRAND_CONFIG } from '../config/brand';

interface BrandLogoProps {
  /** Overrides BRAND_CONFIG.officialLogoUrl if passed directly. */
  logoUrl?: string | null;
  tone?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Renders the original PINDUODUO PH logo inside a circular frame with a
 * subtle gold border and `object-contain` padding so the crown/ribbon and
 * original aspect ratio are never cropped or distorted.
 *
 * Falls back cleanly to the text wordmark only if the asset is missing.
 */
export function BrandLogo({
  logoUrl = BRAND_CONFIG.officialLogoUrl,
  tone = 'dark',
  size = 'md',
}: BrandLogoProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const frameSize =
    size === 'sm' ? 'h-9 w-9 p-0' : size === 'lg' ? 'h-14 w-14 p-0.5' : 'h-10 w-10 p-0';

  const textSize =
    size === 'sm' ? 'text-[14px]' : size === 'lg' ? 'text-[18px]' : 'text-[16px]';

  if (logoUrl && !imageFailed) {
    return (
      <span className="inline-flex items-center gap-2.5 shrink-0 whitespace-nowrap">
        <span
          className={`flex ${frameSize} shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#D4AF37] bg-[#FFFDF9]`}
        >
          <img
            src={logoUrl}
            alt={BRAND_CONFIG.fullName}
            decoding="sync"
            loading="eager"
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
            className="h-full w-full object-contain"
          />
        </span>
        <span
          className={`font-display font-extrabold tracking-tight whitespace-nowrap shrink-0 ${textSize} ${
            tone === 'light' ? 'text-white' : 'text-[var(--color-brand)]'
          }`}
        >
          {BRAND_CONFIG.shortName}
        </span>
      </span>
    );
  }

  return (
    <span
      className={`font-display font-extrabold tracking-tight whitespace-nowrap shrink-0 ${textSize} ${
        tone === 'light' ? 'text-white' : 'text-[var(--color-brand)]'
      }`}
    >
      {BRAND_CONFIG.shortName}
    </span>
  );
}
