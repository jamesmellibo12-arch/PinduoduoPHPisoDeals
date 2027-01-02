import { useEffect, useState } from 'react';
import { Bell, BookOpen, ImagePlus, ScrollText, Send } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { StatusNotice } from '../StatusNotice';
import { DailyVerseCard } from '../member/DailyVerseCard';
import {
  BANNER_MAX_DIMENSION,
  compressImageFile,
  formatCompressionNote,
  TARGET_IMAGE_BYTES,
} from '../../lib/imageCompression';
import {
  type AdminLogRow,
  adminSaveBannerSlot,
  adminSaveDailyVerse,
  adminSaveMembershipRanks,
  adminSendNotifications,
  fetchDailyVerseAdmin,
  uploadCompressedMediaImage,
} from '../../services/adminService';
import {
  type BannerSlot,
  type MembershipRank,
  type UserProfile,
} from '../../types/domain';
import { ConfirmActionDialog } from './ConfirmActionDialog';

export function AdminBannersView({
  adminId,
  banners,
  onChanged,
}: {
  adminId: string;
  banners: BannerSlot[];
  onChanged: () => Promise<void>;
}) {
  const [drafts, setDrafts] = useState<BannerSlot[]>([]);
  const [savingSlot, setSavingSlot] = useState<number | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<number | null>(null);
  const [slotCompressionNotes, setSlotCompressionNotes] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );

  useEffect(() => {
    const bySlot = new Map(banners.map((b) => [b.slot_number, b]));
    setDrafts(
      [1, 2, 3, 4, 5].map(
        (num) =>
          bySlot.get(num) ?? {
            slot_number: num,
            title: '',
            subtitle: '',
            image_url: null,
            target_url: null,
            is_active: false,
            updated_at: '',
          },
      ),
    );
  }, [banners]);

  const updateDraft = (slot: number, patch: Partial<BannerSlot>) => {
    setDrafts((prev) => prev.map((d) => (d.slot_number === slot ? { ...d, ...patch } : d)));
  };

  const handleUpload = async (slot: number, file: File) => {
    setUploadingSlot(slot);
    setFeedback(null);
    try {
      const compressed = await compressImageFile(file, {
        maxDimension: BANNER_MAX_DIMENSION,
        targetBytes: TARGET_IMAGE_BYTES,
        initialQuality: 0.78,
        fallbackQuality: 0.65,
      });
      const uploaded = await uploadCompressedMediaImage(
        'banners',
        compressed.fileName,
        compressed.blob,
        compressed.mimeType,
      );
      if (uploaded.status !== 'success' || !uploaded.data) {
        setFeedback({ tone: 'warning', message: uploaded.message ?? 'Upload failed.' });
        return;
      }
      const note = formatCompressionNote(
        compressed.originalBytes,
        compressed.compressedBytes,
        compressed.formatLabel,
      );
      updateDraft(slot, { image_url: uploaded.data });
      setSlotCompressionNotes((prev) => ({ ...prev, [slot]: note }));
      setFeedback({
        tone: 'neutral',
        message: `Slot ${slot} image uploaded (${note}).`,
      });
    } catch (err) {
      setFeedback({ tone: 'warning', message: err instanceof Error ? err.message : 'Compression failed.' });
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleSave = async (draft: BannerSlot) => {
    setSavingSlot(draft.slot_number);
    setFeedback(null);
    try {
      const res = await adminSaveBannerSlot({
        adminId,
        slot_number: draft.slot_number,
        title: draft.title,
        subtitle: draft.subtitle,
        image_url: draft.image_url ?? '',
        target_url: draft.target_url ?? '',
        is_active: draft.is_active,
      });
      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Failed to save banner.' });
        return;
      }
      setFeedback({ tone: 'neutral', message: `Saved banner slot ${draft.slot_number}.` });
      await onChanged();
    } finally {
      setSavingSlot(null);
    }
  };

  return (
    <div className="space-y-4">
      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      <div className="grid grid-cols-1 gap-4">
        {drafts.map((draft) => (
          <div key={draft.slot_number} className="rounded-xl border border-[#E3DDD9] bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-display text-[14px] font-bold text-[#1A1615]">
                Slot {draft.slot_number}
              </p>
              <label className="flex cursor-pointer items-center gap-2 text-[12px] font-medium text-[#5E5552]">
                <input
                  type="checkbox"
                  checked={draft.is_active}
                  onChange={(e) => updateDraft(draft.slot_number, { is_active: e.target.checked })}
                  className="h-4 w-4 accent-[#B8142C]"
                />
                <span>Active</span>
              </label>
            </div>

            <input
              type="text"
              value={draft.title}
              onChange={(e) => updateDraft(draft.slot_number, { title: e.target.value })}
              placeholder="Headline title"
              className="h-10 w-full rounded-xl border border-[#DDD6D2] px-3 text-[13px]"
            />
            <input
              type="text"
              value={draft.subtitle}
              onChange={(e) => updateDraft(draft.slot_number, { subtitle: e.target.value })}
              placeholder="Subtitle text"
              className="h-10 w-full rounded-xl border border-[#DDD6D2] px-3 text-[13px]"
            />
            <div className="flex gap-2">
              <input
                type="url"
                value={draft.image_url ?? ''}
                onChange={(e) => updateDraft(draft.slot_number, { image_url: e.target.value })}
                placeholder="Banner image URL"
                className="h-10 min-w-0 flex-1 rounded-xl border border-[#DDD6D2] px-3 text-[13px]"
              />
              <label className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-[#DDD6D2] bg-[#FAF9F8] px-3 text-[12px] font-semibold">
                <ImagePlus className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
                <span>{uploadingSlot === draft.slot_number ? '…' : 'Upload'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleUpload(draft.slot_number, file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            {slotCompressionNotes[draft.slot_number] ? (
              <p className="text-[11px] font-medium text-[#1F7A5A]">
                {slotCompressionNotes[draft.slot_number]}
              </p>
            ) : null}
            <input
              type="url"
              value={draft.target_url ?? ''}
              onChange={(e) => updateDraft(draft.slot_number, { target_url: e.target.value })}
              placeholder="Target link URL (optional)"
              className="h-10 w-full rounded-xl border border-[#DDD6D2] px-3 text-[13px]"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingSlot === draft.slot_number}
                onClick={() => void handleSave(draft)}
                className="min-h-[38px] rounded-lg bg-[#191615] px-4 text-[12px] font-semibold text-white hover:bg-[#2F2927] disabled:opacity-60 cursor-pointer"
              >
                {savingSlot === draft.slot_number ? 'Saving…' : 'Save Slot'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminRanksView({
  adminId,
  ranks,
  onChanged,
}: {
  adminId: string;
  ranks: MembershipRank[];
  onChanged: () => Promise<void>;
}) {
  const [drafts, setDrafts] = useState<MembershipRank[]>(ranks);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );

  useEffect(() => {
    setDrafts(ranks);
  }, [ranks]);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await adminSaveMembershipRanks(adminId, drafts);
      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Validation failed.' });
        return;
      }
      setFeedback({ tone: 'neutral', message: 'Membership rank thresholds saved.' });
      await onChanged();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 max-w-3xl">
      {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

      <div className="rounded-2xl border border-[#E9D3A1] bg-white card-featured-gold divide-y divide-[#F0EBE8]">
        {drafts.map((rank, idx) => (
          <div key={rank.id} className="grid grid-cols-2 gap-2.5 p-4">
            <input
              type="text"
              value={rank.name}
              onChange={(e) =>
                setDrafts((prev) =>
                  prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r)),
                )
              }
              className="col-span-2 h-10 rounded-lg border border-[#DDD6D2] px-3 text-[13px] font-semibold"
            />
            <input
              type="number"
              value={rank.min_points}
              onChange={(e) =>
                setDrafts((prev) =>
                  prev.map((r, i) =>
                    i === idx ? { ...r, min_points: Math.max(0, Number(e.target.value) || 0) } : r,
                  ),
                )
              }
              placeholder="Min"
              className="h-10 rounded-lg border border-[#DDD6D2] px-2.5 text-[13px] tabular-nums"
            />
            <input
              type="number"
              value={rank.max_points ?? ''}
              onChange={(e) =>
                setDrafts((prev) =>
                  prev.map((r, i) =>
                    i === idx
                      ? {
                          ...r,
                          max_points:
                            e.target.value.trim() === '' ? null : Math.max(0, Number(e.target.value)),
                        }
                      : r,
                  ),
                )
              }
              placeholder="No max"
              className="h-10 rounded-lg border border-[#DDD6D2] px-2.5 text-[13px] tabular-nums"
            />
            <input
              type="color"
              value={rank.badge_color}
              onChange={(e) =>
                setDrafts((prev) =>
                  prev.map((r, i) => (i === idx ? { ...r, badge_color: e.target.value } : r)),
                )
              }
              aria-label={`${rank.name} color`}
              className="col-span-2 h-10 w-full cursor-pointer rounded-lg border border-[#DDD6D2]"
            />
          </div>
        ))}
      </div>

      <button
        type="button"
        disabled={saving || drafts.length === 0}
        onClick={() => void handleSave()}
        className="min-h-[44px] rounded-xl bg-[#B8142C] px-5 text-[13px] font-semibold text-white hover:bg-[#990F23] disabled:opacity-60 cursor-pointer"
      >
        {saving ? 'Saving…' : 'Save Rank Thresholds'}
      </button>
    </div>
  );
}

export function AdminAnnouncementsView({
  adminId,
  profiles,
  ranks,
}: {
  adminId: string;
  profiles: UserProfile[];
  ranks: MembershipRank[];
}) {
  const [audience, setAudience] = useState<'all' | 'rank' | 'selected'>('all');
  const [targetRank, setTargetRank] = useState<string>(ranks[0]?.name ?? 'Bronze');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );

  const memberProfiles = profiles.filter((p) => p.role === 'member' && p.status === 'active');

  const recipients = memberProfiles.filter((m) => {
    if (audience === 'all') return true;
    if (audience === 'selected') return selectedIds.includes(m.id);
    const rankObj = [...ranks]
      .sort((a, b) => b.min_points - a.min_points)
      .find((r) => m.lifetime_points >= r.min_points);
    return (rankObj?.name ?? 'Bronze') === targetRank;
  });

  const handleSend = async () => {
    setSending(true);
    setFeedback(null);
    try {
      const res = await adminSendNotifications({
        adminId,
        recipientIds: recipients.map((r) => r.id),
        title,
        body,
        type: 'announcement',
        refId: null,
      });
      if (res.status !== 'success' || !res.data) {
        setFeedback({ tone: 'warning', message: res.message ?? 'Could not send announcement.' });
      } else {
        setFeedback({
          tone: 'neutral',
          message: `Announcement delivered to ${res.data.count} recipient(s).`,
        });
        setTitle('');
        setBody('');
        setSelectedIds([]);
      }
      setConfirmOpen(false);
    } catch (err) {
      setFeedback({
        tone: 'warning',
        message: err instanceof Error ? err.message : 'Unexpected error while sending announcement.',
      });
      setConfirmOpen(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-4">
      <div className="rounded-xl border border-[#E3DDD9] bg-white p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-[#B8142C]" aria-hidden="true" />
          <h2 className="font-display text-[16px] font-bold text-[#1A1615]">
            Send Announcement / Notification
          </h2>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#E3DDD9] bg-[#FAF9F8] p-1">
          {(
            [
              { id: 'all', label: 'All Members' },
              { id: 'rank', label: 'By Rank' },
              { id: 'selected', label: 'Selected' },
            ] as const
          ).map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setAudience(a.id)}
              className={`min-h-[38px] rounded-lg text-[12px] font-semibold cursor-pointer ${
                audience === a.id ? 'bg-[#191615] text-white' : 'text-[#5E5552]'
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>

        {audience === 'rank' ? (
          <select
            value={targetRank}
            onChange={(e) => setTargetRank(e.target.value)}
            className="h-11 w-full rounded-xl border border-[#DDD6D2] bg-white px-3 text-[14px]"
          >
            {ranks.map((r) => (
              <option key={r.id} value={r.name}>
                {r.name}
              </option>
            ))}
          </select>
        ) : null}

        {audience === 'selected' ? (
          <div className="max-h-44 overflow-y-auto overscroll-y-contain rounded-xl border border-[#DDD6D2] divide-y divide-[#F0EBE8]">
            {memberProfiles.length === 0 ? (
              <p className="p-3 text-[12px] text-[#827874]">No active members loaded.</p>
            ) : (
              memberProfiles.map((m) => {
                const checked = selectedIds.includes(m.id);
                return (
                  <label
                    key={m.id}
                    className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-[13px]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedIds((prev) =>
                          checked ? prev.filter((id) => id !== m.id) : [...prev, m.id],
                        )
                      }
                      className="h-4 w-4 accent-[#B8142C]"
                    />
                    <span className="truncate">
                      {[m.first_name, m.last_name].filter(Boolean).join(' ') || 'Member'} ·{' '}
                      {m.phone_number ?? ''}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        ) : null}

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Notification title *"
          className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3.5 text-[14px]"
        />
        <textarea
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Message body *"
          className="w-full rounded-xl border border-[#DDD6D2] px-3.5 py-2 text-[14px]"
        />

        {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[12px] text-[#5E5552] tabular-nums">
            {recipients.length} recipient(s) matched
          </span>
          <button
            type="button"
            disabled={!title.trim() || !body.trim() || recipients.length === 0}
            onClick={() => setConfirmOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#B8142C] px-5 text-[13px] font-semibold text-white hover:bg-[#990F23] disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>Send Now</span>
          </button>
        </div>
      </div>

      <ConfirmActionDialog
        open={confirmOpen}
        title="Send Announcement?"
        description={`Deliver "${title.trim()}" to ${recipients.length} active member(s)?`}
        confirmLabel="Send Announcement"
        busy={sending}
        onConfirm={handleSend}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}

export function AdminLogsView({ logs }: { logs: AdminLogRow[] }) {
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-2xl border border-[#E9D3A1] bg-white card-featured-gold">
        {logs.length === 0 ? (
          <EmptyState
            icon={<ScrollText className="h-5 w-5" aria-hidden="true" />}
            title="No audit log entries yet"
            description="Points adjustments, order status updates, and activity reviews are permanently recorded here."
            compact
          />
        ) : (
          <div className="divide-y divide-[#F0EBE8]">
            {logs.map((log) => (
              <div key={log.id} className="p-4 text-[12px] space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[#1A1615]">{log.action}</span>
                  <span className="text-[#827874] tabular-nums">
                    {new Date(log.created_at).toLocaleString('en-PH', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-[#5E5552]">
                  {log.entity_type}
                  {log.entity_id ? ` · ${log.entity_id.slice(0, 12)}` : ''}
                </p>
                {log.details && Object.keys(log.details).length > 0 ? (
                  <pre className="overflow-x-auto rounded-lg bg-[#FAF9F8] p-2 font-mono text-[11px] text-[#5E5552]">
                    {JSON.stringify(log.details, null, 2)}
                  </pre>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminDailyVerseView({ adminId }: { adminId: string }) {
  const [verseText, setVerseText] = useState('');
  const [reference, setReference] = useState('');
  const [reflection, setReflection] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'neutral' | 'warning'; message: string } | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await fetchDailyVerseAdmin();
        if (!active) return;
        if (res.status === 'error') {
          setFeedback({ tone: 'warning', message: res.message ?? 'Could not load Daily Verse.' });
        } else if (res.data) {
          setVerseText(res.data.verse_text ?? '');
          setReference(res.data.reference ?? '');
          setReflection(res.data.reflection ?? '');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await adminSaveDailyVerse({
        adminId,
        verse_text: verseText,
        reference,
        reflection,
      });
      if (res.status !== 'success') {
        setFeedback({ tone: 'warning', message: res.message ?? 'Could not save Daily Verse.' });
        return;
      }
      setFeedback({
        tone: 'neutral',
        message: verseText.trim()
          ? 'Bible Verse of the Day saved and published to the Member Dashboard.'
          : 'Verse cleared. The card is now hidden on the Member Dashboard.',
      });
    } finally {
      setSaving(false);
    }
  };

  const previewVerse = verseText.trim()
    ? {
        id: 1,
        verse_text: verseText,
        reference,
        reflection,
        updated_at: '',
      }
    : null;

  return (
    <div className="max-w-2xl space-y-5">
      <div className="rounded-xl border border-[#E3DDD9] bg-white p-5 space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#A97E2F]" aria-hidden="true" />
          <h2 className="font-display text-[16px] font-bold text-[#1A1615]">
            Bible Verse of the Day
          </h2>
        </div>
        <p className="text-[13px] text-[#5E5552]">
          Displayed on the Member Dashboard in a warm parchment card. Leave the verse text empty to
          hide the card from members.
        </p>

        {loading ? (
          <div className="h-36 animate-pulse rounded-xl bg-[#EFEBE8]" />
        ) : (
          <div className="space-y-3">
            <div>
              <label
                htmlFor="daily-verse-text"
                className="mb-1 block text-[12px] font-medium text-[#5E5552]"
              >
                Verse Text
              </label>
              <textarea
                id="daily-verse-text"
                rows={4}
                value={verseText}
                onChange={(e) => setVerseText(e.target.value)}
                placeholder="Enter the Bible verse text…"
                className="w-full rounded-xl border border-[#DDD6D2] px-3.5 py-2.5 font-serif text-[14px] leading-relaxed focus:border-[#D4AF37] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/20"
              />
            </div>

            <div>
              <label
                htmlFor="daily-verse-reference"
                className="mb-1 block text-[12px] font-medium text-[#5E5552]"
              >
                Scripture Reference
              </label>
              <input
                id="daily-verse-reference"
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. Proverbs 3:5–6"
                className="h-11 w-full rounded-xl border border-[#DDD6D2] px-3.5 text-[14px] focus:border-[#D4AF37] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/20"
              />
            </div>

            <div>
              <label
                htmlFor="daily-verse-reflection"
                className="mb-1 block text-[12px] font-medium text-[#5E5552]"
              >
                Short Reflection <span className="font-normal text-[#827874]">(optional)</span>
              </label>
              <textarea
                id="daily-verse-reflection"
                rows={2}
                value={reflection}
                onChange={(e) => setReflection(e.target.value)}
                placeholder="Brief encouraging note for members…"
                className="w-full rounded-xl border border-[#DDD6D2] px-3.5 py-2 text-[14px] focus:border-[#D4AF37] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/20"
              />
            </div>
          </div>
        )}

        {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

        <div className="flex justify-end gap-2">
          {verseText.trim() ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setVerseText('');
                setReference('');
                setReflection('');
              }}
              className="min-h-[42px] rounded-xl border border-[#DDD6D2] bg-white px-4 text-[13px] font-semibold text-[#5E5552] hover:text-[#1A1615] cursor-pointer"
            >
              Clear Fields
            </button>
          ) : null}
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => void handleSave()}
            className="min-h-[42px] rounded-xl bg-[#B8142C] px-5 text-[13px] font-semibold text-white hover:bg-[#990F23] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving…' : 'Save Verse'}
          </button>
        </div>
      </div>

      {previewVerse ? (
        <div className="space-y-2">
          <p className="text-[12px] font-medium text-[#827874]">Member Dashboard Preview</p>
          <DailyVerseCard verse={previewVerse} />
        </div>
      ) : null}
    </div>
  );
}
