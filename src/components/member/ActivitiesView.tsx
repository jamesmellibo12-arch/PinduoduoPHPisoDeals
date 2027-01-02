import { useState } from 'react';
import { ArrowLeft, Camera, CheckCircle2, Upload, Video } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { StatusNotice } from '../StatusNotice';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { formatBytes, MAX_VIDEO_BYTES } from '../../lib/imageCompression';
import { submitActivityEntry, uploadActivityMedia } from '../../services/memberService';
import { type Activity, type ActivitySubmission } from '../../types/domain';
import { sanitizeExternalUrl } from '../../utils/urlSafety';

interface ActivitiesViewProps {
  userId: string;
  activities: Activity[];
  submissions: ActivitySubmission[];
  loading: boolean;
  onSubmitted: () => Promise<void>;
}

export function ActivitiesView({
  userId,
  activities,
  submissions,
  loading,
  onSubmitted,
}: ActivitiesViewProps) {
  const [selectedActivity, setSelectedActivity] = useState<Activity | null>(null);
  const [submissionText, setSubmissionText] = useState('');
  const [uploadedUrl, setUploadedUrl] = useState('');
  const [uploadedSummary, setUploadedSummary] = useState<string | null>(null);
  const [uploadedIsVideo, setUploadedIsVideo] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useBackNavigation(Boolean(selectedActivity) && !submitting && !uploading, () => {
    setSelectedActivity(null);
  });

  // Filter strictly to Photo & Video activities
  const mediaActivities = activities.filter(
    (a) => a.activity_type === 'photo' || a.activity_type === 'video',
  );

  const submissionByActivityId = new Map<string, ActivitySubmission>();
  for (const sub of submissions) {
    submissionByActivityId.set(sub.activity_id, sub);
  }

  const openActivity = (activity: Activity) => {
    setSelectedActivity(activity);
    setSubmissionText('');
    setUploadedUrl('');
    setUploadedSummary(null);
    setUploadedIsVideo(false);
    setModalError(null);
  };

  const handleFileChange = async (file: File) => {
    setModalError(null);
    setUploadedSummary(null);

    if (file.type.startsWith('video/') && file.size > MAX_VIDEO_BYTES) {
      setModalError(
        `Selected video is ${formatBytes(file.size)}. Maximum allowed video size is 15 MB.`,
      );
      return;
    }

    setUploading(true);
    try {
      const res = await uploadActivityMedia(userId, file);
      if (res.status !== 'success' || !res.data) {
        setModalError(res.message ?? 'Could not upload file from gallery.');
        return;
      }
      setUploadedUrl(res.data.url);
      setUploadedSummary(res.data.summary);
      setUploadedIsVideo(res.data.isVideo);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    if (!selectedActivity) return;
    setModalError(null);

    if (!uploadedUrl.trim()) {
      setModalError('Select and upload a photo or video from your device gallery first.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitActivityEntry({
        activityId: selectedActivity.id,
        userId,
        submissionText,
        mediaUrl: uploadedUrl,
        quizAnswers: null,
      });

      if (result.status !== 'success') {
        setModalError(result.message ?? 'Could not submit your entry.');
        return;
      }

      setNotice(
        `Submitted for "${selectedActivity.title}". Status: Under Review (pending Seller review).`,
      );
      setSelectedActivity(null);
      await onSubmitted();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {notice ? <StatusNotice title="Entry submitted" message={notice} /> : null}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div key={n} className="h-28 animate-pulse rounded-2xl border border-[#E9D3A1]/60 bg-white/80 card-elevated" />
          ))}
        </div>
      ) : mediaActivities.length === 0 ? (
        <div className="animate-fade-up rounded-2xl border border-[#E9D3A1] bg-white card-featured-gold">
          <EmptyState
            icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
            title="No active photo or video tasks"
            description="New gallery proof tasks published by the Seller will appear here."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {mediaActivities.map((activity) => {
            const isVideoTask = activity.activity_type === 'video';
            const Icon = isVideoTask ? Video : Camera;
            const existing = submissionByActivityId.get(activity.id);

            const statusMeta = !existing
              ? {
                  label: 'Available',
                  className: 'border-[#E9D3A1] bg-[#FFF8EB] text-[#7A4D05]',
                }
              : existing.status === 'Approved'
                ? {
                    label: 'Completed',
                    className: 'border-[#A9DFC9] bg-[#EAF7F1] text-[#0F7B55]',
                  }
                : existing.status === 'Rejected'
                  ? {
                      label: 'Rejected',
                      className: 'border-[#F2CFD4] bg-[#FDF2F3] text-[#B8142C]',
                    }
                  : {
                      label: 'Under Review',
                      className: 'border-[#F3D89A] bg-[#FEF5E1] text-[#8E5D08]',
                    };

            return (
              <article
                key={activity.id}
                className="flex flex-col rounded-2xl border border-[#E9D3A1]/90 bg-white p-4 shadow-[0_6px_20px_-14px_rgba(90,20,28,0.22)]"
              >
                {/* Header row: Crimson/Gold Icon + Task Type/Status + Gold Reward Badge */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#E9D3A1] text-[#FFE59B] shadow-xs"
                      style={{
                        background:
                          'linear-gradient(145deg, #7A0918 0%, #B8142C 70%, #8C0C1F 100%)',
                      }}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8C6D32]">
                        {isVideoTask ? 'Video Task' : 'Photo Task'}
                      </p>
                      <span
                        className={`mt-1 inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold leading-none ${statusMeta.className}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>
                  </div>

                  <span className="inline-flex shrink-0 items-center rounded-xl border border-[#E6C782] bg-gradient-to-br from-[#FFF7DF] to-[#FAE8B8] px-3 py-1.5 font-display text-[13px] font-extrabold text-[#7A4D05] tabular-nums shadow-xs">
                    +{activity.reward_points.toLocaleString()} pts
                  </span>
                </div>

                {/* Title & Description */}
                <div className="mt-3.5 min-w-0">
                  <h3 className="font-display text-[16px] font-bold leading-snug text-[#1A1615] break-words line-clamp-2">
                    {activity.title}
                  </h3>
                  {activity.description ? (
                    <p className="mt-1.5 text-[13px] leading-relaxed text-[#5E5552] break-words line-clamp-3">
                      {activity.description}
                    </p>
                  ) : null}

                  {(() => {
                    const sampleUrl = sanitizeExternalUrl(activity.sample_media_url);
                    if (!sampleUrl) return null;
                    return (
                      <div className="mt-3 overflow-hidden rounded-xl border border-[#E9D3A1]/70 bg-[#F6EFE4]">
                        <p className="border-b border-[#EFE6DC] bg-[#FFF8EB] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#8A6520]">
                          Sample Example
                        </p>
                        {activity.sample_media_type === 'video' ? (
                          <video
                            src={sampleUrl}
                            controls
                            playsInline
                            preload="metadata"
                            className="w-full max-h-[340px] rounded-xl bg-[#F6EFE4] object-contain"
                          />
                        ) : (
                          <img
                            src={sampleUrl}
                            alt={`Sample example for ${activity.title}`}
                            referrerPolicy="no-referrer"
                            className="w-full max-h-[340px] rounded-xl bg-[#F6EFE4] object-contain"
                          />
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Subtle Divider + Helper / Status + Full-Width CTA */}
                <div className="mt-4 border-t border-[#F0E6DA] pt-3.5">
                  {existing ? (
                    <div className="space-y-1.5 text-[12px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[#5E5552]">
                          {existing.reward_paid
                            ? 'Reward credited to Points wallet'
                            : existing.status === 'Rejected'
                              ? 'Submission was not approved'
                              : 'Pending Seller review'}
                        </span>
                        {existing.reward_paid ? (
                          <span className="font-display font-bold text-[#0F7B55] tabular-nums">
                            +{existing.reward_points_awarded.toLocaleString()} pts paid
                          </span>
                        ) : null}
                      </div>
                      {existing.review_note ? (
                        <p className="rounded-lg bg-[#FAF7F3] px-3 py-2 text-[12px] leading-relaxed text-[#5E5552] break-words">
                          {existing.review_note}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-medium text-[#7A6F6B]">
                        Accepted: clear gallery photo or short video • 1× reward
                      </p>
                      <button
                        type="button"
                        onClick={() => openActivity(activity)}
                        className="press-tactile flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-4 text-[13px] font-bold text-white shadow-[0_8px_18px_-10px_rgba(153,15,35,0.65)] transition-all hover:brightness-105 cursor-pointer"
                      >
                        <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Upload Proof</span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selectedActivity ? (
        <div
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[430px] flex-col bg-[#FFFDF9] shadow-2xl"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="sticky top-0 z-10 flex shrink-0 items-center gap-2.5 border-b border-[#D4AF37]/40 px-3.5 py-3 text-white"
            style={{
              background: 'linear-gradient(155deg, #7A0918 0%, #B8142C 65%, #6E0816 100%)',
            }}
          >
            <button
              type="button"
              onClick={() => setSelectedActivity(null)}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold text-[#FFE59B]">
                +{selectedActivity.reward_points.toLocaleString()} pts reward
              </p>
              <h3 className="font-display text-[16px] font-bold text-white truncate">
                {selectedActivity.title}
              </h3>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-5 pb-28 space-y-4">
              {selectedActivity.instructions ? (
                <p className="rounded-xl border border-[#E8DAC0] bg-[#FFF9EE] p-3.5 text-[13px] text-[#4C3E26] leading-relaxed">
                  {selectedActivity.instructions}
                </p>
              ) : null}

              {(() => {
                const sampleUrl = sanitizeExternalUrl(selectedActivity.sample_media_url);
                if (!sampleUrl) return null;
                return (
                  <div className="overflow-hidden rounded-xl border border-[#E9D3A1]/70 bg-[#F6EFE4]">
                    <p className="border-b border-[#EFE6DC] bg-[#FFF8EB] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#8A6520]">
                      Sample Reference
                    </p>
                    {selectedActivity.sample_media_type === 'video' ? (
                      <video
                        src={sampleUrl}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full max-h-[340px] rounded-xl bg-[#F6EFE4] object-contain"
                      />
                    ) : (
                      <img
                        src={sampleUrl}
                        alt={`Sample reference for ${selectedActivity.title}`}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-[340px] rounded-xl bg-[#F6EFE4] object-contain"
                      />
                    )}
                  </div>
                );
              })()}

              <div>
                <p className="mb-1.5 text-[13px] font-medium text-[#1A1615]">
                  Choose photo or video from gallery
                </p>
                {/* No `capture` attribute so mobile opens the gallery/file picker directly */}
                <label className="flex min-h-[112px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#DDD6D2] bg-[#FAF7F5] px-4 py-5 text-center hover:border-[#B8142C]/60 transition-colors">
                  <Upload className="h-6 w-6 text-[#B8142C]" aria-hidden="true" />
                  <span className="mt-2 text-[13px] font-semibold text-[#1A1615]">
                    {uploading ? 'Processing & uploading…' : 'Tap to pick from device gallery'}
                  </span>
                  <span className="mt-1 text-[11px] text-[#827874]">
                    Photos auto-compressed ≤ 1 MB · Videos max 15 MB
                  </span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    disabled={uploading}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleFileChange(file);
                      e.target.value = '';
                    }}
                  />
                </label>

                {uploadedSummary ? (
                  <p className="mt-2 text-[12px] font-medium text-[#1F7A5A]">{uploadedSummary}</p>
                ) : null}

                {uploadedUrl ? (
                  <div className="mt-3 overflow-hidden rounded-xl border border-[#E9E4E1] bg-[#FAF9F8]">
                    {uploadedIsVideo ? (
                      <video
                        src={uploadedUrl}
                        controls
                        className="max-h-52 w-full bg-black object-contain"
                      />
                    ) : (
                      <img
                        src={uploadedUrl}
                        alt="Uploaded activity proof"
                        referrerPolicy="no-referrer"
                        className="max-h-52 w-full object-contain"
                      />
                    )}
                  </div>
                ) : null}
              </div>

              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-[#1A1615]">
                  Caption / notes <span className="font-normal text-[#827874]">(optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={submissionText}
                  onChange={(e) => setSubmissionText(e.target.value)}
                  placeholder="Add a short description for your submission"
                  className="w-full rounded-xl border border-[#DDD6D2] px-3.5 py-2.5 text-[14px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                />
              </div>

              {modalError ? <StatusNotice tone="warning" message={modalError} /> : null}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedActivity(null)}
                  className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] bg-white text-[13px] font-semibold text-[#1A1615] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting || uploading || !uploadedUrl}
                  onClick={handleSubmit}
                  className="min-h-[44px] flex-1 rounded-xl bg-[#B8142C] text-[13px] font-semibold text-white hover:bg-[#990F23] disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Submitting…' : 'Submit Entry'}
                </button>
              </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
