interface PilikartExpressBadgeProps {
  compact?: boolean;
  className?: string;
}

/**
 * Custom inline SVG badge for Pilikart Express (Free Delivery • Today - Tomorrow).
 */
export function PilikartExpressBadge({
  compact = false,
  className = '',
}: PilikartExpressBadgeProps) {
  return (
    <div
      className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[#0F7B55]/30 bg-gradient-to-r from-[#0F7B55] via-[#139165] to-[#0B6243] text-white shadow-xs select-none ${
        compact ? 'px-1.5 py-0.5' : 'px-2.5 py-1'
      } ${className}`}
      aria-label="Pilikart Express — Free Delivery, Today - Tomorrow"
    >
      <svg
        width={compact ? 14 : 18}
        height={compact ? 14 : 18}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <rect x="2" y="6" width="12" height="10" rx="2" fill="#FFE59B" />
        <path d="M14 9H18.5L22 13V16H14V9Z" fill="#FFFFFF" />
        <path d="M16 10.5H18L20 13H16V10.5Z" fill="#0F7B55" />
        <circle cx="7" cy="17.5" r="2.2" fill="#6E0816" stroke="#FFFFFF" strokeWidth="1.2" />
        <circle cx="17.5" cy="17.5" r="2.2" fill="#6E0816" stroke="#FFFFFF" strokeWidth="1.2" />
        <path d="M4.5 9.5H10M5.5 12H9" stroke="#6E0816" strokeWidth="1.4" strokeLinecap="round" />
      </svg>

      <div className="min-w-0 leading-none">
        <span
          className={`block font-display font-extrabold tracking-tight text-[#FFE59B] ${
            compact ? 'text-[9px]' : 'text-[10px]'
          }`}
        >
          PILIKART EXPRESS
        </span>
        <span
          className={`block font-semibold text-white/95 truncate ${
            compact ? 'mt-[1px] text-[8px]' : 'mt-[2px] text-[9px]'
          }`}
        >
          Free Delivery • Today - Tomorrow
        </span>
      </div>
    </div>
  );
}
