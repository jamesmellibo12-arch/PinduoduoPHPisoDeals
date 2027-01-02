import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, ImagePlus, Link2, Save, Trash2, Video } from 'lucide-react';
import { PilikartPromoShowcase } from '../member/RewardsPromoShowcase';
import { StatusNotice } from '../StatusNotice';
import {
  adminSavePilikartPromoShowcase,
  fetchPilikartPromoShowcase,
  uploadPilikartShowcasePhoto,
  uploadPilikartShowcaseVideo,
  validateShowcaseHttpsVideoUrl,
} from '../../services/rewardsShowcaseService';

interface AdminPilikartShowcaseCardProps {
  adminId: string;
}

export function AdminPilikartShowcaseCard({ adminId }: AdminPilikartShowcaseCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [leftVideoUrl, setLeftVideoUrl] = useState('');
  const [rightPhoto, setRightPhoto] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingRight, setUploadingRight] = useState(false);
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'neutral' | 'warning';
    message: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void fetchPilikartPromoShowcase().then((res) => {
      if (!active) return;
      if (res.status === 'success' && res.data) {
        setLeftVideoUrl(res.data.left_video_url ?? '');
        setRightPhoto(res.data.right_photo_url);
      } else if (res.message) {
        setFeedback({ tone: 'warning', message: res.message });
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const trimmedVideo = leftVideoUrl.trim();
  const validatedVideoUrl = trimmedVideo ? validateShowcaseHttpsVideoUrl(trimmedVideo) : null;
  const videoUrlInvalid = Boolean(trimmedVideo) && !validatedVideoUrl;
  const busy = uploadingVideo || uploadingRight || saving;

  const handleUploadVideo = async (file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    setUploadingVideo(true);
    try {
      const res = await uploadPilikartShowcaseVideo(adminId, file);
      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not upload Pilikart showcase video.',
        });
        return;
      }
      setLeftVideoUrl(res.data.url);
      setSummary(res.data.summary);
      setFeedback({
        tone: 'neutral',
        message: 'Video uploaded. Tap Save Showcase to publish to Pilikart Store.',
      });
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleUploadRightPhoto = async (file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    setUploadingRight(true);
    try {
      const res = await uploadPilikartShowcasePhoto(adminId, file);
      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not upload Pilikart showcase photo.',
        });
        return;
      }
      setRightPhoto(res.data.url);
      setSummary(res.data.summary);
      setFeedback({
        tone: 'neutral',
        message: 'Photo uploaded. Tap Save Showcase to publish to Pilikart Store.',
      });
    } finally {
      setUploadingRight(false);
    }
  };

  const handleSave = async () => {
    setFeedback(null);
    if (videoUrlInvalid) {
      setFeedback({
        tone: 'warning',
        message: 'Please enter a valid https:// video URL or upload a video file.',
      });
      return;
    }
    setSaving(true);
    try {
      const res = await adminSavePilikartPromoShowcase({
        left_video_url: validatedVideoUrl,
        right_photo_url: rightPhoto,
      });
      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not save Pilikart promo showcase.',
        });
        return;
      }
      setLeftVideoUrl(res.data.left_video_url ?? '');
      setRightPhoto(res.data.right_photo_url);
      setFeedback({
        tone: 'neutral',
        message: 'Pilikart Promo Showcase saved and live above the product grid.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#E9D3A1] bg-white overflow-hidden card-elevated">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-[#FFFBF5] cursor-pointer"
      >
        <div className="min-w-0">
          <h3 className="font-display text-[14px] font-bold text-[#1A1615] flex items-center gap-1.5">
            <Video className="h-4 w-4 text-[#B8142C] shrink-0" aria-hidden="true" />
            <span className="truncate">Pilikart Promo Showcase</span>
          </h3>
          <p className="text-[11px] text-[#6D6360]">
            Left looping video + right photo above the Pilikart Store grid
          </p>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-[#7A6F6B]" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-[#7A6F6B]" aria-hidden="true" />
        )}
      </button>

      {expanded ? (
        <div className="border-t border-[#EFE6DC] p-4 space-y-3.5">
          {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}
          {summary ? <p className="text-[11px] font-medium text-[#70531E]">{summary}</p> : null}

          {loading ? (
            <p className="py-3 text-center text-[12px] text-[#827874]">Loading showcase…</p>
          ) : (
            <>
              {(validatedVideoUrl || rightPhoto) ? (
                <div className="rounded-xl border border-[#E9D3A1]/70 bg-[#FFFDF9] p-2.5">
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#A97E2F]">
                    Live Preview
                  </p>
                  <PilikartPromoShowcase
                    containerClassName="grid grid-cols-2 gap-2.5"
                    previewData={{
                      id: 1,
                      left_video_url: validatedVideoUrl,
                      right_photo_url: rightPhoto,
                    }}
                  />
                </div>
              ) : null}

              <div className="space-y-2">
                <p className="text-[12px] font-bold text-[#1A1615]">Left Looping Video</p>
                <label
                  className={`inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#D4AF37] bg-[#FFFBF5] px-3 text-[12px] font-semibold text-[#7A5416] hover:border-[#B8142C] cursor-pointer ${
                    busy ? 'opacity-50 pointer-events-none' : ''
                  }`}
                >
                  <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{uploadingVideo ? 'Uploading Video…' : 'Upload Video (≤ 15 MB)'}</span>
                  <input
                    type="file"
                    accept="video/*"
                    disabled={busy}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      void handleUploadVideo(file);
                    }}
                  />
                </label>

                <div>
                  <label
                    htmlFor="pilikart-left-video-url"
                    className="mb-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#5E5552]"
                  >
                    <Link2 className="h-3.5 w-3.5 text-[#A97E2F]" aria-hidden="true" />
                    <span>Or paste HTTPS video URL</span>
                  </label>
                  <input
                    id="pilikart-left-video-url"
                    type="url"
                    value={leftVideoUrl}
                    onChange={(e) => setLeftVideoUrl(e.target.value)}
                    placeholder="https://example.com/pilikart-promo.mp4"
                    className={`h-10 w-full rounded-xl border bg-[#FFFDF9] px-3 text-[12px] text-[#1A1615] placeholder:text-[#9A908C] focus:outline-none ${
                      videoUrlInvalid ? 'border-[#B8142C]' : 'border-[#DDD6D2] focus:border-[#B8142C]'
                    }`}
                  />
                  {videoUrlInvalid ? (
                    <p className="mt-1 text-[11px] font-medium text-[#B8142C]">
                      URL must start with https://
                    </p>
                  ) : null}
                </div>

                {leftVideoUrl ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setLeftVideoUrl('')}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E5DDD5] bg-white px-2.5 text-[11px] font-semibold text-[#5E5552] hover:text-[#B8142C] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear Video</span>
                  </button>
                ) : null}
              </div>

              <div className="space-y-2 border-t border-[#EFE6DC] pt-3">
                <p className="text-[12px] font-bold text-[#1A1615]">Right Photo (WebP ≤ 900px)</p>
                <div className="flex items-start gap-3">
                  {rightPhoto ? (
                    <div className="w-24 shrink-0 overflow-hidden rounded-xl border border-[#E5DDD5] bg-[#F6EFE4]">
                      <div className="aspect-[4/4.2] w-full">
                        <img
                          src={rightPhoto}
                          alt="Pilikart right showcase"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex aspect-[4/4.2] w-24 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-[#E9D3A1] bg-[#FFFBF5] text-[10px] font-medium text-[#827874]">
                      No photo
                    </div>
                  )}
                  <div className="flex flex-1 flex-col gap-2">
                    <label
                      className={`inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#B8142C] px-3 text-[12px] font-semibold text-white hover:bg-[#990F23] cursor-pointer ${
                        busy ? 'opacity-50 pointer-events-none' : ''
                      }`}
                    >
                      <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {uploadingRight
                          ? 'Uploading…'
                          : rightPhoto
                            ? 'Replace Photo'
                            : 'Upload Photo'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={busy}
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          void handleUploadRightPhoto(file);
                        }}
                      />
                    </label>
                    {rightPhoto ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setRightPhoto(null)}
                        className="inline-flex min-h-[34px] w-full items-center justify-center gap-1 rounded-xl border border-[#E5DDD5] bg-white px-3 text-[11px] font-semibold text-[#5E5552] hover:text-[#B8142C] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove Photo</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={busy || videoUrlInvalid}
                onClick={() => void handleSave()}
                className="press-tactile inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8E0E22] to-[#B8142C] px-4 text-[13px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-55 cursor-pointer"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{saving ? 'Saving Showcase…' : 'Save Pilikart Showcase'}</span>
              </button>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
