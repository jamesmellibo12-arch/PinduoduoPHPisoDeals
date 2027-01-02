import { useState } from 'react';
import { Check, Copy, Share2, UserPlus } from 'lucide-react';
import { type ReferralInvite } from '../../types/domain';

interface InviteFriendCardProps {
  referralCode?: string | null;
  invites: ReferralInvite[];
}

export function InviteFriendCard({ referralCode, invites }: InviteFriendCardProps) {
  const [copied, setCopied] = useState(false);
  const [selectedCaptionId, setSelectedCaptionId] = useState<1 | 2 | 3>(1);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const code = referralCode?.trim() || '';
  const inviteLink =
    code && typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${encodeURIComponent(code)}`
      : '';

  const captions: Array<{ id: 1 | 2 | 3; label: string; tone: string; text: string }> = [
    {
      id: 1,
      label: 'Caption 1',
      tone: 'Warm & Friendly',
      text: `Hi friends! God bless! Apil na mo sa PINDUODUO PH — naay Free Rewards gamit Points, ₱45 Promo items (Free Delivery), ug barato nga finds sa Pilikart Store! Register gamit akong link & code (${code}): ${inviteLink}`,
    },
    {
      id: 2,
      label: 'Caption 2',
      tone: 'Short & Sulit',
      text: `Sulit finds alert! Free items sa Rewards tab ug ₱45 only sa Promo tab (1 Ticket + Free Delivery). Join na gamit akong invite code ${code}: ${inviteLink}`,
    },
    {
      id: 3,
      label: 'Caption 3',
      tone: 'Local Community',
      text: `Mga silingan sa Piligayon, Balubal, ug Kibaga! Naa na tay PINDUODUO PH ug Pilikart Store (Today–Tomorrow delivery, COD or GCash). Register diri gamit akong code ${code}: ${inviteLink}`,
    },
  ];

  const activeCaption = captions.find((c) => c.id === selectedCaptionId) ?? captions[0];

  const showToast = (message: string) => {
    setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === message ? null : prev));
    }, 3400);
  };

  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    if (!text) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        return ok;
      } catch {
        return false;
      }
    }
  };

  const handleCopyLink = async () => {
    if (!inviteLink) return;
    const ok = await copyTextToClipboard(inviteLink);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const openExternalLink = (href: string, newTab = true) => {
    try {
      const a = document.createElement('a');
      a.href = href;
      if (newTab) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      // Ignore blocked navigation in restricted WebViews
    }
  };

  const handleShareMessenger = async () => {
    if (!inviteLink) return;
    const fullCaption = activeCaption.text;

    await copyTextToClipboard(fullCaption);
    showToast('Caption copied! Paste it in Messenger.');

    const isMobile =
      typeof navigator !== 'undefined' &&
      /android|iphone|ipad|ipod/i.test(navigator.userAgent || '');

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join PINDUODUO PH',
          text: fullCaption,
          url: inviteLink,
        });
        return;
      } catch (err) {
        // If user explicitly cancelled native share sheet, don't force another window
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    if (isMobile) {
      const deepLink = `fb-messenger://share/?link=${encodeURIComponent(inviteLink)}`;
      openExternalLink(deepLink, false);
      window.setTimeout(() => {
        if (document.visibilityState === 'visible') {
          openExternalLink('https://www.messenger.com/', true);
        }
      }, 900);
      return;
    }

    openExternalLink('https://www.messenger.com/', true);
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

          {/* 3 Switchable Ready-to-Post Captions */}
          <div className="space-y-2 rounded-xl border border-[#E8D5A8] bg-white/90 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A6520]">
                Ready-to-Post Caption
              </span>
              <span className="text-[10px] font-semibold text-[#6A5328]">
                {activeCaption.tone}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Select invite caption">
              {captions.map((cap) => {
                const isSelected = cap.id === selectedCaptionId;
                return (
                  <button
                    key={cap.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedCaptionId(cap.id)}
                    className={`press-tactile min-h-[32px] rounded-full border px-2 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'border-[#B8142C] bg-[#B8142C] text-white shadow-xs'
                        : 'border-[#E6D2A4] bg-[#FFFBF2] text-[#7A5416] hover:bg-[#FFF2D9]'
                    }`}
                  >
                    {cap.label}
                  </button>
                );
              })}
            </div>

            <p className="rounded-lg border border-[#F0E4C8] bg-[#FFFDF8] px-2.5 py-2 text-[11px] leading-relaxed text-[#3B3330] break-words">
              {activeCaption.text}
            </p>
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
              onClick={() => void handleShareMessenger()}
              className="press-tactile inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#0066CC]/30 bg-gradient-to-r from-[#0084FF] to-[#0066CC] px-3 text-[12px] font-bold text-white shadow-sm hover:brightness-105 cursor-pointer"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              <span>Share to Messenger</span>
            </button>
          </div>

          {toastMessage ? (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[#A8DDC6] bg-[#EAF7F1] px-3 py-2 text-[11px] font-bold text-[#0F7B55] shadow-xs"
            >
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{toastMessage}</span>
            </div>
          ) : null}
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
