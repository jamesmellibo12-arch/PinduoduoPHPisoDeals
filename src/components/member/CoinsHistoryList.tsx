import { Coins } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { type CoinsLedgerRow } from '../../types/domain';

interface CoinsHistoryListProps {
  rows: CoinsLedgerRow[];
  loading?: boolean;
  compact?: boolean;
}

export function CoinsHistoryList({
  rows,
  loading = false,
  compact = false,
}: CoinsHistoryListProps) {
  if (loading) {
    return (
      <div className="px-4 py-7 text-center text-[13px] text-[#827874]">
        Loading coins history…
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Coins className="h-5 w-5" aria-hidden="true" />}
        title="No coins transactions yet"
        description="Welcome bonuses, Piso Deal redemptions, refunds, and Coin adjustments will appear here."
        compact
      />
    );
  }

  return (
    <div className="divide-y divide-[#F0EBE8]">
      {rows.map((row) => {
        const isCredit = row.amount >= 0;
        const formattedDate = (() => {
          try {
            return new Date(row.created_at).toLocaleString('en-PH', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            });
          } catch {
            return row.created_at;
          }
        })();

        return (
          <div
            key={row.id}
            className={`flex items-start justify-between gap-3 ${
              compact ? 'px-4 py-3' : 'px-5 py-3.5'
            } hover:bg-[#FAF9F8] transition-colors`}
          >
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-[#1A1615] leading-snug">
                {row.reason || 'Coins transaction'}
              </p>
              <p className="mt-0.5 text-[11px] text-[#7A6F6B] tabular-nums">
                {row.prev_balance.toLocaleString()} → {row.new_balance.toLocaleString()} Coins
              </p>
              <p className="mt-0.5 text-[11px] text-[#9A908C] tabular-nums">{formattedDate}</p>
            </div>
            <span
              className={`shrink-0 font-display text-[13px] font-extrabold tabular-nums whitespace-nowrap ${
                isCredit ? 'text-[#1F7A5A]' : 'text-[#B8142C]'
              }`}
            >
              {isCredit
                ? `+${row.amount.toLocaleString()} Coins`
                : `${row.amount.toLocaleString()} Coins`}
            </span>
          </div>
        );
      })}
    </div>
  );
}
