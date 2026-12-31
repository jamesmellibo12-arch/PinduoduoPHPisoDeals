import { useState } from 'react';
import { Check, Copy, Share2, UserPlus } from 'lucide-react';
import { type ReferralInvite } from '../../types/domain';

interface InviteFriendCardProps {
  referralCode?: string | null;
  invites: ReferralInvite[];
}

export function InviteFriendCard({ referralCode, invites }: InviteFriendCardProps) {
  const [copied, setCopied] = useState(false);

  const code = referralCode?.trim() || '';
  const inviteLink =
    code && typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${encodeURIComponent(code)}`
      : '';

  const handleCopyLink = async () => {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      try {
        const input = document.createElement('input');
        input.value = inviteLink;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2200);
      } catch {
        // Ignore clipboard restriction
      }
    }
  };

  const shareText = `Join me on PINDUODUO PH and earn free Rewards & Piso Deals! Use my invite link: ${inviteLink}`;
  const messengerShareUrl = inviteLink
    ? `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(inviteLink)}&quote=${encodeURIComponent(shareText)}`
    : '';

  const handleShareMessenger = () => {
    if (!inviteLink) return;
    if (navigator.share) {
      navigator
        .share({
          title: 'Join PINDUODUO PH',
          text: shareText,
          url: inviteLink,
        })
        .catch(() => {
          // User cancelled or unsupported
        });
      return;
    }
    try {
      window.open(messengerShareUrl, '_blank', 'noopener,noreferrer');
    } catch {
      // Ignore blocked popup
    }
  };

  const statusBadgeClass = (status: ReferralInvite['status']) => {
    if (status === 'Approved') {
      return 'border-[#A8DDC6] bg-[#EAF7F1] text-[#0F7B55]';
    }
    if (status === 'Rejected') {
      return 'border-[#F0B8BE] bg-[#FDF2F3] text-[#B8142C]';
    }
    return 'border-[#F0D395] bg-[#FEF6E2] text-[#8E5D08]';
  };

  return (
    <section className="animate-fade-up relative overflow-hidden rounded-2xl border border-[#E6C782] bg-gradient-to-br from-[#FFFDF7] via-[#FFF6E5] to-[#FDEFC9] p-4 shadow-sm card-featured-gold space-y-3">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#B8142C] to-[#7A0918] text-[#FFE59B] shadow-sm">
          <UserPlus className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#9A6E18]">
            Earn Referral Bonus Points
          </p>
          <h3 className="font-display text-[15px] font-bold text-[#7A0918]">
            Invite a Friend
          </h3>
          <p className="mt-0.5 text-[11px] leading-snug text-[#6A5328]">
            Share your personal invite link. When a friend signs up, our Seller reviews it and sends your Bonus Points!
          </p>
        </div>
      </div>

      {code ? (
        <>
          <div className="rounded-xl border border-[#E6C782] bg-white px-3 py-2.5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A6520]">
                Your Referral Code
              </span>
              <span className="font-mono text-[14px] font-extrabold tracking-wide text-[#B8142C]">
                {code}
              </span>
            </div>
            <p className="truncate font-mono text-[11px] text-[#5E5552]">{inviteLink}</p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="press-tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-[#C61A33] to-[#990F23] px-3 text-[12px] font-bold text-white shadow-sm hover:brightness-105 cursor-pointer"
            >
              {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              <span>{copied ? 'Link Copied!' : 'Copy Link'}</span>
            </button>

            <button
              type="button"
              onClick={handleShareMessenger}
              className="press-tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#0066CC]/30 bg-gradient-to-r from-[#0084FF] to-[#0066CC] px-3 text-[12px] font-bold text-white shadow-sm hover:brightness-105 cursor-pointer"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              <span>Share to Messenger</span>
            </button>
          </div>
        </>
      ) : (
        <p className="rounded-xl border border-dashed border-[#DFC78B] bg-white/80 px-3 py-2.5 text-center text-[11px] text-[#7A612B]">
          Your personal referral code will appear once the referral database migration is applied.
        </p>
      )}

      {/* Sent Invites Status List */}
      <div className="border-t border-[#E8D5A8] pt-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-bold text-[#6A4C14]">
            Your Invites ({invites.length})
          </p>
        </div>

        {invites.length === 0 ? (
          <p className="text-[11px] text-[#857249]">
            No invited friends yet. Share your link to start earning Bonus Points.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-40 overflow-y-auto overscroll-y-contain">
            {invites.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#EFE2BE] bg-white/95 px-3 py-2 text-[11px]"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#1A1615] truncate">
                    Code: <span className="font-mono">{inv.referral_code}</span>
                  </p>
                  <p className="text-[10px] text-[#827874] tabular-nums">
                    {new Date(inv.created_at).toLocaleDateString('en-PH', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                    {inv.status === 'Approved' && inv.bonus_points_awarded > 0
                      ? ` · +${inv.bonus_points_awarded} pts`
                      : ''}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(
                    inv.status,
                  )}`}
                >
                  {inv.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
