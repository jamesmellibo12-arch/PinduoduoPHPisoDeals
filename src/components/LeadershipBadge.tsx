import { Crown, ShieldCheck } from 'lucide-react';
import { type LeadershipInfo } from '../config/leadership';

interface LeadershipBadgeProps {
  info: LeadershipInfo;
  size?: 'xs' | 'sm';
}

export function LeadershipBadge({ info, size = 'sm' }: LeadershipBadgeProps) {
  const Icon = info.isCeo ? Crown : ShieldCheck;
  const sizeClass =
    size === 'xs'
      ? 'px-2 py-0.5 text-[9px] gap-1'
      : 'px-2.5 py-0.5 text-[10px] gap-1';

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border border-[#D4AF37] bg-gradient-to-r from-[#7A0918] via-[#B8142C] to-[#7A0918] font-bold uppercase tracking-wider text-[#FFE59B] shadow-[0_2px_8px_-2px_rgba(122,9,24,0.45)] leading-none ${sizeClass}`}
    >
      <Icon
        className={size === 'xs' ? 'h-2.5 w-2.5 shrink-0' : 'h-3 w-3 shrink-0'}
        aria-hidden="true"
      />
      <span>{info.roleTitle}</span>
    </span>
  );
}
