import { Info, ShieldAlert } from 'lucide-react';

interface StatusNoticeProps {
  title?: string;
  message: string;
  tone?: 'neutral' | 'warning';
}

export function StatusNotice({
  title,
  message,
  tone = 'neutral',
}: StatusNoticeProps) {
  const isWarning = tone === 'warning';

  return (
    <div
      role="status"
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-[13px] leading-relaxed ${
        isWarning
          ? 'border-[#F2CFD4] bg-[#FDF2F3] text-[#7A1021]'
          : 'border-[#E8DAC0] bg-[#FAF5EA] text-[#4C3E26]'
      }`}
    >
      {isWarning ? (
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#B8142C]" aria-hidden="true" />
      ) : (
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#A97E2F]" aria-hidden="true" />
      )}
      <div className="min-w-0">
        {title ? (
          <p className="font-display font-semibold text-[13px] text-[#1A1615]">{title}</p>
        ) : null}
        <p className={title ? 'mt-0.5' : ''}>{message}</p>
      </div>
    </div>
  );
}
