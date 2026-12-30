import { useState } from 'react';
import { ArrowLeft, Camera, CheckCircle2, Upload, Video, X } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { StatusNotice } from '../StatusNotice';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { formatBytes, MAX_VIDEO_BYTES } from '../../lib/imageCompression';
import { submitActivityEntry, uploadActivityMedia } from '../../services/memberService';
import { type Activity, type ActivitySubmission } from '../../types/domain';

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
        `Submitted for "${selectedActivity.title}". Status: Under Review (pending Admin review).`,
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
            description="New gallery proof tasks published by Admins will appear here."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5">
          {mediaActivities.map((activity) => {
            const isVideoTask = activity.activity_type === 'video';
            const Icon = isVideoTask ? Video : Camera;
            const existing = submissionByActivityId.get(activity.id);

            return (
              <article
                key={activity.id}
                className="flex flex-col rounded-2xl border border-[#E9E4E1] bg-white p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 text-[12px] font-medium text-[#827874]">
                    <Icon className="h-4 w-4 text-[#A97E2F]" aria-hidden="true" />
                    <span>{isVideoTask ? 'Video Task' : 'Photo Task'}</span>
                  </div>
                  <span className="font-display text-[15px] font-bold text-[#B8142C] tabular-nums">
                    +{activity.reward_points.toLocaleString()} pts
                  </span>
                </div>

                <h3 className="mt-2 font-display text-[16px] font-bold text-[#1A1615]">
                  {activity.title}
                </h3>
                {activity.description ? (
                  <p className="mt-1 text-[13px] text-[#5E5552] leading-relaxed">
                    {activity.description}
                  </p>
                ) : null}

                <div className="mt-auto flex items-center justify-between gap-3 border-t border-[#F0EBE8] pt-4 mt-4">
                  {existing ? (
                    <div className="w-full space-y-1.5 text-[12px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                            existing.status === 'Approved'
                              ? 'border-[#B7E2D2] bg-[#EAF7F2] text-[#1F7A5A]'
                              : existing.status === 'Rejected'
                                ? 'border-[#F2CFD4] bg-[#FDF2F3] text-[#B8142C]'
                                : 'border-[#F3D89A] bg-[#FEF5E1] text-[#8E5D08]'
                          }`}
                        >
                          {existing.status === 'Submitted' || existing.status === 'Under Review'
                            ? 'Under Review'
                            : existing.status}
                        </span>
                        {existing.reward_paid ? (
                          <span className="font-semibold text-[#1F7A5A] tabular-nums">
                            +{existing.reward_points_awarded} pts paid
                          </span>
                        ) : existing.status === 'Rejected' ? (
                          <span className="text-[#827874]">Not approved</span>
                        ) : (
                          <span className="text-[#827874]">Pending Admin review</span>
                        )}
                      </div>
                      {existing.review_note ? (
                        <p className="text-[#5E5552]">{existing.review_note}</p>
                      ) : null}
                    </div>
                  ) : (
                    <>
                      <span className="text-[12px] text-[#827874]">Gallery upload · 1× reward</span>
                      <button
                        type="button"
                        onClick={() => openActivity(activity)}
                        className="min-h-[40px] rounded-xl bg-[#B8142C] px-4 text-[13px] font-semibold text-white hover:bg-[#990F23] transition-colors cursor-pointer"
                      >
                        Upload Proof
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selectedActivity ? (
        <div
          className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-[#E9E4E1] bg-white">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[#E9E4E1] bg-white px-4 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedActivity(null)}
                  aria-label="Back"
                  className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-[#DDD6D2] bg-white text-[#1A1615] hover:bg-[#FAF5EA] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#A97E2F]">
                    +{selectedActivity.reward_points.toLocaleString()} pts reward
                  </p>
                  <h3 className="font-display text-[16px] font-bold text-[#1A1615] truncate">
                    {selectedActivity.title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedActivity(null)}
                aria-label="Close"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#5E5552] hover:bg-[#F5F1EE] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {selectedActivity.instructions ? (
                <p className="rounded-xl border border-[#E8DAC0] bg-[#FFF9EE] p-3.5 text-[13px] text-[#4C3E26] leading-relaxed">
                  {selectedActivity.instructions}
                </p>
              ) : null}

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
        </div>
      ) : null}
    </div>
  );
}
