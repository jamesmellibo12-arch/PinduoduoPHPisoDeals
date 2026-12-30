import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { PopupAnnouncementCard } from '../PopupAnnouncementModal';
import { StatusNotice } from '../StatusNotice';
import {
  adminSavePopupAnnouncement,
  fetchPopupAnnouncementAdmin,
} from '../../services/adminService';

const BADGE_PRESETS = [
  'HAPPY NEW YEAR 2027',
  'MERRY CHRISTMAS',
  'COMMUNITY ANNOUNCEMENT',
  'SPECIAL PROMO',
] as const;

export function AdminPopupAnnouncementView({ adminId }: { adminId: string }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEnabled, setIsEnabled] = useState(false);
  const [badgeText, setBadgeText] = useState('HAPPY NEW YEAR 2027');
  const [title, setTitle] = useState('Happy New Year 2027!');
  const [message, setMessage] = useState('');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'neutral' | 'warning';
    message: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await fetchPopupAnnouncementAdmin();
        if (!active) return;
        if (res.status === 'error') {
          setFeedback({
            tone: 'warning',
            message: res.message ?? 'Could not load pop-up announcement.',
          });
          return;
        }
        if (res.data) {
          setIsEnabled(Boolean(res.data.is_enabled));
          setBadgeText(res.data.badge_text ?? 'HAPPY NEW YEAR 2027');
          setTitle(res.data.title ?? '');
          setMessage(res.data.message ?? '');
          setUpdatedAt(res.data.updated_at ?? null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async () => {
    setFeedback(null);
    if (isEnabled && !message.trim()) {
      setFeedback({
        tone: 'warning',
        message: 'Please enter a message before enabling the pop-up announcement.',
      });
      return;
    }

    setSaving(true);
    try {
      const res = await adminSavePopupAnnouncement({
        adminId,
        is_enabled: isEnabled,
        badge_text: badgeText,
        title,
        message,
      });
      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not save pop-up announcement.',
        });
        return;
      }
      setUpdatedAt(res.data.updated_at ?? new Date().toISOString());
      setFeedback({
        tone: 'neutral',
        message: res.data.is_enabled
          ? 'Pop-up announcement saved and enabled! Members will see it right after the splash screen on their next visit.'
          : 'Pop-up announcement saved and currently turned off.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-4 card-featured-gold">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#A97E2F]" aria-hidden="true" />
          <h2 className="font-display text-[16px] font-bold text-[#1A1615]">
            Festive Pop-Up Announcement
          </h2>
        </div>
        <p className="text-[12px] leading-relaxed text-[#5E5552]">
          Shown right after the 5-second splash screen when enabled and the message is non-empty.
          Every time you save a new version, members will see it again on their next visit.
        </p>

        {loading ? (
          <div className="h-44 animate-pulse rounded-xl bg-[#EFEBE8]" />
        ) : (
          <div className="space-y-3.5">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E9D3A1] bg-[#FAF5EA] px-3.5 py-3 cursor-pointer">
              <div className="min-w-0">
                <span className="block text-[13px] font-bold text-[#1A1615]">
                  Enable Pop-Up Announcement
                </span>
                <span className="block text-[11px] text-[#5E5552]">
                  {isEnabled
                    ? 'Active — will greet members after the splash screen.'
                    : 'Off — hidden from members until enabled.'}
                </span>
              </div>
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-[#B8142C]"
              />
            </label>

            <div>
              <label
                htmlFor="popup-badge-input"
                className="mb-1 block text-[12px] font-semibold text-[#4C4340]"
              >
                Badge Text
              </label>
              <input
                id="popup-badge-input"
                type="text"
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                placeholder="HAPPY NEW YEAR 2027"
                maxLength={60}
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3.5 text-[13px] font-semibold uppercase tracking-wide text-[#7A0918] focus:border-[#D4AF37] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/25"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {BADGE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setBadgeText(preset)}
                    className="rounded-full border border-[#E9D3A1] bg-[#FFF9EE] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#7A0918] hover:bg-[#FCEEC8] cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="popup-title-input"
                className="mb-1 block text-[12px] font-semibold text-[#4C4340]"
              >
                Title
              </label>
              <input
                id="popup-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Happy New Year 2027!"
                maxLength={90}
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3.5 font-serif text-[15px] font-bold text-[#1A1615] focus:border-[#D4AF37] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/25"
              />
            </div>

            <div>
              <label
                htmlFor="popup-message-input"
                className="mb-1 block text-[12px] font-semibold text-[#4C4340]"
              >
                Message
              </label>
              <textarea
                id="popup-message-input"
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write a warm New Year greeting or important announcement for members…"
                className="w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3.5 py-2.5 text-[14px] leading-relaxed text-[#1A1615] focus:border-[#D4AF37] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/25"
              />
            </div>
          </div>
        )}

        {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

        <div className="flex flex-col gap-2 pt-1">
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => void handleSave()}
            className="press-tactile min-h-[44px] w-full rounded-xl bg-gradient-to-r from-[#B8142C] to-[#8E0E22] px-5 text-[13px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving Announcement…' : 'Save Pop-Up Announcement'}
          </button>
          {updatedAt ? (
            <p className="text-center text-[11px] text-[#827874]">
              Last saved: {new Date(updatedAt).toLocaleString('en-PH')}
            </p>
          ) : null}
        </div>
      </div>

      {/* Live Preview */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <p className="text-[12px] font-semibold text-[#5E5552]">Live Pop-Up Preview</p>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              isEnabled && message.trim()
                ? 'bg-[#ECFDF3] text-[#146C43] border border-[#B6E2C8]'
                : 'bg-[#F5F2EF] text-[#5E5552] border border-[#DDD6D2]'
            }`}
          >
            {isEnabled && message.trim() ? 'Will Display' : 'Hidden'}
          </span>
        </div>
        <div className="rounded-2xl bg-[#1A1615]/80 p-4">
          <PopupAnnouncementCard
            preview
            announcement={{
              badge_text: badgeText,
              title: title || 'Happy New Year 2027!',
              message:
                message ||
                'Your festive greeting message will appear here with golden firework accents along both sides.',
            }}
          />
        </div>
      </div>
    </div>
  );
}
