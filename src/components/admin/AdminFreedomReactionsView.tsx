import { useCallback, useEffect, useState } from 'react';
import { MessageCircle, RefreshCw, SlidersHorizontal } from 'lucide-react';
import {
  fetchFreedomChatMessages,
  fetchFreedomMessageReactions,
  formatChatTimestamp,
} from '../../services/freedomChatService';
import {
  VIDEO_REACTIONS,
  type FreedomChatMessage,
  type FreedomMessageReactionSummary,
  type VideoReactionBoost,
} from '../../types/domain';
import { StatusNotice } from '../StatusNotice';
import { FreedomReactionBoostModal } from './FreedomReactionBoostModal';

interface AdminFreedomReactionsViewProps {
  adminId: string;
}

const EMPTY_SUMMARY: FreedomMessageReactionSummary = {
  total: 0,
  counts: {},
  myReaction: null,
};

export function AdminFreedomReactionsView({ adminId }: AdminFreedomReactionsViewProps) {
  const [messages, setMessages] = useState<FreedomChatMessage[]>([]);
  const [reactionsMap, setReactionsMap] = useState<Map<string, FreedomMessageReactionSummary>>(
    new Map(),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);
  const [targetMessage, setTargetMessage] = useState<FreedomChatMessage | null>(null);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchFreedomChatMessages(60);
      if (res.status !== 'success') {
        setError(res.message ?? 'Could not load Freedom Chat messages.');
        return;
      }
      const list = [...(res.data ?? [])].reverse(); // newest first for quick Admin editing
      setMessages(list);
      const ids = list.map((m) => m.id);
      if (ids.length > 0) {
        const rxMap = await fetchFreedomMessageReactions(ids, adminId);
        setReactionsMap(rxMap);
      } else {
        setReactionsMap(new Map());
      }
    } finally {
      setLoading(false);
    }
  }, [adminId]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  const handleSaved = (messageId: string, savedBoost: VideoReactionBoost) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, boost_reactions: savedBoost } : m)),
    );
    setSuccessNote('Reaction boost counts saved.');
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#E9D3A1] bg-white p-3.5 card-featured-gold">
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-[#1A1615]">Freedom Chat Reactions Manager</p>
          <p className="text-[11px] text-[#7A6F6B]">
            Boost counts add onto real member reactions (Like, Heart, Care, Wow, Sad, Angry).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadMessages()}
          disabled={loading}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border border-[#E3DDD9] bg-[#FFFDF9] px-3 text-[12px] font-bold text-[#1A1615] hover:border-[#B8142C]/50 disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {error ? <StatusNotice tone="warning" message={error} /> : null}
      {successNote ? <StatusNotice tone="neutral" message={successNote} /> : null}

      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="skeleton-ivory h-24 rounded-2xl border border-[#EFE6DC]" />
          ))}
        </div>
      ) : messages.length === 0 ? (
        <div className="rounded-2xl border border-[#E9D3A1] bg-white p-8 text-center">
          <MessageCircle className="mx-auto h-6 w-6 text-[#B8142C]" aria-hidden="true" />
          <p className="mt-2 text-[13px] font-semibold text-[#1A1615]">No Freedom Chat messages yet</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {messages.map((msg) => {
            const real = reactionsMap.get(msg.id) ?? EMPTY_SUMMARY;
            const boost = msg.boost_reactions ?? {};
            const boostTotal = VIDEO_REACTIONS.reduce(
              (sum, item) => sum + Math.max(0, Math.floor(Number(boost[item.type] ?? 0) || 0)),
              0,
            );
            const combinedTotal = real.total + boostTotal;

            return (
              <div
                key={msg.id}
                className="rounded-2xl border border-[#E9DFD5] bg-white p-3.5 shadow-xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display text-[13px] font-bold text-[#1A1615] truncate">
                        {msg.full_name}
                      </span>
                      <span className="text-[10px] text-[#827874] tabular-nums">
                        {formatChatTimestamp(msg.created_at)}
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] leading-snug text-[#4E4643] line-clamp-2 break-words">
                      {msg.message || (msg.image_url ? '📷 Photo attachment' : '(empty message)')}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSuccessNote(null);
                      setTargetMessage(msg);
                    }}
                    className="press-tactile inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl border border-[#E6C782] bg-[#FFF8E6] px-2.5 text-[11px] font-bold text-[#7A4D05] hover:bg-[#FDEFC7] cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edit Reactions</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-[#FDF2F3] px-2 py-0.5 text-[10px] font-bold text-[#B8142C] tabular-nums">
                    Total: {combinedTotal} (Real {real.total} + Boost {boostTotal})
                  </span>
                  {VIDEO_REACTIONS.map((item) => {
                    const realCount = real.counts[item.type] ?? 0;
                    const boostCount = Math.max(
                      0,
                      Math.floor(Number(boost[item.type] ?? 0) || 0),
                    );
                    const combined = realCount + boostCount;
                    if (combined <= 0) return null;
                    return (
                      <span
                        key={item.type}
                        className="inline-flex items-center gap-1 rounded-full border border-[#E5DDD5] bg-[#FAF7F3] px-2 py-0.5 text-[10px] font-bold text-[#4E4643] tabular-nums"
                      >
                        <span aria-hidden="true">{item.emoji}</span>
                        <span>{combined}</span>
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {targetMessage ? (
        <FreedomReactionBoostModal
          message={targetMessage}
          realSummary={reactionsMap.get(targetMessage.id) ?? EMPTY_SUMMARY}
          onClose={() => setTargetMessage(null)}
          onSaved={handleSaved}
        />
      ) : null}
    </section>
  );
}
