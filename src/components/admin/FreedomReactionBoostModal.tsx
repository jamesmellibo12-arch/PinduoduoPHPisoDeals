import { useState, type FormEvent } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { adminSetFreedomReactionBoost } from '../../services/freedomChatService';
import {
  VIDEO_REACTIONS,
  type FreedomChatMessage,
  type FreedomMessageReactionSummary,
  type VideoReactionBoost,
  type VideoReactionType,
} from '../../types/domain';
import { StatusNotice } from '../StatusNotice';

interface FreedomReactionBoostModalProps {
  message: FreedomChatMessage;
  realSummary: FreedomMessageReactionSummary;
  onClose: () => void;
  onSaved: (messageId: string, savedBoost: VideoReactionBoost) => void;
}

export function FreedomReactionBoostModal({
  message,
  realSummary,
  onClose,
  onSaved,
}: FreedomReactionBoostModalProps) {
  const existing = message.boost_reactions ?? {};
  const [draft, setDraft] = useState<Record<VideoReactionType, string>>({
    like: String(existing.like ?? 0),
    heart: String(existing.heart ?? 0),
    care: String(existing.care ?? 0),
    wow: String(existing.wow ?? 0),
    sad: String(existing.sad ?? 0),
    angry: String(existing.angry ?? 0),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    const parsed: VideoReactionBoost = {};
    for (const item of VIDEO_REACTIONS) {
      const raw = draft[item.type].trim();
      const num = raw === '' ? 0 : Number(raw);
      if (!Number.isFinite(num) || num < 0) {
        setError(`${item.label} boost count must be a number ≥ 0.`);
        return;
      }
      parsed[item.type] = Math.floor(num);
    }

    setSaving(true);
    try {
      const res = await adminSetFreedomReactionBoost(message.id, parsed);
      if (res.status !== 'success' || !res.data) {
        setError(res.message ?? 'Could not save Freedom Chat reaction boost counts.');
        return;
      }
      onSaved(message.id, res.data);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] mx-auto flex w-full max-w-[430px] items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Edit Freedom Chat Reactions"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="w-full max-w-[390px] rounded-2xl border border-[#E9D3A1] bg-[#FFFDF9] p-4 text-[#1A1615] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 border-b border-[#EFE6DC] pb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <SlidersHorizontal className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
              <h3 className="font-display text-[16px] font-bold text-[#1A1615]">
                Edit Reactions
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-[#7A6F6B] line-clamp-2">
              {message.full_name}: {message.message || (message.image_url ? 'Photo attachment' : 'Message')}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close Edit Reactions"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F5F1EE] text-[#5E5552] hover:bg-[#EBE4DE] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-3.5 space-y-3">
          {error ? <StatusNotice tone="warning" message={error} /> : null}

          <div className="grid grid-cols-2 gap-2.5">
            {VIDEO_REACTIONS.map((item) => {
              const realCount = realSummary.counts[item.type] ?? 0;
              const boostVal = Math.max(0, Math.floor(Number(draft[item.type] || 0) || 0));
              return (
                <label
                  key={item.type}
                  className="flex flex-col gap-1 rounded-xl border border-[#E8DFD5] bg-white p-2.5"
                >
                  <span className="flex items-center justify-between text-[12px] font-bold text-[#1A1615]">
                    <span className="inline-flex items-center gap-1">
                      <span aria-hidden="true">{item.emoji}</span>
                      <span>{item.label}</span>
                    </span>
                    <span className="text-[10px] font-semibold text-[#827874] tabular-nums">
                      Real: {realCount}
                    </span>
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={draft[item.type]}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, [item.type]: e.target.value }))
                    }
                    className="h-9 w-full rounded-lg border border-[#DDD6D2] bg-[#FFFDF9] px-2.5 text-[13px] font-bold text-[#1A1615] tabular-nums focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                  />
                  <span className="text-[10px] font-semibold text-[#7A5416] tabular-nums">
                    Total shown: {realCount + boostVal}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[40px] rounded-xl border border-[#DDD6D2] bg-white px-4 text-[12px] font-bold text-[#5E5552] hover:bg-[#FAF7F3] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-shimmer-gold min-h-[40px] rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-5 text-[12px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Reactions'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
