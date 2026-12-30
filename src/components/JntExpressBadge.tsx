interface JntExpressBadgeProps {
  compact?: boolean;
}

/**
 * Crisp red-and-white J&T EXPRESS wordmark badge (#E60012).
 */
export function JntExpressBadge({ compact = false }: JntExpressBadgeProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center select-none rounded-md bg-[#E60012] font-sans shadow-xs ${
        compact ? 'gap-1 px-1.5 py-0.5' : 'gap-1.5 px-2.5 py-1'
      }`}
      aria-label="J&T Express"
    >
      <span
        className={`font-black italic tracking-tighter text-white leading-none ${
          compact ? 'text-[11px]' : 'text-[14px]'
        }`}
      >
        J&amp;T
      </span>
      <span
        className={`rounded-xs bg-white font-extrabold uppercase tracking-wider text-[#E60012] leading-none ${
          compact ? 'px-1 py-[2px] text-[7px]' : 'px-1.5 py-[3px] text-[9px]'
        }`}
      >
        EXPRESS
      </span>
    </span>
  );
}
