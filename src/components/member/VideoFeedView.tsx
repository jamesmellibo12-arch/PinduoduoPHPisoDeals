import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  PlaySquare,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AvatarDisplay } from '../AvatarDisplay';
import { EmptyState } from '../EmptyState';
import { LeadershipBadge } from '../LeadershipBadge';
import { StatusNotice } from '../StatusNotice';
import { ConfirmActionDialog } from '../admin/ConfirmActionDialog';
import { VideoRewardSettingsCard } from '../video/VideoRewardSettingsCard';
import {
  getPublisherDisplayName,
  getPublisherLeadershipInfo,
  isFeedPublisherProfile,
} from '../../config/feedPublisher';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import {
  checkServerIsFeedPublisher,
  claimVideoWatchReward,
  createVideoFeedPost,
  DEFAULT_VIDEO_FEED_SETTINGS,
  deleteVideoFeedPost,
  fetchMyVideoWatchClaims,
  fetchVideoFeedPosts,
  fetchVideoFeedSettings,
  uploadFeedPhoto,
  uploadFeedVideo,
} from '../../services/videoFeedService';
import {
  MAX_FEED_PHOTOS,
  type UserProfile,
  type VideoFeedPost,
  type VideoFeedPostType,
  type VideoFeedSettings,
} from '../../types/domain';
import { sanitizeExternalUrl } from '../../utils/urlSafety';

const SHUFFLE_INTERVAL_MS = 120_000;
const FEED_ORDER_STORAGE_KEY = 'pdd_video_feed_order_v1';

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
 * Always keeps the single newest post (`created_at` descending) pinned at index 0,
 * and orders the remaining older posts using the persisted Fisher-Yates shuffle.
 */
function arrangePostsWithPinnedNewest(
  posts: VideoFeedPost[],
  forceReshuffle: boolean,
): { ordered: VideoFeedPost[]; shuffledAt: number } {
  const sortedNewestFirst = [...posts].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  if (sortedNewestFirst.length <= 1) {
    const now = Date.now();
    return { ordered: sortedNewestFirst, shuffledAt: now };
  }

  const newest = sortedNewestFirst[0];
  const older = sortedNewestFirst.slice(1);
  const olderById = new Map(older.map((p) => [p.id, p]));
  const saved = readSavedFeedOrder();
  const now = Date.now();

  if (
    !forceReshuffle &&
    saved &&
    now - saved.shuffledAt < SHUFFLE_INTERVAL_MS
  ) {
    const restored: VideoFeedPost[] = [];
    const seen = new Set<string>();
    for (const id of saved.ids) {
      const match = olderById.get(id);
      if (match && !seen.has(id)) {
        restored.push(match);
        seen.add(id);
      }
    }
    for (const p of older) {
      if (!seen.has(p.id)) {
        restored.unshift(p);
      }
    }
    return { ordered: [newest, ...restored], shuffledAt: saved.shuffledAt };
  }

  const shuffled = fisherYatesShuffle(older);
  writeSavedFeedOrder({ ids: shuffled.map((p) => p.id), shuffledAt: now });
  return { ordered: [newest, ...shuffled], shuffledAt: now };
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
      year: 'numeric',
    });
  } catch {
    return iso;
  }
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
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A8DDC6] bg-[#EAF7F1] px-2.5 py-1 text-[11px] font-bold text-[#0F7B55] tabular-nums">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Claimed +{rewardPoints} pts</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E9D3A1] bg-[#FFF8E8] px-2.5 py-1 text-[11px] font-bold text-[#7A4D05] tabular-nums shadow-xs">
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        className="-rotate-90 shrink-0"
        aria-hidden="true"
      >
        <circle
          cx="10"
          cy="10"
          r={radius}
          fill="none"
          stroke="#E9D3A1"
          strokeWidth="2.5"
        />
        <circle
          cx="10"
          cy="10"
          r={radius}
          fill="none"
          stroke="#B8142C"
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

interface FeedPostCardProps {
  post: VideoFeedPost;
  isNewestPinned: boolean;
  canDelete: boolean;
  rewardPoints: number;
  requiredSeconds: number;
  isClaimed: boolean;
  onRequestDelete: (post: VideoFeedPost) => void;
  onPlayingChange: (postId: string, isPlaying: boolean) => void;
  onRewardComplete: (postId: string) => Promise<void>;
  onOpenPhoto: (url: string) => void;
}

function FeedPostCard({
  post,
  isNewestPinned,
  canDelete,
  rewardPoints,
  requiredSeconds,
  isClaimed,
  onRequestDelete,
  onPlayingChange,
  onRewardComplete,
  onOpenPhoto,
}: FeedPostCardProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastTimeRef = useRef<number | null>(null);
  const isVisibleRef = useRef(true);
  const watchedRef = useRef(0);
  const claimingRef = useRef(false);

  const [watchedSeconds, setWatchedSeconds] = useState(0);
  const [claiming, setClaiming] = useState(false);

  const authorLeadership = getPublisherLeadershipInfo(post.author_phone, post.author_name);
  const authorDisplayName = getPublisherDisplayName(post.author_phone, post.author_name);
  const safeVideoUrl = post.post_type === 'video' ? sanitizeExternalUrl(post.video_url) : null;

  // Pause video and stop watch timer when scrolled out of view or page becomes hidden
  useEffect(() => {
    if (post.post_type !== 'video') return;
    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.4);
        isVisibleRef.current = visible;
        if (!visible) {
          lastTimeRef.current = null;
          if (videoRef.current && !videoRef.current.paused) {
            videoRef.current.pause();
          }
          onPlayingChange(post.id, false);
        }
      },
      { threshold: [0, 0.4, 0.7] },
    );

    observer.observe(node);

    const handleVisibility = () => {
      if (document.hidden) {
        lastTimeRef.current = null;
        if (videoRef.current && !videoRef.current.paused) {
          videoRef.current.pause();
        }
        onPlayingChange(post.id, false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
      onPlayingChange(post.id, false);
    };
  }, [onPlayingChange, post.id, post.post_type]);

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el || el.paused || el.ended || !isVisibleRef.current || document.hidden) {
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

    // Ignore seeks/jumps (> 1.5s) or backwards scrubs so watch tracking stays honest
    if (delta <= 0 || delta > 1.5) {
      return;
    }

    if (isClaimed || claimingRef.current || rewardPoints <= 0) {
      return;
    }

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

  return (
    <article
      ref={cardRef}
      className="overflow-hidden rounded-2xl border border-[#E9D3A1] bg-white card-featured-gold"
    >
      {/* Author Header */}
      <div className="flex items-start justify-between gap-2.5 px-4 pt-3.5 pb-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <AvatarDisplay
            name={authorDisplayName}
            avatarUrl={post.author_avatar_url}
            avatarPreset={post.author_avatar_preset}
            avatarVersion={post.author_updated_at}
            sizeClass="h-10 w-10"
            textClass="text-[12px]"
            ringClass="ring-2 ring-[#D4AF37]"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="font-display text-[14px] font-bold text-[#1A1615] truncate">
                {authorDisplayName}
              </p>
              {isNewestPinned ? (
                <span className="rounded-full bg-[#FDF2F3] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#B8142C]">
                  Latest
                </span>
              ) : null}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              {authorLeadership ? <LeadershipBadge info={authorLeadership} size="xs" /> : null}
              <span className="text-[11px] text-[#827874]">
                {formatRelativeTime(post.created_at)}
              </span>
            </div>
          </div>
        </div>

        {canDelete ? (
          <button
            type="button"
            onClick={() => onRequestDelete(post)}
            aria-label="Delete post"
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[#F2CFD4] bg-[#FDF2F3] px-2 text-[11px] font-bold text-[#B8142C] hover:bg-[#FCE4E7] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete</span>
          </button>
        ) : null}
      </div>

      {/* Caption */}
      {post.caption.trim() ? (
        <p className="whitespace-pre-line px-4 pb-3 text-[13px] leading-relaxed text-[#2C2523]">
          {post.caption.trim()}
        </p>
      ) : null}

      {/* Video Player */}
      {post.post_type === 'video' && safeVideoUrl ? (
        <div className="space-y-2.5 pb-3">
          <div className="relative bg-black">
            <video
              ref={videoRef}
              src={safeVideoUrl}
              controls
              playsInline
              preload="metadata"
              onPlay={() => {
                lastTimeRef.current = videoRef.current?.currentTime ?? null;
                onPlayingChange(post.id, true);
              }}
              onPause={() => {
                lastTimeRef.current = null;
                onPlayingChange(post.id, false);
              }}
              onEnded={() => {
                lastTimeRef.current = null;
                onPlayingChange(post.id, false);
              }}
              onTimeUpdate={handleTimeUpdate}
              className="max-h-[480px] w-full bg-black object-contain"
            />
          </div>

          {rewardPoints > 0 || isClaimed ? (
            <div className="flex items-center justify-between gap-2 px-4">
              <WatchProgressPill
                watchedSeconds={watchedSeconds}
                requiredSeconds={requiredSeconds}
                rewardPoints={rewardPoints}
                claimed={isClaimed}
                claiming={claiming}
              />
              {!isClaimed ? (
                <span className="text-[10px] font-medium text-[#827874]">
                  Keep playing to earn
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Photos Grid (1–5 Photos) */}
      {post.post_type === 'photos' && post.photo_urls.length > 0 ? (
        <div className="px-4 pb-4">
          {post.photo_urls.length === 1 ? (
            <button
              type="button"
              onClick={() => onOpenPhoto(post.photo_urls[0])}
              className="block w-full overflow-hidden rounded-xl border border-[#ECE4DC] bg-[#F5F1EE] cursor-pointer"
            >
              <img
                src={post.photo_urls[0]}
                alt={post.caption || 'Feed photo'}
                referrerPolicy="no-referrer"
                className="max-h-[380px] w-full object-cover"
              />
            </button>
          ) : post.photo_urls.length === 2 ? (
            <div className="grid grid-cols-2 gap-1.5">
              {post.photo_urls.map((url, idx) => (
                <button
                  key={`${post.id}-p-${idx}`}
                  type="button"
                  onClick={() => onOpenPhoto(url)}
                  className="aspect-square overflow-hidden rounded-xl border border-[#ECE4DC] bg-[#F5F1EE] cursor-pointer"
                >
                  <img
                    src={url}
                    alt={`Photo ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          ) : post.photo_urls.length === 3 ? (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => onOpenPhoto(post.photo_urls[0])}
                className="block aspect-[16/10] w-full overflow-hidden rounded-xl border border-[#ECE4DC] bg-[#F5F1EE] cursor-pointer"
              >
                <img
                  src={post.photo_urls[0]}
                  alt="Photo 1"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                {post.photo_urls.slice(1).map((url, idx) => (
                  <button
                    key={`${post.id}-p-${idx + 1}`}
                    type="button"
                    onClick={() => onOpenPhoto(url)}
                    className="aspect-square overflow-hidden rounded-xl border border-[#ECE4DC] bg-[#F5F1EE] cursor-pointer"
                  >
                    <img
                      src={url}
                      alt={`Photo ${idx + 2}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          ) : post.photo_urls.length === 4 ? (
            <div className="grid grid-cols-2 gap-1.5">
              {post.photo_urls.map((url, idx) => (
                <button
                  key={`${post.id}-p-${idx}`}
                  type="button"
                  onClick={() => onOpenPhoto(url)}
                  className="aspect-square overflow-hidden rounded-xl border border-[#ECE4DC] bg-[#F5F1EE] cursor-pointer"
                >
                  <img
                    src={url}
                    alt={`Photo ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => onOpenPhoto(post.photo_urls[0])}
                className="block aspect-[16/10] w-full overflow-hidden rounded-xl border border-[#ECE4DC] bg-[#F5F1EE] cursor-pointer"
              >
                <img
                  src={post.photo_urls[0]}
                  alt="Photo 1"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                {post.photo_urls.slice(1, 5).map((url, idx) => (
                  <button
                    key={`${post.id}-p-${idx + 1}`}
                    type="button"
                    onClick={() => onOpenPhoto(url)}
                    className="aspect-square overflow-hidden rounded-xl border border-[#ECE4DC] bg-[#F5F1EE] cursor-pointer"
                  >
                    <img
                      src={url}
                      alt={`Photo ${idx + 2}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </article>
  );
}

interface VideoFeedViewProps {
  profile: UserProfile;
  onOverlayChange?: (open: boolean) => void;
  onRewardClaimed: (payload: {
    postId: string;
    pointsAwarded: number;
    newBalance: number;
  }) => Promise<void> | void;
}

export function VideoFeedView({
  profile,
  onOverlayChange,
  onRewardClaimed,
}: VideoFeedViewProps) {
  const [posts, setPosts] = useState<VideoFeedPost[]>([]);
  const [settings, setSettings] = useState<VideoFeedSettings>(DEFAULT_VIDEO_FEED_SETTINGS);
  const [claimedIds, setClaimedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [serverPublisherFlag, setServerPublisherFlag] = useState<boolean | null>(null);
  const [activePlayingId, setActivePlayingId] = useState<string | null>(null);
  const [shuffledAt, setShuffledAt] = useState<number>(() => Date.now());
  const pendingShuffleRef = useRef(false);

  // Composer state (publishers only)
  const [composerType, setComposerType] = useState<VideoFeedPostType>('video');
  const [caption, setCaption] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [uploadSummary, setUploadSummary] = useState<string | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [showRewardEditor, setShowRewardEditor] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<VideoFeedPost | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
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
    onOverlayChange?.(Boolean(lightboxUrl) || Boolean(deleteTarget));
    return () => {
      onOverlayChange?.(false);
    };
  }, [deleteTarget, lightboxUrl, onOverlayChange]);

  useBackNavigation(Boolean(lightboxUrl), () => setLightboxUrl(null));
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
        const arranged = arrangePostsWithPinnedNewest(postsRes.data ?? [], false);
        setPosts(arranged.ordered);
        setShuffledAt(arranged.shuffledAt);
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

  // 2-minute Fisher-Yates shuffle for older posts (newest pinned at index 0), paused during playback
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (Date.now() - shuffledAt < SHUFFLE_INTERVAL_MS) return;
      if (activePlayingId !== null) {
        pendingShuffleRef.current = true;
        return;
      }
      setPosts((prev) => {
        if (prev.length <= 2) return prev;
        const arranged = arrangePostsWithPinnedNewest(prev, true);
        setShuffledAt(arranged.shuffledAt);
        return arranged.ordered;
      });
    }, 5000);

    return () => window.clearInterval(timer);
  }, [activePlayingId, shuffledAt]);

  const handlePlayingChange = useCallback((postId: string, isPlaying: boolean) => {
    setActivePlayingId((prev) => {
      const next = isPlaying ? postId : prev === postId ? null : prev;
      if (next === null && pendingShuffleRef.current) {
        pendingShuffleRef.current = false;
        setPosts((currentPosts) => {
          if (currentPosts.length <= 2) return currentPosts;
          const arranged = arrangePostsWithPinnedNewest(currentPosts, true);
          setShuffledAt(arranged.shuffledAt);
          return arranged.ordered;
        });
      }
      return next;
    });
  }, []);

  const handleVideoFileChange = async (file: File | undefined) => {
    if (!file) return;
    setUploadingMedia(true);
    setFeedback(null);
    setUploadSummary(null);
    try {
      const res = await uploadFeedVideo(profile.id, file);
      if (res.status !== 'success' || !res.data) {
        setFeedback({ tone: 'warning', message: res.message ?? 'Could not upload video.' });
        return;
      }
      setVideoUrl(res.data.url);
      setUploadSummary(res.data.summary);
    } finally {
      setUploadingMedia(false);
    }
  };

  const handlePhotoFilesChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = MAX_FEED_PHOTOS - photoUrls.length;
    if (remainingSlots <= 0) {
      setFeedback({ tone: 'warning', message: `Maximum of ${MAX_FEED_PHOTOS} photos per post.` });
      return;
    }

    const picked = Array.from(files).slice(0, remainingSlots);
    setUploadingMedia(true);
    setFeedback(null);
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
          setFeedback({ tone: 'warning', message: res.message });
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
    setFeedback(null);

    if (composerType === 'video') {
      const safe = sanitizeExternalUrl(videoUrl, { httpsOnly: true });
      if (!safe) {
        setFeedback({
          tone: 'warning',
          message: 'Upload a short video or paste a valid https:// video URL.',
        });
        return;
      }
    } else if (photoUrls.length === 0) {
      setFeedback({
        tone: 'warning',
        message: 'Upload 1 to 5 photos before publishing.',
      });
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
        setFeedback({ tone: 'warning', message: res.message ?? 'Could not publish post.' });
        return;
      }

      setCaption('');
      setVideoUrl('');
      setPhotoUrls([]);
      setUploadSummary(null);
      setFeedback({ tone: 'neutral', message: 'Post published and pinned at the top of the feed!' });
      await loadFeed();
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

  return (
    <div className="space-y-4">
      {/* Top Feed Status Bar */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#E9D3A1] bg-white px-4 py-3 card-featured-gold">
        <div className="min-w-0">
          <p className="font-display text-[14px] font-bold text-[#1A1615]">
            Community Video Feed
          </p>
          <p className="text-[11px] text-[#7A6F6B] tabular-nums">
            {settings.watch_reward_points > 0
              ? `Watch 1 min to earn +${settings.watch_reward_points} Points per video`
              : 'Latest updates from PINDUODUO PH founders'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadFeed()}
          disabled={loading}
          aria-label="Refresh video feed"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E5DDD5] bg-[#FAF9F8] text-[#5E5552] hover:bg-[#F2ECE6] cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      {/* Publisher-Only Create Post Composer (09916127800 & 09618768471 only) */}
      {canPublish ? (
        <section className="space-y-3">
          <form
            onSubmit={(e) => void handlePublish(e)}
            className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-3 card-featured-gold"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <AvatarDisplay
                  name={publisherName}
                  avatarUrl={profile.avatar_url}
                  avatarPreset={profile.avatar_preset}
                  avatarVersion={profile.updated_at}
                  sizeClass="h-9 w-9"
                  textClass="text-[11px]"
                  ringClass="ring-2 ring-[#D4AF37]"
                />
                <div className="min-w-0">
                  <p className="font-display text-[13px] font-bold text-[#1A1615] truncate">
                    Create Post · {publisherName}
                  </p>
                  {publisherLeadership ? (
                    <div className="mt-0.5">
                      <LeadershipBadge info={publisherLeadership} size="xs" />
                    </div>
                  ) : null}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowRewardEditor((v) => !v)}
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[#E9D3A1] bg-[#FAF5EA] px-2.5 text-[11px] font-bold text-[#7A5416] hover:bg-[#F3E7CC] cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reward</span>
              </button>
            </div>

            <textarea
              rows={2}
              maxLength={1500}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Share a video update, announcement, or blessing with our community…"
              className="w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3.5 py-2.5 text-[13px] text-[#1A1615] leading-relaxed focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
            />

            {/* Video vs Photos Mode Switch */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#E9DFD5] bg-[#FAF4EB] p-1">
              <button
                type="button"
                onClick={() => {
                  setComposerType('video');
                  setUploadSummary(null);
                }}
                className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg text-[12px] font-bold transition-colors cursor-pointer ${
                  composerType === 'video'
                    ? 'bg-[#B8142C] text-white'
                    : 'text-[#5E5552] hover:bg-white'
                }`}
              >
                <Film className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Video (1 max)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setComposerType('photos');
                  setUploadSummary(null);
                }}
                className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg text-[12px] font-bold transition-colors cursor-pointer ${
                  composerType === 'photos'
                    ? 'bg-[#B8142C] text-white'
                    : 'text-[#5E5552] hover:bg-white'
                }`}
              >
                <ImageIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Photos (1–5)</span>
              </button>
            </div>

            {composerType === 'video' ? (
              <div className="space-y-2.5">
                <label className="press-tactile flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#D4AF37] bg-[#FFFBF2] px-3 text-[12px] font-bold text-[#7A5416] hover:bg-[#FAF1D9]">
                  <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{uploadingMedia ? 'Uploading video…' : 'Upload Short Video (max 15 MB)'}</span>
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

                <input
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="Or paste direct https:// video URL (.mp4 / .webm)"
                  className="h-10 w-full rounded-xl border border-[#DDD6D2] bg-[#FFFDF9] px-3 text-[12px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                />

                {sanitizeExternalUrl(videoUrl, { httpsOnly: true }) ? (
                  <video
                    src={sanitizeExternalUrl(videoUrl, { httpsOnly: true }) ?? undefined}
                    controls
                    playsInline
                    className="max-h-48 w-full rounded-xl bg-black"
                  />
                ) : null}
              </div>
            ) : (
              <div className="space-y-2.5">
                <label className="press-tactile flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#D4AF37] bg-[#FFFBF2] px-3 text-[12px] font-bold text-[#7A5416] hover:bg-[#FAF1D9]">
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
            )}

            {uploadSummary ? (
              <p className="text-[11px] font-semibold text-[#0F7B55]">{uploadSummary}</p>
            ) : null}

            <button
              type="submit"
              disabled={publishing || uploadingMedia}
              className="btn-shimmer-gold press-tactile flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-4 text-[13px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer"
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
        </section>
      ) : null}

      {/* Feed List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-64 animate-pulse rounded-2xl border border-[#E9D3A1]/60 bg-white/80"
            />
          ))}
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-2xl border border-[#E9D3A1] bg-white card-featured-gold">
          <EmptyState
            icon={<PlaySquare className="h-5 w-5" aria-hidden="true" />}
            title="No videos or updates yet"
            description="Official community videos and photo updates from our founders will appear right here."
            compact
          />
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post, idx) => (
            <FeedPostCard
              key={post.id}
              post={post}
              isNewestPinned={idx === 0}
              canDelete={canPublish}
              rewardPoints={settings.watch_reward_points}
              requiredSeconds={settings.watch_seconds_required || 60}
              isClaimed={claimedIds.has(post.id)}
              onRequestDelete={setDeleteTarget}
              onPlayingChange={handlePlayingChange}
              onRewardComplete={handleRewardComplete}
              onOpenPhoto={setLightboxUrl}
            />
          ))}
        </div>
      )}

      {/* Full-Screen Photo Lightbox */}
      {lightboxUrl ? (
        <div
          className="fixed inset-0 z-[60] mx-auto flex w-full max-w-[430px] items-center justify-center bg-black/92 p-4"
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
