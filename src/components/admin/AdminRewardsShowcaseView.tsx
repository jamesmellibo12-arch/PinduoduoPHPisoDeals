import { useEffect, useState } from 'react';
import { ImagePlus, Link2, RefreshCw, Save, Trash2, Video } from 'lucide-react';
import { StatusNotice } from '../StatusNotice';
import { RewardsPromoShowcase } from '../member/RewardsPromoShowcase';
import {
  adminSaveRewardsPromoShowcase,
  fetchRewardsPromoShowcase,
  uploadRewardsShowcasePhoto,
  uploadRewardsShowcaseVideo,
  validateShowcaseHttpsVideoUrl,
} from '../../services/rewardsShowcaseService';

interface AdminRewardsShowcaseViewProps {
  adminId: string;
}

export function AdminRewardsShowcaseView({ adminId }: AdminRewardsShowcaseViewProps) {
  const [leftVideoUrl, setLeftVideoUrl] = useState('');
  const [leftPhotos, setLeftPhotos] = useState<string[]>([]);
  const [rightPhoto, setRightPhoto] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingRight, setUploadingRight] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'neutral' | 'warning';
    message: string;
  } | null>(null);
  const [lastSummary, setLastSummary] = useState<string | null>(null);

  const loadShowcase = async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetchRewardsPromoShowcase();
      if (res.status === 'success' && res.data) {
        setLeftVideoUrl(res.data.left_video_url ?? '');
        setLeftPhotos(res.data.left_photo_urls ?? []);
        setRightPhoto(res.data.right_photo_url);
      } else if (res.message) {
        setFeedback({ tone: 'warning', message: res.message });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadShowcase();
  }, []);

  const handleUploadLeftVideo = async (file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    setUploadingVideo(true);
    try {
      const res = await uploadRewardsShowcaseVideo(adminId, file);
      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not upload showcase video.',
        });
        return;
      }
      setLeftVideoUrl(res.data.url);
      setLastSummary(res.data.summary);
      setFeedback({
        tone: 'neutral',
        message: 'Video uploaded. Tap Save Showcase to publish changes.',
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
      const res = await uploadRewardsShowcasePhoto(adminId, file);
      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not upload right promo photo.',
        });
        return;
      }
      setRightPhoto(res.data.url);
      setLastSummary(res.data.summary);
      setFeedback({
        tone: 'neutral',
        message: 'Right card photo uploaded. Tap Save Showcase to publish changes.',
      });
    } finally {
      setUploadingRight(false);
    }
  };

  const trimmedVideo = leftVideoUrl.trim();
  const validatedVideoUrl = trimmedVideo ? validateShowcaseHttpsVideoUrl(trimmedVideo) : null;
  const videoUrlInvalid = Boolean(trimmedVideo) && !validatedVideoUrl;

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
      const res = await adminSaveRewardsPromoShowcase({
        left_video_url: validatedVideoUrl,
        left_photo_urls: leftPhotos,
        right_photo_url: rightPhoto,
      });
      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not save promo showcase.',
        });
        return;
      }
      setLeftVideoUrl(res.data.left_video_url ?? '');
      setLeftPhotos(res.data.left_photo_urls ?? []);
      setRightPhoto(res.data.right_photo_url);
      setFeedback({
        tone: 'neutral',
        message: 'Rewards Promo Showcase saved and live on the Rewards tab.',
      });
    } finally {
      setSaving(false);
    }
  };

  const busy = uploadingVideo || uploadingRight || saving;

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] text-[#5E5552]">
          Configure the 2-column showcase above the Rewards grid. Left card auto-fits a looping
          video (with photo fallback); right card auto-compresses photos to WebP (≤ 900px).
        </p>
        <button
          type="button"
          onClick={() => void loadShowcase()}
          disabled={loading}
          aria-label="Reload showcase"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E5DDD5] bg-white text-[#5E5552] hover:border-[#B8142C]/50 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}
      {lastSummary ? <p className="text-[11px] font-medium text-[#70531E]">{lastSummary}</p> : null}

      {/* Live Preview */}
      <div className="rounded-2xl border border-[#E9D3A1] bg-white p-3 card-featured-gold space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#A97E2F] px-1">
          Live Rewards Tab Preview
        </p>
        {!validatedVideoUrl && leftPhotos.length === 0 && !rightPhoto ? (
          <p className="rounded-xl bg-[#FAF6F0] px-3 py-5 text-center text-[12px] text-[#827874]">
            Add a left video (or fallback photo) and right photo below to preview the showcase.
          </p>
        ) : (
          <RewardsPromoShowcase
            previewData={{
              id: 1,
              left_video_url: validatedVideoUrl,
              left_photo_urls: leftPhotos,
              right_photo_url: rightPhoto,
            }}
          />
        )}
      </div>

      {/* Left Auto-Fitting Looping Video Card */}
      <div className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-3 card-elevated">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="inline-flex items-center gap-1.5 font-display text-[15px] font-bold text-[#1A1615]">
              <Video className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
              <span>Left Looping Video Card</span>
            </h3>
            <p className="text-[12px] text-[#5E5552]">
              Upload an MP4/WebM/MOV clip (max 15 MB) or paste a direct https:// video URL.
            </p>
          </div>
        </div>

        <label
          className={`press-tactile inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#D4AF37] bg-[#FFFBF5] px-3 text-[12px] font-semibold text-[#7A5416] hover:border-[#B8142C] hover:bg-[#FDF2F3]/40 cursor-pointer ${
            busy ? 'opacity-50 pointer-events-none' : ''
          }`}
        >
          <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{uploadingVideo ? 'Uploading Video…' : 'Upload Video File (≤ 15 MB)'}</span>
          <input
            type="file"
            accept="video/*"
            disabled={busy}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void handleUploadLeftVideo(file);
            }}
          />
        </label>

        <div>
          <label
            htmlFor="rewards-left-video-url"
            className="mb-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#5E5552]"
          >
            <Link2 className="h-3.5 w-3.5 text-[#A97E2F]" aria-hidden="true" />
            <span>Or paste HTTPS video URL</span>
          </label>
          <input
            id="rewards-left-video-url"
            type="url"
            value={leftVideoUrl}
            onChange={(e) => setLeftVideoUrl(e.target.value)}
            placeholder="https://example.com/promo.mp4"
            className={`h-10 w-full rounded-xl border bg-[#FFFDF9] px-3 text-[12px] text-[#1A1615] placeholder:text-[#9A908C] focus:outline-none ${
              videoUrlInvalid
                ? 'border-[#B8142C] focus:border-[#B8142C]'
                : 'border-[#DDD6D2] focus:border-[#B8142C]'
            }`}
          />
          {videoUrlInvalid ? (
            <p className="mt-1 text-[11px] font-medium text-[#B8142C]">
              URL must start with https://
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {leftPhotos.length > 0 ? (
            <p className="text-[11px] text-[#6D6360]">
              Fallback photo kept ({leftPhotos.length} saved) if video is empty.
            </p>
          ) : (
            <span className="text-[11px] text-[#827874]">No fallback photo saved.</span>
          )}

          {leftVideoUrl ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setLeftVideoUrl('');
                setFeedback({
                  tone: 'neutral',
                  message: 'Video cleared from draft. Tap Save Showcase to publish changes.',
                });
              }}
              className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl border border-[#E5DDD5] bg-white px-3 text-[11px] font-semibold text-[#5E5552] hover:text-[#B8142C] disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Remove Video</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Right Single Photo-Only Card */}
      <div className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-3 card-elevated">
        <div>
          <h3 className="font-display text-[15px] font-bold text-[#1A1615]">
            Right Photo-Only Card
          </h3>
          <p className="text-[12px] text-[#5E5552]">
            Single clean promotional photo shown with zero text overlay.
          </p>
        </div>

        <div className="flex items-start gap-3">
          {rightPhoto ? (
            <div className="w-32 shrink-0 overflow-hidden rounded-xl border border-[#E5DDD5] bg-[#F6EFE4]">
              <div className="aspect-[4/4.2] w-full">
                <img
                  src={rightPhoto}
                  alt="Right showcase card"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          ) : (
            <div className="flex aspect-[4/4.2] w-32 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-[#E9D3A1] bg-[#FFFBF5] text-[11px] font-medium text-[#827874]">
              No photo
            </div>
          )}

          <div className="flex flex-1 flex-col gap-2 pt-1">
            <label
              className={`press-tactile inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#B8142C] px-3 text-[12px] font-semibold text-white hover:bg-[#990F23] cursor-pointer ${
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
                onClick={() => {
                  setRightPhoto(null);
                  setFeedback({
                    tone: 'neutral',
                    message: 'Right photo cleared from draft. Tap Save Showcase to publish changes.',
                  });
                }}
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#E5DDD5] bg-white px-3 text-[12px] font-semibold text-[#5E5552] hover:text-[#B8142C] disabled:opacity-50 cursor-pointer"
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
        className="press-tactile inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8E0E22] to-[#B8142C] px-5 text-[14px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-55 cursor-pointer"
      >
        <Save className="h-4 w-4" aria-hidden="true" />
        <span>{saving ? 'Saving Showcase…' : 'Save Showcase'}</span>
      </button>
    </section>
  );
}
