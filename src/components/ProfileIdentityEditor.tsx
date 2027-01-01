import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BookHeart, Cake, Camera, Sparkles, Trash2 } from 'lucide-react';
import { AvatarDisplay, CARTOON_AVATARS, CartoonAvatarThumb } from './AvatarDisplay';
import { StatusNotice } from './StatusNotice';
import { resolveLeadershipInfo } from '../config/leadership';
import { formatPhoneDisplay } from '../config/phoneAuth';
import {
  fetchFreshProfileRow,
  updateOwnProfileAvatar,
  updateOwnProfileNames,
  uploadProfileAvatar,
} from '../services/memberService';
import { type UserProfile } from '../types/domain';
import { toDateInputValue } from '../utils/formatBirthday';

interface ProfileIdentityEditorProps {
  profile: UserProfile;
  onProfileUpdated: (profile: UserProfile) => void;
  heading?: string;
  fetchFreshOnMount?: boolean;
}

export function ProfileIdentityEditor({
  profile,
  onProfileUpdated,
  heading = 'Avatar & Profile Details',
  fetchFreshOnMount = false,
}: ProfileIdentityEditorProps) {
  const [firstName, setFirstName] = useState(profile.first_name);
  const [lastName, setLastName] = useState(profile.last_name);
  const [bio, setBio] = useState(profile.bio ?? '');
  const [favoriteVerse, setFavoriteVerse] = useState(profile.favorite_verse ?? '');
  const [birthday, setBirthday] = useState(toDateInputValue(profile.birthday));
  const [hobbies, setHobbies] = useState(profile.hobbies ?? '');

  const [savingAvatarPreset, setSavingAvatarPreset] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [removingPhoto, setRemovingPhoto] = useState(false);
  const [uploadSummary, setUploadSummary] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'neutral' | 'warning';
    message: string;
  } | null>(null);

  const avatarBusy = Boolean(savingAvatarPreset) || uploadingPhoto || removingPhoto;
  const onProfileUpdatedRef = useRef(onProfileUpdated);
  useEffect(() => {
    onProfileUpdatedRef.current = onProfileUpdated;
  }, [onProfileUpdated]);

  // Optional fresh DB fetch on mount (e.g., Admin Profile tab)
  useEffect(() => {
    if (!fetchFreshOnMount) return;
    let active = true;
    void fetchFreshProfileRow(profile.id).then((res) => {
      if (!active) return;
      if (res.status === 'success' && res.data) {
        onProfileUpdatedRef.current(res.data);
      } else if (res.message) {
        setFeedback({ tone: 'warning', message: res.message });
      }
    });
    return () => {
      active = false;
    };
  }, [fetchFreshOnMount, profile.id]);

  // Sync only text fields when those specific DB fields change (never wipe drafts on avatar save)
  useEffect(() => {
    setFirstName(profile.first_name);
    setLastName(profile.last_name);
    setBio(profile.bio ?? '');
    setFavoriteVerse(profile.favorite_verse ?? '');
    setBirthday(toDateInputValue(profile.birthday));
    setHobbies(profile.hobbies ?? '');
  }, [
    profile.id,
    profile.first_name,
    profile.last_name,
    profile.bio,
    profile.favorite_verse,
    profile.birthday,
    profile.hobbies,
  ]);

  const avatarUrl = profile.avatar_url ?? null;
  const avatarPreset = profile.avatar_preset ?? null;
  const fullName = [firstName, lastName].filter(Boolean).join(' ').trim() || 'Member';
  const profileLeadership = resolveLeadershipInfo({
    phoneNumber: profile.phone_number,
    fullName: [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim(),
  });
  const isCeo = Boolean(profileLeadership?.isCeo);
  const roleDisplayLabel = isCeo
    ? 'Founder & CEO'
    : profile.role === 'admin'
      ? 'Admin'
      : 'Member';

  const hasUnsavedChanges =
    firstName.trim() !== profile.first_name.trim() ||
    lastName.trim() !== profile.last_name.trim() ||
    (bio.trim() || null) !== (profile.bio?.trim() || null) ||
    (favoriteVerse.trim() || null) !== (profile.favorite_verse?.trim() || null) ||
    (birthday.trim() || null) !== (toDateInputValue(profile.birthday) || null) ||
    (hobbies.trim() || null) !== (profile.hobbies?.trim() || null);

  const handlePhotoUpload = async (file: File) => {
    if (avatarBusy) return;
    setFeedback(null);
    setUploadSummary(null);
    setUploadingPhoto(true);
    try {
      const res = await uploadProfileAvatar(profile.id, file);
      if (res.status !== 'success' || !res.data) {
        setFeedback({ tone: 'warning', message: res.message ?? 'Could not upload avatar photo.' });
        return;
      }

      const saveRes = await updateOwnProfileAvatar(profile.id, {
        avatar_url: res.data.url,
        avatar_preset: null,
      });
      if (saveRes.status !== 'success' || !saveRes.data) {
        setFeedback({
          tone: 'warning',
          message: saveRes.message ?? 'Photo uploaded, but failed to save to your profile.',
        });
        return;
      }

      onProfileUpdated(saveRes.data);
      setUploadSummary(res.data.summary);
      setFeedback({ tone: 'neutral', message: 'Avatar saved.' });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSelectCartoon = async (presetId: string) => {
    if (avatarBusy) return;
    setFeedback(null);
    setUploadSummary(null);
    setSavingAvatarPreset(presetId);
    try {
      const saveRes = await updateOwnProfileAvatar(profile.id, {
        avatar_preset: presetId,
        avatar_url: null,
      });
      if (saveRes.status !== 'success' || !saveRes.data) {
        setFeedback({
          tone: 'warning',
          message: saveRes.message ?? 'Could not save cartoon avatar.',
        });
        return;
      }

      onProfileUpdated(saveRes.data);
      setFeedback({ tone: 'neutral', message: 'Avatar saved.' });
    } finally {
      setSavingAvatarPreset(null);
    }
  };

  const handleRemovePhoto = async () => {
    if (avatarBusy) return;
    setFeedback(null);
    setUploadSummary(null);
    setRemovingPhoto(true);
    try {
      const saveRes = await updateOwnProfileAvatar(profile.id, {
        avatar_url: null,
        avatar_preset: null,
      });
      if (saveRes.status !== 'success' || !saveRes.data) {
        setFeedback({
          tone: 'warning',
          message: saveRes.message ?? 'Could not remove avatar photo.',
        });
        return;
      }

      onProfileUpdated(saveRes.data);
      setFeedback({ tone: 'neutral', message: 'Avatar saved.' });
    } finally {
      setRemovingPhoto(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (firstName.trim().length < 2) {
      setFeedback({ tone: 'warning', message: 'First name must be at least 2 characters.' });
      return;
    }

    setSaving(true);
    try {
      const result = await updateOwnProfileNames(profile.id, {
        first_name: firstName,
        last_name: lastName,
        avatar_url: avatarUrl,
        avatar_preset: avatarUrl ? null : avatarPreset,
        bio: bio.trim() || null,
        favorite_verse: favoriteVerse.trim() || null,
        birthday: birthday.trim() || null,
        hobbies: hobbies.trim() || null,
      });

      if (result.status !== 'success' || !result.data) {
        setFeedback({
          tone: 'warning',
          message: result.message ?? 'Could not save profile updates.',
        });
        return;
      }

      onProfileUpdated(result.data);
      setUploadSummary(null);
      setFeedback({ tone: 'neutral', message: 'Profile details saved.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="rounded-2xl border border-[#E9D3A1]/70 bg-white p-4 space-y-5 card-elevated"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-[15px] font-semibold text-[#1A1615]">{heading}</h3>
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A97E2F]">
          {roleDisplayLabel}
        </span>
      </div>

      {/* Avatar Preview + Gallery Photo Upload */}
      <div className="flex flex-col items-start gap-3.5 rounded-2xl border border-[#EFE5D8] bg-[#FFFBF5] p-4">
        <AvatarDisplay
          name={fullName}
          avatarUrl={avatarUrl}
          avatarPreset={avatarPreset}
          avatarVersion={profile.updated_at}
          sizeClass="h-20 w-20"
          textClass="text-[24px]"
          ringClass="ring-[3px] ring-[#D4AF37] shadow-sm"
        />

        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="text-[13px] font-semibold text-[#1A1615]">Profile Photo or Cartoon Avatar</p>
            <p className="text-[12px] text-[#5E5552]">
              Saves immediately to Freedom Chat, Top 5 Leaderboard, and your profile card.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* No capture attribute so mobile opens the gallery directly */}
            <label
              className={`press-tactile inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#B8142C] px-3.5 text-[12px] font-semibold text-white hover:bg-[#990F23] transition-colors ${
                avatarBusy ? 'pointer-events-none opacity-65' : ''
              }`}
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{uploadingPhoto ? 'Uploading & saving…' : 'Upload Photo'}</span>
              <input
                type="file"
                accept="image/*"
                disabled={avatarBusy}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handlePhotoUpload(file);
                  e.target.value = '';
                }}
              />
            </label>

            {avatarUrl ? (
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => void handleRemovePhoto()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E5DDD5] bg-white px-3 text-[12px] font-semibold text-[#5E5552] hover:text-[#B8142C] disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{removingPhoto ? 'Removing…' : 'Remove Photo'}</span>
              </button>
            ) : null}
          </div>
          <p className="text-[11px] text-[#827874]">
            {uploadSummary ?? 'Photos are auto-compressed to ≤ 1 MB from your device gallery.'}
          </p>
        </div>
      </div>

      {/* 8 Built-In Cute Cartoon Avatars (auto-save immediately on tap) */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#5E5552]">
          <Sparkles className="h-3.5 w-3.5 text-[#A97E2F]" aria-hidden="true" />
          <span>Or tap a cute cartoon avatar to save instantly</span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {CARTOON_AVATARS.map((opt) => {
            const isSelected = !avatarUrl && avatarPreset === opt.id;
            const isSavingThis = savingAvatarPreset === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={avatarBusy}
                onClick={() => void handleSelectCartoon(opt.id)}
                title={opt.label}
                aria-label={`Choose ${opt.label} avatar`}
                aria-pressed={isSelected}
                className={`group flex flex-col items-center gap-1 rounded-xl border p-1.5 transition-all cursor-pointer disabled:opacity-60 ${
                  isSelected
                    ? 'border-[#B8142C] bg-[#FDF2F3] ring-2 ring-[#D4AF37]/70'
                    : 'border-[#EFE5D8] bg-white hover:border-[#D4AF37]'
                }`}
              >
                <CartoonAvatarThumb
                  presetId={opt.id}
                  className={`h-11 w-11 ring-1 ring-black/5 transition-transform ${
                    isSavingThis ? 'scale-95 animate-pulse' : 'group-hover:scale-105'
                  }`}
                />
                <span className="w-full truncate text-center text-[10px] font-medium text-[#5E5552]">
                  {isSavingThis ? 'Saving…' : opt.label.split(' ')[1] ?? opt.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Account Name & Phone Fields */}
      <div className="grid grid-cols-1 gap-3.5">
        <div>
          <label className="mb-1.5 block text-[12px] font-medium text-[#5E5552]">First name</label>
          <input
            type="text"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-[12px] font-medium text-[#5E5552]">Last name</label>
          <input
            type="text"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-[12px] font-medium text-[#5E5552]">
            Phone number (account login)
          </label>
          <input
            type="text"
            disabled
            value={formatPhoneDisplay(profile.phone_number)}
            className="h-11 w-full rounded-xl border border-[#E8DAC0] bg-[#FAF5EA] px-3.5 text-[14px] font-medium text-[#70531E] tabular-nums"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-[12px] font-medium text-[#5E5552]">
            Role (server-managed)
          </label>
          <input
            type="text"
            disabled
            value={roleDisplayLabel}
            className="h-11 w-full rounded-xl border border-[#E8DAC0] bg-[#FAF5EA] px-3.5 text-[14px] font-medium text-[#70531E]"
          />
        </div>
      </div>

      {/* Birthday & Hobbies */}
      <div className="grid grid-cols-1 gap-3.5">
        <div>
          <label className="mb-1.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#5E5552]">
            <Cake className="h-3.5 w-3.5 text-[#A97E2F]" aria-hidden="true" />
            <span>Birthday</span>
          </label>
          <input
            type="date"
            value={birthday}
            onChange={(e) => setBirthday(e.target.value)}
            className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] text-[#1A1615] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#5E5552]">
              <Sparkles className="h-3.5 w-3.5 text-[#A97E2F]" aria-hidden="true" />
              <span>Hobbies</span>
            </label>
            <span className="text-[11px] text-[#827874] tabular-nums">{hobbies.length}/200</span>
          </div>
          <input
            type="text"
            maxLength={200}
            value={hobbies}
            onChange={(e) => setHobbies(e.target.value)}
            placeholder="e.g. Music, Travel, Badminton"
            className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] text-[#1A1615] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
        </div>
      </div>

      {/* Bio & Favorite Bible Verse */}
      <div className="grid grid-cols-1 gap-4">
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-[12px] font-medium text-[#5E5552]">Short Bio / Motto</label>
            <span className="text-[11px] text-[#827874] tabular-nums">{bio.length}/180</span>
          </div>
          <textarea
            rows={2}
            maxLength={180}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Share a short intro, greeting, or favorite motto…"
            className="w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 py-2.5 text-[14px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#5E5552]">
              <BookHeart className="h-3.5 w-3.5 text-[#A97E2F]" aria-hidden="true" />
              <span>Favorite Bible Verse</span>
            </label>
            <span className="text-[11px] text-[#827874] tabular-nums">{favoriteVerse.length}/220</span>
          </div>
          <input
            type="text"
            maxLength={220}
            value={favoriteVerse}
            onChange={(e) => setFavoriteVerse(e.target.value)}
            placeholder="e.g. Philippians 4:13 — I can do all things through Christ…"
            className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3.5 text-[14px] focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
        </div>
      </div>

      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p className="text-[12px] font-medium text-[#A97E2F]">
          {hasUnsavedChanges ? 'Unsaved changes — tap Save Profile to apply.' : ''}
        </p>
        <button
          type="submit"
          disabled={saving || uploadingPhoto}
          className="press-tactile min-h-[42px] rounded-xl bg-[#B8142C] px-5 text-[13px] font-semibold text-white hover:bg-[#990F23] disabled:opacity-60 transition-colors cursor-pointer"
        >
          {saving ? 'Saving…' : 'Save Profile'}
        </button>
      </div>
    </form>
  );
}
