import { useEffect } from 'react';
import { Clock, Megaphone, X } from 'lucide-react';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { playAnnouncementBellSound } from '../../lib/soundEffects';
import { type NotificationItem } from '../../types/domain';

interface AdminAnnouncementModalProps {
  notification: NotificationItem | null;
  busy?: boolean;
  onAcknowledge: (notification: NotificationItem) => void | Promise<void>;
}

function formatAnnouncementTimestamp(iso: string): string {
  try {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toLocaleString('en-PH', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function AdminAnnouncementModal({
  notification,
  busy = false,
  onAcknowledge,
}: AdminAnnouncementModalProps) {
  useBackNavigation(
    Boolean(notification) && !busy,
    () => {
      if (notification) {
        void onAcknowledge(notification);
      }
    },
    30,
  );

  useEffect(() => {
    if (!notification) return;
    playAnnouncementBellSound();
  }, [notification?.id]);

  if (!notification) return null;

  return (
    <div
      className="fixed inset-0 z-[92] mx-auto flex w-full max-w-[430px] items-center justify-center bg-[#060D1B]/78 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="official-announcement-title"
    >
      <div className="animate-fade-up relative w-full max-w-[360px] overflow-hidden rounded-3xl border-2 border-[#D4AF37] bg-[#FAF8F2] shadow-[0_28px_72px_-16px_rgba(6,13,27,0.82)]">
        {/* Top-Right Close Button */}
        <button
          type="button"
          disabled={busy}
          onClick={() => void onAcknowledge(notification)}
          aria-label="Close official announcement"
          className="absolute right-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-[#F5D487]/35 bg-white/10 text-[#FAF8F2] hover:bg-white/20 transition-colors cursor-pointer disabled:opacity-60"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Deep Midnight-Navy Header with Gold Megaphone Emblem */}
        <div
          className="relative overflow-hidden px-5 pt-7 pb-6 text-center text-[#FAF8F2]"
          style={{
            background: 'linear-gradient(155deg, #091326 0%, #14264A 55%, #0D1B36 100%)',
          }}
        >
          {/* Subtle Gold Radial Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 left-1/2 h-44 w-44 -translate-x-1/2 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(212,175,55,0.3) 0%, rgba(212,175,55,0.06) 54%, transparent 74%)',
            }}
          />

          <div className="relative z-10 mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-[#F5D487] bg-gradient-to-br from-[#F7DE95] via-[#D4AF37] to-[#9E7820] text-[#0B162C] shadow-[0_12px_26px_-8px_rgba(0,0,0,0.55)]">
            <Megaphone className="h-8 w-8 stroke-[2.2]" aria-hidden="true" />
          </div>

          <p className="relative z-10 mt-3 text-[10px] font-bold uppercase tracking-[0.2em] text-[#F5D487]">
            Official Announcement
          </p>

          <h2
            id="official-announcement-title"
            className="relative z-10 mt-1.5 font-display text-[19px] font-bold leading-snug text-[#FAF8F2] break-words"
          >
            {notification.title || 'Important Update'}
          </h2>
        </div>

        {/* Classic Gold Hairline Divider */}
        <div
          aria-hidden="true"
          className="h-[3px] w-full"
          style={{
            background:
              'linear-gradient(90deg, #0B162C 0%, #D4AF37 32%, #FFE59B 50%, #D4AF37 68%, #0B162C 100%)',
          }}
        />

        {/* Ivory Message Body */}
        <div className="px-5 py-5 space-y-4">
          <div className="max-h-[40vh] overflow-y-auto overscroll-y-contain rounded-2xl border border-[#E4DEC9] bg-white px-4 py-3.5 text-left shadow-xs">
            <p className="whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-[#1A2233]">
              {notification.body}
            </p>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#647087]">
            <Clock className="h-3.5 w-3.5 shrink-0 text-[#B08A2E]" aria-hidden="true" />
            <span>{formatAnnouncementTimestamp(notification.created_at)}</span>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void onAcknowledge(notification)}
            className="press-tactile flex h-12 w-full items-center justify-center rounded-xl bg-gradient-to-b from-[#1A315E] to-[#0B162C] text-[15px] font-bold text-[#F7DE95] border border-[#D4AF37]/60 shadow-[0_8px_20px_-8px_rgba(9,19,38,0.65)] hover:brightness-110 disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Saving…' : 'Got It'}
          </button>
        </div>
      </div>
    </div>
  );
}
