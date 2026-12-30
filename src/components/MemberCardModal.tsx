import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Award, BookHeart, Crown, ShieldCheck, Trophy, X } from 'lucide-react';
import { AvatarDisplay } from './AvatarDisplay';
import { useBackNavigation } from '../hooks/useBackNavigation';
import {
  fetchPublicMemberCard,
  subscribeToAllProfileUpdates,
} from '../services/freedomChatService';
import { type PublicMemberCard } from '../types/domain';

interface MemberCardModalProps {
  userId: string | null;
  fallbackName?: string;
  openNonce?: number;
  refreshNonce?: number;
  onClose: () => void;
}

export function MemberCardModal({
  userId,
  fallbackName,
  openNonce,
  refreshNonce,
  onClose,
}: MemberCardModalProps) {
  const [loading, setLoading] = useState(false);
  const [card, setCard] = useState<PublicMemberCard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  useBackNavigation(Boolean(userId), onClose);

  const loadCard = useCallback(async (targetUserId: string, silent = false) => {
    const reqId = ++requestIdRef.current;
    if (!silent) {
      setLoading(true);
      setError(null);
      setCard(null);
    }

    const res = await fetchPublicMemberCard(targetUserId);
    if (reqId !== requestIdRef.current) return;

    if (res.status === 'success' && res.data) {
      setCard(res.data);
      setError(null);
    } else if (!silent) {
      setError(res.message ?? 'Could not load this member card.');
    }
    if (!silent) {
      setLoading(false);
    }
  }, []);

  // Always run a fresh get_public_member_card RPC on every open/tap (never reuse cached modal data)
  useEffect(() => {
    if (!userId) {
      requestIdRef.current += 1;
      setCard(null);
      setError(null);
      setLoading(false);
      return;
    }

    void loadCard(userId, false);
  }, [userId, openNonce, loadCard]);

  // Silently re-fetch live profile data when Realtime signals an update to this member's profile
  useEffect(() => {
    if (!userId || !refreshNonce) return;
    void loadCard(userId, true);
  }, [userId, refreshNonce, loadCard]);

  // Subscribe to any public.profiles change while open so both available_points
  // and leaderboard_rank refresh live even if another member's points change.
  useEffect(() => {
    if (!userId) return;
    let timer: number | null = null;
    const unsubscribe = subscribeToAllProfileUpdates(() => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void loadCard(userId, true);
      }, 150);
    }, `profile-card-${userId}`);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      unsubscribe();
    };
  }, [userId, loadCard]);

  useEffect(() => {
    if (!userId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [userId, onClose]);

  if (!userId) return null;

  return (
    <div
      className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Member Profile Card"
      onClick={onClose}
    >
      <div
        className="animate-fade-up relative w-full max-w-[380px] overflow-hidden rounded-3xl border border-[#E9D3A1] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Festive Crimson Header Band */}
        <div
          className="relative h-24 w-full"
          style={{
            background: 'linear-gradient(145deg, #7A0918 0%, #B8142C 60%, #6B0816 100%)',
          }}
        >
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px]"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, #D4AF37 25%, #FFE59B 50%, #D4AF37 75%, transparent 100%)',
            }}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="press-tactile absolute left-3 top-3 flex h-10 w-10 min-h-[40px] min-w-[40px] items-center justify-center rounded-full border-2 border-white/90 bg-black/45 text-white shadow-md backdrop-blur-sm hover:bg-black/65 transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile card"
            className="absolute right-3 top-3 flex h-10 w-10 min-h-[40px] min-w-[40px] items-center justify-center rounded-full bg-black/30 text-white hover:bg-black/50 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 pb-6">
          {/* Avatar overlapping header */}
          <div className="-mt-12 flex justify-center">
            <AvatarDisplay
              name={card?.full_name ?? fallbackName ?? 'Member'}
              avatarUrl={card?.avatar_url}
              avatarPreset={card?.avatar_preset}
              avatarVersion={card?.updated_at}
              sizeClass="h-24 w-24"
              textClass="text-[28px]"
              ringClass="ring-4 ring-white shadow-lg"
            />
          </div>

          {loading ? (
            <div className="mt-5 space-y-3 text-center">
              <div className="mx-auto h-5 w-40 animate-pulse rounded bg-[#F1ECE6]" />
              <div className="mx-auto h-4 w-24 animate-pulse rounded-full bg-[#F1ECE6]" />
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="h-16 animate-pulse rounded-2xl bg-[#FAF4EC]" />
                <div className="h-16 animate-pulse rounded-2xl bg-[#FAF4EC]" />
              </div>
              <p className="pt-1 text-[12px] text-[#827874]">Loading profile card…</p>
            </div>
          ) : error ? (
            <div className="mt-5 space-y-3 text-center">
              <h3 className="font-display text-[18px] font-bold text-[#1A1615]">
                {fallbackName ?? 'Member Profile'}
              </h3>
              <p className="rounded-xl border border-[#F0D9B5] bg-[#FFF9EE] px-4 py-3 text-[12px] text-[#6A4C16]">
                {error}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] w-full rounded-xl bg-[#B8142C] text-[13px] font-semibold text-white hover:bg-[#990F23] cursor-pointer"
              >
                Close
              </button>
            </div>
          ) : card ? (
            <div className="mt-3 text-center">
              <div className="flex items-center justify-center gap-1.5">
                <h3 className="font-display text-[20px] font-bold text-[#1A1615] leading-snug">
                  {card.full_name}
                </h3>
                {card.is_admin ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-[#D4AF37] bg-gradient-to-r from-[#8E0E22] to-[#B8142C] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FFE59B]">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    Admin
                  </span>
                ) : null}
              </div>

              {/* Rank badge & Leaderboard rank */}
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                <span
                  className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold text-white shadow-sm"
                  style={{ backgroundColor: card.badge_color || '#B07D56' }}
                >
                  <Crown className="h-3 w-3" aria-hidden="true" />
                  {card.rank_name}
                </span>

                {card.leaderboard_rank ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#E9D3A1] bg-[#FFF9EE] px-2.5 py-1 text-[11px] font-bold text-[#7A5416] tabular-nums">
                    <Trophy className="h-3 w-3 text-[#C59B47]" aria-hidden="true" />
                    Rank #{card.leaderboard_rank}
                  </span>
                ) : null}
              </div>

              {/* Points Summary (Strictly NO phone, email, or address) */}
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-[#E9D3A1] bg-[#FFF8EB] px-3 py-3 shadow-xs">
                  <p className="text-[11px] font-semibold text-[#8A6520]">Available Points</p>
                  <p className="mt-0.5 font-display text-[20px] font-bold text-[#B8142C] tabular-nums">
                    {card.available_points.toLocaleString()}
                  </p>
                  <p className="mt-0.5 text-[10px] font-medium text-[#8A6520]/90">
                    Leaderboard score
                  </p>
                </div>
                <div className="rounded-2xl border border-[#EFE5D8] bg-[#FFFBF5] px-3 py-3">
                  <p className="text-[11px] font-medium text-[#827874] inline-flex items-center gap-1">
                    <Award className="h-3 w-3 text-[#A97E2F]" aria-hidden="true" />
                    Lifetime Points
                  </p>
                  <p className="mt-0.5 font-display text-[19px] font-bold text-[#1A1615] tabular-nums">
                    {card.lifetime_points.toLocaleString()}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#827874]">Tier progress</p>
                </div>
              </div>

              {/* Bio */}
              <div className="mt-3 rounded-2xl border border-[#EFE5D8] bg-[#FAF9F8] px-4 py-3 text-left">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#A97E2F]">
                  Bio / Motto
                </p>
                <p className="mt-1 text-[13px] leading-relaxed text-[#3B3330]">
                  {card.bio || 'No bio added yet.'}
                </p>
              </div>

              {/* Favorite Bible Verse */}
              {card.favorite_verse ? (
                <div className="mt-2.5 rounded-2xl border border-[#E8DAC0] bg-[#FFF9EE] px-4 py-3 text-left">
                  <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#A97E2F]">
                    <BookHeart className="h-3 w-3" aria-hidden="true" />
                    Favorite Bible Verse
                  </p>
                  <p className="mt-1 text-[13px] italic leading-relaxed text-[#4C3E26]">
                    “{card.favorite_verse}”
                  </p>
                </div>
              ) : null}

              <button
                type="button"
                onClick={onClose}
                className="press-tactile mt-4 min-h-[42px] w-full rounded-xl bg-[#B8142C] text-[13px] font-semibold text-white hover:bg-[#990F23] transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
