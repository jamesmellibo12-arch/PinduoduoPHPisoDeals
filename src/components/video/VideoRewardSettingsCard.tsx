import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { PlaySquare, RefreshCw, Save } from 'lucide-react';
import { StatusNotice } from '../StatusNotice';
import {
  DEFAULT_VIDEO_FEED_SETTINGS,
  fetchVideoFeedSettings,
  saveVideoFeedSettings,
} from '../../services/videoFeedService';
import { type VideoFeedSettings } from '../../types/domain';

interface VideoRewardSettingsCardProps {
  userId: string;
  compact?: boolean;
  onSaved?: (settings: VideoFeedSettings) => void;
}

export function VideoRewardSettingsCard({
  userId,
  compact = false,
  onSaved,
}: VideoRewardSettingsCardProps) {
  const [rewardPoints, setRewardPoints] = useState(
    String(DEFAULT_VIDEO_FEED_SETTINGS.watch_reward_points),
  );
  const [watchSeconds, setWatchSeconds] = useState(
    DEFAULT_VIDEO_FEED_SETTINGS.watch_seconds_required,
  );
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
      const res = await fetchVideoFeedSettings();
      if (res.data) {
        setRewardPoints(String(res.data.watch_reward_points));
        setWatchSeconds(res.data.watch_seconds_required || 30);
        setUpdatedAt(res.data.updated_at ?? null);
      }
      if (res.status === 'error' && res.message) {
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
    setFeedback(null);

    const parsed = Number.parseInt(rewardPoints, 10);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 500) {
      setFeedback({
        tone: 'warning',
        message: 'Enter a whole number between 0 and 500 Points.',
      });
      return;
    }

    setSaving(true);
    try {
      const res = await saveVideoFeedSettings({
        userId,
        watch_reward_points: parsed,
        watch_seconds_required: watchSeconds,
      });
      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not save video watch reward.',
        });
        return;
      }
      setRewardPoints(String(res.data.watch_reward_points));
      setWatchSeconds(res.data.watch_seconds_required);
      setUpdatedAt(res.data.updated_at ?? new Date().toISOString());
      setFeedback({
        tone: 'neutral',
        message: `Saved! Members earn +${res.data.watch_reward_points} Points per ${res.data.watch_seconds_required}s video watched (never Coins).`,
      });
      onSaved?.(res.data);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSave(e)}
      className={`rounded-2xl border border-[#E9D3A1] bg-white card-featured-gold ${
        compact ? 'p-3.5 space-y-3' : 'p-4 space-y-4'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#B8142C] to-[#7A0918] text-[#FFE59B]">
            <PlaySquare className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-[14px] font-bold text-[#1A1615] truncate">
              Video Watch Reward (Points)
            </h3>
            <p className="text-[11px] text-[#7A6F6B] truncate tabular-nums">
              30-second watch ({watchSeconds}s) · Points wallet only
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadSettings()}
          disabled={loading}
          aria-label="Refresh video reward settings"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5DDD5] bg-[#FAF9F8] text-[#5E5552] hover:bg-[#F2ECE6] cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label
            htmlFor={compact ? 'feed-reward-pts-compact' : 'feed-reward-pts-admin'}
            className="mb-1 block text-[12px] font-semibold text-[#4C4340]"
          >
            Points per 30s Watch
          </label>
          <input
            id={compact ? 'feed-reward-pts-compact' : 'feed-reward-pts-admin'}
            type="number"
            inputMode="numeric"
            min={0}
            max={500}
            step={1}
            value={rewardPoints}
            onChange={(e) => setRewardPoints(e.target.value)}
            required
            className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3 text-[15px] font-bold text-[#B8142C] tabular-nums focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
        </div>

        <div>
          <span className="mb-1 block text-[12px] font-semibold text-[#4C4340]">
            Required Watch Time
          </span>
          <div className="flex h-11 items-center rounded-xl border border-[#E9D3A1] bg-[#FAF5EA] px-3 text-[13px] font-bold text-[#7A5416] tabular-nums">
            {watchSeconds}s (0:{String(watchSeconds % 60).padStart(2, '0')})
          </div>
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-[#6D6360]">
        Auto-credits <strong className="text-[#1A1615]">available_points</strong> only once per
        video post when a member actively watches for 30 seconds. Coins balance is never modified.
        {updatedAt
          ? ` Last updated ${new Date(updatedAt).toLocaleString('en-PH', {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })}.`
          : ''}
      </p>

      <button
        type="submit"
        disabled={saving || loading}
        className="press-tactile flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#B8142C] to-[#8E0E22] px-4 text-[13px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer"
      >
        <Save className="h-4 w-4" aria-hidden="true" />
        <span>{saving ? 'Saving…' : 'Save Watch Reward'}</span>
      </button>
    </form>
  );
}
