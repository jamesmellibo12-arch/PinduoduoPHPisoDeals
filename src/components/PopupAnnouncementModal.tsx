import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useBackNavigation } from '../hooks/useBackNavigation';
import { fetchPopupAnnouncement } from '../services/memberService';
import { type PopupAnnouncement } from '../types/domain';

const POPUP_SESSION_PREFIX = 'pdd_popup_seen:';

function getAnnouncementKey(announcement: PopupAnnouncement): string {
  const version = announcement.updated_at?.trim() || `${announcement.title}:${announcement.message.length}`;
  return `${POPUP_SESSION_PREFIX}${version}`;
}

function hasSeenAnnouncement(announcement: PopupAnnouncement): boolean {
  try {
    return window.sessionStorage.getItem(getAnnouncementKey(announcement)) === '1';
  } catch {
    return false;
  }
}

function markAnnouncementSeen(announcement: PopupAnnouncement): void {
  try {
    window.sessionStorage.setItem(getAnnouncementKey(announcement), '1');
  } catch {
    // Ignore storage restrictions in sandboxed WebViews
  }
}

/**
 * Pure lightweight SVG golden firework burst used along the left and right edges
 * of the festive announcement card (no canvas or heavy animation overhead).
 */
function FireworkBurstSvg({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 80 80"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <g strokeLinecap="round">
        <line x1="40" y1="40" x2="40" y2="8" stroke="#D4AF37" strokeWidth="1.6" />
        <line x1="40" y1="40" x2="40" y2="72" stroke="#D4AF37" strokeWidth="1.4" strokeOpacity="0.85" />
        <line x1="40" y1="40" x2="8" y2="40" stroke="#D4AF37" strokeWidth="1.6" />
        <line x1="40" y1="40" x2="72" y2="40" stroke="#D4AF37" strokeWidth="1.4" strokeOpacity="0.85" />
        <line x1="40" y1="40" x2="17" y2="17" stroke="#E6B94D" strokeWidth="1.4" />
        <line x1="40" y1="40" x2="63" y2="63" stroke="#E6B94D" strokeWidth="1.4" strokeOpacity="0.8" />
        <line x1="40" y1="40" x2="63" y2="17" stroke="#E6B94D" strokeWidth="1.4" />
        <line x1="40" y1="40" x2="17" y2="63" stroke="#E6B94D" strokeWidth="1.4" strokeOpacity="0.8" />
        <line x1="40" y1="40" x2="27" y2="11" stroke="#F5D487" strokeWidth="1" strokeOpacity="0.8" />
        <line x1="40" y1="40" x2="53" y2="11" stroke="#F5D487" strokeWidth="1" strokeOpacity="0.8" />
        <line x1="40" y1="40" x2="69" y2="27" stroke="#F5D487" strokeWidth="1" strokeOpacity="0.8" />
        <line x1="40" y1="40" x2="11" y2="53" stroke="#F5D487" strokeWidth="1" strokeOpacity="0.8" />
      </g>
      <circle cx="40" cy="40" r="3.2" fill="#FFE59B" />
      <circle cx="40" cy="8" r="2" fill="#FFE59B" />
      <circle cx="72" cy="40" r="1.8" fill="#D4AF37" />
      <circle cx="8" cy="40" r="1.8" fill="#D4AF37" />
      <circle cx="40" cy="72" r="1.8" fill="#E6B94D" />
      <circle cx="17" cy="17" r="2" fill="#B8142C" fillOpacity="0.55" />
      <circle cx="63" cy="17" r="2" fill="#B8142C" fillOpacity="0.55" />
      <circle cx="63" cy="63" r="1.8" fill="#FFE59B" />
      <circle cx="17" cy="63" r="1.8" fill="#FFE59B" />
    </svg>
  );
}

interface PopupAnnouncementCardProps {
  announcement: Pick<PopupAnnouncement, 'badge_text' | 'title' | 'message'>;
  onClose?: () => void;
  preview?: boolean;
}

export function PopupAnnouncementCard({
  announcement,
  onClose,
  preview = false,
}: PopupAnnouncementCardProps) {
  const badge = announcement.badge_text.trim();
  const title = announcement.title.trim() || 'Special Announcement';
  const message = announcement.message.trim();

  return (
    <div
      className={`relative w-full overflow-hidden rounded-3xl border-2 border-[#D4AF37] bg-gradient-to-b from-[#FFFDF9] via-[#FFF6E5] to-[#FCECC8] shadow-[0_22px_54px_-16px_rgba(90,6,18,0.52)] ${
        preview ? 'max-w-[360px] mx-auto' : 'max-w-[356px]'
      }`}
    >
      {/* Top Crimson-and-Gold Shimmer Ribbon */}
      <div
        className="h-1.5 w-full"
        style={{
          background:
            'linear-gradient(90deg, #7A0918 0%, #B8142C 26%, #FFE59B 50%, #B8142C 74%, #7A0918 100%)',
        }}
        aria-hidden="true"
      />

      {/* Lightweight Decorative Golden Fireworks Along Left & Right Edges */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <FireworkBurstSvg className="absolute -left-7 top-6 h-20 w-20 opacity-75 popup-sparkle-soft" />
        <FireworkBurstSvg className="absolute -right-7 top-10 h-20 w-20 opacity-75 popup-sparkle-soft" />
        <FireworkBurstSvg className="absolute -left-6 bottom-12 h-16 w-16 opacity-60" />
        <FireworkBurstSvg className="absolute -right-6 bottom-14 h-16 w-16 opacity-60" />
        <span className="absolute left-3.5 top-28 h-1.5 w-1.5 rounded-full bg-[#D4AF37] opacity-75" />
        <span className="absolute right-4 top-32 h-1.5 w-1.5 rounded-full bg-[#B8142C] opacity-55" />
        <span className="absolute left-6 bottom-20 h-2 w-2 rounded-full bg-[#FFE59B] opacity-90" />
        <span className="absolute right-5 bottom-8 h-1.5 w-1.5 rounded-full bg-[#D4AF37] opacity-80" />
      </div>

      {/* Top-Right Close Button */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close announcement"
        className="press-tactile absolute right-3 top-3.5 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-[#E6C782] bg-white/90 text-[#7A0918] shadow-xs hover:bg-[#FDF2F3] cursor-pointer"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>

      {/* Card Content */}
      <div className="relative z-10 px-6 pb-6 pt-6 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#E6C782] bg-gradient-to-br from-[#B8142C] to-[#7A0918] text-[#FFE59B] shadow-[0_8px_18px_-8px_rgba(122,9,24,0.55)]">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </div>

        {badge ? (
          <div className="mt-3.5 flex justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37] bg-gradient-to-r from-[#FFF8E1] via-[#FDECB8] to-[#FFF8E1] px-3.5 py-1 font-display text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#7A0918] shadow-xs">
              {badge}
            </span>
          </div>
        ) : null}

        <h2
          id={preview ? undefined : 'popup-announcement-title'}
          className="mt-3 font-serif text-[22px] font-bold leading-tight text-[#5A0712]"
        >
          {title}
        </h2>

        <div
          className="mx-auto my-3 h-[2px] w-16 rounded-full"
          style={{
            background: 'linear-gradient(90deg, transparent, #D4AF37, transparent)',
          }}
          aria-hidden="true"
        />

        <p className="whitespace-pre-line text-[14px] leading-relaxed text-[#3E2C23] break-words">
          {message}
        </p>

        <button
          type="button"
          onClick={onClose}
          className="press-tactile btn-shimmer-gold mt-5 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#C71A34] via-[#B8142C] to-[#8E0E22] px-6 font-display text-[14px] font-bold tracking-wide text-white shadow-[0_10px_22px_-10px_rgba(122,9,24,0.65)] hover:brightness-105 cursor-pointer"
        >
          <span>OK</span>
        </button>
      </div>
    </div>
  );
}

interface PopupAnnouncementModalProps {
  /** Only display after the 5-second splash screen has completed */
  ready: boolean;
}

export function PopupAnnouncementModal({ ready }: PopupAnnouncementModalProps) {
  const [announcement, setAnnouncement] = useState<PopupAnnouncement | null>(null);
  const [open, setOpen] = useState(false);

  // Fetch during splash so the festive card opens crisply right after it finishes
  useEffect(() => {
    let active = true;
    const load = async () => {
      const res = await fetchPopupAnnouncement();
      if (!active || res.status !== 'success' || !res.data) return;
      const item = res.data;
      if (item.is_enabled && item.message.trim().length > 0 && !hasSeenAnnouncement(item)) {
        setAnnouncement(item);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (ready && announcement && !hasSeenAnnouncement(announcement)) {
      setOpen(true);
    }
  }, [ready, announcement]);

  const handleClose = () => {
    if (announcement) {
      markAnnouncementSeen(announcement);
    }
    setOpen(false);
  };

  useBackNavigation(open, handleClose);

  if (!open || !announcement) return null;

  return (
    <div
      className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-[80] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="popup-announcement-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="animate-fade-up w-full flex justify-center">
        <PopupAnnouncementCard announcement={announcement} onClose={handleClose} />
      </div>
    </div>
  );
}
