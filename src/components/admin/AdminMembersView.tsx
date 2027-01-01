import { useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Search, Ticket, UserCheck, Users, UserX } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { StatusNotice } from '../StatusNotice';
import { formatTicketCount, TicketBadge } from '../TicketBadge';
import { formatPhoneDisplay } from '../../config/phoneAuth';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import {
  adminAdjustMemberWallet,
  adminSendMemberTickets,
  adminSetMemberStatus,
  fetchMemberDetailBundle,
  getMemberRankName,
} from '../../services/adminService';
import { fetchFreshProfileRow } from '../../services/memberService';
import {
  type MembershipRank,
  type OrderWithItems,
  type PointsLedgerRow,
  type ShippingAddress,
  type UserProfile,
  type WalletCurrency,
} from '../../types/domain';
import { ConfirmActionDialog } from './ConfirmActionDialog';

interface AdminMembersViewProps {
  adminId: string;
  profiles: UserProfile[];
  ranks: MembershipRank[];
  onChanged: () => Promise<void>;
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function AdminMembersView({
  adminId,
  profiles,
  ranks,
  onChanged,
}: AdminMembersViewProps) {
  const [search, setSearch] = useState('');
  const [rankFilter, setRankFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [duplicateOnly, setDuplicateOnly] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );

  // Member Detail Drawer state
  const [selectedMember, setSelectedMember] = useState<UserProfile | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<{
    addresses: ShippingAddress[];
    ledger: PointsLedgerRow[];
    orders: OrderWithItems[];
  } | null>(null);

  // Wallet adjustment form state (Points or Tickets)
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustFromDrawer, setAdjustFromDrawer] = useState(false);
  const [adjustCurrency, setAdjustCurrency] = useState<WalletCurrency>('points');
  const [adjustMode, setAdjustMode] = useState<'add' | 'deduct' | 'correction'>('add');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [confirmAdjustOpen, setConfirmAdjustOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Send Promo Tickets modal state
  const [ticketTarget, setTicketTarget] = useState<UserProfile | null>(null);
  const [ticketAmount, setTicketAmount] = useState('1');
  const [ticketNote, setTicketNote] = useState('');
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [sendingTickets, setSendingTickets] = useState(false);

  // Suspend / Reactivate confirmation state
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<UserProfile | null>(null);
  const [statusReason, setStatusReason] = useState('');

  const closeAdjustModal = () => {
    setAdjustOpen(false);
    if (!adjustFromDrawer) {
      setSelectedMember(null);
    }
    setAdjustFromDrawer(false);
  };

  useBackNavigation(
    Boolean(selectedMember) && !adjustOpen && !ticketTarget,
    () => setSelectedMember(null),
  );
  useBackNavigation(adjustOpen && Boolean(selectedMember) && !busy, closeAdjustModal);
  useBackNavigation(Boolean(ticketTarget) && !sendingTickets, () => setTicketTarget(null));

  // Duplicate detection (manual review hint ONLY — never auto-suspends)
  const duplicateIds = useMemo(() => {
    const phoneCounts = new Map<string, number>();
    const nameCounts = new Map<string, number>();
    for (const p of profiles) {
      const digits = (p.phone_number ?? '').replace(/\D/g, '');
      if (digits.length >= 9) {
        phoneCounts.set(digits, (phoneCounts.get(digits) ?? 0) + 1);
      }
      const n = normalizeText(`${p.first_name}${p.last_name}`);
      if (n.length >= 4) {
        nameCounts.set(n, (nameCounts.get(n) ?? 0) + 1);
      }
    }
    const flagged = new Set<string>();
    for (const p of profiles) {
      const digits = (p.phone_number ?? '').replace(/\D/g, '');
      const n = normalizeText(`${p.first_name}${p.last_name}`);
      if (
        (digits.length >= 9 && (phoneCounts.get(digits) ?? 0) > 1) ||
        (n.length >= 4 && (nameCounts.get(n) ?? 0) > 1)
      ) {
        flagged.add(p.id);
      }
    }
    return flagged;
  }, [profiles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (rankFilter !== 'all' && getMemberRankName(p.lifetime_points, ranks) !== rankFilter) {
        return false;
      }
      if (duplicateOnly && !duplicateIds.has(p.id)) return false;
      if (q) {
        const fullName = `${p.first_name} ${p.last_name}`.toLowerCase();
        const phone = (p.phone_number ?? '').toLowerCase();
        const matches = fullName.includes(q) || phone.includes(q) || p.id.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [duplicateIds, duplicateOnly, profiles, rankFilter, ranks, search, statusFilter]);

  const openMember = async (member: UserProfile) => {
    setSelectedMember(member);
    setDetailData(null);
    setDetailLoading(true);
    try {
      const res = await fetchMemberDetailBundle(member.id);
      if (res.status === 'success' && res.data) {
        setDetailData(res.data);
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const openAdjustModal = (member: UserProfile, fromDrawer = false) => {
    setSelectedMember(member);
    setAdjustFromDrawer(fromDrawer);
    setAdjustCurrency('points');
    setAdjustMode('add');
    setAdjustAmount('');
    setAdjustReason('');
    setAdjustError(null);
    setAdjustOpen(true);
  };

  const openSendTicketsModal = (member: UserProfile) => {
    setTicketTarget(member);
    setTicketAmount('1');
    setTicketNote('');
    setTicketError(null);
  };

  const handleSendTickets = async () => {
    if (!ticketTarget) return;
    setTicketError(null);
    const parsed = Math.round(Number(ticketAmount));
    if (!Number.isFinite(parsed) || parsed === 0) {
      setTicketError('Enter a non-zero whole number of Tickets.');
      return;
    }
    setSendingTickets(true);
    try {
      const res = await adminSendMemberTickets({
        memberId: ticketTarget.id,
        amount: parsed,
        note: ticketNote.trim() || undefined,
      });
      if (res.status !== 'success' || !res.data) {
        setTicketError(res.message ?? 'Could not send Tickets.');
        return;
      }
      const nextBalance = res.data.new_ticket_balance;
      const targetName = ticketTarget.first_name || 'Member';
      setTicketTarget(null);
      setFeedback({
        tone: 'neutral',
        message: `Updated ${targetName}'s Promo Tickets to ${formatTicketCount(nextBalance)}.`,
      });
      await onChanged();
      if (selectedMember?.id === ticketTarget.id) {
        const freshRes = await fetchFreshProfileRow(ticketTarget.id);
        setSelectedMember(
          freshRes.status === 'success' && freshRes.data
            ? freshRes.data
            : { ...selectedMember, ticket_balance: nextBalance },
        );
      }
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : 'Could not send Tickets.');
    } finally {
      setSendingTickets(false);
    }
  };

  const handleValidateAdjust = () => {
    setAdjustError(null);
    const parsed = Math.round(Number(adjustAmount));
    if (!Number.isFinite(parsed) || parsed === 0) {
      setAdjustError(`Enter a non-zero whole number of ${adjustCurrency === 'coins' ? 'Tickets' : 'Points'}.`);
      return;
    }
    if (adjustMode !== 'correction' && parsed < 0) {
      setAdjustError('Enter a positive number and choose Add or Deduct.');
      return;
    }
    setConfirmAdjustOpen(true);
  };

  const signedAdjustAmount = (() => {
    const num = Math.round(Number(adjustAmount) || 0);
    if (adjustMode === 'add') return Math.abs(num);
    if (adjustMode === 'deduct') return -Math.abs(num);
    return num;
  })();

  const executeAdjust = async () => {
    if (!selectedMember) return;
    setBusy(true);
    try {
      const res = await adminAdjustMemberWallet({
        memberId: selectedMember.id,
        currency: adjustCurrency,
        amount: signedAdjustAmount,
        note: adjustReason.trim() || undefined,
      });

      if (res.status !== 'success' || !res.data) {
        setAdjustError(res.message ?? `Could not adjust member ${adjustCurrency === 'coins' ? 'Tickets' : 'Points'}.`);
        setConfirmAdjustOpen(false);
        return;
      }

      const unit = adjustCurrency === 'coins' ? 'Tickets' : 'pts';
      setConfirmAdjustOpen(false);
      setAdjustOpen(false);
      setFeedback({
        tone: 'neutral',
        message: `Updated ${selectedMember.first_name || 'Member'} ${adjustCurrency === 'coins' ? 'Tickets' : 'Points'} balance to ${res.data.new_balance.toLocaleString()} ${unit}.`,
      });
      await onChanged();
      const freshProfileRes = await fetchFreshProfileRow(selectedMember.id);
      const nextMember: UserProfile =
        freshProfileRes.status === 'success' && freshProfileRes.data
          ? freshProfileRes.data
          : {
              ...selectedMember,
              available_points:
                adjustCurrency === 'points' ? res.data.new_balance : selectedMember.available_points,
              coins_balance:
                adjustCurrency === 'coins'
                  ? res.data.new_balance
                  : Number(selectedMember.coins_balance ?? 0),
            };
      await openMember(nextMember);
    } catch (err) {
      setAdjustError(
        err instanceof Error ? err.message : `Could not adjust member ${adjustCurrency}.`,
      );
      setConfirmAdjustOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const executeStatusChange = async () => {
    if (!statusConfirmTarget) return;
    const nextStatus = statusConfirmTarget.status === 'active' ? 'suspended' : 'active';
    setBusy(true);
    try {
      const res = await adminSetMemberStatus({
        adminId,
        userId: statusConfirmTarget.id,
        status: nextStatus,
        reason: statusReason.trim() || `Status changed to ${nextStatus}`,
      });
      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Status update failed.' });
      } else {
        setFeedback({
          tone: 'neutral',
          message:
            res.data?.warning ??
            `Account ${statusConfirmTarget.first_name || 'Member'} is now ${nextStatus}.`,
        });
        await onChanged();
        if (selectedMember?.id === statusConfirmTarget.id) {
          setSelectedMember({ ...statusConfirmTarget, status: nextStatus });
        }
      }
      setStatusConfirmTarget(null);
      setStatusReason('');
    } catch (err) {
      setFeedback({
        tone: 'warning',
        message: err instanceof Error ? err.message : 'Status update failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Search & Filters */}
      <div className="grid grid-cols-1 gap-2.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#827874]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, or member ID"
            className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white pl-10 pr-4 text-[13px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <select
            value={rankFilter}
            onChange={(e) => setRankFilter(e.target.value)}
            aria-label="Filter by rank"
            className="h-11 rounded-xl border border-[#DDD6D2] bg-white px-3 text-[13px]"
          >
            <option value="all">All Ranks</option>
            {ranks.map((r) => (
              <option key={r.id} value={r.name}>
                {r.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')}
            aria-label="Filter by status"
            className="h-11 rounded-xl border border-[#DDD6D2] bg-white px-3 text-[13px]"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setDuplicateOnly((prev) => !prev)}
          className={`flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            duplicateOnly
              ? 'border-[#B8142C] bg-[#FDF2F3] text-[#B8142C]'
              : 'border-[#DDD6D2] bg-white text-[#5E5552] hover:border-[#191615]'
          }`}
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Duplicates ({duplicateIds.size})</span>
        </button>
      </div>

      {duplicateOnly ? (
        <StatusNotice message="Duplicate Review highlights accounts with matching phone digits or identical full names for manual inspection only. Never auto-suspend without verification." />
      ) : null}

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      {/* Mobile Cards (< md) */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#E3DDD9] bg-white">
          <EmptyState
            icon={<Users className="h-5 w-5" aria-hidden="true" />}
            title="No matching accounts"
            description="Adjust your search or filters to view registered Member accounts."
            compact
          />
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((member) => {
            const name = [member.first_name, member.last_name].filter(Boolean).join(' ') || 'Member';
            const rankName = getMemberRankName(member.lifetime_points, ranks);
            const flagged = duplicateIds.has(member.id);
            return (
              <article
                key={member.id}
                className="rounded-xl border border-[#E3DDD9] bg-white p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-display text-[15px] font-bold text-[#1A1615] truncate">
                      {name}
                    </p>
                    <p className="text-[12px] text-[#5E5552] tabular-nums">
                      {formatPhoneDisplay(member.phone_number)}
                    </p>
                    <p className="text-[11px] text-[#827874]">
                      {rankName} · {member.role} ·{' '}
                      <span className={member.status === 'suspended' ? 'text-[#B8142C] font-semibold' : ''}>
                        {member.status}
                      </span>
                      {flagged ? ' · Possible duplicate' : ''}
                    </p>
                  </div>
                  <div className="shrink-0 text-right space-y-1">
                    <p className="font-display text-[15px] font-bold text-[#B8142C] tabular-nums">
                      {member.available_points.toLocaleString()} pts
                    </p>
                    <TicketBadge variant="pill" count={Number(member.ticket_balance ?? 0)} />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-[#F0EBE8] pt-3">
                  <button
                    type="button"
                    onClick={() => void openMember(member)}
                    className="min-h-[40px] flex-1 rounded-lg border border-[#DDD6D2] bg-white px-2 text-[12px] font-semibold text-[#1A1615] cursor-pointer whitespace-nowrap"
                  >
                    Details
                  </button>
                  <button
                    type="button"
                    onClick={() => openSendTicketsModal(member)}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-lg border border-[#D4AF37] bg-[#FFF8E6] px-2 text-[12px] font-bold text-[#7A4D05] hover:bg-[#FCECC0] cursor-pointer whitespace-nowrap"
                  >
                    <Ticket className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Send Tickets</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAdjustModal(member)}
                    className="min-h-[40px] flex-1 rounded-lg bg-[#191615] px-2 text-[12px] font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    Points
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Member Detail Drawer */}
      {selectedMember && !adjustOpen ? (
        <div
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="sticky top-0 z-10 flex shrink-0 items-center gap-2.5 border-b border-[#D4AF37]/40 px-3.5 py-3 text-white"
            style={{
              background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 65%, #6E0816 100%)',
            }}
          >
            <button
              type="button"
              onClick={() => setSelectedMember(null)}
              aria-label="Back to Members"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-[#FFE59B]">
                {getMemberRankName(selectedMember.lifetime_points, ranks)} · {selectedMember.role}
              </p>
              <h2 className="font-display text-[17px] font-bold text-white truncate">
                {[selectedMember.first_name, selectedMember.last_name].filter(Boolean).join(' ') ||
                  'Member'}
              </h2>
              <p className="font-mono text-[10px] text-[#FFF5E4]/80 truncate">{selectedMember.id}</p>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-5 pb-28 space-y-5">
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl border border-[#E3DDD9] bg-[#FAF9F8] p-3">
                  <p className="text-[11px] text-[#827874]">Available</p>
                  <p className="mt-1 font-display text-[16px] font-bold text-[#B8142C] tabular-nums">
                    {selectedMember.available_points.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E3DDD9] bg-[#FAF9F8] p-3">
                  <p className="text-[11px] text-[#827874]">Lifetime</p>
                  <p className="mt-1 font-display text-[16px] font-bold text-[#1A1615] tabular-nums">
                    {selectedMember.lifetime_points.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E3DDD9] bg-[#FAF9F8] p-3">
                  <p className="text-[11px] text-[#827874]">Redeemed</p>
                  <p className="mt-1 font-display text-[16px] font-bold text-[#1A1615] tabular-nums">
                    {selectedMember.redeemed_points.toLocaleString()}
                  </p>
                </div>
              </div>

              <TicketBadge count={Number(selectedMember.ticket_balance ?? 0)} />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openSendTicketsModal(selectedMember)}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D4AF37] bg-gradient-to-r from-[#FFF7DF] to-[#F8E2A6] px-4 text-[13px] font-bold text-[#6E0816] hover:brightness-95 cursor-pointer whitespace-nowrap"
                >
                  <Ticket className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Send Tickets</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAdjustModal(selectedMember, true)}
                  className="min-h-[42px] flex-1 rounded-xl bg-[#B8142C] px-4 text-[13px] font-semibold text-white hover:bg-[#990F23] cursor-pointer whitespace-nowrap"
                >
                  Adjust Points
                </button>
                {selectedMember.role !== 'admin' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusReason('');
                      setStatusConfirmTarget(selectedMember);
                    }}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#DDD6D2] bg-white px-4 text-[13px] font-semibold text-[#1A1615] hover:border-[#B8142C] cursor-pointer whitespace-nowrap"
                  >
                    {selectedMember.status === 'active' ? (
                      <>
                        <UserX className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
                        <span>Suspend</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-4 w-4 text-[#1F7A5A]" aria-hidden="true" />
                        <span>Reactivate</span>
                      </>
                    )}
                  </button>
                ) : null}
              </div>

              {detailLoading ? (
                <p className="text-[13px] text-[#827874]">Loading member records…</p>
              ) : detailData ? (
                <>
                  <div className="space-y-2 border-t border-[#E3DDD9] pt-4">
                    <h3 className="font-display text-[13px] font-bold text-[#1A1615]">
                      Shipping Addresses ({detailData.addresses.length})
                    </h3>
                    {detailData.addresses.length === 0 ? (
                      <p className="text-[12px] text-[#827874]">No saved addresses.</p>
                    ) : (
                      detailData.addresses.map((a) => (
                        <div key={a.id} className="rounded-xl border border-[#E9E4E1] p-3 text-[12px]">
                          <p className="font-semibold text-[#1A1615]">
                            {a.label} · {a.recipient_name} ({a.phone_number})
                          </p>
                          <p className="text-[#5E5552]">
                            {[a.street_address, a.barangay, a.city, a.province, a.postal_code]
                              .filter(Boolean)
                              .join(', ')}
                          </p>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2 border-t border-[#E3DDD9] pt-4">
                    <h3 className="font-display text-[13px] font-bold text-[#1A1615]">
                      Recent Orders ({detailData.orders.length})
                    </h3>
                    {detailData.orders.length === 0 ? (
                      <p className="text-[12px] text-[#827874]">No orders yet.</p>
                    ) : (
                      detailData.orders.map((o) => (
                        <div
                          key={o.id}
                          className="flex items-center justify-between rounded-xl border border-[#E9E4E1] px-3 py-2.5 text-[12px]"
                        >
                          <div>
                            <p className="font-mono font-semibold text-[#1A1615]">{o.order_number}</p>
                            <p className="text-[#827874]">{o.status}</p>
                          </div>
                          <span className="font-bold tabular-nums">{o.total_points} pts</span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2 border-t border-[#E3DDD9] pt-4">
                    <h3 className="font-display text-[13px] font-bold text-[#1A1615]">
                      Points Ledger ({detailData.ledger.length})
                    </h3>
                    {detailData.ledger.length === 0 ? (
                      <p className="text-[12px] text-[#827874]">No ledger rows yet.</p>
                    ) : (
                      <div className="divide-y divide-[#F0EBE8] rounded-xl border border-[#E9E4E1]">
                        {detailData.ledger.map((row) => (
                          <div
                            key={row.id}
                            className="flex items-center justify-between gap-3 px-3 py-2.5 text-[12px]"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-[#1A1615] truncate">{row.reason}</p>
                              <p className="text-[#827874] tabular-nums">
                                {row.prev_balance} → {row.new_balance}
                              </p>
                            </div>
                            <span
                              className={`font-bold tabular-nums shrink-0 ${
                                row.amount >= 0 ? 'text-[#1F7A5A]' : 'text-[#B8142C]'
                              }`}
                            >
                              {row.amount >= 0 ? `+${row.amount}` : row.amount}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : null}
          </div>
        </div>
      ) : null}

      {/* Points Adjustment Modal */}
      {adjustOpen && selectedMember ? (
        <div
          className="fixed inset-0 z-[60] mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="sticky top-0 z-10 flex shrink-0 items-center gap-2.5 border-b border-[#D4AF37]/40 px-3.5 py-3 text-white"
            style={{
              background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 65%, #6E0816 100%)',
            }}
          >
            <button
              type="button"
              onClick={closeAdjustModal}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-[16px] font-bold text-white truncate">
                Adjust Wallet Balance
              </h3>
              <p className="text-[11px] text-[#FFF5E4]/85 tabular-nums">
                Points: {selectedMember.available_points.toLocaleString()} pts · Tickets:{' '}
                {Number(selectedMember.ticket_balance ?? 0).toLocaleString()}
              </p>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-5 pb-28 space-y-4">
            {/* Currency selector: Points vs Tickets */}
            <div>
              <p className="mb-1.5 text-[12px] font-semibold text-[#1A1615]">Select Wallet</p>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#E9D3A1] bg-[#FAF5EA] p-1">
                <button
                  type="button"
                  onClick={() => setAdjustCurrency('points')}
                  className={`min-h-[40px] rounded-lg text-[13px] font-bold cursor-pointer transition-colors ${
                    adjustCurrency === 'points'
                      ? 'bg-[#B8142C] text-white shadow-xs'
                      : 'text-[#5E5552] hover:text-[#1A1615]'
                  }`}
                >
                  Points (Rewards)
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustCurrency('coins')}
                  className={`min-h-[40px] rounded-lg text-[13px] font-bold cursor-pointer transition-colors ${
                    adjustCurrency === 'coins'
                      ? 'bg-[#C89B2D] text-white shadow-xs'
                      : 'text-[#5E5552] hover:text-[#1A1615]'
                  }`}
                >
                  Tickets
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#E3DDD9] bg-[#FAF9F8] p-1">
              {(
                [
                  { id: 'add', label: 'Add (+)' },
                  { id: 'deduct', label: 'Deduct (−)' },
                  { id: 'correction', label: 'Correction' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAdjustMode(m.id)}
                  className={`min-h-[38px] rounded-lg text-[12px] font-semibold cursor-pointer ${
                    adjustMode === m.id ? 'bg-[#191615] text-white' : 'text-[#5E5552]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#1A1615]">
                Amount ({adjustCurrency === 'coins' ? 'Tickets' : 'Points'}){' '}
                {adjustMode === 'correction' ? '(use − for negative)' : ''}
              </label>
              <input
                type="number"
                value={adjustAmount}
                onChange={(e) => setAdjustAmount(e.target.value)}
                placeholder={adjustCurrency === 'coins' ? 'e.g. 1' : 'e.g. 50'}
                className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3.5 text-[14px] tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#1A1615]">
                Optional note (shown in member celebration pop-up)
              </label>
              <textarea
                rows={2}
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="e.g. Bonus reward for community support"
                className="w-full rounded-xl border border-[#DDD6D2] px-3.5 py-2 text-[14px]"
              />
            </div>

            {adjustError ? <StatusNotice tone="warning" message={adjustError} /> : null}

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={closeAdjustModal}
                className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] bg-white text-[13px] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleValidateAdjust}
                className="min-h-[44px] flex-1 rounded-xl bg-[#B8142C] text-[13px] font-semibold text-white hover:bg-[#990F23] cursor-pointer"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmActionDialog
        open={confirmAdjustOpen}
        title={`Confirm ${adjustCurrency === 'coins' ? 'Tickets' : 'Points'} Adjustment`}
        description={`Apply ${signedAdjustAmount >= 0 ? '+' : ''}${signedAdjustAmount} ${
          adjustCurrency === 'coins' ? 'Tickets' : 'pts'
        } to ${selectedMember?.first_name || 'this member'}?${
          adjustReason.trim() ? ` Note: "${adjustReason.trim()}".` : ''
        }`}
        confirmLabel="Apply Adjustment"
        destructive={signedAdjustAmount < 0}
        busy={busy}
        onConfirm={executeAdjust}
        onCancel={() => setConfirmAdjustOpen(false)}
      />

      <ConfirmActionDialog
        open={Boolean(statusConfirmTarget)}
        title={
          statusConfirmTarget?.status === 'active'
            ? 'Suspend Member Account?'
            : 'Reactivate Member Account?'
        }
        description={
          statusConfirmTarget?.status === 'active'
            ? 'Suspended accounts will be blocked from signing in, checking in, and redeeming rewards until reactivated.'
            : 'This account will regain Member portal access immediately.'
        }
        confirmLabel={statusConfirmTarget?.status === 'active' ? 'Suspend Account' : 'Reactivate'}
        destructive={statusConfirmTarget?.status === 'active'}
        busy={busy}
        onConfirm={executeStatusChange}
        onCancel={() => setStatusConfirmTarget(null)}
      />

      {ticketTarget ? (
        <div
          className="fixed inset-0 z-[70] mx-auto flex w-full max-w-[430px] flex-col justify-end bg-black/55 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="send-tickets-title"
        >
          <div className="rounded-t-3xl border-t border-[#D4AF37] bg-[#FFFDF9] p-5 pb-[max(20px,env(safe-area-inset-bottom))] space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3
                  id="send-tickets-title"
                  className="inline-flex items-center gap-1.5 font-display text-[17px] font-bold text-[#6E0816]"
                >
                  <Ticket className="h-5 w-5 text-[#B8142C]" aria-hidden="true" />
                  <span>Send Promo Tickets</span>
                </h3>
                <p className="mt-0.5 text-[12px] text-[#5E5552]">
                  Member:{' '}
                  <strong>
                    {[ticketTarget.first_name, ticketTarget.last_name].filter(Boolean).join(' ') ||
                      'Member'}
                  </strong>{' '}
                  · Current: {formatTicketCount(Number(ticketTarget.ticket_balance ?? 0))}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                  Tickets to Send (use − to deduct)
                </label>
                <input
                  type="number"
                  step={1}
                  value={ticketAmount}
                  onChange={(e) => setTicketAmount(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] font-bold tabular-nums focus:border-[#B8142C] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#5E5552]">
                  Note <span className="text-[#827874]">(optional)</span>
                </label>
                <input
                  type="text"
                  value={ticketNote}
                  onChange={(e) => setTicketNote(e.target.value)}
                  placeholder="e.g. Reward for Photo/Video task"
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[13px] focus:border-[#B8142C] focus:outline-none"
                />
              </div>
            </div>

            {ticketError ? <StatusNotice tone="warning" message={ticketError} /> : null}

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={sendingTickets}
                onClick={() => setTicketTarget(null)}
                className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] bg-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingTickets}
                onClick={() => void handleSendTickets()}
                className="min-h-[44px] flex-1 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] text-[13px] font-bold text-white hover:brightness-105 cursor-pointer disabled:opacity-60"
              >
                {sendingTickets ? 'Sending…' : 'Send Tickets'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
