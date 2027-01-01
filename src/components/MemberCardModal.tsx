import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Award, BookHeart, Cake, Crown, ShieldCheck, Sparkles, Trophy } from 'lucide-react';
import { AvatarDisplay } from './AvatarDisplay';
import { LeadershipBadge } from './LeadershipBadge';
import {
  resolveDisplayNameWithLeadership,
  resolveLeadershipInfo,
} from '../config/leadership';
import { useBackNavigation } from '../hooks/useBackNavigation';
import {
  fetchPublicMemberCard,
  subscribeToAllProfileUpdates,
} from '../services/freedomChatService';
import { type PublicMemberCard } from '../types/domain';
import { formatBirthdayDisplay } from '../utils/formatBirthday';

interface MemberCardModalProps {
  userId: string | null;
  fallbackName?: string;
  initialCard?: Partial<PublicMemberCard> | null;
  openNonce?: number;
  refreshNonce?: number;
  onClose: () => void;
}

function buildSeededCard(
  userId: string,
  fallbackName?: string,
  initialCard?: Partial<PublicMemberCard> | null,
): PublicMemberCard | null {
  if (!initialCard) return null;
  return {
    user_id: initialCard.user_id || userId,
    full_name: initialCard.full_name || fallbackName || 'Member',
    avatar_url: initialCard.avatar_url ?? null,
    avatar_preset: initialCard.avatar_preset ?? null,
    rank_name: initialCard.rank_name || 'Bronze',
    badge_color: initialCard.badge_color || '#B07D56',
    leaderboard_rank: initialCard.leaderboard_rank ?? null,
    available_points: Number(initialCard.available_points ?? 0) || 0,
    lifetime_points: Number(initialCard.lifetime_points ?? 0) || 0,
    coins_balance:
      initialCard.coins_balance !== undefined && initialCard.coins_balance !== null
        ? Number(initialCard.coins_balance)
        : null,
    bio: initialCard.bio ?? null,
    favorite_verse: initialCard.favorite_verse ?? null,
    updated_at: initialCard.updated_at ?? null,
    is_admin: initialCard.is_admin,
    phone_number: initialCard.phone_number ?? null,
    birthday: initialCard.birthday ?? null,
    hobbies: initialCard.hobbies ?? null,
  };
}

export function MemberCardModal({
  userId,
  fallbackName,
  initialCard,
  openNonce,
  refreshNonce,
  onClose,
}: MemberCardModalProps) {
  const [loading, setLoading] = useState(false);
  const [card, setCard] = useState<PublicMemberCard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const initialCardRef = useRef<Partial<PublicMemberCard> | null | undefined>(initialCard);
  initialCardRef.current = initialCard;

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
      setCard((prev) => ({
        ...res.data!,
        coins_balance:
          res.data!.coins_balance !== undefined && res.data!.coins_balance !== null
            ? res.data!.coins_balance
            : prev?.coins_balance ?? null,
        birthday: res.data!.birthday ?? prev?.birthday ?? null,
        hobbies: res.data!.hobbies ?? prev?.hobbies ?? null,
      }));
      setError(null);
    } else if (!silent) {
      setError(res.message ?? 'Could not load this member card.');
    }
    if (!silent) {
      setLoading(false);
    }
  }, []);

  // Show already-loaded leaderboard row data on frame 0, then silently refresh live details
  useEffect(() => {
    if (!userId) {
      requestIdRef.current += 1;
      setCard(null);
      setError(null);
      setLoading(false);
      return;
    }

    const seeded = buildSeededCard(userId, fallbackName, initialCardRef.current);
    if (seeded) {
      setCard(seeded);
      setError(null);
      setLoading(false);
      void loadCard(userId, true);
    } else {
      void loadCard(userId, false);
    }
  }, [userId, fallbackName, openNonce, loadCard]);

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
      className="fixed inset-0 z-[60] mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
      role="dialog"
      aria-modal="true"
      aria-label="Member Profile Card"
    >
      {/* Sticky Crimson Header */}
      <div
        className="sticky top-0 z-10 flex shrink-0 items-center gap-3 border-b border-[#D4AF37]/40 px-3.5 py-3 text-white"
        style={{
          background: 'linear-gradient(145deg, #7A0918 0%, #B8142C 60%, #6B0816 100%)',
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Back"
          className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[16px] font-bold leading-tight text-white truncate">
            Member Profile Card
          </h2>
          <p className="text-[11px] text-[#FFF5E4]/85 truncate">
            {card?.full_name ?? fallbackName ?? 'Verified community profile'}
          </p>
        </div>
      </div>

      {/* Scrollable Profile Body */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y pb-28">
        <div
          className="relative h-20 w-full"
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
        </div>

        <div className="px-6 pb-[max(24px,env(safe-area-inset-bottom))]">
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
            (() => {
              const cardLeadership = resolveLeadershipInfo({
                phoneNumber: card.phone_number,
                fullName: card.full_name,
              });
              const cardDisplayName = resolveDisplayNameWithLeadership({
                phoneNumber: card.phone_number,
                rawName: card.full_name,
              });
              const isCeo = Boolean(cardLeadership?.isCeo);
              const formattedBirthday = formatBirthdayDisplay(card.birthday);
              const hobbiesText = card.hobbies?.trim() || null;
              return (
            <div className="mt-3 text-center">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <h3 className="font-display text-[20px] font-bold text-[#1A1615] leading-snug">
                  {cardDisplayName}
                </h3>
                {cardLeadership ? (
                  <LeadershipBadge info={cardLeadership} size="sm" />
                ) : null}
                {card.is_admin && !isCeo ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-[#D4AF37] bg-gradient-to-r from-[#8E0E22] to-[#B8142C] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FFE59B]">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    Seller
                  </span>
                ) : null}
              </div>

              {/* Rank badge & Leaderboard rank (hidden strictly for Founder & CEO) */}
              {!isCeo ? (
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
              ) : null}

              {/* Points & Coins Summary (Strictly NO phone, email, or address) */}
              <div
                className={`mt-4 grid gap-2.5 ${
                  card.coins_balance !== null && card.coins_balance !== undefined
                    ? 'grid-cols-3'
                    : 'grid-cols-2'
                }`}
              >
                <div className="rounded-2xl border border-[#E9D3A1] bg-[#FFF8EB] px-2.5 py-3 shadow-xs">
                  <p className="text-[10px] font-semibold text-[#8A6520]">Available Pts</p>
                  <p className="mt-0.5 font-display text-[18px] font-bold text-[#B8142C] tabular-nums">
                    {card.available_points.toLocaleString()}
                  </p>
                  <p className="mt-0.5 text-[9px] font-medium text-[#8A6520]/90">
                    Leaderboard
                  </p>
                </div>
                <div className="rounded-2xl border border-[#EFE5D8] bg-[#FFFBF5] px-2.5 py-3">
                  <p className="text-[10px] font-medium text-[#827874] inline-flex items-center gap-0.5">
                    <Award className="h-3 w-3 text-[#A97E2F]" aria-hidden="true" />
                    Lifetime
                  </p>
                  <p className="mt-0.5 font-display text-[18px] font-bold text-[#1A1615] tabular-nums">
                    {card.lifetime_points.toLocaleString()}
                  </p>
                  <p className="mt-0.5 text-[9px] text-[#827874]">Tier progress</p>
                </div>
                {card.coins_balance !== null && card.coins_balance !== undefined ? (
                  <div className="rounded-2xl border border-[#E9D3A1] bg-[#FFFDF2] px-2.5 py-3">
                    <p className="text-[10px] font-semibold text-[#8E6514]">Coins</p>
                    <p className="mt-0.5 font-display text-[18px] font-bold text-[#7A4D05] tabular-nums">
                      {card.coins_balance.toLocaleString()}
                    </p>
                    <p className="mt-0.5 text-[9px] text-[#8E6514]/90">Piso Deals</p>
                  </div>
                ) : null}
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

              {/* Birthday & Hobbies */}
              {formattedBirthday || hobbiesText ? (
                <div className="mt-2.5 grid grid-cols-1 gap-2 text-left">
                  {formattedBirthday ? (
                    <div className="rounded-2xl border border-[#EFE5D8] bg-[#FFFBF5] px-4 py-2.5">
                      <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#A97E2F]">
                        <Cake className="h-3 w-3" aria-hidden="true" />
                        Birthday
                      </p>
                      <p className="mt-0.5 text-[13px] font-medium text-[#3B3330]">
                        {formattedBirthday}
                      </p>
                    </div>
                  ) : null}
                  {hobbiesText ? (
                    <div className="rounded-2xl border border-[#EFE5D8] bg-[#FFFBF5] px-4 py-2.5">
                      <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#A97E2F]">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        Hobbies
                      </p>
                      <p className="mt-0.5 text-[13px] leading-relaxed text-[#3B3330]">
                        {hobbiesText}
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : null}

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
              );
            })()
          ) : null}
        </div>
      </div>
    </div>
  );
}
