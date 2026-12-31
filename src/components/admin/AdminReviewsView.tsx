import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  MessageSquare,
  Play,
  RefreshCw,
  Star,
  X,
  XCircle,
} from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { StatusNotice } from '../StatusNotice';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import {
  adminModerateProductReview,
  fetchAdminProductReviews,
} from '../../services/adminService';
import { sanitizeExternalUrl } from '../../utils/urlSafety';
import {
  type ProductReview,
  type ProductReviewStatus,
  type ProductWithDetails,
  type UserProfile,
} from '../../types/domain';

interface AdminReviewsViewProps {
  adminId: string;
  profiles: UserProfile[];
  products: ProductWithDetails[];
  onChanged?: () => Promise<void>;
}

const REVIEW_TABS: ProductReviewStatus[] = ['Pending', 'Approved', 'Rejected'];

export function AdminReviewsView({
  adminId,
  profiles,
  products,
  onChanged,
}: AdminReviewsViewProps) {
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [activeTab, setActiveTab] = useState<ProductReviewStatus>('Pending');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewMedia, setPreviewMedia] = useState<{
    url: string;
    type: 'photo' | 'video';
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'neutral' | 'warning';
    message: string;
  } | null>(null);

  useBackNavigation(Boolean(previewMedia), () => setPreviewMedia(null));

  const loadReviews = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminProductReviews(profiles, products);
      if (res.status === 'success') {
        setReviews(res.data ?? []);
      } else if (res.message) {
        setFeedback({ tone: 'warning', message: res.message });
      }
    } finally {
      setLoading(false);
    }
  }, [products, profiles]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const handleModerate = async (review: ProductReview, decision: 'Approved' | 'Rejected') => {
    setBusyId(review.id);
    setFeedback(null);
    try {
      const res = await adminModerateProductReview({
        adminId,
        reviewId: review.id,
        decision,
      });
      if (res.status !== 'success') {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not update buyer review.',
        });
        return;
      }
      setFeedback({
        tone: 'neutral',
        message:
          decision === 'Approved'
            ? `Review by ${review.reviewer_name ?? 'buyer'} approved and now visible on Product Detail.`
            : `Review by ${review.reviewer_name ?? 'buyer'} rejected.`,
      });
      setReviews((prev) =>
        prev.map((r) =>
          r.id === review.id
            ? { ...r, status: decision, reviewed_at: new Date().toISOString() }
            : r,
        ),
      );
      if (onChanged) {
        void onChanged();
      }
    } finally {
      setBusyId(null);
    }
  };

  const counts: Record<ProductReviewStatus, number> = {
    Pending: reviews.filter((r) => r.status === 'Pending').length,
    Approved: reviews.filter((r) => r.status === 'Approved').length,
    Rejected: reviews.filter((r) => r.status === 'Rejected').length,
  };
  const filtered = reviews.filter((r) => r.status === activeTab);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#E9D3A1] bg-white px-4 py-3 card-featured-gold">
        <div>
          <p className="font-display text-[14px] font-bold text-[#1A1615]">Buyer Reviews</p>
          <p className="text-[11px] text-[#7A6F6B] tabular-nums">
            {counts.Pending} pending · {counts.Approved} approved · {counts.Rejected} rejected
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadReviews()}
          disabled={loading}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5DDD5] bg-[#FAF9F8] px-3 text-[12px] font-semibold text-[#5E5552] hover:bg-[#F2ECE6] cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Filter buyer reviews by status"
        className="grid grid-cols-3 gap-1 rounded-xl border border-[#E9DFD5] bg-[#FAF4EB] p-1"
      >
        {REVIEW_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            onClick={() => setActiveTab(tab)}
            className={`min-h-[38px] rounded-lg px-2 text-[12px] font-semibold transition-colors cursor-pointer tabular-nums ${
              activeTab === tab
                ? 'bg-[#B8142C] text-white'
                : 'text-[#5E5552] hover:bg-white hover:text-[#1A1615]'
            }`}
          >
            {tab} ({counts[tab]})
          </button>
        ))}
      </div>

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      {loading ? (
        <div className="h-32 animate-pulse rounded-2xl bg-[#EFEBE8]" />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E9D3A1] bg-white card-elevated">
          <EmptyState
            icon={<MessageSquare className="h-5 w-5" aria-hidden="true" />}
            title={`No ${activeTab.toLowerCase()} reviews`}
            description="When members confirm Order Received and leave a rating, their reviews appear here for moderation."
            compact
          />
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((review) => {
            const busy = busyId === review.id;
            const safeMedia = sanitizeExternalUrl(review.media_url);
            const mediaType = review.media_type === 'video' ? 'video' : 'photo';

            return (
              <article
                key={review.id}
                className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-3 card-featured-gold"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-display text-[14px] font-bold text-[#1A1615] truncate">
                      {review.reviewer_name || 'Verified Buyer'}
                    </p>
                    <p className="text-[11px] font-medium text-[#7A6F6B] truncate">
                      {review.product_name || 'Reward Item'}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      review.status === 'Approved'
                        ? 'bg-[#EAF7F1] text-[#0F7B55]'
                        : review.status === 'Rejected'
                          ? 'bg-[#FDF2F3] text-[#B8142C]'
                          : 'border border-[#F0D395] bg-[#FEF6E2] text-[#8E5D08]'
                    }`}
                  >
                    {review.status}
                  </span>
                </div>

                <div className="flex items-center gap-1" aria-label={`${review.rating} out of 5 stars`}>
                  {Array.from({ length: 5 }, (_, idx) => (
                    <Star
                      key={idx}
                      className={`h-4 w-4 ${
                        idx < review.rating
                          ? 'fill-[#D4AF37] text-[#D4AF37]'
                          : 'text-[#DDD6D2]'
                      }`}
                    />
                  ))}
                  <span className="ml-1.5 text-[11px] text-[#827874] tabular-nums">
                    {new Date(review.created_at).toLocaleDateString('en-PH', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </span>
                </div>

                {review.comment ? (
                  <p className="whitespace-pre-line text-[13px] leading-relaxed text-[#3E3734]">
                    {review.comment}
                  </p>
                ) : null}

                {safeMedia ? (
                  <button
                    type="button"
                    onClick={() => setPreviewMedia({ url: safeMedia, type: mediaType })}
                    className="group relative inline-flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-[#E5DDD5] bg-[#F5F1EE] cursor-pointer"
                  >
                    {mediaType === 'video' ? (
                      <div className="flex flex-col items-center justify-center gap-1 text-[#7A0918]">
                        <Play className="h-6 w-6 fill-current" aria-hidden="true" />
                        <span className="text-[10px] font-bold">Video</span>
                      </div>
                    ) : (
                      <img
                        src={safeMedia}
                        alt="Buyer review attachment"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    )}
                  </button>
                ) : null}

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy || review.status === 'Approved'}
                    onClick={() => void handleModerate(review, 'Approved')}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[#0F7B55] px-3 text-[12px] font-bold text-white hover:bg-[#0B6344] disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || review.status === 'Rejected'}
                    onClick={() => void handleModerate(review, 'Rejected')}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#E5B8BE] bg-[#FDF2F3] px-3 text-[12px] font-bold text-[#B8142C] hover:bg-[#FCE6E8] disabled:opacity-50 cursor-pointer"
                  >
                    <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Reject</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {previewMedia ? (
        <div
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col items-center justify-center bg-black/90 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Review media preview"
        >
          <button
            type="button"
            onClick={() => setPreviewMedia(null)}
            aria-label="Close preview"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          {previewMedia.type === 'video' ? (
            <video
              src={previewMedia.url}
              controls
              autoPlay
              playsInline
              className="max-h-[80dvh] w-full rounded-2xl bg-black"
            />
          ) : (
            <img
              src={previewMedia.url}
              alt="Buyer review photo"
              referrerPolicy="no-referrer"
              className="max-h-[80dvh] w-auto max-w-full rounded-2xl object-contain"
            />
          )}
        </div>
      ) : null}
    </div>
  );
}
