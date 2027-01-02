import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Play,
  PlaySquare,
  Plus,
  RefreshCw,
  Send,
  SlidersHorizontal,
  SmilePlus,
  Trash2,
  Type as TypeIcon,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AvatarDisplay } from '../AvatarDisplay';
import { LeadershipBadge } from '../LeadershipBadge';
import { MemberCardModal } from '../MemberCardModal';
import { StatusNotice } from '../StatusNotice';
import { ConfirmActionDialog } from '../admin/ConfirmActionDialog';
import { VideoRewardSettingsCard } from '../video/VideoRewardSettingsCard';
import {
  getPublisherDisplayName,
  getPublisherLeadershipInfo,
  isFeedPublisherProfile,
} from '../../config/feedPublisher';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { formatBytes, MAX_VIDEO_BYTES } from '../../lib/imageCompression';
import {
  compressVideoFile,
  VideoCompressionFallbackError,
} from '../../lib/videoCompression';
import {
  getSoundEnabled,
  setSoundEnabled,
  subscribeSoundPreference,
} from '../../lib/soundEffects';
import {
  adminSetVideoReactionBoost,
  checkServerIsFeedPublisher,
  claimVideoWatchReward,
  createVideoFeedPost,
  DEFAULT_VIDEO_FEED_SETTINGS,
  deleteVideoFeedPost,
  fetchMyVideoWatchClaims,
  fetchPostReactionBoosts,
  fetchPostReactions,
  fetchPostReactors,
  fetchVideoFeedPosts,
  fetchVideoFeedSettings,
  setPostReaction,
  uploadFeedPhoto,
  uploadFeedVideo,
} from '../../services/videoFeedService';
import {
  DEFAULT_WATCH_SECONDS_REQUIRED,
  MAX_FEED_PHOTOS,
  VIDEO_REACTIONS,
  type UserProfile,
  type VideoFeedPost,
  type VideoFeedPostType,
  type VideoFeedSettings,
  type VideoPostReactionSummary,
  type VideoPostReactor,
  type VideoReactionBoost,
  type VideoReactionType,
  type PublicMemberCard,
} from '../../types/domain';
import { sanitizeExternalUrl } from '../../utils/urlSafety';

const SHUFFLE_INTERVAL_MS = 120_000;
const FEED_ORDER_STORAGE_KEY = 'pdd_video_feed_order';
const EMPTY_REACTION_SUMMARY: VideoPostReactionSummary = {
  total: 0,
  counts: {},
  myReaction: null,
};

const REACTION_META_MAP = Object.fromEntries(
  VIDEO_REACTIONS.map((item) => [item.type, item]),
) as Record<VideoReactionType, (typeof VIDEO_REACTIONS)[number]>;

interface SavedFeedOrder {
  ids: string[];
  shuffledAt: number;
}

function fisherYatesShuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function readSavedFeedOrder(): SavedFeedOrder | null {
  try {
    const raw = window.sessionStorage.getItem(FEED_ORDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedFeedOrder>;
    if (!Array.isArray(parsed.ids) || typeof parsed.shuffledAt !== 'number') return null;
    if (!Number.isFinite(parsed.shuffledAt)) return null;
    return { ids: parsed.ids.map(String), shuffledAt: parsed.shuffledAt };
  } catch {
    return null;
  }
}

function writeSavedFeedOrder(order: SavedFeedOrder): void {
  try {
    window.sessionStorage.setItem(FEED_ORDER_STORAGE_KEY, JSON.stringify(order));
  } catch {
    // Ignore storage restrictions
  }
}

/**
 * Combines all post types ('video', 'photos', and 'text') into one unified pool
 * and applies Fisher-Yates shuffling every 2 minutes (120000 ms), persisted in
 * sessionStorage under `pdd_video_feed_order`.
 */
function arrangeMixedShuffledPosts(
  posts: VideoFeedPost[],
  forceReshuffle: boolean,
): { ordered: VideoFeedPost[]; shuffledAt: number } {
  const now = Date.now();
  if (posts.length === 0) {
    return { ordered: [], shuffledAt: now };
  }

  const byId = new Map(posts.map((p) => [p.id, p]));
  const saved = readSavedFeedOrder();

  if (!forceReshuffle && saved && saved.ids.length > 0 && now - saved.shuffledAt < SHUFFLE_INTERVAL_MS) {
    const restored: VideoFeedPost[] = [];
    const seen = new Set<string>();
    for (const id of saved.ids) {
      const match = byId.get(id);
      if (match && !seen.has(id)) {
        restored.push(match);
        seen.add(id);
      }
    }
    const newcomers = fisherYatesShuffle(posts.filter((p) => !seen.has(p.id)));
    const combined = [...restored, ...newcomers];
    if (newcomers.length > 0 || restored.length !== saved.ids.length) {
      writeSavedFeedOrder({ ids: combined.map((p) => p.id), shuffledAt: saved.shuffledAt });
    }
    return { ordered: combined, shuffledAt: saved.shuffledAt };
  }

  const shuffled = fisherYatesShuffle(posts);
  writeSavedFeedOrder({ ids: shuffled.map((p) => p.id), shuffledAt: now });
  return { ordered: shuffled, shuffledAt: now };
}

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatRelativeTime(iso: string): string {
  try {
    const target = new Date(iso).getTime();
    const diffMin = Math.floor((Date.now() - target) / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Date(iso).toLocaleDateString('en-PH', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

function formatCompactCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

interface WatchProgressPillProps {
  watchedSeconds: number;
  requiredSeconds: number;
  rewardPoints: number;
  claimed: boolean;
  claiming: boolean;
}

function WatchProgressPill({
  watchedSeconds,
  requiredSeconds,
  rewardPoints,
  claimed,
  claiming,
}: WatchProgressPillProps) {
  const radius = 8;
  const circumference = 2 * Math.PI * radius;
  const pct = claimed
    ? 1
    : Math.min(1, Math.max(0, requiredSeconds > 0 ? watchedSeconds / requiredSeconds : 0));
  const dashOffset = circumference * (1 - pct);

  if (claimed) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#34D399]/60 bg-[#064E3B]/85 px-2.5 py-1 text-[11px] font-bold text-[#A7F3D0] backdrop-blur-md tabular-nums">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Claimed +{rewardPoints} pts</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5D487]/55 bg-black/55 px-2.5 py-1 text-[11px] font-bold text-[#FFF4D6] backdrop-blur-md tabular-nums">
      <svg
        width="18"
        height="18"
        viewBox="0 0 20 20"
        className="-rotate-90 shrink-0"
        aria-hidden="true"
      >
        <circle
          cx="10"
          cy="10"
          r={radius}
          fill="none"
          stroke="rgba(255,229,155,0.3)"
          strokeWidth="2.5"
        />
        <circle
          cx="10"
          cy="10"
          r={radius}
          fill="none"
          stroke="#FFE59B"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-300"
        />
      </svg>
      <span>
        {claiming
          ? 'Crediting reward…'
          : `${formatClock(watchedSeconds)} / ${formatClock(requiredSeconds)} • +${rewardPoints} pts`}
      </span>
    </span>
  );
}

interface ReelsSlideProps {
  post: VideoFeedPost;
  isNewestPinned: boolean;
  isActive: boolean;
  canDelete: boolean;
  rewardPoints: number;
  requiredSeconds: number;
  isClaimed: boolean;
  soundEnabled: boolean;
  reactionSummary: VideoPostReactionSummary;
  pickerOpen: boolean;
  scrollerRef: React.RefObject<HTMLDivElement | null>;
  onToggleSound: () => void;
  onReact: (postId: string, nextReaction: VideoReactionType | null) => void;
  onOpenPicker: (postId: string | null) => void;
  onOpenReactors: (postId: string) => void;
  onRequestEditReactions: (post: VideoFeedPost) => void;
  onRequestDelete: (post: VideoFeedPost) => void;
  onPlayingChange: (postId: string, isPlaying: boolean) => void;
  onRewardComplete: (postId: string) => Promise<void>;
  onOpenPhoto: (url: string) => void;
  onOpenAuthorCard: (post: VideoFeedPost, displayName: string) => void;
  onBecomeActive: (postId: string) => void;
}

function ReelsSlide({
  post,
  isNewestPinned,
  isActive,
  canDelete,
  rewardPoints,
  requiredSeconds,
  isClaimed,
  soundEnabled,
  reactionSummary,
  pickerOpen,
  scrollerRef,
  onToggleSound,
  onReact,
  onOpenPicker,
  onOpenReactors,
  onRequestEditReactions,
  onRequestDelete,
  onPlayingChange,
  onRewardComplete,
  onOpenPhoto,
  onOpenAuthorCard,
  onBecomeActive,
}: ReelsSlideProps) {
  const slideRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const photoCarouselRef = useRef<HTMLDivElement | null>(null);
  const lastTimeRef = useRef<number | null>(null);
  const watchedRef = useRef(0);
  const claimingRef = useRef(false);
  const longPressTimerRef = useRef<number | null>(null);
  const didLongPressRef = useRef(false);

  const [watchedSeconds, setWatchedSeconds] = useState(0);
  const [claiming, setClaiming] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [mutedFallback, setMutedFallback] = useState(false);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);

  const authorLeadership = getPublisherLeadershipInfo(post.author_phone, post.author_name);
  const authorDisplayName = getPublisherDisplayName(post.author_phone, post.author_name);
  const safeVideoUrl = post.post_type === 'video' ? sanitizeExternalUrl(post.video_url) : null;

  // IntersectionObserver with threshold 0.65 detects the active snap slide
  useEffect(() => {
    const node = slideRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
          onBecomeActive(post.id);
        }
      },
      {
        root: scrollerRef.current ?? null,
        threshold: [0.35, 0.65, 0.85],
      },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [onBecomeActive, post.id, scrollerRef]);

  // Play active video slide immediately, pause inactive slides
  useEffect(() => {
    if (post.post_type !== 'video') return;
    const el = videoRef.current;
    if (!el) return;

    if (!isActive || userPaused) {
      el.pause();
      lastTimeRef.current = null;
      onPlayingChange(post.id, false);
      return;
    }

    let cancelled = false;
    const attemptPlay = async () => {
      if (document.hidden) return;
      el.muted = !soundEnabled || mutedFallback;
      try {
        await el.play();
        if (!cancelled) {
          onPlayingChange(post.id, true);
        }
      } catch {
        // Browser blocked unmuted autoplay — retry muted cleanly
        if (!el.muted) {
          setMutedFallback(true);
          el.muted = true;
          try {
            await el.play();
            if (!cancelled) {
              onPlayingChange(post.id, true);
            }
          } catch {
            // Silent ignore on strict WebViews
          }
        }
      }
    };

    void attemptPlay();

    const handleVisibility = () => {
      if (document.hidden) {
        el.pause();
        lastTimeRef.current = null;
        onPlayingChange(post.id, false);
      } else if (isActive && !userPaused) {
        void attemptPlay();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      el.pause();
      lastTimeRef.current = null;
      onPlayingChange(post.id, false);
    };
  }, [isActive, mutedFallback, onPlayingChange, post.id, post.post_type, soundEnabled, userPaused]);

  // Sync mute state immediately when user toggles sound
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (soundEnabled) {
      setMutedFallback(false);
      el.muted = false;
    } else {
      el.muted = true;
    }
  }, [soundEnabled]);

  const handleVideoTap = () => {
    if (pickerOpen) {
      onOpenPicker(null);
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      setUserPaused(false);
      if (soundEnabled) {
        setMutedFallback(false);
        el.muted = false;
      }
      void el.play().catch(() => {
        el.muted = true;
        setMutedFallback(true);
        void el.play().catch(() => {});
      });
    } else {
      setUserPaused(true);
      el.pause();
    }
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el || el.paused || el.ended || !isActive || document.hidden) {
      lastTimeRef.current = null;
      return;
    }

    const current = el.currentTime;
    if (lastTimeRef.current === null) {
      lastTimeRef.current = current;
      return;
    }

    const delta = current - lastTimeRef.current;
    lastTimeRef.current = current;

    // Ignore large jumps / seeks so watch tracking stays honest
    if (delta <= 0 || delta > 1.5) return;
    if (isClaimed || claimingRef.current || rewardPoints <= 0) return;

    const nextTotal = Math.min(requiredSeconds, watchedRef.current + delta);
    watchedRef.current = nextTotal;
    setWatchedSeconds(nextTotal);

    if (nextTotal >= requiredSeconds && !claimingRef.current) {
      claimingRef.current = true;
      setClaiming(true);
      void onRewardComplete(post.id).finally(() => {
        claimingRef.current = false;
        setClaiming(false);
      });
    }
  };

  const handlePhotoScroll = () => {
    const container = photoCarouselRef.current;
    if (!container || container.clientWidth === 0) return;
    const idx = Math.round(container.scrollLeft / container.clientWidth);
    setPhotoIndex(Math.max(0, Math.min(post.photo_urls.length - 1, idx)));
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleReactionPointerDown = () => {
    didLongPressRef.current = false;
    clearLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      didLongPressRef.current = true;
      onOpenPicker(post.id);
    }, 350);
  };

  const handleReactionPointerUp = () => {
    clearLongPress();
    if (didLongPressRef.current) {
      didLongPressRef.current = false;
      return;
    }
    if (pickerOpen) {
      onOpenPicker(null);
      return;
    }
    // Quick tap toggles 'like' (or clears current reaction if already reacted)
    onReact(post.id, reactionSummary.myReaction ? null : 'like');
  };

  const activeReactionMeta = reactionSummary.myReaction
    ? REACTION_META_MAP[reactionSummary.myReaction]
    : null;

  const topReactionEmojis = useMemo(() => {
    return (Object.entries(reactionSummary.counts) as Array<[VideoReactionType, number]>)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([type]) => REACTION_META_MAP[type].emoji);
  }, [reactionSummary.counts]);

  const effectiveMuted = !soundEnabled || mutedFallback;
  const hasLongCaption = post.caption.trim().length > 90;

  return (
    <article
      ref={slideRef}
      style={{ touchAction: 'pan-y' }}
      className="snap-start snap-always relative h-full w-full shrink-0 overflow-hidden bg-black touch-pan-y"
      onClick={() => {
        if (pickerOpen) onOpenPicker(null);
      }}
    >
      {/* MEDIA LAYER */}
      {post.post_type === 'video' && safeVideoUrl ? (
        <div
          style={{ touchAction: 'pan-y' }}
          className="relative flex h-full w-full items-center justify-center bg-black touch-pan-y"
          onClick={(e) => {
            e.stopPropagation();
            handleVideoTap();
          }}
        >
          <video
            ref={videoRef}
            src={safeVideoUrl}
            autoPlay={isActive}
            playsInline
            loop
            preload="metadata"
            muted={effectiveMuted}
            style={{ touchAction: 'pan-y' }}
            onPlay={() => {
              lastTimeRef.current = videoRef.current?.currentTime ?? null;
              onPlayingChange(post.id, true);
            }}
            onPause={() => {
              lastTimeRef.current = null;
              onPlayingChange(post.id, false);
            }}
            onTimeUpdate={handleTimeUpdate}
            className="h-full w-full max-h-full max-w-full bg-black object-contain object-center touch-pan-y"
          />

          {userPaused ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
              <span className="flex h-16 w-16 items-center justify-center rounded-full border border-white/30 bg-black/55 text-white backdrop-blur-md">
                <Play className="ml-0.5 h-7 w-7 fill-white" aria-hidden="true" />
              </span>
            </div>
          ) : null}
        </div>
      ) : post.post_type === 'photos' && post.photo_urls.length > 0 ? (
        <div style={{ touchAction: 'pan-y' }} className="relative h-full w-full bg-black touch-pan-y">
          <div
            ref={photoCarouselRef}
            onScroll={handlePhotoScroll}
            style={{ touchAction: 'pan-x pan-y' }}
            className="flex h-full w-full snap-x snap-mandatory overflow-x-auto bg-black [scrollbar-width:none] [&::-webkit-scrollbar]:hidden touch-pan-x touch-pan-y"
          >
            {post.photo_urls.map((url, idx) => (
              <div
                key={`${post.id}-photo-${idx}`}
                className="relative flex h-full w-full shrink-0 snap-center items-center justify-center bg-black"
              >
                <img
                  src={url}
                  alt={post.caption || `Photo ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenPhoto(url);
                  }}
                  className="h-full w-full max-h-full max-w-full object-contain object-center cursor-pointer"
                />
              </div>
            ))}
          </div>

          {post.photo_urls.length > 1 ? (
            <>
              <div className="pointer-events-none absolute right-3.5 top-16 rounded-full border border-white/25 bg-black/55 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur-md tabular-nums">
                {photoIndex + 1} / {post.photo_urls.length}
              </div>
              <div className="pointer-events-none absolute inset-x-0 bottom-36 flex items-center justify-center gap-1.5">
                {post.photo_urls.map((_, idx) => (
                  <span
                    key={`${post.id}-dot-${idx}`}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === photoIndex ? 'w-4 bg-[#FFE59B]' : 'w-1.5 bg-white/45'
                    }`}
                  />
                ))}
              </div>
            </>
          ) : null}
        </div>
      ) : (
        /* RICH CRIMSON & GOLD MESSAGE / TEXT POST CARD */
        <div
          className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden px-7 pb-28 pt-20 text-center"
          style={{
            background:
              'radial-gradient(circle at 50% 25%, rgba(255,229,155,0.22) 0%, rgba(184,20,44,0.1) 38%, transparent 72%), linear-gradient(155deg, #5C0612 0%, #9E0F24 52%, #3E040C 100%)',
          }}
        >
          <div
            className="pointer-events-none absolute inset-5 rounded-3xl border border-[#FFE59B]/30"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#FFE59B]/10 blur-2xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-16 -left-10 h-52 w-52 rounded-full bg-[#D4AF37]/15 blur-2xl"
            aria-hidden="true"
          />

          <div className="relative z-10 max-w-[330px] space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FFE59B]/45 bg-black/25 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#FFE59B]">
              Community Message
            </span>
            <p className="whitespace-pre-line font-display text-[22px] font-bold leading-relaxed text-[#FFF9EE] drop-shadow-[0_2px_12px_rgba(0,0,0,0.4)] break-words">
              {post.caption.trim()}
            </p>
            <div
              className="mx-auto h-[2px] w-16 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, #FFE59B 50%, transparent 100%)',
              }}
              aria-hidden="true"
            />
          </div>
        </div>
      )}

      {/* Bottom Readability Scrim */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/90 via-black/45 to-transparent"
        aria-hidden="true"
      />

      {/* RIGHT ACTION RAIL (TikTok / Reels style) */}
      <div
        className="pointer-events-none absolute bottom-6 right-2.5 z-20 flex flex-col items-center gap-3.5"
      >
        {/* Reaction Button + Floating 6-Emoji Picker */}
        <div className="pointer-events-auto relative flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
          {pickerOpen ? (
            <div
              role="menu"
              aria-label="Choose a reaction"
              className="absolute bottom-14 right-0 z-30 flex items-center gap-1 rounded-full border border-[#FFE59B]/50 bg-[#1B1214]/95 px-2 py-1.5 shadow-2xl backdrop-blur-md"
            >
              {VIDEO_REACTIONS.map((item) => {
                const selected = reactionSummary.myReaction === item.type;
                return (
                  <button
                    key={item.type}
                    type="button"
                    role="menuitem"
                    aria-label={item.label}
                    onClick={() => {
                      onReact(post.id, selected ? null : item.type);
                      onOpenPicker(null);
                    }}
                    className={`press-tactile flex h-10 w-10 items-center justify-center rounded-full text-[22px] transition-transform hover:scale-125 cursor-pointer ${
                      selected ? 'bg-white/20 ring-2 ring-[#FFE59B]' : 'hover:bg-white/10'
                    }`}
                  >
                    <span aria-hidden="true">{item.emoji}</span>
                  </button>
                );
              })}
            </div>
          ) : null}

          <button
            type="button"
            onPointerDown={handleReactionPointerDown}
            onPointerUp={handleReactionPointerUp}
            onPointerLeave={clearLongPress}
            onPointerCancel={clearLongPress}
            onContextMenu={(e) => {
              e.preventDefault();
              onOpenPicker(post.id);
            }}
            aria-label={activeReactionMeta ? `Reacted ${activeReactionMeta.label}` : 'React to post'}
            className={`press-tactile flex h-12 w-12 items-center justify-center rounded-full border backdrop-blur-md transition-colors cursor-pointer ${
              activeReactionMeta
                ? 'border-[#FFE59B]/80 bg-white/20 shadow-lg'
                : 'border-white/25 bg-black/45 text-white hover:bg-black/65'
            }`}
          >
            {activeReactionMeta ? (
              <span className="text-[24px] leading-none" aria-hidden="true">
                {activeReactionMeta.emoji}
              </span>
            ) : (
              <SmilePlus className="h-6 w-6 text-white" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenPicker(pickerOpen ? null : post.id)}
            className="mt-1 text-[10px] font-bold tracking-wide text-white/95 drop-shadow hover:text-[#FFE59B] cursor-pointer"
          >
            {activeReactionMeta ? activeReactionMeta.label : 'React'}
          </button>

          {/* Live Reaction Count Pill (opens Reactors Bottom Sheet) */}
          <button
            type="button"
            onClick={() => onOpenReactors(post.id)}
            aria-label={`View ${reactionSummary.total} reactions`}
            className="press-tactile mt-1.5 inline-flex min-h-[24px] items-center gap-1 rounded-full border border-white/25 bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur-md hover:border-[#FFE59B]/60 cursor-pointer tabular-nums"
          >
            {topReactionEmojis.length > 0 ? (
              <span className="flex -space-x-1 text-[11px]" aria-hidden="true">
                {topReactionEmojis.map((emoji, i) => (
                  <span key={`${post.id}-top-${i}`}>{emoji}</span>
                ))}
              </span>
            ) : null}
            <span>{formatCompactCount(reactionSummary.total)}</span>
          </button>
        </div>

        {/* One-Tap Sound Toggle (Video Slides Only) */}
        {post.post_type === 'video' ? (
          <div className="pointer-events-auto flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                if (mutedFallback && soundEnabled) {
                  setMutedFallback(false);
                  const el = videoRef.current;
                  if (el) {
                    el.muted = false;
                    if (el.paused && !userPaused) {
                      void el.play().catch(() => {});
                    }
                  }
                } else {
                  onToggleSound();
                }
              }}
              aria-label={effectiveMuted ? 'Unmute video' : 'Mute video'}
              className="press-tactile flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-black/45 text-white backdrop-blur-md hover:bg-black/65 cursor-pointer"
            >
              {effectiveMuted ? (
                <VolumeX className="h-5 w-5 text-[#FFE59B]" aria-hidden="true" />
              ) : (
                <Volume2 className="h-5 w-5 text-white" aria-hidden="true" />
              )}
            </button>
            <span className="mt-1 text-[10px] font-semibold text-white/90 drop-shadow">
              {effectiveMuted ? 'Muted' : 'Sound'}
            </span>
          </div>
        ) : null}

        {/* Publisher-Only Edit Reactions Boost Button */}
        {canDelete ? (
          <div className="pointer-events-auto flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => onRequestEditReactions(post)}
              aria-label="Edit Reactions"
              className="press-tactile flex h-10 w-10 items-center justify-center rounded-full border border-[#FFE59B]/55 bg-black/55 text-[#FFE59B] backdrop-blur-md hover:bg-black/75 cursor-pointer"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="mt-1 text-center text-[9px] font-semibold leading-tight text-[#FFE59B] drop-shadow">
              Edit Reacts
            </span>
          </div>
        ) : null}

        {/* Publisher Delete Button */}
        {canDelete ? (
          <div className="pointer-events-auto flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => onRequestDelete(post)}
              aria-label="Delete post"
              className="press-tactile flex h-10 w-10 items-center justify-center rounded-full border border-[#FCA5A5]/50 bg-[#7A0918]/75 text-[#FEE2E2] backdrop-blur-md hover:bg-[#990F23] cursor-pointer"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="mt-1 text-[10px] font-semibold text-white/85 drop-shadow">
              Delete
            </span>
          </div>
        ) : null}
      </div>

      {/* BOTTOM-LEFT AUTHOR & CAPTION & 30s WATCH PROGRESS */}
      <div className="pointer-events-none absolute bottom-5 left-3.5 right-[76px] z-20 space-y-2">
        {post.post_type === 'video' && (rewardPoints > 0 || isClaimed) ? (
          <div>
            <WatchProgressPill
              watchedSeconds={watchedSeconds}
              requiredSeconds={requiredSeconds}
              rewardPoints={rewardPoints}
              claimed={isClaimed}
              claiming={claiming}
            />
          </div>
        ) : null}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenAuthorCard(post, authorDisplayName);
          }}
          aria-label={`View ${authorDisplayName}'s profile`}
          className="pointer-events-auto flex items-center gap-2.5 min-w-0 text-left rounded-xl hover:opacity-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFE59B] cursor-pointer"
        >
          <AvatarDisplay
            name={authorDisplayName}
            avatarUrl={post.author_avatar_url}
            avatarPreset={post.author_avatar_preset}
            avatarVersion={post.author_updated_at}
            sizeClass="h-9 w-9"
            textClass="text-[11px]"
            ringClass="ring-2 ring-[#FFE59B]"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="font-display text-[13px] font-bold text-white drop-shadow truncate hover:underline">
                {authorDisplayName}
              </p>
              {isNewestPinned ? (
                <span className="rounded-full bg-[#B8142C] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#FFE59B]">
                  Latest
                </span>
              ) : null}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              {authorLeadership ? <LeadershipBadge info={authorLeadership} size="xs" /> : null}
              <span className="text-[11px] text-white/80 drop-shadow">
                {formatRelativeTime(post.created_at)}
              </span>
            </div>
          </div>
        </button>

        {post.post_type !== 'text' && post.caption.trim() ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (hasLongCaption) setCaptionExpanded((v) => !v);
            }}
            className={`pointer-events-auto block max-w-full text-left text-[13px] leading-snug text-white/95 drop-shadow break-words ${
              hasLongCaption ? 'cursor-pointer' : 'cursor-default'
            }`}
          >
            <span className={captionExpanded ? 'whitespace-pre-line' : 'line-clamp-2'}>
              {post.caption.trim()}
            </span>
            {hasLongCaption ? (
              <span className="ml-1 text-[11px] font-bold text-[#FFE59B]">
                {captionExpanded ? 'less' : 'more'}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>
    </article>
  );
}

interface VideoFeedViewProps {
  profile: UserProfile;
  onBack?: () => void;
  onOverlayChange?: (open: boolean) => void;
  onRewardClaimed: (payload: {
    postId: string;
    pointsAwarded: number;
    newBalance: number;
  }) => Promise<void> | void;
}

export function VideoFeedView({
  profile,
  onBack,
  onOverlayChange,
  onRewardClaimed,
}: VideoFeedViewProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const [posts, setPosts] = useState<VideoFeedPost[]>([]);
  const [settings, setSettings] = useState<VideoFeedSettings>(DEFAULT_VIDEO_FEED_SETTINGS);
  const [claimedIds, setClaimedIds] = useState<Set<string>>(new Set());
  const [reactionsByPost, setReactionsByPost] = useState<Map<string, VideoPostReactionSummary>>(
    new Map(),
  );
  const [boostsByPost, setBoostsByPost] = useState<Map<string, VideoReactionBoost>>(
    new Map(),
  );
  const [loading, setLoading] = useState(true);
  const [serverPublisherFlag, setServerPublisherFlag] = useState<boolean | null>(null);
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [activePlayingId, setActivePlayingId] = useState<string | null>(null);
  const [shuffledAt, setShuffledAt] = useState<number>(() => Date.now());
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => getSoundEnabled());
  const [pickerPostId, setPickerPostId] = useState<string | null>(null);
  const pendingShuffleRef = useRef(false);

  // Composer modal state (strictly publishers only)
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerType, setComposerType] = useState<VideoFeedPostType>('video');
  const [caption, setCaption] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [uploadSummary, setUploadSummary] = useState<string | null>(null);
  const [compressProgress, setCompressProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);
  const [fallbackVideoFile, setFallbackVideoFile] = useState<File | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [showRewardEditor, setShowRewardEditor] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  // Overlays
  const [deleteTarget, setDeleteTarget] = useState<VideoFeedPost | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Reactors bottom sheet state
  const [reactorsPostId, setReactorsPostId] = useState<string | null>(null);
  const [reactorsLoading, setReactorsLoading] = useState(false);
  const [reactorsError, setReactorsError] = useState<string | null>(null);
  const [reactorsList, setReactorsList] = useState<VideoPostReactor[]>([]);
  const [reactorsFilter, setReactorsFilter] = useState<'all' | VideoReactionType>('all');

  // Admin / publisher reaction boost editor modal
  const [boostTarget, setBoostTarget] = useState<VideoFeedPost | null>(null);
  const [boostDraft, setBoostDraft] = useState<Record<VideoReactionType, string>>({
    like: '0',
    heart: '0',
    care: '0',
    wow: '0',
    sad: '0',
    angry: '0',
  });
  const [savingBoost, setSavingBoost] = useState(false);
  const [boostError, setBoostError] = useState<string | null>(null);

  // Author profile card modal
  const [selectedMemberCard, setSelectedMemberCard] = useState<{
    userId: string;
    name: string;
    initialCard: Partial<PublicMemberCard>;
    openNonce: number;
  } | null>(null);

  const [feedback, setFeedback] = useState<{
    tone: 'neutral' | 'warning';
    message: string;
  } | null>(null);

  const phoneAllowed = useMemo(() => isFeedPublisherProfile(profile), [profile]);
  // Strict access: must match one of the two whitelisted numbers AND server check must not reject
  const canPublish = phoneAllowed && serverPublisherFlag !== false;

  const publisherPhone = profile.phone_number ?? null;
  const rawName = [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim();
  const publisherName = getPublisherDisplayName(publisherPhone, rawName);
  const publisherLeadership = getPublisherLeadershipInfo(publisherPhone, rawName);

  useEffect(() => {
    return subscribeSoundPreference((enabled) => setSoundEnabledState(enabled));
  }, []);

  useEffect(() => {
    const anyOpen =
      Boolean(lightboxUrl) ||
      Boolean(deleteTarget) ||
      composerOpen ||
      Boolean(reactorsPostId) ||
      Boolean(boostTarget) ||
      Boolean(selectedMemberCard);
    onOverlayChange?.(anyOpen);
    return () => {
      onOverlayChange?.(false);
    };
  }, [boostTarget, composerOpen, deleteTarget, lightboxUrl, onOverlayChange, reactorsPostId, selectedMemberCard]);

  useBackNavigation(Boolean(lightboxUrl), () => setLightboxUrl(null));
  useBackNavigation(Boolean(reactorsPostId), () => setReactorsPostId(null));
  useBackNavigation(Boolean(boostTarget) && !savingBoost, () => setBoostTarget(null));
  useBackNavigation(composerOpen && !publishing && !uploadingMedia, () => setComposerOpen(false));
  useBackNavigation(Boolean(deleteTarget) && !deleting, () => setDeleteTarget(null));

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const [postsRes, settingsRes, claimsSet, serverFlag] = await Promise.all([
        fetchVideoFeedPosts(),
        fetchVideoFeedSettings(),
        fetchMyVideoWatchClaims(profile.id),
        checkServerIsFeedPublisher(),
      ]);

      setServerPublisherFlag(serverFlag);
      if (settingsRes.data) {
        setSettings(settingsRes.data);
      }
      setClaimedIds(claimsSet);

      if (postsRes.status === 'success') {
        const arranged = arrangeMixedShuffledPosts(postsRes.data ?? [], false);
        setPosts(arranged.ordered);
        setShuffledAt(arranged.shuffledAt);
        setActivePostId((prev) =>
          prev && arranged.ordered.some((p) => p.id === prev)
            ? prev
            : (arranged.ordered[0]?.id ?? null),
        );

        const ids = arranged.ordered.map((p) => p.id);
        if (ids.length > 0) {
          const [reactionMap, boostMap] = await Promise.all([
            fetchPostReactions(ids, profile.id),
            fetchPostReactionBoosts(ids),
          ]);
          setReactionsByPost(reactionMap);
          setBoostsByPost(boostMap);
          setPosts((current) =>
            current.map((p) => ({
              ...p,
              boost_reactions: boostMap.get(p.id) ?? p.boost_reactions,
            })),
          );
        } else {
          setReactionsByPost(new Map());
          setBoostsByPost(new Map());
        }

        if (settingsRes.status === 'error' && settingsRes.message) {
          setFeedback({ tone: 'warning', message: settingsRes.message });
        }
      } else if (postsRes.message) {
        setFeedback({ tone: 'warning', message: postsRes.message });
      }
    } finally {
      setLoading(false);
    }
  }, [profile.id]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const isFeedRotationPaused =
    activePlayingId !== null ||
    composerOpen ||
    Boolean(reactorsPostId) ||
    Boolean(pickerPostId) ||
    Boolean(boostTarget) ||
    Boolean(lightboxUrl) ||
    Boolean(deleteTarget) ||
    Boolean(selectedMemberCard);

  const isFeedRotationPausedRef = useRef(isFeedRotationPaused);
  isFeedRotationPausedRef.current = isFeedRotationPaused;

  const applyPendingShuffle = useCallback(() => {
    pendingShuffleRef.current = false;
    setPosts((currentPosts) => {
      if (currentPosts.length <= 1) return currentPosts;
      const arranged = arrangeMixedShuffledPosts(currentPosts, true);
      setShuffledAt(arranged.shuffledAt);
      return arranged.ordered;
    });
  }, []);

  // 2-minute Fisher-Yates shuffle across ALL post types (video, photos, text),
  // paused while watching a video or interacting with composer / reactions sheets.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (Date.now() - shuffledAt < SHUFFLE_INTERVAL_MS) return;
      if (isFeedRotationPausedRef.current) {
        pendingShuffleRef.current = true;
        return;
      }
      applyPendingShuffle();
    }, 5000);

    return () => window.clearInterval(timer);
  }, [applyPendingShuffle, shuffledAt]);

  // Apply deferred shuffle once playback stops and all composer / reaction sheets close
  useEffect(() => {
    if (
      !isFeedRotationPaused &&
      pendingShuffleRef.current &&
      Date.now() - shuffledAt >= SHUFFLE_INTERVAL_MS
    ) {
      applyPendingShuffle();
    }
  }, [applyPendingShuffle, isFeedRotationPaused, shuffledAt]);

  const handlePlayingChange = useCallback((postId: string, isPlaying: boolean) => {
    setActivePlayingId((prev) => (isPlaying ? postId : prev === postId ? null : prev));
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled(!soundEnabled);
  }, [soundEnabled]);

  const handleReact = useCallback(
    async (postId: string, nextReaction: VideoReactionType | null) => {
      const previous = reactionsByPost.get(postId) ?? EMPTY_REACTION_SUMMARY;

      // Optimistic update
      setReactionsByPost((prevMap) => {
        const nextMap = new Map(prevMap);
        const current = nextMap.get(postId) ?? { total: 0, counts: {}, myReaction: null };
        const counts = { ...current.counts };
        let total = current.total;

        if (current.myReaction) {
          counts[current.myReaction] = Math.max(0, (counts[current.myReaction] ?? 1) - 1);
          if (counts[current.myReaction] === 0) delete counts[current.myReaction];
          total = Math.max(0, total - 1);
        }
        if (nextReaction) {
          counts[nextReaction] = (counts[nextReaction] ?? 0) + 1;
          total += 1;
        }
        nextMap.set(postId, { total, counts, myReaction: nextReaction });
        return nextMap;
      });

      const res = await setPostReaction(postId, profile.id, nextReaction);
      if (res.status !== 'success') {
        // Rollback on failure and show exact error message
        setReactionsByPost((prevMap) => {
          const nextMap = new Map(prevMap);
          nextMap.set(postId, previous);
          return nextMap;
        });
        if (res.message) {
          setFeedback({ tone: 'warning', message: res.message });
        }
      }
    },
    [profile.id, reactionsByPost],
  );

  const handleOpenReactors = useCallback(async (postId: string) => {
    setPickerPostId(null);
    setReactorsPostId(postId);
    setReactorsFilter('all');
    setReactorsLoading(true);
    setReactorsError(null);
    setReactorsList([]);
    try {
      const res = await fetchPostReactors(postId);
      if (res.status !== 'success') {
        setReactorsError(res.message ?? 'Could not load reactions.');
        return;
      }
      setReactorsList(res.data ?? []);
    } finally {
      setReactorsLoading(false);
    }
  }, []);

  const handleOpenEditReactions = useCallback(
    (post: VideoFeedPost) => {
      const existing = boostsByPost.get(post.id) ?? {};
      setPickerPostId(null);
      setBoostError(null);
      setBoostDraft({
        like: String(existing.like ?? 0),
        heart: String(existing.heart ?? 0),
        care: String(existing.care ?? 0),
        wow: String(existing.wow ?? 0),
        sad: String(existing.sad ?? 0),
        angry: String(existing.angry ?? 0),
      });
      setBoostTarget(post);
    },
    [boostsByPost],
  );

  const handleSaveBoost = async (e: FormEvent) => {
    e.preventDefault();
    if (!boostTarget || !canPublish || savingBoost) return;
    setBoostError(null);

    const parsedBoost: VideoReactionBoost = {};
    for (const item of VIDEO_REACTIONS) {
      const raw = boostDraft[item.type].trim();
      const num = raw === '' ? 0 : Number(raw);
      if (!Number.isFinite(num) || num < 0) {
        setBoostError(`${item.label} boost count must be a number ≥ 0.`);
        return;
      }
      parsedBoost[item.type] = Math.floor(num);
    }

    setSavingBoost(true);
    try {
      const res = await adminSetVideoReactionBoost(boostTarget.id, parsedBoost);
      if (res.status !== 'success' || !res.data) {
        setBoostError(res.message ?? 'Could not update reaction boost counts.');
        return;
      }
      const savedBoost = res.data;
      setBoostsByPost((prev) => {
        const next = new Map(prev);
        next.set(boostTarget.id, savedBoost);
        return next;
      });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === boostTarget.id ? { ...p, boost_reactions: savedBoost } : p,
        ),
      );
      setBoostTarget(null);
      setFeedback({ tone: 'neutral', message: 'Reaction boost counts saved.' });
    } finally {
      setSavingBoost(false);
    }
  };

  const handleOpenAuthorCard = useCallback((post: VideoFeedPost, displayName: string) => {
    setSelectedMemberCard({
      userId: post.author_id,
      name: displayName,
      initialCard: {
        user_id: post.author_id,
        full_name: displayName,
        avatar_url: post.author_avatar_url ?? null,
        avatar_preset: post.author_avatar_preset ?? null,
        phone_number: post.author_phone ?? null,
        updated_at: post.author_updated_at ?? null,
      },
      openNonce: Date.now(),
    });
  }, []);

  const handleVideoFileChange = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setComposerError('Please select a valid video file (MP4, WebM, or MOV).');
      return;
    }

    setUploadingMedia(true);
    setComposerError(null);
    setUploadSummary(null);
    setCompressProgress(null);
    setFallbackVideoFile(null);

    try {
      let fileToUpload = file;
      let compressionNote: string | null = null;

      if (file.size > MAX_VIDEO_BYTES) {
        try {
          const compressed = await compressVideoFile(file, (progress) => {
            setCompressProgress(progress);
          });
          fileToUpload = compressed.file;
          compressionNote = compressed.summary;
        } catch (err) {
          setCompressProgress(null);
          if (err instanceof VideoCompressionFallbackError) {
            setFallbackVideoFile(file);
            setComposerError(err.message);
          } else {
            setFallbackVideoFile(file);
            setComposerError(
              `Could not compress video (${formatBytes(file.size)}). You can try direct upload (if within the bucket limit) or paste an https:// MP4 URL.`,
            );
          }
          return;
        }
      }

      setCompressProgress(null);
      const res = await uploadFeedVideo(profile.id, fileToUpload);
      if (res.status !== 'success' || !res.data) {
        setComposerError(res.message ?? 'Could not upload video.');
        return;
      }
      setVideoUrl(res.data.url);
      setUploadSummary(compressionNote ?? res.data.summary);
    } finally {
      setCompressProgress(null);
      setUploadingMedia(false);
    }
  };

  const handleDirectUploadFallback = async () => {
    if (!fallbackVideoFile || uploadingMedia) return;
    setUploadingMedia(true);
    setComposerError(null);
    setUploadSummary(null);
    try {
      const res = await uploadFeedVideo(profile.id, fallbackVideoFile, {
        allowOversizedDirect: true,
      });
      if (res.status !== 'success' || !res.data) {
        setComposerError(res.message ?? 'Direct upload failed. Try pasting an https:// MP4 URL.');
        return;
      }
      setVideoUrl(res.data.url);
      setUploadSummary(res.data.summary);
      setFallbackVideoFile(null);
    } finally {
      setUploadingMedia(false);
    }
  };

  const handlePhotoFilesChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = MAX_FEED_PHOTOS - photoUrls.length;
    if (remainingSlots <= 0) {
      setComposerError(`Maximum of ${MAX_FEED_PHOTOS} photos per post.`);
      return;
    }

    const picked = Array.from(files).slice(0, remainingSlots);
    setUploadingMedia(true);
    setComposerError(null);
    setUploadSummary(null);
    try {
      const uploadedUrls: string[] = [];
      const summaries: string[] = [];
      for (const file of picked) {
        const res = await uploadFeedPhoto(profile.id, file);
        if (res.status === 'success' && res.data) {
          uploadedUrls.push(res.data.url);
          summaries.push(res.data.summary);
        } else if (res.message) {
          setComposerError(res.message);
        }
      }
      if (uploadedUrls.length > 0) {
        setPhotoUrls((prev) => [...prev, ...uploadedUrls].slice(0, MAX_FEED_PHOTOS));
        setUploadSummary(
          `Uploaded ${uploadedUrls.length} WebP photo${uploadedUrls.length > 1 ? 's' : ''} (≤900px): ${summaries[0]}`,
        );
      }
    } finally {
      setUploadingMedia(false);
    }
  };

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault();
    if (!canPublish || publishing || uploadingMedia) return;
    setComposerError(null);

    if (composerType === 'video') {
      const safe = sanitizeExternalUrl(videoUrl, { httpsOnly: true });
      if (!safe) {
        setComposerError('Upload a short video or paste a valid https:// video URL.');
        return;
      }
    } else if (composerType === 'photos') {
      if (photoUrls.length === 0) {
        setComposerError('Upload 1 to 5 photos before publishing.');
        return;
      }
    } else if (!caption.trim()) {
      setComposerError('Write a message before publishing your text post.');
      return;
    }

    setPublishing(true);
    try {
      const res = await createVideoFeedPost({
        authorId: profile.id,
        authorName: publisherName,
        authorPhone: publisherPhone,
        postType: composerType,
        caption,
        videoUrl: composerType === 'video' ? videoUrl : null,
        photoUrls: composerType === 'photos' ? photoUrls : [],
      });

      if (res.status !== 'success' || !res.data) {
        setComposerError(res.message ?? 'Could not publish post.');
        return;
      }

      setCaption('');
      setVideoUrl('');
      setPhotoUrls([]);
      setUploadSummary(null);
      setComposerOpen(false);
      setFeedback({ tone: 'neutral', message: 'Post published!' });
      await loadFeed();
      scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setPublishing(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      const res = await deleteVideoFeedPost(deleteTarget.id);
      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Could not delete post.' });
        return;
      }
      setPosts((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setDeleteTarget(null);
      setFeedback({ tone: 'neutral', message: 'Post deleted.' });
    } finally {
      setDeleting(false);
    }
  };

  const handleRewardComplete = useCallback(
    async (postId: string) => {
      if (claimedIds.has(postId)) return;
      const res = await claimVideoWatchReward(postId);
      if (res.status !== 'success' || !res.data) {
        if (res.message) {
          setFeedback({ tone: 'warning', message: res.message });
        }
        return;
      }
      setClaimedIds((prev) => new Set(prev).add(postId));
      if (!res.data.already_claimed && res.data.points_awarded > 0) {
        await onRewardClaimed({
          postId,
          pointsAwarded: res.data.points_awarded,
          newBalance: res.data.new_balance,
        });
      }
    },
    [claimedIds, onRewardClaimed],
  );

  const requiredSeconds = settings.watch_seconds_required || DEFAULT_WATCH_SECONDS_REQUIRED;
  const filteredReactors =
    reactorsFilter === 'all'
      ? reactorsList
      : reactorsList.filter((r) => r.reaction_type === reactorsFilter);

  const reactorFilterCounts = useMemo(() => {
    const counts: Partial<Record<VideoReactionType, number>> = {};
    for (const r of reactorsList) {
      counts[r.reaction_type] = (counts[r.reaction_type] ?? 0) + 1;
    }
    return counts;
  }, [reactorsList]);

  return (
    <div className="relative mx-auto h-[calc(100dvh-60px)] w-full max-w-[430px] overflow-hidden bg-black text-white">
      {/* Compact Floating Top Overlay Controls */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-3 pt-3">
        <button
          type="button"
          onClick={() => onBack?.()}
          aria-label="Back to Home"
          className="pointer-events-auto press-tactile inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full border border-white/25 bg-black/50 px-3 text-[12px] font-bold text-white backdrop-blur-md hover:bg-black/70 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Back</span>
        </button>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {settings.watch_reward_points > 0 ? (
            <span className="hidden sm:inline-flex items-center rounded-full border border-[#FFE59B]/40 bg-black/50 px-2.5 py-1 text-[10px] font-bold text-[#FFE59B] backdrop-blur-md tabular-nums">
              Watch {requiredSeconds}s • +{settings.watch_reward_points} pts
            </span>
          ) : null}

          <button
            type="button"
            onClick={() => void loadFeed()}
            disabled={loading}
            aria-label="Refresh feed"
            className="press-tactile inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25 bg-black/50 text-white backdrop-blur-md hover:bg-black/70 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {canPublish ? (
            <button
              type="button"
              onClick={() => {
                setComposerError(null);
                setComposerOpen(true);
              }}
              className="press-tactile inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full border border-[#FFE59B]/70 bg-gradient-to-r from-[#B8142C] to-[#8E0E22] px-3 text-[12px] font-bold text-white shadow-lg hover:brightness-110 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-[#FFE59B]" aria-hidden="true" />
              <span>Post</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Dismissible Floating Error / Notice Pill */}
      {feedback ? (
        <div className="pointer-events-auto absolute inset-x-3 top-14 z-30 flex items-center justify-between gap-2 rounded-xl border border-[#FFE59B]/50 bg-[#1B1214]/92 px-3 py-2 text-[12px] text-[#FFF5E4] shadow-xl backdrop-blur-md">
          <span className="min-w-0 break-words leading-snug">{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="shrink-0 rounded-full p-1 text-white/80 hover:bg-white/10 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* VERTICAL SNAP-SCROLL FEED */}
      <div
        ref={scrollerRef}
        style={{ touchAction: 'pan-y' }}
        className="h-full w-full snap-y snap-mandatory overflow-y-auto overscroll-y-contain touch-pan-y bg-black [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {loading ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-black px-6 text-center">
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-[#FFE59B]/30 border-t-[#FFE59B]" />
            <p className="text-[12px] font-medium text-white/75">Loading reels…</p>
          </div>
        ) : posts.length === 0 ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-black px-8 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#FFE59B]/40 bg-[#7A0918]/50 text-[#FFE59B]">
              <PlaySquare className="h-7 w-7" aria-hidden="true" />
            </span>
            <h3 className="font-display text-[17px] font-bold text-white">
              No videos or posts yet
            </h3>
            <p className="text-[12px] leading-relaxed text-white/70">
              Official community reels, photo updates, and messages from our founders will appear right here. Watch {requiredSeconds}s to earn +{settings.watch_reward_points} pts.
            </p>
            {canPublish ? (
              <button
                type="button"
                onClick={() => {
                  setComposerError(null);
                  setComposerOpen(true);
                }}
                className="mt-1 inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#FFE59B]/70 bg-gradient-to-r from-[#B8142C] to-[#8E0E22] px-5 text-[13px] font-bold text-white cursor-pointer"
              >
                <Plus className="h-4 w-4 text-[#FFE59B]" aria-hidden="true" />
                <span>Create First Post</span>
              </button>
            ) : null}
          </div>
        ) : (
          posts.map((post) => {
            const realSummary = reactionsByPost.get(post.id) ?? EMPTY_REACTION_SUMMARY;
            const boost = boostsByPost.get(post.id) ?? {};
            const mergedCounts: Partial<Record<VideoReactionType, number>> = {
              ...realSummary.counts,
            };
            let boostTotal = 0;
            for (const item of VIDEO_REACTIONS) {
              const add = Math.max(0, Math.floor(Number(boost[item.type] ?? 0) || 0));
              if (add > 0) {
                mergedCounts[item.type] = (mergedCounts[item.type] ?? 0) + add;
                boostTotal += add;
              }
            }
            const displaySummary: VideoPostReactionSummary = {
              total: realSummary.total + boostTotal,
              counts: mergedCounts,
              myReaction: realSummary.myReaction,
            };

            return (
              <ReelsSlide
                key={post.id}
                post={post}
                isNewestPinned={false}
                isActive={activePostId === post.id}
                canDelete={canPublish}
                rewardPoints={settings.watch_reward_points}
                requiredSeconds={requiredSeconds}
                isClaimed={claimedIds.has(post.id)}
                soundEnabled={soundEnabled}
                reactionSummary={displaySummary}
                pickerOpen={pickerPostId === post.id}
                scrollerRef={scrollerRef}
                onToggleSound={handleToggleSound}
                onReact={(postId, reaction) => void handleReact(postId, reaction)}
                onOpenPicker={setPickerPostId}
                onOpenReactors={(postId) => void handleOpenReactors(postId)}
                onRequestEditReactions={handleOpenEditReactions}
                onRequestDelete={setDeleteTarget}
                onPlayingChange={handlePlayingChange}
                onRewardComplete={handleRewardComplete}
                onOpenPhoto={setLightboxUrl}
                onOpenAuthorCard={handleOpenAuthorCard}
                onBecomeActive={setActivePostId}
              />
            );
          })
        )}
      </div>

      {/* PUBLISHER COMPOSER MODAL (+ Post) — Video | Photos | Message/Text */}
      {composerOpen && canPublish ? (
        <div
          className="fixed inset-0 z-[60] mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] text-[#1A1615] shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-label="Create Feed Post"
        >
          <div
            className="flex shrink-0 items-center justify-between gap-2 border-b border-[#D4AF37]/40 px-3.5 py-3 text-white"
            style={{
              background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 65%, #6B0816 100%)',
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Close composer"
                className="press-tactile flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <p className="font-display text-[15px] font-bold truncate">Create Post</p>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-[#FFF5E4]/85 truncate">{publisherName}</span>
                  {publisherLeadership ? <LeadershipBadge info={publisherLeadership} size="xs" /> : null}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowRewardEditor((v) => !v)}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[#FFE59B]/55 bg-white/15 px-2.5 text-[11px] font-bold text-[#FFE59B] hover:bg-white/25 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reward</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-4 pb-10 space-y-4">
            {composerError ? <StatusNotice tone="warning" message={composerError} /> : null}

            <form onSubmit={(e) => void handlePublish(e)} className="space-y-4">
              {/* 3-Mode Post Type Switch */}
              <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#E9DFD5] bg-[#FAF4EB] p-1">
                {(
                  [
                    { id: 'video', label: 'Video', icon: Film },
                    { id: 'photos', label: 'Photos', icon: ImageIcon },
                    { id: 'text', label: 'Text', icon: TypeIcon },
                  ] as const
                ).map((mode) => {
                  const Icon = mode.icon;
                  const active = composerType === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        setComposerType(mode.id);
                        setUploadSummary(null);
                        setComposerError(null);
                      }}
                      className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-[12px] font-bold transition-colors cursor-pointer ${
                        active ? 'bg-[#B8142C] text-white shadow-xs' : 'text-[#5E5552] hover:bg-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{mode.label}</span>
                    </button>
                  );
                })}
              </div>

              {composerType === 'text' ? (
                <div className="space-y-3">
                  <div
                    className="flex min-h-[168px] items-center justify-center rounded-2xl border border-[#FFE59B]/60 p-6 text-center shadow-md"
                    style={{
                      background:
                        'radial-gradient(circle at 50% 25%, rgba(255,229,155,0.22) 0%, transparent 70%), linear-gradient(155deg, #5C0612 0%, #9E0F24 52%, #3E040C 100%)',
                    }}
                  >
                    <p className="whitespace-pre-line font-display text-[18px] font-bold leading-relaxed text-[#FFF9EE] break-words">
                      {caption.trim() || 'Your crimson & gold community message will appear here…'}
                    </p>
                  </div>
                  <textarea
                    rows={4}
                    maxLength={1500}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Write your announcement, prayer, or community update…"
                    className="w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 py-2.5 text-[14px] text-[#1A1615] leading-relaxed focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                  />
                </div>
              ) : (
                <textarea
                  rows={3}
                  maxLength={1500}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Write a caption for your reel or photos…"
                  className="w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 py-2.5 text-[13px] text-[#1A1615] leading-relaxed focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                />
              )}

              {composerType === 'video' ? (
                <div className="space-y-2.5">
                  <label className="press-tactile flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#D4AF37] bg-[#FFFBF2] px-3 text-[12px] font-bold text-[#7A5416] hover:bg-[#FAF1D9]">
                    <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {compressProgress
                        ? 'Compressing video…'
                        : uploadingMedia
                          ? 'Uploading video…'
                          : 'Upload Video (auto-compresses > 15 MB)'}
                    </span>
                    <input
                      type="file"
                      accept="video/*"
                      disabled={uploadingMedia}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        void handleVideoFileChange(f);
                      }}
                    />
                  </label>

                  {compressProgress ? (
                    <div
                      role="status"
                      aria-live="polite"
                      className="rounded-xl border border-[#E6C782] bg-[#FFF8E6] px-3 py-2 text-[11px] font-bold text-[#7A4D05]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate">{compressProgress.label}</span>
                        <span className="shrink-0 tabular-nums">{compressProgress.percent}%</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EFE0BC]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#B8142C] to-[#D4AF37] transition-all duration-200"
                          style={{ width: `${Math.min(100, Math.max(2, compressProgress.percent))}%` }}
                        />
                      </div>
                    </div>
                  ) : null}

                  {fallbackVideoFile && !uploadingMedia ? (
                    <button
                      type="button"
                      onClick={() => void handleDirectUploadFallback()}
                      className="press-tactile flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[#E6C782] bg-white px-3 text-[12px] font-bold text-[#7A0918] hover:bg-[#FDF2F3] cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Try Direct Upload ({formatBytes(fallbackVideoFile.size)})</span>
                    </button>
                  ) : null}

                  <input
                    type="url"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="Or paste direct https:// video URL (.mp4 / .webm)"
                    className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3 text-[12px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                  />

                  {sanitizeExternalUrl(videoUrl, { httpsOnly: true }) ? (
                    <video
                      src={sanitizeExternalUrl(videoUrl, { httpsOnly: true }) ?? undefined}
                      controls
                      playsInline
                      className="max-h-52 w-full rounded-xl bg-black"
                    />
                  ) : null}
                </div>
              ) : null}

              {composerType === 'photos' ? (
                <div className="space-y-2.5">
                  <label className="press-tactile flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#D4AF37] bg-[#FFFBF2] px-3 text-[12px] font-bold text-[#7A5416] hover:bg-[#FAF1D9]">
                    <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {uploadingMedia
                        ? 'Compressing & uploading…'
                        : `Select Photos (${photoUrls.length}/${MAX_FEED_PHOTOS} · auto-WebP)`}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={uploadingMedia || photoUrls.length >= MAX_FEED_PHOTOS}
                      className="hidden"
                      onChange={(e) => {
                        void handlePhotoFilesChange(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>

                  {photoUrls.length > 0 ? (
                    <div className="grid grid-cols-5 gap-1.5">
                      {photoUrls.map((url, idx) => (
                        <div
                          key={`${url}-${idx}`}
                          className="relative aspect-square overflow-hidden rounded-lg border border-[#E5DDD5]"
                        >
                          <img
                            src={url}
                            alt={`Selected photo ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setPhotoUrls((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label={`Remove photo ${idx + 1}`}
                            className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {uploadSummary ? (
                <p className="text-[11px] font-semibold text-[#0F7B55]">{uploadSummary}</p>
              ) : null}

              <button
                type="submit"
                disabled={publishing || uploadingMedia}
                className="btn-shimmer-gold press-tactile flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-4 text-[14px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span>{publishing ? 'Publishing…' : 'Publish Post'}</span>
              </button>
            </form>

            {showRewardEditor ? (
              <VideoRewardSettingsCard
                userId={profile.id}
                compact
                onSaved={(saved) => setSettings(saved)}
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {/* REACTORS BOTTOM SHEET (get_post_reactors RPC) */}
      {reactorsPostId ? (
        <div
          className="fixed inset-0 z-[60] mx-auto flex w-full max-w-[430px] items-end bg-black/65 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Post Reactions"
          onClick={() => setReactorsPostId(null)}
        >
          <div
            className="flex max-h-[70dvh] w-full flex-col rounded-t-3xl border-t border-[#E9D3A1] bg-[#FFFDF9] text-[#1A1615] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#EFE6DC] px-4 py-3.5">
              <div>
                <h3 className="font-display text-[15px] font-bold text-[#1A1615]">Reactions</h3>
                <p className="text-[11px] text-[#7A6F6B] tabular-nums">
                  {reactorsList.length} member{reactorsList.length === 1 ? '' : 's'} reacted
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReactorsPostId(null)}
                aria-label="Close reactions"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F5F1EE] text-[#5E5552] hover:bg-[#EBE4DE] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Filter Tabs: All + 6 Emojis */}
            <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[#F2ECE6] px-4 py-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setReactorsFilter('all')}
                className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer tabular-nums ${
                  reactorsFilter === 'all'
                    ? 'border-[#B8142C] bg-[#B8142C] text-white'
                    : 'border-[#E5DDD5] bg-white text-[#5E5552]'
                }`}
              >
                All ({reactorsList.length})
              </button>
              {VIDEO_REACTIONS.map((item) => {
                const count = reactorFilterCounts[item.type] ?? 0;
                const active = reactorsFilter === item.type;
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => setReactorsFilter(item.type)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer tabular-nums ${
                      active
                        ? 'border-[#B8142C] bg-[#FDF2F3] text-[#B8142C]'
                        : 'border-[#E5DDD5] bg-white text-[#5E5552]'
                    }`}
                  >
                    <span aria-hidden="true">{item.emoji}</span>
                    <span>{count}</span>
                  </button>
                );
              })}
            </div>

            {/* Reactor Member List */}
            <div className="flex-1 min-h-[180px] overflow-y-auto overscroll-y-contain px-4 py-3 pb-[max(20px,env(safe-area-inset-bottom))]">
              {reactorsLoading ? (
                <div className="space-y-3 py-4">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="flex items-center gap-3">
                      <div className="h-10 w-10 animate-pulse rounded-full bg-[#F1ECE6]" />
                      <div className="h-4 w-32 animate-pulse rounded bg-[#F1ECE6]" />
                    </div>
                  ))}
                </div>
              ) : reactorsError ? (
                <StatusNotice tone="warning" message={reactorsError} />
              ) : filteredReactors.length === 0 ? (
                <p className="py-10 text-center text-[13px] text-[#827874]">
                  No reactions in this category yet.
                </p>
              ) : (
                <ul className="divide-y divide-[#F2ECE6]">
                  {filteredReactors.map((reactor) => {
                    const meta = REACTION_META_MAP[reactor.reaction_type];
                    return (
                      <li
                        key={`${reactor.user_id}-${reactor.reaction_type}`}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="relative shrink-0">
                            <AvatarDisplay
                              name={reactor.full_name}
                              avatarUrl={reactor.avatar_url}
                              avatarPreset={reactor.avatar_preset}
                              sizeClass="h-10 w-10"
                              textClass="text-[12px]"
                              ringClass="ring-1 ring-[#E9E4E1]"
                            />
                            <span
                              className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-white bg-[#FFFDF9] text-[12px] shadow-xs"
                              aria-hidden="true"
                            >
                              {meta.emoji}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <p className="font-display text-[13px] font-bold text-[#1A1615] truncate">
                              {reactor.full_name}
                            </p>
                            <p className="text-[11px] text-[#827874]">
                              {meta.label} · {formatRelativeTime(reactor.created_at)}
                            </p>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Full-Screen Photo Lightbox */}
      {lightboxUrl ? (
        <div
          className="fixed inset-0 z-[70] mx-auto flex w-full max-w-[430px] items-center justify-center bg-black/95 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Photo preview"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Close photo preview"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Full size preview"
            referrerPolicy="no-referrer"
            className="max-h-[85dvh] w-auto max-w-full rounded-2xl object-contain"
          />
        </div>
      ) : null}

      {/* Admin / Publisher Edit Reactions Boost Modal */}
      {boostTarget && canPublish ? (
        <div
          className="fixed inset-0 z-[65] mx-auto flex w-full max-w-[430px] items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Reactions Boost Counts"
          onClick={() => {
            if (!savingBoost) setBoostTarget(null);
          }}
        >
          <div
            className="w-full max-w-[390px] rounded-2xl border border-[#E9D3A1] bg-[#FFFDF9] p-4 text-[#1A1615] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#EFE6DC] pb-3">
              <div>
                <h3 className="font-display text-[16px] font-bold text-[#1A1615]">
                  Edit Reactions
                </h3>
                <p className="mt-0.5 text-[11px] text-[#7A6F6B]">
                  Boost counts add onto real member reactions. Reactor names list stays accurate.
                </p>
              </div>
              <button
                type="button"
                disabled={savingBoost}
                onClick={() => setBoostTarget(null)}
                aria-label="Close Edit Reactions"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F5F1EE] text-[#5E5552] hover:bg-[#EBE4DE] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveBoost(e)} className="mt-3.5 space-y-3">
              {boostError ? <StatusNotice tone="warning" message={boostError} /> : null}

              <div className="grid grid-cols-2 gap-2.5">
                {VIDEO_REACTIONS.map((item) => {
                  const realCount =
                    reactionsByPost.get(boostTarget.id)?.counts[item.type] ?? 0;
                  const boostVal = Math.max(
                    0,
                    Math.floor(Number(boostDraft[item.type] || 0) || 0),
                  );
                  return (
                    <label
                      key={item.type}
                      className="block rounded-xl border border-[#EAE0D5] bg-[#FFFBF5] p-2.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 text-[12px] font-bold text-[#1A1615]">
                          <span aria-hidden="true">{item.emoji}</span>
                          <span>{item.label}</span>
                        </span>
                        <span className="text-[10px] font-semibold text-[#827874] tabular-nums">
                          {realCount} real
                        </span>
                      </div>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        value={boostDraft[item.type]}
                        onChange={(e) =>
                          setBoostDraft((prev) => ({
                            ...prev,
                            [item.type]: e.target.value,
                          }))
                        }
                        className="mt-1.5 h-9 w-full rounded-lg border border-[#DDD6D2] bg-white px-2.5 text-[13px] font-bold text-[#1A1615] tabular-nums focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                      />
                      <p className="mt-1 text-[10px] text-[#7A5416] tabular-nums">
                        Shown: {(realCount + boostVal).toLocaleString()}
                      </p>
                    </label>
                  );
                })}
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={savingBoost}
                  onClick={() => setBoostTarget(null)}
                  className="min-h-[42px] flex-1 rounded-xl border border-[#DDD6D2] bg-white text-[13px] font-semibold text-[#1A1615] cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBoost}
                  className="min-h-[42px] flex-1 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] text-[13px] font-bold text-white shadow-sm hover:brightness-105 cursor-pointer disabled:opacity-60"
                >
                  {savingBoost ? 'Saving…' : 'Save Counts'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <MemberCardModal
        userId={selectedMemberCard?.userId ?? null}
        fallbackName={selectedMemberCard?.name}
        initialCard={selectedMemberCard?.initialCard ?? null}
        openNonce={selectedMemberCard?.openNonce}
        onClose={() => setSelectedMemberCard(null)}
      />

      <ConfirmActionDialog
        open={Boolean(deleteTarget)}
        title="Delete this post?"
        description="This removes the post permanently from the community Video feed."
        confirmLabel="Delete Post"
        cancelLabel="Cancel"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
