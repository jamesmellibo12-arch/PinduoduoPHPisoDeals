import { type ReactNode } from 'react';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'px-4 py-8' : 'px-6 py-12'
      }`}
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#FAF5EA] text-[#A97E2F] border border-[#E8DAC0]">
        {icon}
      </div>
      <h3 className="font-display text-[15px] font-semibold text-[#1A1615]">{title}</h3>
      <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-[#5E5552]">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
