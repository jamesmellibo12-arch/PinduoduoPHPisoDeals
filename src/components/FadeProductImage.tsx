import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ShoppingBag } from 'lucide-react';

interface FadeProductImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  dimmed?: boolean;
  loading?: 'lazy' | 'eager';
  fallback?: ReactNode;
  onError?: () => void;
}

/**
 * Lightweight product thumbnail with a warm ivory (#F6EFE4) shimmer placeholder
 * that fades cleanly to opacity-100 once loaded, and shows a fallback icon on error.
 */
export function FadeProductImage({
  src,
  alt,
  className = '',
  dimmed = false,
  loading = 'lazy',
  fallback,
  onError,
}: FadeProductImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setLoaded(false);
      return;
    }
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  if (!src || failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#F6EFE4] text-[#B9AEA9]">
        {fallback ?? <ShoppingBag className="h-8 w-8" aria-hidden="true" />}
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#F6EFE4]">
      {!loaded ? (
        <div
          aria-hidden="true"
          className="skeleton-ivory absolute inset-0"
        />
      ) : null}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading={loading}
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={() => {
          setFailed(true);
          onError?.();
        }}
        className={`h-full w-full object-cover transition-opacity duration-300 ${
          loaded ? (dimmed ? 'opacity-75' : 'opacity-100') : 'opacity-0'
        } ${className}`}
      />
    </div>
  );
}
