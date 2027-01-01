import { useEffect, useState } from 'react';
import { Award, ChevronRight, Trophy } from 'lucide-react';
import { AvatarDisplay } from '../AvatarDisplay';
import { EmptyState } from '../EmptyState';
import { LeadershipBadge } from '../LeadershipBadge';
import { MemberCardModal } from '../MemberCardModal';
import {
  resolveDisplayNameWithLeadership,
  resolveLeadershipInfo,
} from '../../config/leadership';
import { TicketHistoryList } from './TicketHistoryList';
import {
  type CoinsLedgerRow,
  type LeaderboardEntry,
  type MembershipRank,
  type MyLeaderboardRank,
  type PointsLedgerRow,
  type PublicMemberCard,
  type TicketLedgerRow,
} from '../../types/domain';

interface PointsAndRanksViewProps {
  availablePoints: number;
  lifetimePoints: number;
  ranks: MembershipRank[];
  ledger: PointsLedgerRow[];
  coinsLedger?: CoinsLedgerRow[];
  ticketLedger?: TicketLedgerRow[];
  leaderboard: LeaderboardEntry[];
  myRank: MyLeaderboardRank | null;
  loading: boolean;
  leaderboardRefreshNonce?: number;
  hideOwnRank?: boolean;
  onRefreshLeaderboard?: () => Promise<void> | void;
}

export function PointsAndRanksView({
  availablePoints,
  lifetimePoints,
  ranks,
  ledger,
  ticketLedger = [],
  leaderboard,
  myRank,
  loading,
  leaderboardRefreshNonce,
  hideOwnRank = false,
  onRefreshLeaderboard,
}: PointsAndRanksViewProps) {
  const [subTab, setSubTab] = useState<'ledger' | 'tickets' | 'ranks' | 'leaderboard'>('ledger');
  const [selectedMember, setSelectedMember] = useState<{
    userId: string;
    name: string;
    initialCard: Partial<PublicMemberCard>;
    openNonce: number;
  } | null>(null);

  useEffect(() => {
    if (onRefreshLeaderboard) {
      void onRefreshLeaderboard();
    }
  }, [onRefreshLeaderboard, subTab]);

  const currentRank =
    [...ranks]
      .sort((a, b) => b.min_points - a.min_points)
      .find((r) => lifetimePoints >= r.min_points) ?? null;

  const nextRank = ranks.find((r) => r.min_points > lifetimePoints) ?? null;
  const progressPct =
    currentRank && nextRank
      ? Math.min(
          100,
          Math.max(
            0,
            ((lifetimePoints - currentRank.min_points) /
              Math.max(1, nextRank.min_points - currentRank.min_points)) *
              100,
          ),
        )
      : nextRank
        ? 0
        : 100;

  return (
    <div className="space-y-4">
      <div className="animate-fade-up flex flex-col gap-3 rounded-2xl border border-[#E9D3A1] bg-white p-4 card-featured-gold">
        <div className="px-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A97E2F]">
            {currentRank ? `${currentRank.name} Tier` : 'Lifetime Earned'}
          </p>
          <p className="font-display text-[22px] font-bold text-[#1A1615] tabular-nums leading-tight">
            {lifetimePoints.toLocaleString()} pts
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Points views"
          className="inline-flex w-full items-center gap-1 overflow-x-auto rounded-xl border border-[#E9DFD5] bg-[#FAF4EB] p-1"
        >
          {(
            [
              { id: 'ledger', label: 'Points History' },
              { id: 'tickets', label: 'Ticket History' },
              { id: 'ranks', label: 'Ranks' },
              { id: 'leaderboard', label: 'Top 5' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={subTab === t.id}
              onClick={() => setSubTab(t.id)}
              className={`press-tactile min-h-[36px] flex-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-[#B8142C] text-white'
                  : 'text-[#5E5552] hover:bg-white hover:text-[#1A1615]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'ledger' ? (
        <div className="overflow-hidden rounded-2xl border border-[#E9E4E1] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-left text-[13px]">
              <thead className="border-b border-[#E9E4E1] bg-[#FAF9F8] text-[12px] font-semibold text-[#5E5552]">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Reason</th>
                  <th className="px-5 py-3 text-right">Prev → New</th>
                  <th className="px-5 py-3 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBE8]">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-8 text-center text-[#827874]">
                      Loading points ledger…
                    </td>
                  </tr>
                ) : ledger.length === 0 ? (
                  <tr>
                    <td colSpan={4}>
                      <EmptyState
                        icon={<Award className="h-5 w-5" aria-hidden="true" />}
                        title="No points transactions yet"
                        description="Daily check-ins, activity rewards, redemptions, and refunds will be logged permanently here."
                        compact
                      />
                    </td>
                  </tr>
                ) : (
                  ledger.map((row) => (
                    <tr key={row.id} className="hover:bg-[#FAF9F8]">
                      <td className="px-5 py-3 text-[12px] text-[#827874] whitespace-nowrap tabular-nums">
                        {new Date(row.created_at).toLocaleDateString('en-PH', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="px-5 py-3">
                        <p className="font-medium text-[#1A1615]">{row.reason}</p>
                        <p className="text-[11px] text-[#827874]">
                          {row.type.replace(/_/g, ' ')}
                          {row.ref_id ? ` · ${row.ref_id}` : ''}
                        </p>
                      </td>
                      <td className="px-5 py-3 text-right text-[12px] text-[#5E5552] tabular-nums whitespace-nowrap">
                        {row.prev_balance.toLocaleString()} → {row.new_balance.toLocaleString()}
                      </td>
                      <td
                        className={`px-5 py-3 text-right font-display font-bold tabular-nums whitespace-nowrap ${
                          row.amount >= 0 ? 'text-[#1F7A5A]' : 'text-[#B8142C]'
                        }`}
                      >
                        {row.amount >= 0 ? `+${row.amount.toLocaleString()}` : row.amount.toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {subTab === 'tickets' ? (
        <div className="overflow-hidden rounded-2xl border border-[#E9D3A1] bg-white card-featured-gold">
          <div className="border-b border-[#EFE6DC] bg-[#FFFBF2] px-4 py-3">
            <p className="font-display text-[14px] font-bold text-[#7A4D05]">Ticket History</p>
            <p className="text-[11px] text-[#8E6514]">
              Tickets earned from Photo &amp; Video Tasks and ₱45 Promo order deductions
            </p>
          </div>
          <TicketHistoryList rows={ticketLedger} loading={loading} />
        </div>
      ) : null}

      {subTab === 'ranks' ? (
        <div className="space-y-4">
          {ranks.length > 0 ? (
            <div className="rounded-2xl border border-[#E8DAC0] bg-[#FAF5EA] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.12em] text-[#A97E2F]">
                    Membership Tier Progress
                  </p>
                  <p className="mt-1 font-display text-[20px] font-bold text-[#1A1615]">
                    {currentRank?.name ?? 'Bronze'}
                  </p>
                </div>
                <p className="text-[13px] text-[#4C3E26] tabular-nums">
                  {nextRank
                    ? `${(nextRank.min_points - lifetimePoints).toLocaleString()} pts to ${nextRank.name}`
                    : 'Highest rank achieved'}
                </p>
              </div>
              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#E8DAC0]">
                <div
                  className="h-full rounded-full bg-[#B8142C] transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          ) : null}

          <div className="overflow-hidden rounded-2xl border border-[#E9E4E1] bg-white divide-y divide-[#F0EBE8]">
            {ranks.length === 0 ? (
              <EmptyState
                icon={<Award className="h-5 w-5" aria-hidden="true" />}
                title="Membership ranks unavailable"
                description="Run the SQL GRANT snippet in Supabase to allow members to view the Bronze–Mythic tier ladder."
                compact
              />
            ) : (
              ranks.map((rank) => {
                const isCurrent = currentRank?.id === rank.id;
                return (
                  <div
                    key={rank.id}
                    className={`flex items-center justify-between gap-4 px-5 py-4 ${
                      isCurrent ? 'bg-[#FDF2F3]' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="h-3.5 w-3.5 rounded-full shrink-0"
                        style={{ backgroundColor: rank.badge_color }}
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-display text-[15px] font-bold text-[#1A1615]">
                          {rank.name}
                          {isCurrent ? (
                            <span className="ml-2 text-[11px] font-semibold text-[#B8142C]">
                              Current
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </div>
                    <p className="text-[13px] font-medium text-[#5E5552] tabular-nums">
                      {rank.min_points.toLocaleString()} –{' '}
                      {rank.max_points !== null ? rank.max_points.toLocaleString() : '∞'} pts
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : null}

      {subTab === 'leaderboard' ? (
        <div className="space-y-4">
          {myRank && !hideOwnRank ? (
            <div className="flex items-center justify-between rounded-2xl border border-[#E8DAC0] bg-[#FAF5EA] px-5 py-4">
              <div>
                <p className="text-[11px] font-semibold text-[#A97E2F]">Your Real Ranking</p>
                <p className="font-display text-[18px] font-bold text-[#1A1615] tabular-nums">
                  #{myRank.rank_position}{' '}
                  <span className="text-[13px] font-normal text-[#5E5552]">
                    of {myRank.total_ranked_members} ranked members
                  </span>
                </p>
              </div>
              <div className="text-right">
                <p className="text-[12px] font-semibold" style={{ color: myRank.badge_color }}>
                  {myRank.rank_name}
                </p>
                <p className="font-display text-[15px] font-bold text-[#B8142C] tabular-nums">
                  {availablePoints.toLocaleString()} pts
                </p>
                <p className="text-[10px] text-[#7A6F6B]">available</p>
              </div>
            </div>
          ) : null}

          <div className="overflow-hidden rounded-2xl border border-[#E9E4E1] bg-white divide-y divide-[#F0EBE8]">
            {leaderboard.length === 0 ? (
              <EmptyState
                icon={<Trophy className="h-5 w-5" aria-hidden="true" />}
                title="Leaderboard is empty"
                description="Top 5 active members (first name + last initial only — never phone numbers or addresses) will appear here."
                compact
              />
            ) : (
              leaderboard.map((entry) => {
                const isClickable = Boolean(entry.user_id);
                const entryDisplayName = resolveDisplayNameWithLeadership({
                  phoneNumber: entry.phone_number,
                  rawName: entry.display_name,
                });
                const entryLeadership = resolveLeadershipInfo({
                  phoneNumber: entry.phone_number,
                  fullName: entryDisplayName,
                });
                const isCeo = Boolean(entryLeadership?.isCeo);
                const content = (
                  <>
                    <div className="flex items-center gap-3 min-w-0">
                      {!isCeo ? (
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-display text-[12px] font-bold tabular-nums ${
                            entry.rank_position === 1
                              ? 'bg-gradient-to-br from-[#D4AF37] to-[#A97E2F] text-white shadow-sm'
                              : entry.rank_position === 2
                                ? 'bg-[#B8142C] text-white'
                                : 'bg-[#F5F1EE] text-[#1A1615]'
                          }`}
                        >
                          {entry.rank_position}
                        </span>
                      ) : null}
                      <AvatarDisplay
                        name={entryDisplayName}
                        avatarUrl={entry.avatar_url}
                        avatarPreset={entry.avatar_preset}
                        avatarVersion={entry.updated_at}
                        sizeClass="h-9 w-9"
                        textClass="text-[11px]"
                        ringClass={
                          isCeo || entry.rank_position === 1
                            ? 'ring-2 ring-[#D4AF37]'
                            : 'ring-1 ring-[#E9E4E1]'
                        }
                      />
                      <div className="min-w-0 text-left">
                        <p className="font-display text-[14px] font-bold text-[#1A1615] truncate">
                          {entryDisplayName}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          {!isCeo ? (
                            <span
                              className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold text-white leading-none"
                              style={{ backgroundColor: entry.badge_color || '#B07D56' }}
                            >
                              {entry.rank_name}
                            </span>
                          ) : null}
                          {entryLeadership ? (
                            <LeadershipBadge info={entryLeadership} size="xs" />
                          ) : null}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="text-right">
                        <p className="font-display text-[15px] font-bold text-[#B8142C] tabular-nums leading-tight">
                          {entry.available_points.toLocaleString()} pts
                        </p>
                        <p className="text-[10px] text-[#827874] leading-tight">available</p>
                      </div>
                      {isClickable ? (
                        <ChevronRight className="h-4 w-4 text-[#A99E9A]" aria-hidden="true" />
                      ) : null}
                    </div>
                  </>
                );

                return isClickable ? (
                  <button
                    key={entry.rank_position}
                    type="button"
                    onClick={() =>
                      setSelectedMember({
                        userId: entry.user_id as string,
                        name: entryDisplayName,
                        initialCard: {
                          user_id: entry.user_id as string,
                          full_name: entryDisplayName,
                          avatar_url: entry.avatar_url ?? null,
                          avatar_preset: entry.avatar_preset ?? null,
                          rank_name: entry.rank_name,
                          badge_color: entry.badge_color,
                          leaderboard_rank: entry.rank_position,
                          available_points: entry.available_points,
                          lifetime_points: entry.lifetime_points,
                          coins_balance: entry.coins_balance ?? null,
                          ticket_balance: entry.ticket_balance ?? null,
                          phone_number: entry.phone_number ?? null,
                          birthday: entry.birthday ?? null,
                          hobbies: entry.hobbies ?? null,
                          updated_at: entry.updated_at ?? null,
                        },
                        openNonce: Date.now(),
                      })
                    }
                    className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-[#FFF9EE] transition-colors cursor-pointer"
                  >
                    {content}
                  </button>
                ) : (
                  <div
                    key={entry.rank_position}
                    className="flex items-center justify-between gap-3 px-5 py-3.5"
                  >
                    {content}
                  </div>
                );
              })
            )}
          </div>
          <p className="text-[12px] text-[#827874]">
            Privacy protected: tap any ranked member to view their public profile card (no phone
            numbers, emails, or addresses shown).
          </p>
        </div>
      ) : null}

      <MemberCardModal
        userId={selectedMember?.userId ?? null}
        fallbackName={selectedMember?.name}
        initialCard={selectedMember?.initialCard ?? null}
        openNonce={selectedMember?.openNonce}
        refreshNonce={leaderboardRefreshNonce}
        onClose={() => setSelectedMember(null)}
      />
    </div>
  );
}
