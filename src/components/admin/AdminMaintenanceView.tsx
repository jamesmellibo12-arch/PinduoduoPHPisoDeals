import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Power, RefreshCw, Save, Wrench } from 'lucide-react';
import { StatusNotice } from '../StatusNotice';
import {
  adminSaveStoreMaintenance,
  fetchStoreMaintenanceAdmin,
} from '../../services/adminService';

interface AdminMaintenanceViewProps {
  adminId: string;
}

const DEFAULT_TITLE = 'Store Temporarily Paused';
const DEFAULT_MESSAGE =
  'We are currently restocking and preparing fresh rewards. Please check back shortly!';

export function AdminMaintenanceView({ adminId }: AdminMaintenanceViewProps) {
  const [isPaused, setIsPaused] = useState(false);
  const [title, setTitle] = useState(DEFAULT_TITLE);
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'neutral' | 'warning';
    message: string;
  } | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetchStoreMaintenanceAdmin();
      if (res.status === 'success' && res.data) {
        setIsPaused(Boolean(res.data.is_paused));
        setTitle(res.data.title || DEFAULT_TITLE);
        setMessage(res.data.message || DEFAULT_MESSAGE);
        setUpdatedAt(res.data.updated_at ?? null);
      } else if (res.status === 'error' && res.message) {
        setFeedback({ tone: 'warning', message: res.message });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await adminSaveStoreMaintenance({
        adminId,
        is_paused: isPaused,
        title,
        message,
      });
      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not save maintenance settings.',
        });
        return;
      }
      setIsPaused(Boolean(res.data.is_paused));
      setTitle(res.data.title);
      setMessage(res.data.message);
      setUpdatedAt(res.data.updated_at ?? new Date().toISOString());
      setFeedback({
        tone: 'neutral',
        message: res.data.is_paused
          ? 'Store paused. Members now see the maintenance screen while Admin stays open.'
          : 'Store resumed. Members can browse and redeem normally.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#E9D3A1] bg-white px-4 py-3 card-featured-gold">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              isPaused ? 'bg-[#FDF2F3] text-[#B8142C]' : 'bg-[#EAF7F1] text-[#146C43]'
            }`}
          >
            <Power className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-[14px] font-bold text-[#1A1615]">
              Store Status:{' '}
              <span className={isPaused ? 'text-[#B8142C]' : 'text-[#146C43]'}>
                {isPaused ? 'PAUSED' : 'OPEN'}
              </span>
            </p>
            <p className="text-[11px] text-[#7A6F6B] truncate">
              {updatedAt
                ? `Updated ${new Date(updatedAt).toLocaleString('en-PH', {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}`
                : 'Verified Admin always stays accessible'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadSettings()}
          disabled={loading}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E5DDD5] bg-[#FAF9F8] px-3 text-[12px] font-semibold text-[#5E5552] hover:bg-[#F2ECE6] cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-4 card-featured-gold"
      >
        <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E9D3A1] bg-[#FAF5EA] px-4 py-3 cursor-pointer">
          <div className="min-w-0">
            <span className="block text-[13px] font-bold text-[#1A1615]">
              Pause Store (Maintenance Mode)
            </span>
            <span className="block text-[11px] text-[#5E5552]">
              {isPaused
                ? 'ON — Members see the paused screen and cannot check out.'
                : 'OFF — Store is live for all members.'}
            </span>
          </div>
          <input
            type="checkbox"
            checked={isPaused}
            onChange={(e) => setIsPaused(e.target.checked)}
            className="h-5 w-5 shrink-0 accent-[#B8142C]"
          />
        </label>

        <div>
          <label
            htmlFor="maintenance-title"
            className="mb-1 block text-[12px] font-semibold text-[#4C4340]"
          >
            Pause Screen Title
          </label>
          <input
            id="maintenance-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={DEFAULT_TITLE}
            maxLength={100}
            className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3.5 text-[14px] text-[#1A1615] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
        </div>

        <div>
          <label
            htmlFor="maintenance-message"
            className="mb-1 block text-[12px] font-semibold text-[#4C4340]"
          >
            Pause Screen Message
          </label>
          <textarea
            id="maintenance-message"
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={DEFAULT_MESSAGE}
            maxLength={500}
            className="w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3.5 py-2.5 text-[13px] text-[#1A1615] leading-relaxed focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
        </div>

        {/* Live Member Preview */}
        <div className="overflow-hidden rounded-2xl border border-[#E9D3A1] bg-gradient-to-br from-[#7A0918] via-[#B8142C] to-[#6B0816] p-4 text-center text-white">
          <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl border border-[#FFE59B]/60 bg-white/15 text-[#FFE59B]">
            <Wrench className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="mt-2 text-[10px] font-bold uppercase tracking-widest text-[#F5D487]">
            Member Preview
          </p>
          <p className="mt-1 font-display text-[16px] font-bold leading-snug">
            {title.trim() || DEFAULT_TITLE}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-[#FFF5E4]/90">
            {message.trim() || DEFAULT_MESSAGE}
          </p>
        </div>

        <button
          type="submit"
          disabled={saving || loading}
          className="press-tactile flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#B8142C] to-[#8E0E22] px-4 text-[14px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer"
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>{saving ? 'Saving…' : 'Save Maintenance Settings'}</span>
        </button>
      </form>
    </div>
  );
}
