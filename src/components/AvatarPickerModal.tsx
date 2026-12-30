import { useEffect, useState } from 'react';
import { ArrowLeft, Camera, Check, Trash2, X } from 'lucide-react';
import { AvatarDisplay, CARTOON_AVATARS, CartoonAvatarThumb } from './AvatarDisplay';
import { StatusNotice } from './StatusNotice';
import { useBackNavigation } from '../hooks/useBackNavigation';
import { updateOwnProfileAvatar, uploadProfileAvatar } from '../services/memberService';
import { type UserProfile } from '../types/domain';

interface AvatarPickerModalProps {
  open: boolean;
  profile: UserProfile;
  onClose: () => void;
  onSaved: (updatedProfile: UserProfile, noticeMessage: string) => void;
}

export function AvatarPickerModal({
  open,
  profile,
  onClose,
  onSaved,
}: AvatarPickerModalProps) {
  const [savingPreset, setSavingPreset] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [removingPhoto, setRemovingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isBusy = Boolean(savingPreset) || uploadingPhoto || removingPhoto;

  useBackNavigation(open && !isBusy, onClose);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSavingPreset(null);
    setUploadingPhoto(false);
    setRemovingPhoto(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isBusy, onClose]);

  if (!open) return null;

  const fullName = [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim() || 'Member';

  const handlePickCartoon = async (presetId: string) => {
    if (isBusy) return;
    setError(null);
    setSavingPreset(presetId);
    try {
      const res = await updateOwnProfileAvatar(profile.id, {
        avatar_preset: presetId,
        avatar_url: null,
      });
      if (res.status !== 'success' || !res.data) {
        setError(res.message ?? 'Could not save cartoon avatar.');
        return;
      }
      onSaved(res.data, 'Avatar saved');
      onClose();
    } finally {
      setSavingPreset(null);
    }
  };

  const handleUploadPhoto = async (file: File) => {
    if (isBusy) return;
    setError(null);
    setUploadingPhoto(true);
    try {
      const uploadRes = await uploadProfileAvatar(profile.id, file);
      if (uploadRes.status !== 'success' || !uploadRes.data) {
        setError(uploadRes.message ?? 'Could not upload avatar photo.');
        return;
      }

      const saveRes = await updateOwnProfileAvatar(profile.id, {
        avatar_url: uploadRes.data.url,
        avatar_preset: null,
      });
      if (saveRes.status !== 'success' || !saveRes.data) {
        setError(saveRes.message ?? 'Photo uploaded, but could not save to your profile.');
        return;
      }

      onSaved(saveRes.data, 'Avatar saved');
      onClose();
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (isBusy) return;
    setError(null);
    setRemovingPhoto(true);
    try {
      const res = await updateOwnProfileAvatar(profile.id, {
        avatar_url: null,
        avatar_preset: null,
      });
      if (res.status !== 'success' || !res.data) {
        setError(res.message ?? 'Could not remove avatar photo.');
        return;
      }
      onSaved(res.data, 'Avatar saved');
      onClose();
    } finally {
      setRemovingPhoto(false);
    }
  };

  return (
    <div
      className="fixed inset-y-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Choose Your Avatar"
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div
        className="animate-fade-up w-full overflow-hidden rounded-t-3xl border border-[#E9D3A1] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-2 px-3.5 py-3 text-white"
          style={{
            background: 'linear-gradient(145deg, #7A0918 0%, #B8142C 65%, #6B0816 100%)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              aria-label="Back"
              className="press-tactile flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full border border-white/85 bg-white text-[#7A0918] shadow-sm hover:bg-[#FFF8EB] disabled:opacity-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <AvatarDisplay
              name={fullName}
              avatarUrl={profile.avatar_url}
              avatarPreset={profile.avatar_preset}
              avatarVersion={profile.updated_at}
              sizeClass="h-10 w-10"
              textClass="text-[13px]"
              ringClass="ring-2 ring-[#FFE59B]"
            />
            <div className="min-w-0">
              <h3 className="font-display text-[15px] font-bold leading-tight truncate">
                Choose Your Avatar
              </h3>
              <p className="text-[11px] text-[#FFF5E4]/85 truncate">
                Tap any cartoon to save immediately
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Close avatar picker"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#D4AF37] to-transparent" />

        <div className="space-y-4 p-5 pb-6">
          {error ? <StatusNotice tone="warning" message={error} /> : null}

          {/* 8 Cartoon Avatars Grid */}
          <div className="grid grid-cols-4 gap-2.5">
            {CARTOON_AVATARS.map((opt) => {
              const isSelected = !profile.avatar_url && profile.avatar_preset === opt.id;
              const isSavingThis = savingPreset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handlePickCartoon(opt.id)}
                  aria-label={`Select ${opt.label} avatar`}
                  aria-pressed={isSelected}
                  className={`group relative flex flex-col items-center gap-1.5 rounded-2xl border p-2 transition-all cursor-pointer disabled:opacity-60 ${
                    isSelected
                      ? 'border-[#B8142C] bg-[#FDF2F3] ring-2 ring-[#D4AF37]/80'
                      : 'border-[#EFE5D8] bg-[#FFFDF9] hover:border-[#D4AF37] hover:bg-[#FFF9EE]'
                  }`}
                >
                  {isSelected ? (
                    <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#B8142C] text-white shadow-sm">
                      <Check className="h-2.5 w-2.5 stroke-[3]" aria-hidden="true" />
                    </span>
                  ) : null}

                  <CartoonAvatarThumb
                    presetId={opt.id}
                    className={`h-12 w-12 ring-1 ring-black/5 transition-transform ${
                      isSavingThis ? 'scale-95 animate-pulse' : 'group-hover:scale-105'
                    }`}
                  />
                  <span className="w-full truncate text-center text-[10px] font-semibold text-[#4A413E]">
                    {isSavingThis ? 'Saving…' : opt.label.split(' ')[1] ?? opt.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Upload Photo from Gallery + Remove Photo */}
          <div className="space-y-2 border-t border-[#EFE5D8] pt-4">
            <label
              className={`press-tactile flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#B8142C] px-4 text-[13px] font-semibold text-white shadow-sm hover:bg-[#990F23] transition-colors ${
                isBusy ? 'pointer-events-none opacity-65' : ''
              }`}
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>
                {uploadingPhoto ? 'Uploading & saving photo…' : 'Upload Photo from Gallery'}
              </span>
              <input
                type="file"
                accept="image/*"
                disabled={isBusy}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUploadPhoto(file);
                  e.target.value = '';
                }}
              />
            </label>

            {profile.avatar_url ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleRemovePhoto()}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#E5DDD5] bg-white text-[12px] font-semibold text-[#5E5552] hover:border-[#B8142C] hover:text-[#B8142C] disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{removingPhoto ? 'Removing photo…' : 'Remove Uploaded Photo'}</span>
              </button>
            ) : null}

            <p className="text-center text-[11px] text-[#827874]">
              Photos are compressed to ≤ 1 MB and saved directly to your account.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
