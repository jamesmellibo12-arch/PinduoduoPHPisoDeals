import { useEffect, useState } from 'react';
import { ImagePlus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { StatusNotice } from '../StatusNotice';
import { RewardsPromoShowcase } from '../member/RewardsPromoShowcase';
import {
  SHOWCASE_MAX_LEFT_PHOTOS,
  adminSaveRewardsPromoShowcase,
  fetchRewardsPromoShowcase,
  uploadRewardsShowcasePhoto,
} from '../../services/rewardsShowcaseService';

interface AdminRewardsShowcaseViewProps {
  adminId: string;
}

export function AdminRewardsShowcaseView({ adminId }: AdminRewardsShowcaseViewProps) {
  const [leftPhotos, setLeftPhotos] = useState<string[]>([]);
  const [rightPhoto, setRightPhoto] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploadingLeft, setUploadingLeft] = useState(false);
  const [replacingLeftIndex, setReplacingLeftIndex] = useState<number | null>(null);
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
        setLeftPhotos(res.data.left_photo_urls);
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

  const handleAddLeftPhoto = async (file: File | undefined) => {
    if (!file) return;
    if (leftPhotos.length >= SHOWCASE_MAX_LEFT_PHOTOS) {
      setFeedback({
        tone: 'warning',
        message: `You can upload up to ${SHOWCASE_MAX_LEFT_PHOTOS} photos for the left carousel.`,
      });
      return;
    }
    setFeedback(null);
    setUploadingLeft(true);
    try {
      const res = await uploadRewardsShowcasePhoto(adminId, file);
      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not upload carousel photo.',
        });
        return;
      }
      setLeftPhotos((prev) => [...prev, res.data!.url].slice(0, SHOWCASE_MAX_LEFT_PHOTOS));
      setLastSummary(res.data.summary);
      setFeedback({
        tone: 'neutral',
        message: 'Photo uploaded. Tap Save Showcase to publish changes.',
      });
    } finally {
      setUploadingLeft(false);
    }
  };

  const handleReplaceLeftPhoto = async (index: number, file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    setReplacingLeftIndex(index);
    try {
      const res = await uploadRewardsShowcasePhoto(adminId, file);
      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not replace photo.',
        });
        return;
      }
      setLeftPhotos((prev) => prev.map((url, idx) => (idx === index ? res.data!.url : url)));
      setLastSummary(res.data.summary);
      setFeedback({
        tone: 'neutral',
        message: 'Photo replaced. Tap Save Showcase to publish changes.',
      });
    } finally {
      setReplacingLeftIndex(null);
    }
  };

  const handleRemoveLeftPhoto = (index: number) => {
    setLeftPhotos((prev) => prev.filter((_, idx) => idx !== index));
    setFeedback({
      tone: 'neutral',
      message: 'Photo removed from draft. Tap Save Showcase to publish changes.',
    });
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

  const handleSave = async () => {
    setFeedback(null);
    setSaving(true);
    try {
      const res = await adminSaveRewardsPromoShowcase({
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
      setLeftPhotos(res.data.left_photo_urls);
      setRightPhoto(res.data.right_photo_url);
      setFeedback({
        tone: 'neutral',
        message: 'Rewards Promo Showcase saved and live on the Rewards tab.',
      });
    } finally {
      setSaving(false);
    }
  };

  const busy = uploadingLeft || uploadingRight || replacingLeftIndex !== null || saving;

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] text-[#5E5552]">
          Configure the 2-column showcase above the Rewards product grid. Photos auto-compress to WebP (≤ 900px).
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
        {leftPhotos.length === 0 && !rightPhoto ? (
          <p className="rounded-xl bg-[#FAF6F0] px-3 py-5 text-center text-[12px] text-[#827874]">
            Upload photos below to preview the 2-column showcase.
          </p>
        ) : (
          <RewardsPromoShowcase
            previewData={{
              id: 1,
              left_photo_urls: leftPhotos,
              right_photo_url: rightPhoto,
            }}
          />
        )}
      </div>

      {/* Left Auto-Swipe Carousel Photos (up to 5) */}
      <div className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-3 card-elevated">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-[15px] font-bold text-[#1A1615]">
              Left Auto-Swipe Card
            </h3>
            <p className="text-[12px] text-[#5E5552]">
              Up to {SHOWCASE_MAX_LEFT_PHOTOS} photos cycling smoothly every 3.5 seconds.
            </p>
          </div>
          <span className="text-[12px] font-bold text-[#7A5416] tabular-nums">
            {leftPhotos.length}/{SHOWCASE_MAX_LEFT_PHOTOS}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {leftPhotos.map((url, idx) => (
            <div
              key={`${url}-${idx}`}
              className="relative overflow-hidden rounded-xl border border-[#E5DDD5] bg-[#FAF6F0]"
            >
              <div className="aspect-[4/5] w-full">
                <img
                  src={url}
                  alt={`Left slide ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex items-center justify-between gap-1 border-t border-[#EFE6DC] bg-white px-1.5 py-1">
                <label
                  className={`flex-1 text-center text-[10px] font-semibold text-[#B8142C] hover:underline cursor-pointer ${
                    busy ? 'opacity-50 pointer-events-none' : ''
                  }`}
                >
                  {replacingLeftIndex === idx ? '…' : 'Replace'}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={busy}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      void handleReplaceLeftPhoto(idx, file);
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleRemoveLeftPhoto(idx)}
                  aria-label={`Remove left slide ${idx + 1}`}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-[#827874] hover:bg-[#FDF2F3] hover:text-[#B8142C] disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}

          {leftPhotos.length < SHOWCASE_MAX_LEFT_PHOTOS ? (
            <label
              className={`flex aspect-[4/5] flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-[#E9D3A1] bg-[#FFFBF5] p-2 text-center text-[#7A5416] hover:border-[#B8142C] hover:bg-[#FDF2F3]/50 transition-colors cursor-pointer ${
                busy ? 'opacity-50 pointer-events-none' : ''
              }`}
            >
              <ImagePlus className="h-5 w-5" aria-hidden="true" />
              <span className="text-[11px] font-semibold">
                {uploadingLeft ? 'Uploading…' : 'Add Photo'}
              </span>
              <input
                type="file"
                accept="image/*"
                disabled={busy}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleAddLeftPhoto(file);
                }}
              />
            </label>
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
            <div className="w-32 shrink-0 overflow-hidden rounded-xl border border-[#E5DDD5] bg-[#FAF6F0]">
              <div className="aspect-[4/5] w-full">
                <img
                  src={rightPhoto}
                  alt="Right showcase card"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          ) : (
            <div className="flex aspect-[4/5] w-32 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-[#E9D3A1] bg-[#FFFBF5] text-[11px] font-medium text-[#827874]">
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
        disabled={busy}
        onClick={() => void handleSave()}
        className="press-tactile inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8E0E22] to-[#B8142C] px-5 text-[14px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-55 cursor-pointer"
      >
        <Save className="h-4 w-4" aria-hidden="true" />
        <span>{saving ? 'Saving Showcase…' : 'Save Showcase'}</span>
      </button>
    </section>
  );
}
