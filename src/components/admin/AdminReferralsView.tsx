import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, UserPlus, XCircle } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { StatusNotice } from '../StatusNotice';
import { formatPhoneDisplay } from '../../config/phoneAuth';
import {
  adminReviewReferralInvite,
  fetchAdminReferralInvites,
} from '../../services/adminService';
import { type AdminReferralInviteRow, type UserProfile } from '../../types/domain';

interface AdminReferralsViewProps {
  profiles: UserProfile[];
  onChanged: () => Promise<void>;
}

export function AdminReferralsView({ profiles, onChanged }: AdminReferralsViewProps) {
  const [invites, setInvites] = useState<AdminReferralInviteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [bonusById, setBonusById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );

  const loadInvites = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminReferralInvites(profiles);
      if (res.status === 'success') {
        setInvites(res.data ?? []);
      } else if (res.message) {
        setFeedback({ tone: 'warning', message: res.message });
      }
    } finally {
      setLoading(false);
    }
  }, [profiles]);

  useEffect(() => {
    void loadInvites();
  }, [loadInvites]);

  const handleReview = async (invite: AdminReferralInviteRow, decision: 'approve' | 'reject') => {
    setFeedback(null);
    const rawBonus = bonusById[invite.id] ?? '10';
    const parsedBonus = Math.max(0, Math.round(Number(rawBonus) || 0));

    if (decision === 'approve' && parsedBonus <= 0) {
      setFeedback({ tone: 'warning', message: 'Enter at least 1 Bonus Point before approving.' });
      return;
    }

    setBusyId(invite.id);
    try {
      const res = await adminReviewReferralInvite({
        inviteId: invite.id,
        decision,
        bonusPoints: decision === 'approve' ? parsedBonus : 0,
      });

      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Could not review invite.' });
        return;
      }

      setFeedback({
        tone: 'neutral',
        message:
          decision === 'approve'
            ? `Approved invite from ${invite.referrer_name} and sent +${parsedBonus} Bonus Points.`
            : `Rejected invite from ${invite.referrer_name}.`,
      });
      await Promise.all([loadInvites(), onChanged()]);
    } catch (err) {
      setFeedback({
        tone: 'warning',
        message: err instanceof Error ? err.message : 'Could not review invite.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const underReview = invites.filter((i) => i.status === 'Under Review');
  const reviewed = invites.filter((i) => i.status !== 'Under Review');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#E9D3A1] bg-white px-4 py-3 card-featured-gold">
        <div>
          <p className="font-display text-[14px] font-bold text-[#1A1615]">
            Referral Invites (Under Review)
          </p>
          <p className="text-[11px] text-[#7A6F6B] tabular-nums">
            {underReview.length} pending · {reviewed.length} reviewed
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadInvites()}
          disabled={loading}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5DDD5] bg-[#FAF9F8] px-3 text-[12px] font-semibold text-[#5E5552] hover:bg-[#F2ECE6] cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      {loading ? (
        <div className="h-32 animate-pulse rounded-2xl bg-[#EFEBE8]" />
      ) : underReview.length === 0 ? (
        <div className="rounded-2xl border border-[#E9D3A1] bg-white card-elevated">
          <EmptyState
            icon={<UserPlus className="h-5 w-5" aria-hidden="true" />}
            title="No referral invites under review"
            description="When members invite friends using their ?ref=CODE link, new signups will appear here for bonus approval."
            compact
          />
        </div>
      ) : (
        <div className="space-y-3">
          {underReview.map((invite) => {
            const busy = busyId === invite.id;
            return (
              <article
                key={invite.id}
                className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-3 card-featured-gold"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5 text-[12px]">
                    <p className="font-display text-[14px] font-bold text-[#1A1615]">
                      {invite.referrer_name}{' '}
                      <span className="font-normal text-[#7A6F6B]">invited</span>{' '}
                      {invite.invited_name}
                    </p>
                    <p className="text-[#5E5552] tabular-nums">
                      Invited phone: {formatPhoneDisplay(invite.invited_phone)}
                    </p>
                    <p className="text-[#7A6F6B]">
                      Code:{' '}
                      <span className="font-mono font-bold text-[#B8142C]">
                        {invite.referral_code}
                      </span>{' '}
                      ·{' '}
                      {new Date(invite.created_at).toLocaleString('en-PH', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-[#F0D395] bg-[#FEF6E2] px-2.5 py-0.5 text-[10px] font-bold text-[#8E5D08]">
                    Under Review
                  </span>
                </div>

                {invite.same_device_flag || invite.no_activity_flag ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {invite.same_device_flag ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#F2B8BF] bg-[#FDF2F3] px-2.5 py-0.5 text-[11px] font-bold text-[#B8142C]">
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Same Device</span>
                      </span>
                    ) : null}
                    {invite.no_activity_flag ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#F0D395] bg-[#FEF6E2] px-2.5 py-0.5 text-[11px] font-bold text-[#9A5B06]">
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>No Check-In / Activity Yet</span>
                      </span>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex items-end gap-2">
                  <label className="w-28 shrink-0">
                    <span className="mb-1 block text-[11px] font-semibold text-[#5E5552]">
                      Bonus Points
                    </span>
                    <input
                      type="number"
                      min={1}
                      value={bonusById[invite.id] ?? '10'}
                      onChange={(e) =>
                        setBonusById((prev) => ({ ...prev, [invite.id]: e.target.value }))
                      }
                      className="h-10 w-full rounded-xl border border-[#DDD6D2] px-3 text-[13px] font-bold tabular-nums"
                    />
                  </label>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleReview(invite, 'approve')}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl bg-[#0F7B55] px-3 text-[12px] font-bold text-white hover:bg-[#0B6344] disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{busy ? 'Saving…' : 'Approve & Send Bonus'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleReview(invite, 'reject')}
                    className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1 rounded-xl border border-[#E5B8BE] bg-[#FDF2F3] px-3 text-[12px] font-bold text-[#B8142C] hover:bg-[#FCE6E8] disabled:opacity-60 cursor-pointer"
                  >
                    <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Reject</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {reviewed.length > 0 ? (
        <div className="space-y-2 pt-2">
          <p className="px-1 text-[12px] font-bold uppercase tracking-wider text-[#7A6F6B]">
            Reviewed History ({reviewed.length})
          </p>
          <div className="overflow-hidden rounded-2xl border border-[#E9E4E1] bg-white divide-y divide-[#F0EBE8]">
            {reviewed.map((invite) => (
              <div
                key={invite.id}
                className="flex items-center justify-between gap-2 px-4 py-3 text-[12px]"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#1A1615] truncate">
                    {invite.referrer_name} → {invite.invited_name}
                  </p>
                  <p className="text-[11px] text-[#827874] tabular-nums">
                    Code: <span className="font-mono">{invite.referral_code}</span>
                    {invite.status === 'Approved' ? ` · +${invite.bonus_points_awarded} pts` : ''}
                  </p>
                  {invite.same_device_flag || invite.no_activity_flag ? (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {invite.same_device_flag ? (
                        <span className="rounded-full bg-[#FDF2F3] px-2 py-0.5 text-[9px] font-bold text-[#B8142C]">
                          Same Device
                        </span>
                      ) : null}
                      {invite.no_activity_flag ? (
                        <span className="rounded-full bg-[#FEF6E2] px-2 py-0.5 text-[9px] font-bold text-[#9A5B06]">
                          No Check-In / Activity Yet
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    invite.status === 'Approved'
                      ? 'bg-[#EAF7F1] text-[#0F7B55]'
                      : 'bg-[#FDF2F3] text-[#B8142C]'
                  }`}
                >
                  {invite.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
