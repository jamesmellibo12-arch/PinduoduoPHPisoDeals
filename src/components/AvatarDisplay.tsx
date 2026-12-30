import { useEffect, useState } from 'react';

export interface CartoonAvatarOption {
  id: string;
  label: string;
  bg: string;
  ring: string;
}

export const CARTOON_AVATARS: CartoonAvatarOption[] = [
  { id: 'sunny_bear', label: 'Honey Bear', bg: '#FDE8C8', ring: '#E5A952' },
  { id: 'lucky_cat', label: 'Lucky Cat', bg: '#FEE2E2', ring: '#D4414B' },
  { id: 'berry_bunny', label: 'Berry Bunny', bg: '#FCE7F3', ring: '#DB6C9A' },
  { id: 'golden_shiba', label: 'Golden Shiba', bg: '#FEF3C7', ring: '#D99A26' },
  { id: 'crimson_panda', label: 'Cute Panda', bg: '#F3F4F6', ring: '#8C1D2C' },
  { id: 'angel_chick', label: 'Sunny Chick', bg: '#FEF9C3', ring: '#CA8A04' },
  { id: 'sky_dolphin', label: 'Happy Whale', bg: '#E0F2FE', ring: '#2B8AC6' },
  { id: 'royal_fox', label: 'Royal Fox', bg: '#FFEDD5', ring: '#D4622A' },
];

function CartoonSvg({ id }: { id: string }) {
  switch (id) {
    case 'sunny_bear':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          <rect width="64" height="64" fill="#FDE8C8" />
          <circle cx="19" cy="19" r="9" fill="#B56E34" />
          <circle cx="19" cy="19" r="4.5" fill="#F3C196" />
          <circle cx="45" cy="19" r="9" fill="#B56E34" />
          <circle cx="45" cy="19" r="4.5" fill="#F3C196" />
          <circle cx="32" cy="35" r="19" fill="#C97E3D" />
          <ellipse cx="32" cy="40" rx="9" ry="7" fill="#FCE5C7" />
          <circle cx="25" cy="31" r="2.7" fill="#2A1B12" />
          <circle cx="39" cy="31" r="2.7" fill="#2A1B12" />
          <circle cx="26" cy="30" r="0.9" fill="#FFFFFF" />
          <circle cx="40" cy="30" r="0.9" fill="#FFFFFF" />
          <ellipse cx="32" cy="37" rx="3.2" ry="2.2" fill="#4A2A14" />
          <path d="M28 42 Q32 45 36 42" fill="none" stroke="#4A2A14" strokeWidth="2" strokeLinecap="round" />
          <circle cx="20" cy="38" r="3" fill="#F29E8E" opacity="0.55" />
          <circle cx="44" cy="38" r="3" fill="#F29E8E" opacity="0.55" />
        </svg>
      );
    case 'lucky_cat':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          <rect width="64" height="64" fill="#FEE2E2" />
          <path d="M16 30 L17 12 L29 22 Z" fill="#FFFFFF" stroke="#E5D5CE" strokeWidth="1.2" />
          <path d="M48 30 L47 12 L35 22 Z" fill="#FFFFFF" stroke="#E5D5CE" strokeWidth="1.2" />
          <path d="M19 26 L19 16 L26 22 Z" fill="#F58D9D" />
          <path d="M45 26 L45 16 L38 22 Z" fill="#F58D9D" />
          <ellipse cx="32" cy="36" rx="19" ry="17" fill="#FFFFFF" stroke="#E5D5CE" strokeWidth="1.2" />
          <path d="M26 21 Q32 25 38 21" fill="none" stroke="#D4AF37" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="32" cy="24" r="2.6" fill="#D4AF37" />
          <path d="M22 33 Q25 30 28 33" fill="none" stroke="#2D1E1E" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M36 33 Q39 30 42 33" fill="none" stroke="#2D1E1E" strokeWidth="2.3" strokeLinecap="round" />
          <ellipse cx="32" cy="38" rx="2.4" ry="1.8" fill="#E86477" />
          <path d="M28 41.5 Q30 43.5 32 41.5 Q34 43.5 36 41.5" fill="none" stroke="#2D1E1E" strokeWidth="1.8" strokeLinecap="round" />
          <rect x="20" y="48" width="24" height="6" rx="3" fill="#B8142C" />
          <circle cx="32" cy="51" r="3.4" fill="#F5C95B" stroke="#9B6E14" strokeWidth="0.9" />
          <circle cx="19" cy="38" r="3" fill="#F79CA8" opacity="0.6" />
          <circle cx="45" cy="38" r="3" fill="#F79CA8" opacity="0.6" />
        </svg>
      );
    case 'berry_bunny':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          <rect width="64" height="64" fill="#FCE7F3" />
          <ellipse cx="23" cy="18" rx="6.5" ry="14" transform="rotate(-10 23 18)" fill="#FFF8FB" stroke="#ECC6D9" strokeWidth="1.2" />
          <ellipse cx="23" cy="19" rx="3.4" ry="9.5" transform="rotate(-10 23 19)" fill="#F9A8D4" />
          <ellipse cx="41" cy="18" rx="6.5" ry="14" transform="rotate(10 41 18)" fill="#FFF8FB" stroke="#ECC6D9" strokeWidth="1.2" />
          <ellipse cx="41" cy="19" rx="3.4" ry="9.5" transform="rotate(10 41 19)" fill="#F9A8D4" />
          <ellipse cx="32" cy="39" rx="18" ry="16" fill="#FFF8FB" stroke="#ECC6D9" strokeWidth="1.2" />
          <circle cx="25" cy="36" r="2.6" fill="#3B202C" />
          <circle cx="39" cy="36" r="2.6" fill="#3B202C" />
          <circle cx="26" cy="35" r="0.9" fill="#FFFFFF" />
          <circle cx="40" cy="35" r="0.9" fill="#FFFFFF" />
          <ellipse cx="32" cy="41" rx="2.4" ry="1.8" fill="#EC4899" />
          <path d="M29 44 Q32 46.5 35 44" fill="none" stroke="#3B202C" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="20" cy="41" r="3.4" fill="#F9A8D4" opacity="0.65" />
          <circle cx="44" cy="41" r="3.4" fill="#F9A8D4" opacity="0.65" />
        </svg>
      );
    case 'golden_shiba':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          <rect width="64" height="64" fill="#FEF3C7" />
          <path d="M14 29 L17 13 L29 22 Z" fill="#D98A32" />
          <path d="M18 25 L19 16 L26 22 Z" fill="#FFF5DF" />
          <path d="M50 29 L47 13 L35 22 Z" fill="#D98A32" />
          <path d="M46 25 L45 16 L38 22 Z" fill="#FFF5DF" />
          <ellipse cx="32" cy="36" rx="19" ry="17" fill="#E69E45" />
          <path d="M16 38 Q16 52 32 52 Q48 52 48 38 Q42 36 32 33 Q22 36 16 38 Z" fill="#FFF7E6" />
          <ellipse cx="25" cy="27" rx="3" ry="1.7" fill="#FFF7E6" />
          <ellipse cx="39" cy="27" rx="3" ry="1.7" fill="#FFF7E6" />
          <circle cx="25" cy="33" r="2.6" fill="#2A1D12" />
          <circle cx="39" cy="33" r="2.6" fill="#2A1D12" />
          <circle cx="26" cy="32" r="0.9" fill="#FFFFFF" />
          <circle cx="40" cy="32" r="0.9" fill="#FFFFFF" />
          <ellipse cx="32" cy="39" rx="3" ry="2.2" fill="#2A1D12" />
          <path d="M27.5 43 Q30 46 32 43 Q34 46 36.5 43" fill="none" stroke="#2A1D12" strokeWidth="1.9" strokeLinecap="round" />
          <path d="M30.5 44.5 Q32 48.5 33.5 44.5" fill="#EF6C7C" />
        </svg>
      );
    case 'crimson_panda':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          <rect width="64" height="64" fill="#F3F4F6" />
          <circle cx="17" cy="20" r="8" fill="#262626" />
          <circle cx="47" cy="20" r="8" fill="#262626" />
          <ellipse cx="32" cy="37" rx="19" ry="17" fill="#FFFFFF" stroke="#E5E7EB" strokeWidth="1.2" />
          <ellipse cx="23" cy="35" rx="6" ry="5" transform="rotate(-14 23 35)" fill="#262626" />
          <ellipse cx="41" cy="35" rx="6" ry="5" transform="rotate(14 41 35)" fill="#262626" />
          <circle cx="24" cy="34.5" r="2.1" fill="#FFFFFF" />
          <circle cx="40" cy="34.5" r="2.1" fill="#FFFFFF" />
          <circle cx="24.5" cy="34.5" r="1.1" fill="#111827" />
          <circle cx="39.5" cy="34.5" r="1.1" fill="#111827" />
          <ellipse cx="32" cy="40" rx="2.8" ry="2" fill="#262626" />
          <path d="M28 43.5 Q32 46 36 43.5" fill="none" stroke="#262626" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="16" cy="42" r="3" fill="#F87171" opacity="0.45" />
          <circle cx="48" cy="42" r="3" fill="#F87171" opacity="0.45" />
          <path d="M24 20 L29 14 L32 18 L35 14 L40 20 Z" fill="#B8142C" stroke="#D4AF37" strokeWidth="1" />
        </svg>
      );
    case 'angel_chick':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          <rect width="64" height="64" fill="#FEF9C3" />
          <ellipse cx="32" cy="13" rx="10" ry="3" fill="none" stroke="#EAB308" strokeWidth="2.4" />
          <circle cx="32" cy="37" r="18" fill="#FACC15" />
          <ellipse cx="14" cy="39" rx="5" ry="7" transform="rotate(18 14 39)" fill="#F59E0B" />
          <ellipse cx="50" cy="39" rx="5" ry="7" transform="rotate(-18 50 39)" fill="#F59E0B" />
          <circle cx="25" cy="33" r="2.6" fill="#2E2009" />
          <circle cx="39" cy="33" r="2.6" fill="#2E2009" />
          <circle cx="26" cy="32" r="0.9" fill="#FFFFFF" />
          <circle cx="40" cy="32" r="0.9" fill="#FFFFFF" />
          <path d="M28 38 L36 38 L32 43.5 Z" fill="#F97316" />
          <circle cx="19" cy="39" r="3.2" fill="#FB923C" opacity="0.45" />
          <circle cx="45" cy="39" r="3.2" fill="#FB923C" opacity="0.45" />
        </svg>
      );
    case 'sky_dolphin':
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          <rect width="64" height="64" fill="#E0F2FE" />
          <path d="M30 16 Q32 10 35 15 Q38 11 40 16" fill="none" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="32" cy="37" rx="19" ry="16" fill="#38BDF8" />
          <ellipse cx="32" cy="45" rx="14" ry="8" fill="#E0F2FE" />
          <circle cx="24" cy="34" r="2.6" fill="#0F2942" />
          <circle cx="40" cy="34" r="2.6" fill="#0F2942" />
          <circle cx="25" cy="33" r="0.9" fill="#FFFFFF" />
          <circle cx="41" cy="33" r="0.9" fill="#FFFFFF" />
          <path d="M28 40 Q32 44 36 40" fill="none" stroke="#0F2942" strokeWidth="2" strokeLinecap="round" />
          <circle cx="18" cy="39" r="3" fill="#F472B6" opacity="0.45" />
          <circle cx="46" cy="39" r="3" fill="#F472B6" opacity="0.45" />
        </svg>
      );
    case 'royal_fox':
    default:
      return (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          <rect width="64" height="64" fill="#FFEDD5" />
          <path d="M13 31 L16 11 L29 22 Z" fill="#E06224" />
          <path d="M18 26 L19 16 L25 22 Z" fill="#2A1D12" />
          <path d="M51 31 L48 11 L35 22 Z" fill="#E06224" />
          <path d="M46 26 L45 16 L39 22 Z" fill="#2A1D12" />
          <path d="M13 35 Q13 19 32 19 Q51 19 51 35 Q51 49 32 52 Q13 49 13 35 Z" fill="#EA6F2B" />
          <path d="M14 37 Q22 36 32 43 Q42 36 50 37 Q48 49 32 52 Q16 49 14 37 Z" fill="#FFF7ED" />
          <circle cx="24" cy="33" r="2.6" fill="#2A1D12" />
          <circle cx="40" cy="33" r="2.6" fill="#2A1D12" />
          <circle cx="25" cy="32" r="0.9" fill="#FFFFFF" />
          <circle cx="41" cy="32" r="0.9" fill="#FFFFFF" />
          <ellipse cx="32" cy="40" rx="2.8" ry="2.1" fill="#2A1D12" />
          <path d="M29 44 Q32 46.5 35 44" fill="none" stroke="#2A1D12" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
  }
}

export function CartoonAvatarThumb({
  presetId,
  className = 'h-full w-full',
}: {
  presetId: string;
  className?: string;
}) {
  return (
    <div className={`overflow-hidden rounded-full ${className}`}>
      <CartoonSvg id={presetId} />
    </div>
  );
}

function withAvatarCacheBust(url: string, version?: string | null): string {
  const cleanUrl = url.trim();
  if (!cleanUrl || !version || /^(data|blob):/i.test(cleanUrl)) {
    return cleanUrl;
  }
  const token = version.trim();
  if (!token) return cleanUrl;
  const separator = cleanUrl.includes('?') ? '&' : '?';
  return `${cleanUrl}${separator}v=${encodeURIComponent(token)}`;
}

interface AvatarDisplayProps {
  name: string;
  avatarUrl?: string | null;
  avatarPreset?: string | null;
  avatarVersion?: string | null;
  sizeClass?: string;
  textClass?: string;
  ringClass?: string;
}

export function AvatarDisplay({
  name,
  avatarUrl,
  avatarPreset,
  avatarVersion,
  sizeClass = 'h-10 w-10',
  textClass = 'text-[13px]',
  ringClass = 'ring-2 ring-[#E9D3A1]',
}: AvatarDisplayProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const rawUrl = avatarUrl?.trim() || null;
  const resolvedUrl = rawUrl ? withAvatarCacheBust(rawUrl, avatarVersion) : null;

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedUrl]);

  const matchedPreset = avatarPreset
    ? CARTOON_AVATARS.find((c) => c.id === avatarPreset)
    : undefined;

  const initials =
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'P';

  if (resolvedUrl && !imgFailed) {
    return (
      <div className={`relative shrink-0 overflow-hidden rounded-full bg-[#FAF0E4] ${sizeClass} ${ringClass}`}>
        <img
          src={resolvedUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  if (matchedPreset) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden rounded-full ${sizeClass} ${ringClass}`}
        style={{ backgroundColor: matchedPreset.bg }}
      >
        <CartoonSvg id={matchedPreset.id} />
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#B8142C] to-[#7A0918] font-display font-bold text-[#FFE59B] ${sizeClass} ${textClass} ${ringClass}`}
      aria-label={name}
    >
      {initials}
    </div>
  );
}
