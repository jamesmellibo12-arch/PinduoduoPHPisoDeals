import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Plus, X } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { StatusNotice } from '../StatusNotice';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { getVideoLinkWarning } from '../../lib/imageCompression';
import {
  adminReviewSubmission,
  adminSaveActivity,
  type AdminSubmissionWithMeta,
} from '../../services/adminService';
import { type Activity, type ActivityType, type SubmissionStatus } from '../../types/domain';
import { ConfirmActionDialog } from './ConfirmActionDialog';

interface AdminActivitiesViewProps {
  adminId: string;
  activities: Activity[];
  submissions: AdminSubmissionWithMeta[];
  onChanged: () => Promise<void>;
}

export function AdminActivitiesView({
  adminId,
  activities,
  submissions,
  onChanged,
}: AdminActivitiesViewProps) {
  const [subTab, setSubTab] = useState<'submissions' | 'manage'>('submissions');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [activityType, setActivityType] = useState<'photo' | 'video'>('photo');
  const [rewardPoints, setRewardPoints] = useState('10');
  const [instructions, setInstructions] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );

  useBackNavigation(editorOpen && !saving, () => setEditorOpen(false));

  const [reviewTarget, setReviewTarget] = useState<{
    sub: AdminSubmissionWithMeta;
    decision: SubmissionStatus;
    customPoints?: number;
    reviewNote: string;
  } | null>(null);
  const [pointsBySubId, setPointsBySubId] = useState<Record<string, string>>({});
  const [notesBySubId, setNotesBySubId] = useState<Record<string, string>>({});
  const [markingUnderReviewId, setMarkingUnderReviewId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const getPointsInputValue = (sub: AdminSubmissionWithMeta) => {
    if (pointsBySubId[sub.id] !== undefined) return pointsBySubId[sub.id];
    return String(sub.activity_reward ?? 0);
  };

  const getNoteInputValue = (sub: AdminSubmissionWithMeta) => notesBySubId[sub.id] ?? '';

  const openNew = () => {
    setEditingId(undefined);
    setTitle('');
    setDescription('');
    setActivityType('photo');
    setRewardPoints('10');
    setInstructions('');
    setIsActive(true);
    setEditorOpen(true);
  };

  const openEdit = (a: Activity) => {
    setEditingId(a.id);
    setTitle(a.title);
    setDescription(a.description);
    setActivityType(a.activity_type === 'video' ? 'video' : 'photo');
    setRewardPoints(String(a.reward_points));
    setInstructions(a.instructions);
    setIsActive(a.is_active);
    setEditorOpen(true);
  };

  const handleSaveActivity = async () => {
    if (title.trim().length < 2) {
      setFeedback({ tone: 'warning', message: 'Enter an activity title.' });
      return;
    }
    const pts = Math.max(1, Math.round(Number(rewardPoints) || 1));
    setSaving(true);
    try {
      const res = await adminSaveActivity({
        adminId,
        id: editingId,
        title,
        description,
        activity_type: activityType as ActivityType,
        reward_points: pts,
        instructions,
        quiz_questions: null,
        is_active: isActive,
      });
      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Could not save activity.' });
        return;
      }
      setEditorOpen(false);
      setFeedback({ tone: 'neutral', message: `Saved activity "${title.trim()}".` });
      await onChanged();
    } finally {
      setSaving(false);
    }
  };

  const handleMarkUnderReview = async (sub: AdminSubmissionWithMeta) => {
    setMarkingUnderReviewId(sub.id);
    try {
      const note = getNoteInputValue(sub);
      const res = await adminReviewSubmission({
        submissionId: sub.id,
        decision: 'Under Review',
        reviewNote: note,
      });
      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Could not mark Under Review.' });
        return;
      }
      setFeedback({
        tone: 'neutral',
        message: `${sub.member_name}'s submission is now marked Under Review.`,
      });
      await onChanged();
    } finally {
      setMarkingUnderReviewId(null);
    }
  };

  const handleOpenApproveConfirm = (sub: AdminSubmissionWithMeta) => {
    const raw = getPointsInputValue(sub).trim();
    const parsed = Number(raw);
    if (!raw || !Number.isFinite(parsed) || parsed <= 0) {
      setFeedback({
        tone: 'warning',
        message: 'Enter a valid positive number in "Points to Award" before approving.',
      });
      return;
    }
    setReviewTarget({
      sub,
      decision: 'Approved',
      customPoints: Math.round(parsed),
      reviewNote: getNoteInputValue(sub),
    });
  };

  const executeReview = async () => {
    if (!reviewTarget) return;
    setBusy(true);
    try {
      const res = await adminReviewSubmission({
        submissionId: reviewTarget.sub.id,
        decision: reviewTarget.decision,
        reviewNote: reviewTarget.reviewNote,
        customPoints: reviewTarget.decision === 'Approved' ? reviewTarget.customPoints : null,
      });
      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Review update failed.' });
      } else {
        const awardedPts = res.data?.reward_points_awarded ?? reviewTarget.customPoints ?? reviewTarget.sub.activity_reward ?? 0;
        setFeedback({
          tone: 'neutral',
          message:
            reviewTarget.decision === 'Approved'
              ? `Approved! +${awardedPts.toLocaleString()} pts sent to ${reviewTarget.sub.member_name}.`
              : `Submission marked ${reviewTarget.decision}.`,
        });
        await onChanged();
      }
      setReviewTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3">
        <div className="inline-flex rounded-xl border border-[#E3DDD9] bg-white p-1 self-start">
          <button
            type="button"
            onClick={() => setSubTab('submissions')}
            className={`min-h-[36px] rounded-lg px-3.5 text-[12px] font-semibold cursor-pointer whitespace-nowrap ${
              subTab === 'submissions' ? 'bg-[#191615] text-white' : 'text-[#5E5552]'
            }`}
          >
            Submissions ({submissions.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('manage')}
            className={`min-h-[36px] rounded-lg px-3.5 text-[12px] font-semibold cursor-pointer whitespace-nowrap ${
              subTab === 'manage' ? 'bg-[#191615] text-white' : 'text-[#5E5552]'
            }`}
          >
            Tasks ({activities.length})
          </button>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#B8142C] px-4 text-[13px] font-semibold text-white hover:bg-[#990F23] cursor-pointer whitespace-nowrap"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>New Photo/Video Task</span>
        </button>
      </div>

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      {subTab === 'submissions' ? (
        submissions.length === 0 ? (
          <div className="rounded-xl border border-[#E3DDD9] bg-white">
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
              title="No submissions yet"
              description="Member photo and video gallery submissions will appear here for one-time reward approval."
              compact
            />
          </div>
        ) : (
          <div className="space-y-3">
            {submissions.map((sub) => {
              const videoWarning = sub.media_url ? getVideoLinkWarning(sub.media_url) : null;
              const isVideoUrl = Boolean(
                sub.media_url && /\.(mp4|mov|webm|avi|mkv)(\?|#|$)/i.test(sub.media_url),
              );
              return (
                <article
                  key={sub.id}
                  className="rounded-xl border border-[#E3DDD9] bg-white p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-display text-[15px] font-bold text-[#1A1615]">
                        {sub.activity_title}
                      </p>
                      <p className="text-[12px] text-[#5E5552]">
                        {sub.member_name}
                        {sub.member_phone ? ` · ${sub.member_phone}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                          sub.status === 'Approved'
                            ? 'border-[#B7E2D2] bg-[#EAF7F2] text-[#1F7A5A]'
                            : sub.status === 'Rejected'
                              ? 'border-[#F2CFD4] bg-[#FDF2F3] text-[#B8142C]'
                              : 'border-[#F3D89A] bg-[#FEF5E1] text-[#8E5D08]'
                        }`}
                      >
                        {sub.status === 'Submitted' || sub.status === 'Under Review'
                          ? 'Under Review'
                          : sub.status}
                      </span>
                      <p className="mt-1 text-[12px] font-semibold text-[#B8142C] tabular-nums">
                        Default: +{sub.activity_reward ?? 0} pts
                      </p>
                    </div>
                  </div>

                  {sub.media_url ? (
                    <div className="space-y-2">
                      <div className="overflow-hidden rounded-xl border border-[#E9E4E1] bg-[#FAF7F5]">
                        {isVideoUrl ? (
                          <video src={sub.media_url} controls className="max-h-60 w-full bg-black" />
                        ) : (
                          <img
                            src={sub.media_url}
                            alt="Member proof submission"
                            referrerPolicy="no-referrer"
                            className="max-h-60 w-full object-contain"
                          />
                        )}
                      </div>
                      <a
                        href={sub.media_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block text-[12px] font-semibold text-[#B8142C] underline break-all"
                      >
                        Open uploaded media
                      </a>
                      {videoWarning ? <StatusNotice tone="warning" message={videoWarning} /> : null}
                    </div>
                  ) : null}

                  {sub.submission_text ? (
                    <p className="rounded-lg bg-[#FAF9F8] p-3 text-[13px] text-[#1A1615]">
                      {sub.submission_text}
                    </p>
                  ) : null}

                  {!sub.reward_paid ? (
                    <div className="space-y-3 border-t border-[#F0EBE8] pt-3">
                      <div className="grid grid-cols-1 gap-2.5">
                        <label className="block">
                          <span className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                            Points to Award <span className="text-[#B8142C]">*</span>
                          </span>
                          <input
                            type="number"
                            min={1}
                            step={1}
                            inputMode="numeric"
                            required
                            value={getPointsInputValue(sub)}
                            onChange={(e) =>
                              setPointsBySubId((prev) => ({ ...prev, [sub.id]: e.target.value }))
                            }
                            placeholder={String(sub.activity_reward ?? 10)}
                            className="h-10 w-full rounded-lg border border-[#DDD6D2] bg-white px-3 text-[13px] font-semibold text-[#1A1615] tabular-nums focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                          />
                        </label>

                        <label className="block">
                          <span className="mb-1 block text-[12px] font-medium text-[#5E5552]">
                            Review note <span className="text-[#827874]">(optional)</span>
                          </span>
                          <input
                            type="text"
                            value={getNoteInputValue(sub)}
                            onChange={(e) =>
                              setNotesBySubId((prev) => ({ ...prev, [sub.id]: e.target.value }))
                            }
                            placeholder="Add an encouraging note or reason"
                            className="h-10 w-full rounded-lg border border-[#DDD6D2] bg-white px-3 text-[13px] text-[#1A1615] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
                          />
                        </label>
                      </div>

                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenApproveConfirm(sub)}
                          className="min-h-[42px] w-full rounded-lg bg-[#1F7A5A] px-3 text-[12px] font-semibold text-white hover:bg-[#176147] cursor-pointer"
                        >
                          Approve &amp; Send Points
                        </button>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={markingUnderReviewId === sub.id}
                            onClick={() => void handleMarkUnderReview(sub)}
                            className="min-h-[38px] flex-1 rounded-lg border border-[#E6C782] bg-[#FEF5E1] px-3 text-[12px] font-semibold text-[#8E5D08] hover:bg-[#FDEBC2] disabled:opacity-60 cursor-pointer"
                          >
                            {markingUnderReviewId === sub.id ? 'Updating…' : 'Mark Under Review'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setReviewTarget({
                                sub,
                                decision: 'Rejected',
                                reviewNote: getNoteInputValue(sub),
                              })
                            }
                            className="min-h-[38px] flex-1 rounded-lg border border-[#F2CFD4] bg-[#FDF2F3] px-3 text-[12px] font-semibold text-[#B8142C] hover:bg-[#FADDE1] cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[12px] font-medium text-[#1F7A5A] border-t border-[#F0EBE8] pt-2.5 tabular-nums">
                      One-time reward paid (+{sub.reward_points_awarded} pts)
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )
      ) : activities.length === 0 ? (
        <div className="rounded-xl border border-[#E3DDD9] bg-white">
          <EmptyState
            icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
            title="No photo or video tasks yet"
            description="Create a photo or video proof task to reward engaged Members."
            compact
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {activities.map((a) => (
            <article key={a.id} className="rounded-xl border border-[#E3DDD9] bg-white p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold text-[#A97E2F]">
                    {a.activity_type} · {a.is_active ? 'Active' : 'Paused'}
                  </p>
                  <h3 className="font-display text-[15px] font-bold text-[#1A1615]">{a.title}</h3>
                </div>
                <span className="font-display text-[15px] font-bold text-[#B8142C] tabular-nums">
                  +{a.reward_points} pts
                </span>
              </div>
              {a.description ? <p className="text-[12px] text-[#5E5552]">{a.description}</p> : null}
              <div className="flex justify-end border-t border-[#F0EBE8] pt-2.5">
                <button
                  type="button"
                  onClick={() => openEdit(a)}
                  className="min-h-[36px] rounded-lg border border-[#DDD6D2] px-3 text-[12px] font-semibold cursor-pointer"
                >
                  Edit Task
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {editorOpen ? (
        <div
          className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-[#E3DDD9] bg-white">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[#E3DDD9] bg-white px-4 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setEditorOpen(false)}
                  aria-label="Back"
                  className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-[#DDD6D2] bg-white text-[#1A1615] hover:bg-[#FAF5EA] disabled:opacity-50 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <h3 className="font-display text-[16px] font-bold text-[#1A1615] truncate">
                  {editingId ? 'Edit Task' : 'New Photo / Video Task'}
                </h3>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditorOpen(false)}
                aria-label="Close"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#5E5552] hover:bg-[#F5F3F1] disabled:opacity-50 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 pb-6 space-y-3.5">

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title *"
              className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3.5 text-[14px]"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={activityType}
                onChange={(e) => setActivityType(e.target.value as 'photo' | 'video')}
                className="h-11 rounded-xl border border-[#DDD6D2] bg-white px-3 text-[13px]"
              >
                <option value="photo">Photo Task</option>
                <option value="video">Video Task</option>
              </select>
              <input
                type="number"
                min={1}
                value={rewardPoints}
                onChange={(e) => setRewardPoints(e.target.value)}
                placeholder="Reward pts"
                className="h-11 rounded-xl border border-[#DDD6D2] px-3 text-[13px] tabular-nums"
              />
            </div>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description"
              className="w-full rounded-xl border border-[#DDD6D2] px-3.5 py-2 text-[13px]"
            />
            <textarea
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Upload instructions for members"
              className="w-full rounded-xl border border-[#DDD6D2] px-3.5 py-2 text-[13px]"
            />
            <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#5E5552]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-[#B8142C]"
              />
              <span>Active and visible to Members</span>
            </label>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] text-[13px] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveActivity()}
                className="min-h-[44px] flex-1 rounded-xl bg-[#B8142C] text-[13px] font-semibold text-white cursor-pointer"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmActionDialog
        open={Boolean(reviewTarget)}
        title={
          reviewTarget?.decision === 'Approved'
            ? 'Approve & Send Points?'
            : `${reviewTarget?.decision ?? ''} Submission?`
        }
        description={
          reviewTarget?.decision === 'Approved'
            ? `Send +${(reviewTarget.customPoints ?? reviewTarget.sub.activity_reward ?? 0).toLocaleString()} pts to ${reviewTarget.sub.member_name} for "${reviewTarget.sub.activity_title}"? This one-time payout cannot be sent twice.`
            : `Set status for ${reviewTarget?.sub.member_name}'s submission to "${reviewTarget?.decision}".`
        }
        confirmLabel={reviewTarget?.decision === 'Approved' ? 'Approve & Send Points' : 'Confirm'}
        destructive={reviewTarget?.decision === 'Rejected'}
        busy={busy}
        onConfirm={executeReview}
        onCancel={() => setReviewTarget(null)}
      />
    </div>
  );
}
