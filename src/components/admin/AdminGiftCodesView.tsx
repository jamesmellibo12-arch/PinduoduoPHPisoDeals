import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Clock,
  Copy,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Ticket,
  Trash2,
  X,
} from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { StatusNotice } from '../StatusNotice';
import { ConfirmActionDialog } from './ConfirmActionDialog';
import { playCopySound } from '../../lib/soundEffects';
import {
  adminCreateGiftCode,
  adminDeleteGiftCode,
  adminToggleGiftCodeActive,
  adminUpdateGiftCode,
} from '../../services/adminService';
import { MAX_ACTIVE_GIFT_CODES, type GiftCode } from '../../types/domain';

interface AdminGiftCodesViewProps {
  adminId: string;
  giftCodes: GiftCode[];
  onChanged: () => Promise<void>;
}

function isGiftCodeExpired(gc: GiftCode, nowMs: number): boolean {
  if (!gc.expires_at) return false;
  const t = new Date(gc.expires_at).getTime();
  return Number.isFinite(t) && nowMs > t;
}

function getTicketStatus(gc: GiftCode, nowMs: number): 'Active' | 'Full' | 'Paused' | 'Expired' {
  if (isGiftCodeExpired(gc, nowMs)) return 'Expired';
  if (!gc.is_active) return 'Paused';
  if (gc.claimed_count >= gc.max_claims) return 'Full';
  return 'Active';
}

function isoToLocalInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localInputValueToIso(val: string): string | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function formatExpiryBadgeText(expiresAt: string, nowMs: number): string {
  const targetMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(targetMs)) return 'Invalid date';
  if (nowMs >= targetMs) {
    return `Expired ${new Date(targetMs).toLocaleString('en-PH', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })}`;
  }
  const diffMin = Math.floor((targetMs - nowMs) / 60000);
  if (diffMin < 60) return `Expires in ${Math.max(1, diffMin)}m`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Expires in ${diffHours}h ${diffMin % 60}m`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 7) return `Expires in ${diffDays}d ${diffHours % 24}h`;
  return `Expires ${new Date(targetMs).toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function AdminGiftCodesView({
  adminId,
  giftCodes,
  onChanged,
}: AdminGiftCodesViewProps) {
  const activeCount = giftCodes.filter((g) => g.is_active).length;
  const slotsFull = activeCount >= MAX_ACTIVE_GIFT_CODES;

  const [editing, setEditing] = useState<GiftCode | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [pointsInput, setPointsInput] = useState('50');
  const [maxClaimsInput, setMaxClaimsInput] = useState('25');
  const [expiresAtInput, setExpiresAtInput] = useState('');
  const [isActiveInput, setIsActiveInput] = useState(!slotsFull);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GiftCode | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'neutral' | 'warning';
    message: string;
  } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const resetForm = () => {
    setEditing(null);
    setCodeInput('');
    setPointsInput('50');
    setMaxClaimsInput('25');
    setExpiresAtInput('');
    setIsActiveInput(activeCount < MAX_ACTIVE_GIFT_CODES);
  };

  const handleStartEdit = (gc: GiftCode) => {
    setEditing(gc);
    setCodeInput(gc.code);
    setPointsInput(String(gc.points_reward));
    setMaxClaimsInput(String(gc.max_claims));
    setExpiresAtInput(isoToLocalInputValue(gc.expires_at));
    setIsActiveInput(gc.is_active);
    setFeedback(null);
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // ignore in restricted WebViews
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const normalizedCode = codeInput.trim().toUpperCase().replace(/\s+/g, '');
    const pointsReward = Number.parseInt(pointsInput, 10);
    const maxClaims = Number.parseInt(maxClaimsInput, 10);

    if (!normalizedCode) {
      setFeedback({ tone: 'warning', message: 'Please enter a gift code.' });
      return;
    }
    if (!Number.isFinite(pointsReward) || pointsReward <= 0) {
      setFeedback({
        tone: 'warning',
        message: 'Points reward must be a whole number greater than 0.',
      });
      return;
    }
    if (!Number.isFinite(maxClaims) || maxClaims <= 0) {
      setFeedback({
        tone: 'warning',
        message: 'Max claims must be a whole number greater than 0.',
      });
      return;
    }

    const expiresAtIso = localInputValueToIso(expiresAtInput);
    setSaving(true);
    try {
      if (editing) {
        const res = await adminUpdateGiftCode({
          adminId,
          id: editing.id,
          code: normalizedCode,
          points_reward: pointsReward,
          max_claims: maxClaims,
          claimed_count: editing.claimed_count,
          is_active: isActiveInput,
          was_active: editing.is_active,
          expires_at: expiresAtIso,
          currentActiveCount: activeCount,
        });
        if (res.status !== 'success' || !res.data) {
          setFeedback({
            tone: 'warning',
            message: res.message ?? 'Could not update gift code.',
          });
          return;
        }
        setFeedback({
          tone: 'neutral',
          message: `Updated gift code ${res.data.code} (+${res.data.points_reward} pts · max ${res.data.max_claims} claims).`,
        });
        resetForm();
        await onChanged();
      } else {
        const res = await adminCreateGiftCode({
          adminId,
          code: normalizedCode,
          points_reward: pointsReward,
          max_claims: maxClaims,
          is_active: isActiveInput,
          expires_at: expiresAtIso,
          currentActiveCount: activeCount,
        });
        if (res.status !== 'success' || !res.data) {
          setFeedback({
            tone: 'warning',
            message: res.message ?? 'Could not create gift code.',
          });
          return;
        }
        setFeedback({
          tone: 'neutral',
          message: `Created gift code ${res.data.code} (+${res.data.points_reward} pts · max ${res.data.max_claims} claims).`,
        });
        setCodeInput('');
        setPointsInput('50');
        setMaxClaimsInput('25');
        setExpiresAtInput('');
        setIsActiveInput(activeCount + (res.data.is_active ? 1 : 0) < MAX_ACTIVE_GIFT_CODES);
        await onChanged();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (gc: GiftCode) => {
    setFeedback(null);
    setBusyId(gc.id);
    try {
      const nextActive = !gc.is_active;
      const res = await adminToggleGiftCodeActive({
        adminId,
        giftCode: gc,
        nextActive,
        currentActiveCount: activeCount,
      });
      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not update gift code status.',
        });
        return;
      }
      setFeedback({
        tone: 'neutral',
        message: `${res.data.code} is now ${res.data.is_active ? 'Active' : 'Paused'}.`,
      });
      await onChanged();
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = async (gc: GiftCode) => {
    const ok = await copyTextSafe(gc.code);
    if (ok) {
      playCopySound();
      setCopiedId(gc.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === gc.id ? null : prev));
      }, 2000);
    } else {
      setFeedback({
        tone: 'warning',
        message: `Copy unavailable on this device. Code: ${gc.code}`,
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      const res = await adminDeleteGiftCode({
        adminId,
        id: deleteTarget.id,
        code: deleteTarget.code,
      });
      if (res.status !== 'success') {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not delete gift code.',
        });
        return;
      }
      if (editing?.id === deleteTarget.id) {
        resetForm();
      }
      setFeedback({
        tone: 'neutral',
        message: `Deleted gift code ${deleteTarget.code}. Slot is now open.`,
      });
      setDeleteTarget(null);
      await onChanged();
    } finally {
      setDeleting(false);
    }
  };

  const canEnableInForm = Boolean(editing?.is_active) || !slotsFull;

  return (
    <div className="space-y-4">
      {/* Live Slot Indicator */}
      <section className="rounded-2xl border border-[#E9D3A1] bg-gradient-to-br from-[#7A0918] via-[#A61127] to-[#6B0816] p-4 text-white card-featured-gold">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#FFE59B]/60 bg-white/10 text-[#FFE59B]">
              <Ticket className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#F5D487]">
                Active Gift Code Slots
              </p>
              <p className="font-display text-[22px] font-bold leading-tight text-white tabular-nums">
                {activeCount} / {MAX_ACTIVE_GIFT_CODES} active codes
              </p>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
              slotsFull
                ? 'border-[#FFE59B] bg-[#FFE59B] text-[#7A0918]'
                : 'border-[#FFE59B]/50 bg-white/15 text-[#FFF5E4]'
            }`}
          >
            {slotsFull ? 'Slots Full' : `${MAX_ACTIVE_GIFT_CODES - activeCount} open`}
          </span>
        </div>

        {/* 6 Visual Ticket Slot Pips */}
        <div className="mt-3.5 grid grid-cols-6 gap-1.5" aria-hidden="true">
          {Array.from({ length: MAX_ACTIVE_GIFT_CODES }, (_, idx) => {
            const filled = idx < activeCount;
            return (
              <div
                key={idx}
                className={`h-2 rounded-full transition-colors ${
                  filled
                    ? 'bg-gradient-to-r from-[#FFE59B] to-[#D4AF37] shadow-[0_0_8px_rgba(255,229,155,0.45)]'
                    : 'bg-white/20'
                }`}
              />
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-[#FFF5E4]/85">
          Secret codes are never shown to members until claimed. Copy any ticket to share in Messenger or Freedom Chat.
        </p>
      </section>

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      {/* Create / Edit Gift Code Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-3.5 card-featured-gold"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-[15px] font-bold text-[#1A1615] flex items-center gap-2">
            {editing ? (
              <>
                <Pencil className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
                <span>Edit / Replace Code</span>
              </>
            ) : (
              <>
                <Plus className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
                <span>Create Gift Code</span>
              </>
            )}
          </h2>
          {editing ? (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#DDD6D2] px-2.5 text-[12px] font-semibold text-[#5E5552] hover:bg-[#FAF7F5] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cancel</span>
            </button>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="admin-gift-code-input"
            className="block text-[12px] font-semibold text-[#4C4340] mb-1"
          >
            Gift Code (auto-uppercased)
          </label>
          <input
            id="admin-gift-code-input"
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/\s+/g, ''))}
            placeholder="e.g. BLESSED50"
            maxLength={32}
            autoCapitalize="characters"
            spellCheck={false}
            required
            className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3.5 font-mono text-[14px] font-bold tracking-wider text-[#7A0918] placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-[#9A908C] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
          <p className="mt-1 text-[11px] text-[#827874]">
            3–32 characters using A–Z, 0–9, hyphen (-), or underscore (_).
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="admin-gift-points-input"
              className="block text-[12px] font-semibold text-[#4C4340] mb-1"
            >
              Points Reward
            </label>
            <input
              id="admin-gift-points-input"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={pointsInput}
              onChange={(e) => setPointsInput(e.target.value)}
              required
              className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3 text-[14px] font-bold text-[#1A1615] tabular-nums focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
            />
          </div>

          <div>
            <label
              htmlFor="admin-gift-max-claims-input"
              className="block text-[12px] font-semibold text-[#4C4340] mb-1"
            >
              Max Claims
            </label>
            <input
              id="admin-gift-max-claims-input"
              type="number"
              inputMode="numeric"
              min={editing ? Math.max(1, editing.claimed_count) : 1}
              step={1}
              value={maxClaimsInput}
              onChange={(e) => setMaxClaimsInput(e.target.value)}
              required
              className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3 text-[14px] font-bold text-[#1A1615] tabular-nums focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
            />
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label
              htmlFor="admin-gift-expires-input"
              className="text-[12px] font-semibold text-[#4C4340]"
            >
              Auto-Expire Date / Time{' '}
              <span className="font-normal text-[#827874]">(optional)</span>
            </label>
            {expiresAtInput ? (
              <button
                type="button"
                onClick={() => setExpiresAtInput('')}
                className="text-[11px] font-semibold text-[#B8142C] hover:underline cursor-pointer"
              >
                Clear
              </button>
            ) : null}
          </div>
          <input
            id="admin-gift-expires-input"
            type="datetime-local"
            value={expiresAtInput}
            onChange={(e) => setExpiresAtInput(e.target.value)}
            className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3 text-[13px] font-medium text-[#1A1615] tabular-nums focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
          <p className="mt-1 text-[11px] text-[#827874]">
            Leave blank for no expiry. Code shows as Expired automatically after this time.
          </p>
        </div>

        <label
          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
            canEnableInForm || !isActiveInput
              ? 'border-[#E9D3A1] bg-[#FAF5EA] cursor-pointer'
              : 'border-[#E3DDD9] bg-[#F5F2EF] opacity-75'
          }`}
        >
          <div className="min-w-0">
            <span className="block text-[13px] font-semibold text-[#1A1615]">
              Active immediately
            </span>
            <span className="block text-[11px] text-[#5E5552]">
              {canEnableInForm
                ? 'Members with the code can claim right away.'
                : `Limit reached (${activeCount}/${MAX_ACTIVE_GIFT_CODES}). Save as Paused or pause another code first.`}
            </span>
          </div>
          <input
            type="checkbox"
            checked={isActiveInput}
            disabled={!canEnableInForm && !isActiveInput}
            onChange={(e) => setIsActiveInput(e.target.checked)}
            className="h-5 w-5 shrink-0 accent-[#B8142C]"
          />
        </label>

        <button
          type="submit"
          disabled={saving}
          className="press-tactile flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#B8142C] to-[#8E0E22] px-4 text-[13px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer"
        >
          <Ticket className="h-4 w-4" aria-hidden="true" />
          <span>
            {saving
              ? editing
                ? 'Saving Changes…'
                : 'Creating Code…'
              : editing
                ? 'Save Changes'
                : 'Create Gift Code'}
          </span>
        </button>
      </form>

      {/* Gift Code Ticket List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="font-display text-[14px] font-bold text-[#1A1615]">
            All Gift Codes ({giftCodes.length})
          </h3>
          <span className="text-[11px] font-medium text-[#827874] tabular-nums">
            {activeCount} active · {giftCodes.length - activeCount} paused
          </span>
        </div>

        {giftCodes.length === 0 ? (
          <EmptyState
            icon={<Ticket className="h-5 w-5" aria-hidden="true" />}
            title="No gift codes yet"
            description="Create your first crimson-and-gold gift code above to share bonus points with members."
          />
        ) : (
          <div className="space-y-3">
            {giftCodes.map((gc) => {
              const expired = isGiftCodeExpired(gc, nowMs);
              const status = getTicketStatus(gc, nowMs);
              const pct =
                gc.max_claims > 0
                  ? Math.min(100, Math.round((gc.claimed_count / gc.max_claims) * 100))
                  : 0;
              const isCopied = copiedId === gc.id;
              const isBusy = busyId === gc.id;

              const statusPillClass =
                status === 'Expired'
                  ? 'border-[#F2CFD4] bg-[#FDF2F3] text-[#B8142C]'
                  : status === 'Active'
                    ? 'border-[#B6E2C8] bg-[#ECFDF3] text-[#146C43]'
                    : status === 'Full'
                      ? 'border-[#E9D3A1] bg-[#FAF0DA] text-[#8A5A12]'
                      : 'border-[#DDD6D2] bg-[#F5F2EF] text-[#5E5552]';

              return (
                <article
                  key={gc.id}
                  className="relative overflow-hidden rounded-2xl border border-[#D4AF37] bg-white shadow-[0_8px_22px_-12px_rgba(122,9,24,0.28)]"
                >
                  {/* Ticket Side Punch Notches */}
                  <span
                    className="pointer-events-none absolute -left-2.5 top-[58px] h-5 w-5 rounded-full border border-[#D4AF37] bg-[#FBF6EE]"
                    aria-hidden="true"
                  />
                  <span
                    className="pointer-events-none absolute -right-2.5 top-[58px] h-5 w-5 rounded-full border border-[#D4AF37] bg-[#FBF6EE]"
                    aria-hidden="true"
                  />

                  {/* Crimson & Gold Ticket Header */}
                  <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-[#7A0918] via-[#B8142C] to-[#8E0E22] px-4 py-3 text-white">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[16px] font-extrabold tracking-wider text-white truncate">
                        {gc.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(gc)}
                        aria-label={`Copy code ${gc.code}`}
                        className="press-tactile inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[#FFE59B]/60 bg-white/15 px-2 text-[11px] font-bold text-[#FFF5E4] hover:bg-white/25 cursor-pointer"
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#FFE59B]" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-[#FFE59B]" aria-hidden="true" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>

                    <span className="shrink-0 rounded-full border border-[#FFE59B] bg-gradient-to-b from-[#FFE59B] to-[#D4AF37] px-2.5 py-0.5 font-display text-[12px] font-extrabold text-[#5A0712] tabular-nums shadow-xs">
                      +{gc.points_reward.toLocaleString()} pts
                    </span>
                  </div>

                  {/* Ticket Perforation */}
                  <div
                    className="border-t border-dashed border-[#D4AF37]/70"
                    aria-hidden="true"
                  />

                  {/* Body: Status, Live Progress Bar & Actions */}
                  <div className="bg-[#FFFDF9] px-4 py-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusPillClass}`}
                        >
                          {status}
                        </span>
                        {gc.expires_at ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                              expired
                                ? 'border-[#F2CFD4] bg-[#FDF2F3] text-[#B8142C]'
                                : 'border-[#E9D3A1] bg-[#FFF8E8] text-[#8A5A12]'
                            }`}
                          >
                            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{formatExpiryBadgeText(gc.expires_at, nowMs)}</span>
                          </span>
                        ) : null}
                      </div>
                      <span className="text-[12px] font-semibold text-[#4C4340] tabular-nums">
                        {gc.claimed_count} / {gc.max_claims} claimed
                      </span>
                    </div>

                    {/* Live Claim Progress Bar */}
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFE7DB]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          status === 'Full'
                            ? 'bg-gradient-to-r from-[#D4AF37] to-[#A97E2F]'
                            : status === 'Active'
                              ? 'bg-gradient-to-r from-[#B8142C] to-[#D4AF37]'
                              : 'bg-[#A99E9A]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>

                    {/* Action Controls */}
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleActive(gc)}
                        className={`press-tactile inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border px-2 text-[12px] font-semibold disabled:opacity-50 cursor-pointer ${
                          gc.is_active
                            ? 'border-[#DDD6D2] bg-white text-[#4C4340] hover:bg-[#FAF7F5]'
                            : 'border-[#B6E2C8] bg-[#ECFDF3] text-[#146C43] hover:bg-[#DFF8EA]'
                        }`}
                      >
                        {gc.is_active ? (
                          <>
                            <PauseCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <PlayCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Activate</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStartEdit(gc)}
                        className="press-tactile inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-[#E9D3A1] bg-[#FAF5EA] px-2 text-[12px] font-semibold text-[#70531E] hover:bg-[#F3E7CC] disabled:opacity-50 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(gc)}
                        className="press-tactile inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-[#F2CFD4] bg-[#FDF2F3] px-2 text-[12px] font-semibold text-[#B8142C] hover:bg-[#FCE4E7] disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmActionDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.code ?? 'gift code'}?`}
        description="Deleting this code frees up an active slot and removes its claim history record. Members keep any points they already claimed."
        confirmLabel="Delete Code"
        cancelLabel="Cancel"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
