import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Image as ImageIcon, Plus, Ticket, Trash2, Upload, Video, X } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { StatusNotice } from '../StatusNotice';
import { formatTicketCount } from '../TicketBadge';
import { useBackNavigation } from '../../hooks/useBackNavigation';
import { getVideoLinkWarning } from '../../lib/imageCompression';
import {
  adminDeleteActivity,
  adminReviewSubmission,
  adminSaveActivity,
  adminSendMemberTickets,
  uploadActivitySampleMedia,
  type AdminSubmissionWithMeta,
} from '../../services/adminService';
import { type Activity, type ActivityType, type SubmissionStatus } from '../../types/domain';
import { sanitizeExternalUrl } from '../../utils/urlSafety';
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
  const [sampleMediaType, setSampleMediaType] = useState<'none' | 'image' | 'video'>('none');
  const [sampleMediaUrl, setSampleMediaUrl] = useState('');
  const [sampleUploadSummary, setSampleUploadSummary] = useState<string | null>(null);
  const [uploadingSample, setUploadingSample] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Activity | null>(null);
  const [deletingActivity, setDeletingActivity] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );

  useBackNavigation(editorOpen && !saving && !uploadingSample, () => setEditorOpen(false));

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

  // Send Promo Tickets modal after reviewing a submission
  const [ticketSub, setTicketSub] = useState<AdminSubmissionWithMeta | null>(null);
  const [ticketAmount, setTicketAmount] = useState('1');
  const [ticketNote, setTicketNote] = useState('');
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [sendingTickets, setSendingTickets] = useState(false);

  useBackNavigation(Boolean(ticketSub) && !sendingTickets, () => setTicketSub(null));

  const openSendTicketsForSub = (sub: AdminSubmissionWithMeta) => {
    setTicketSub(sub);
    setTicketAmount('1');
    setTicketNote(`Task reward: ${sub.activity_title}`);
    setTicketError(null);
  };

  const handleSendTicketsFromSub = async () => {
    if (!ticketSub) return;
    setTicketError(null);
    const parsed = Math.round(Number(ticketAmount));
    if (!Number.isFinite(parsed) || parsed === 0) {
      setTicketError('Enter a non-zero whole number of Tickets.');
      return;
    }
    setSendingTickets(true);
    try {
      const res = await adminSendMemberTickets({
        memberId: ticketSub.user_id,
        amount: parsed,
        note: ticketNote.trim() || undefined,
      });
      if (res.status !== 'success' || !res.data) {
        setTicketError(res.message ?? 'Could not send Tickets.');
        return;
      }
      setFeedback({
        tone: 'neutral',
        message: `Sent ${formatTicketCount(parsed)} to ${ticketSub.member_name} (Balance: ${formatTicketCount(res.data.new_ticket_balance)}).`,
      });
      setTicketSub(null);
      await onChanged();
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : 'Could not send Tickets.');
    } finally {
      setSendingTickets(false);
    }
  };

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
    setSampleMediaType('none');
    setSampleMediaUrl('');
    setSampleUploadSummary(null);
    setEditorError(null);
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
    const existingUrl = sanitizeExternalUrl(a.sample_media_url);
    if (existingUrl && (a.sample_media_type === 'image' || a.sample_media_type === 'video')) {
      setSampleMediaType(a.sample_media_type);
      setSampleMediaUrl(existingUrl);
    } else {
      setSampleMediaType('none');
      setSampleMediaUrl('');
    }
    setSampleUploadSummary(null);
    setEditorError(null);
    setEditorOpen(true);
  };

  const handleSampleFileChange = async (file: File, expectedType: 'image' | 'video') => {
    setEditorError(null);
    setSampleUploadSummary(null);
    if (expectedType === 'image' && !file.type.startsWith('image/')) {
      setEditorError('Please choose a valid photo file (JPG, PNG, or WebP).');
      return;
    }
    if (expectedType === 'video' && !file.type.startsWith('video/')) {
      setEditorError('Please choose a valid video file (MP4, WebM, or MOV).');
      return;
    }
    setUploadingSample(true);
    try {
      const res = await uploadActivitySampleMedia(adminId, file);
      if (res.status !== 'success' || !res.data) {
        setEditorError(res.message ?? 'Could not upload sample media.');
        return;
      }
      setSampleMediaType(res.data.mediaType);
      setSampleMediaUrl(res.data.url);
      setSampleUploadSummary(res.data.summary);
    } finally {
      setUploadingSample(false);
    }
  };

  const handleSaveActivity = async () => {
    setEditorError(null);
    if (title.trim().length < 2) {
      setEditorError('Enter an activity title.');
      return;
    }

    let resolvedSampleUrl: string | null = null;
    let resolvedSampleType: 'image' | 'video' | null = null;
    if (sampleMediaType !== 'none' && sampleMediaUrl.trim()) {
      const validated = sanitizeExternalUrl(sampleMediaUrl);
      if (!validated) {
        setEditorError('Sample media URL must start with http:// or https://.');
        return;
      }
      resolvedSampleUrl = validated;
      resolvedSampleType = sampleMediaType;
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
        sample_media_url: resolvedSampleUrl,
        sample_media_type: resolvedSampleType,
      });
      if (res.status !== 'success') {
        setEditorError(res.message ?? 'Could not save activity.');
        return;
      }
      setEditorOpen(false);
      setFeedback({ tone: 'neutral', message: `Saved activity "${title.trim()}".` });
      await onChanged();
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteActivity = async () => {
    if (!deleteTarget) return;
    setDeletingActivity(true);
    try {
      const res = await adminDeleteActivity({
        adminId,
        activityId: deleteTarget.id,
        title: deleteTarget.title,
      });
      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Could not delete activity.' });
      } else {
        setFeedback({ tone: 'neutral', message: `Deleted task "${deleteTarget.title}".` });
        await onChanged();
      }
      setDeleteTarget(null);
    } finally {
      setDeletingActivity(false);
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
    } catch (err) {
      setFeedback({
        tone: 'warning',
        message: err instanceof Error ? err.message : 'Could not mark Under Review.',
      });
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
    } catch (err) {
      setFeedback({
        tone: 'warning',
        message: err instanceof Error ? err.message : 'Review update failed.',
      });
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

                  {sanitizeExternalUrl(sub.media_url) ? (
                    <div className="space-y-2">
                      <div className="overflow-hidden rounded-xl border border-[#E9E4E1] bg-[#FAF7F5]">
                        {isVideoUrl ? (
                          <video src={sanitizeExternalUrl(sub.media_url) ?? undefined} controls className="max-h-60 w-full bg-black" />
                        ) : (
                          <img
                            src={sanitizeExternalUrl(sub.media_url) ?? undefined}
                            alt="Member proof submission"
                            referrerPolicy="no-referrer"
                            className="max-h-60 w-full object-contain"
                          />
                        )}
                      </div>
                      <a
                        href={sanitizeExternalUrl(sub.media_url) ?? '#'}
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
                        <button
                          type="button"
                          onClick={() => openSendTicketsForSub(sub)}
                          className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#D4AF37] bg-[#FFF8E6] px-3 text-[12px] font-bold text-[#7A4D05] hover:bg-[#FCECC0] cursor-pointer"
                        >
                          <Ticket className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Send Promo Tickets</span>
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
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F0EBE8] pt-2.5">
                      <p className="text-[12px] font-medium text-[#1F7A5A] tabular-nums">
                        One-time reward paid (+{sub.reward_points_awarded} pts)
                      </p>
                      <button
                        type="button"
                        onClick={() => openSendTicketsForSub(sub)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#D4AF37] bg-[#FFF8E6] px-2.5 text-[11px] font-bold text-[#7A4D05] hover:bg-[#FCECC0] cursor-pointer"
                      >
                        <Ticket className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Send Tickets</span>
                      </button>
                    </div>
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
          {activities.map((a) => {
            const sampleUrl = sanitizeExternalUrl(a.sample_media_url);
            return (
              <article key={a.id} className="rounded-xl border border-[#E3DDD9] bg-white p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#A97E2F]">
                      {a.activity_type} · {a.is_active ? 'Active' : 'Paused'}
                    </p>
                    <h3 className="font-display text-[15px] font-bold text-[#1A1615] break-words">
                      {a.title}
                    </h3>
                  </div>
                  <span className="shrink-0 font-display text-[15px] font-bold text-[#B8142C] tabular-nums">
                    +{a.reward_points} pts
                  </span>
                </div>
                {a.description ? <p className="text-[12px] text-[#5E5552] break-words">{a.description}</p> : null}
                {sampleUrl ? (
                  <div className="overflow-hidden rounded-xl border border-[#EDE3D8] bg-[#FAF7F5]">
                    {a.sample_media_type === 'video' ? (
                      <video
                        src={sampleUrl}
                        controls
                        playsInline
                        preload="metadata"
                        className="max-h-44 w-full bg-black object-contain"
                      />
                    ) : (
                      <img
                        src={sampleUrl}
                        alt={`Sample for ${a.title}`}
                        referrerPolicy="no-referrer"
                        className="max-h-44 w-full object-cover"
                      />
                    )}
                  </div>
                ) : null}
                <div className="flex items-center justify-end gap-2 border-t border-[#F0EBE8] pt-2.5">
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(a)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#F2CFD4] bg-[#FDF2F3] px-3 text-[12px] font-semibold text-[#B8142C] hover:bg-[#FADDE1] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(a)}
                    className="min-h-[36px] rounded-lg border border-[#DDD6D2] bg-white px-3 text-[12px] font-semibold text-[#1A1615] hover:bg-[#FAF7F5] cursor-pointer"
                  >
                    Edit Task
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editorOpen ? (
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
              disabled={saving}
              onClick={() => setEditorOpen(false)}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] disabled:opacity-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <h3 className="font-display text-[16px] font-bold text-white truncate">
              {editingId ? 'Edit Task' : 'New Photo / Video Task'}
            </h3>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-5 pb-28 space-y-3.5">
            {editorError ? <StatusNotice tone="warning" message={editorError} /> : null}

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

            {/* Optional Sample Reference Media (Photo WebP <=900px or Video URL/Upload) */}
            <div className="rounded-xl border border-[#E9DFD5] bg-[#FFFBF5] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12px] font-bold text-[#1A1615]">
                  Sample Reference Media <span className="font-normal text-[#827874]">(optional)</span>
                </p>
                {sampleMediaType !== 'none' || sampleMediaUrl ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSampleMediaType('none');
                      setSampleMediaUrl('');
                      setSampleUploadSummary(null);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B8142C] hover:underline cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                    Clear
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-[#E3DDD9] bg-white p-1">
                {(
                  [
                    { id: 'none', label: 'None', icon: null },
                    { id: 'image', label: 'Photo', icon: ImageIcon },
                    { id: 'video', label: 'Video', icon: Video },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = sampleMediaType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSampleMediaType(opt.id);
                        setSampleMediaUrl('');
                        setSampleUploadSummary(null);
                        setEditorError(null);
                      }}
                      className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-md text-[12px] font-semibold cursor-pointer ${
                        active ? 'bg-[#B8142C] text-white' : 'text-[#5E5552] hover:bg-[#FAF7F5]'
                      }`}
                    >
                      {Icon ? <Icon className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {sampleMediaType === 'image' ? (
                <div className="space-y-2">
                  <label className="flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#D4AF37] bg-white px-3 text-[12px] font-semibold text-[#7A5416] hover:bg-[#FFF8EB]">
                    <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {uploadingSample
                        ? 'Compressing & uploading…'
                        : sampleMediaUrl
                          ? 'Replace Sample Photo'
                          : 'Upload Sample Photo (auto-WebP ≤900px)'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingSample}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleSampleFileChange(file, 'image');
                        e.target.value = '';
                      }}
                    />
                  </label>

                  {sanitizeExternalUrl(sampleMediaUrl) ? (
                    <div className="relative overflow-hidden rounded-lg border border-[#E3DDD9] bg-white">
                      <img
                        src={sanitizeExternalUrl(sampleMediaUrl) ?? undefined}
                        alt="Sample reference preview"
                        referrerPolicy="no-referrer"
                        className="max-h-44 w-full object-contain"
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {sampleMediaType === 'video' ? (
                <div className="space-y-2">
                  <label className="flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#D4AF37] bg-white px-3 text-[12px] font-semibold text-[#7A5416] hover:bg-[#FFF8EB]">
                    <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {uploadingSample
                        ? 'Uploading sample video…'
                        : 'Upload Short Sample Video (max 15 MB)'}
                    </span>
                    <input
                      type="file"
                      accept="video/*"
                      disabled={uploadingSample}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleSampleFileChange(file, 'video');
                        e.target.value = '';
                      }}
                    />
                  </label>

                  <input
                    type="url"
                    value={sampleMediaUrl}
                    onChange={(e) => setSampleMediaUrl(e.target.value)}
                    placeholder="Or paste http:// or https:// video URL"
                    className="h-10 w-full rounded-lg border border-[#DDD6D2] bg-white px-3 text-[12px]"
                  />

                  {sampleMediaUrl.trim() && getVideoLinkWarning(sampleMediaUrl) ? (
                    <p className="text-[11px] leading-snug text-[#8E5D08]">
                      {getVideoLinkWarning(sampleMediaUrl)}
                    </p>
                  ) : null}

                  {sanitizeExternalUrl(sampleMediaUrl) ? (
                    <video
                      src={sanitizeExternalUrl(sampleMediaUrl) ?? undefined}
                      controls
                      playsInline
                      preload="metadata"
                      className="max-h-44 w-full rounded-lg bg-black"
                    />
                  ) : null}
                </div>
              ) : null}

              {sampleUploadSummary ? (
                <p className="text-[11px] font-semibold text-[#0F7B55]">{sampleUploadSummary}</p>
              ) : null}
            </div>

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
                disabled={saving || uploadingSample}
                onClick={() => setEditorOpen(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] text-[13px] font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || uploadingSample}
                onClick={() => void handleSaveActivity()}
                className="min-h-[44px] flex-1 rounded-xl bg-[#B8142C] text-[13px] font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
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

      <ConfirmActionDialog
        open={Boolean(deleteTarget)}
        title="Delete this task?"
        description={`Permanently delete "${deleteTarget?.title ?? ''}" from public.activities? This cannot be undone.`}
        confirmLabel="Delete Task"
        cancelLabel="Cancel"
        destructive
        busy={deletingActivity}
        onConfirm={handleConfirmDeleteActivity}
        onCancel={() => setDeleteTarget(null)}
      />

      {ticketSub ? (
        <div
          className="fixed inset-0 z-[70] mx-auto flex w-full max-w-[430px] flex-col justify-end bg-black/55 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="activity-send-tickets-title"
        >
          <div className="rounded-t-3xl border-t border-[#D4AF37] bg-[#FFFDF9] p-5 pb-[max(20px,env(safe-area-inset-bottom))] space-y-4 shadow-2xl">
            <div>
              <h3
                id="activity-send-tickets-title"
                className="inline-flex items-center gap-1.5 font-display text-[17px] font-bold text-[#6E0816]"
              >
                <Ticket className="h-5 w-5 text-[#B8142C]" aria-hidden="true" />
                <span>Send Promo Tickets</span>
              </h3>
              <p className="mt-0.5 text-[12px] text-[#5E5552]">
                Award to <strong>{ticketSub.member_name}</strong> for &ldquo;{ticketSub.activity_title}&rdquo;
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[12px] font-semibold text-[#1A1615]">
                  Number of Tickets
                </label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={ticketAmount}
                  onChange={(e) => setTicketAmount(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] font-bold tabular-nums focus:border-[#B8142C] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#5E5552]">
                  Note <span className="text-[#827874]">(optional)</span>
                </label>
                <input
                  type="text"
                  value={ticketNote}
                  onChange={(e) => setTicketNote(e.target.value)}
                  placeholder="Optional note for member"
                  className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[13px] focus:border-[#B8142C] focus:outline-none"
                />
              </div>
            </div>

            {ticketError ? <StatusNotice tone="warning" message={ticketError} /> : null}

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={sendingTickets}
                onClick={() => setTicketSub(null)}
                className="min-h-[44px] flex-1 rounded-xl border border-[#DDD6D2] bg-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingTickets}
                onClick={() => void handleSendTicketsFromSub()}
                className="min-h-[44px] flex-1 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] text-[13px] font-bold text-white hover:brightness-105 cursor-pointer disabled:opacity-60"
              >
                {sendingTickets ? 'Sending…' : 'Send Tickets'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
