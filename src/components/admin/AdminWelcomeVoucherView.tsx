import { useEffect, useState } from 'react';
import { Gift } from 'lucide-react';
import { WelcomeVoucherTicket } from '../member/WelcomeVoucherCard';
import { StatusNotice } from '../StatusNotice';
import {
  adminSaveWelcomeVoucherSettings,
  fetchWelcomeVoucherSettingsAdmin,
} from '../../services/adminService';

export function AdminWelcomeVoucherView({ adminId }: { adminId: string }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEnabled, setIsEnabled] = useState(true);
  const [title, setTitle] = useState('Welcome Gift Voucher!');
  const [subtitle, setSubtitle] = useState(
    'Thank you for joining PINDUODUO PH! Claim your one-time starter bonus.',
  );
  const [bonusPoints, setBonusPoints] = useState('10');
  const [bonusCoins, setBonusCoins] = useState('10');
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
        const res = await fetchWelcomeVoucherSettingsAdmin();
        if (!active) return;
        if (res.status === 'error') {
          setFeedback({
            tone: 'warning',
            message: res.message ?? 'Could not load welcome voucher settings.',
          });
          return;
        }
        if (res.data) {
          setIsEnabled(Boolean(res.data.is_enabled));
          setTitle(res.data.title || 'Welcome Gift Voucher!');
          setSubtitle(
            res.data.subtitle ||
              'Thank you for joining PINDUODUO PH! Claim your one-time starter bonus.',
          );
          setBonusPoints(String(Math.max(0, Number(res.data.bonus_points ?? 0) || 0)));
          setBonusCoins(String(Math.max(0, Number(res.data.bonus_coins ?? 0) || 0)));
          setUpdatedAt(res.data.updated_at ?? null);
        }
      } catch (err) {
        if (!active) return;
        setFeedback({
          tone: 'warning',
          message:
            err instanceof Error ? err.message : 'Could not load welcome voucher settings.',
        });
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const parsedPoints = Math.max(0, Math.round(Number(bonusPoints) || 0));
  const parsedCoins = Math.max(0, Math.round(Number(bonusCoins) || 0));

  const handleSave = async () => {
    setFeedback(null);
    if (!title.trim()) {
      setFeedback({ tone: 'warning', message: 'Please enter a voucher title.' });
      return;
    }
    if (Number(bonusPoints) < 0 || Number(bonusCoins) < 0) {
      setFeedback({
        tone: 'warning',
        message: 'Bonus Points and Bonus Tickets must be 0 or higher.',
      });
      return;
    }

    setSaving(true);
    try {
      const res = await adminSaveWelcomeVoucherSettings({
        adminId,
        is_enabled: isEnabled,
        title,
        subtitle,
        bonus_points: parsedPoints,
        bonus_coins: parsedCoins,
      });
      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not save welcome voucher settings.',
        });
        return;
      }
      setUpdatedAt(res.data.updated_at ?? new Date().toISOString());
      setFeedback({
        tone: 'neutral',
        message: res.data.is_enabled
          ? `Welcome Voucher saved! Unclaimed members will see +${res.data.bonus_points} Points & +${res.data.bonus_coins} Tickets.`
          : 'Welcome Voucher saved and currently disabled.',
      });
    } catch (err) {
      setFeedback({
        tone: 'warning',
        message: err instanceof Error ? err.message : 'Could not save welcome voucher settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-4 card-featured-gold">
        <div className="flex items-center gap-2">
          <Gift className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
          <h2 className="font-display text-[16px] font-bold text-[#1A1615]">
            One-Time Welcome Voucher
          </h2>
        </div>
        <p className="text-[12px] leading-relaxed text-[#5E5552]">
          Configure the one-time bonus voucher shown as a surprise pop-up after registration and as
          a ticket right below Daily Check-In on Member Home until claimed. Once claimed, it credits
          both Points and Tickets directly into live balances and disappears permanently.
        </p>

        {loading ? (
          <div className="h-48 animate-pulse rounded-xl bg-[#EFEBE8]" />
        ) : (
          <div className="space-y-3.5">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E9D3A1] bg-[#FAF5EA] px-3.5 py-3 cursor-pointer">
              <div className="min-w-0">
                <span className="block text-[13px] font-bold text-[#1A1615]">
                  Enable Welcome Voucher
                </span>
                <span className="block text-[11px] text-[#5E5552]">
                  {isEnabled
                    ? 'Active — shown to members who have not claimed it yet.'
                    : 'Off — hidden from all members until re-enabled.'}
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
                htmlFor="welcome-voucher-title"
                className="mb-1 block text-[12px] font-semibold text-[#4C4340]"
              >
                Title
              </label>
              <input
                id="welcome-voucher-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={80}
                placeholder="Welcome Gift Voucher!"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3.5 text-[13px] font-semibold text-[#1A1615] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
              />
            </div>

            <div>
              <label
                htmlFor="welcome-voucher-subtitle"
                className="mb-1 block text-[12px] font-semibold text-[#4C4340]"
              >
                Subtitle
              </label>
              <textarea
                id="welcome-voucher-subtitle"
                rows={2}
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                maxLength={180}
                placeholder="Thank you for joining PINDUODUO PH! Claim your one-time starter bonus."
                className="w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3.5 py-2.5 text-[13px] text-[#1A1615] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="welcome-voucher-points"
                  className="mb-1 block text-[12px] font-semibold text-[#4C4340]"
                >
                  Bonus Points (&ge; 0)
                </label>
                <input
                  id="welcome-voucher-points"
                  type="number"
                  min={0}
                  step={1}
                  value={bonusPoints}
                  onChange={(e) => setBonusPoints(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3.5 text-[14px] font-bold tabular-nums text-[#1A1615] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="welcome-voucher-coins"
                  className="mb-1 block text-[12px] font-semibold text-[#4C4340]"
                >
                  Bonus Tickets (&ge; 0)
                </label>
                <input
                  id="welcome-voucher-coins"
                  type="number"
                  min={0}
                  step={1}
                  value={bonusCoins}
                  onChange={(e) => setBonusCoins(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3.5 text-[14px] font-bold tabular-nums text-[#1A1615] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                />
              </div>
            </div>

            {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="btn-shimmer-gold press-tactile min-h-[46px] w-full rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-5 text-[14px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Welcome Voucher'}
            </button>

            {updatedAt ? (
              <p className="text-center text-[11px] text-[#827874] tabular-nums">
                Last saved:{' '}
                {new Date(updatedAt).toLocaleString('en-PH', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </p>
            ) : null}
          </div>
        )}
      </div>

      {/* Live Ticket Preview */}
      <div className="space-y-2">
        <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-[#7A6F6B]">
          Live Ticket Preview
        </p>
        <WelcomeVoucherTicket
          settings={{
            title,
            subtitle,
            bonus_points: parsedPoints,
            bonus_coins: parsedCoins,
          }}
          preview
        />
      </div>
    </div>
  );
}
