import { useEffect, useState } from 'react';
import { Music, Play, Square, Volume2 } from 'lucide-react';
import { StatusNotice } from '../StatusNotice';
import {
  AUDIO_PRESETS,
  DEFAULT_AUDIO_SETTINGS,
  applyAudioSettings,
  isValidCustomAudioUrl,
  previewAudioSettings,
  stopAudioPreview,
} from '../../lib/soundEffects';
import {
  adminSaveAppAudioSettings,
  fetchAppAudioSettingsAdmin,
} from '../../services/adminService';
import { type AudioPresetKey } from '../../types/domain';

export function AdminAudioSettingsView({ adminId }: { adminId: string }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEnabled, setIsEnabled] = useState(DEFAULT_AUDIO_SETTINGS.is_enabled);
  const [presetKey, setPresetKey] = useState<AudioPresetKey>(DEFAULT_AUDIO_SETTINGS.preset_key);
  const [customAudioUrl, setCustomAudioUrl] = useState('');
  const [volume, setVolume] = useState(DEFAULT_AUDIO_SETTINGS.volume);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'neutral' | 'warning';
    message: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await fetchAppAudioSettingsAdmin();
        if (!active) return;
        if (res.status === 'error') {
          setFeedback({
            tone: 'warning',
            message: res.message ?? 'Could not load background music settings.',
          });
          return;
        }
        if (res.data) {
          setIsEnabled(Boolean(res.data.is_enabled));
          setPresetKey(res.data.preset_key ?? 'warm_chime');
          setCustomAudioUrl(res.data.custom_audio_url ?? '');
          setVolume(
            typeof res.data.volume === 'number' && Number.isFinite(res.data.volume)
              ? Math.max(0, Math.min(100, Math.round(res.data.volume)))
              : 15,
          );
          setUpdatedAt(res.data.updated_at ?? null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
      stopAudioPreview();
    };
  }, []);

  const trimmedUrl = customAudioUrl.trim();
  const hasInvalidCustomUrl = trimmedUrl.length > 0 && !isValidCustomAudioUrl(trimmedUrl);

  const handleTogglePreview = () => {
    setFeedback(null);
    if (previewing) {
      stopAudioPreview();
      setPreviewing(false);
      return;
    }

    if (hasInvalidCustomUrl) {
      setFeedback({
        tone: 'warning',
        message:
          'Custom audio URL must start with https:// and end with .mp3, .ogg, or .wav (or leave it blank to preview the built-in preset).',
      });
      return;
    }

    previewAudioSettings({
      id: 1,
      is_enabled: true,
      preset_key: presetKey,
      custom_audio_url: trimmedUrl || null,
      volume,
    });
    setPreviewing(true);
  };

  // Live-update preview sound if Admin changes preset or volume while previewing
  useEffect(() => {
    if (!previewing) return;
    if (hasInvalidCustomUrl) return;
    previewAudioSettings({
      id: 1,
      is_enabled: true,
      preset_key: presetKey,
      custom_audio_url: trimmedUrl || null,
      volume,
    });
  }, [previewing, presetKey, volume, trimmedUrl, hasInvalidCustomUrl]);

  const handleSave = async () => {
    setFeedback(null);
    if (hasInvalidCustomUrl) {
      setFeedback({
        tone: 'warning',
        message:
          'Custom audio URL must start with https:// and end with .mp3, .ogg, or .wav. Leave it blank to use the selected built-in preset.',
      });
      return;
    }

    setSaving(true);
    try {
      const res = await adminSaveAppAudioSettings({
        adminId,
        is_enabled: isEnabled,
        preset_key: presetKey,
        custom_audio_url: trimmedUrl || null,
        volume,
      });

      if (res.status !== 'success' || !res.data) {
        setFeedback({
          tone: 'warning',
          message: res.message ?? 'Could not save background music settings.',
        });
        return;
      }

      setPreviewing(false);
      stopAudioPreview();
      applyAudioSettings(res.data);
      setUpdatedAt(res.data.updated_at ?? new Date().toISOString());
      setFeedback({
        tone: 'neutral',
        message: res.data.is_enabled
          ? `Music settings saved! All members with Sound ON will hear "${
              AUDIO_PRESETS.find((p) => p.key === res.data!.preset_key)?.label ?? 'Warm Music Box'
            }"${res.data.custom_audio_url ? ' (or your custom audio track)' : ''} at ${res.data.volume}% volume.`
          : 'Background music settings saved and turned off for the app.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 pb-28">
      <div className="rounded-2xl border border-[#E9D3A1] bg-white p-4 space-y-4 card-featured-gold">
        <div className="flex items-center gap-2">
          <Music className="h-4 w-4 text-[#A97E2F]" aria-hidden="true" />
          <h2 className="font-display text-[16px] font-bold text-[#1A1615]">
            Background Music
          </h2>
        </div>
        <p className="text-[12px] leading-relaxed text-[#5E5552]">
          Choose a gentle built-in soundtrack or paste a direct HTTPS audio file link. Audio starts
          after a user&apos;s first tap, respects each member&apos;s header Sound toggle, and pauses
          automatically in the background.
        </p>

        {loading ? (
          <div className="h-52 animate-pulse rounded-xl bg-[#EFEBE8]" />
        ) : (
          <div className="space-y-4">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-[#E9D3A1] bg-[#FAF5EA] px-3.5 py-3 cursor-pointer">
              <div className="min-w-0">
                <span className="block text-[13px] font-bold text-[#1A1615]">
                  Enable Background Music
                </span>
                <span className="block text-[11px] text-[#5E5552]">
                  {isEnabled
                    ? 'Active — plays softly for users with Sound ON.'
                    : 'Off — background soundtrack is muted app-wide.'}
                </span>
              </div>
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-[#B8142C]"
              />
            </label>

            <div>
              <p className="mb-2 text-[12px] font-semibold text-[#4C4340]">
                Built-In Ambient Soundtrack Preset
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {AUDIO_PRESETS.map((preset) => {
                  const selected = presetKey === preset.key;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => setPresetKey(preset.key)}
                      className={`press-tactile rounded-xl border p-3 text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-[#B8142C] bg-[#FDF2F3] ring-1 ring-[#D4AF37]/70'
                          : 'border-[#E6DDD5] bg-[#FFFDF9] hover:border-[#D4AF37]'
                      }`}
                    >
                      <span
                        className={`block font-display text-[12px] font-bold leading-snug ${
                          selected ? 'text-[#8E0E22]' : 'text-[#1A1615]'
                        }`}
                      >
                        {preset.label}
                      </span>
                      <span className="mt-1 block text-[11px] leading-snug text-[#6E6460]">
                        {preset.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="custom-audio-url-input"
                className="mb-1 block text-[12px] font-semibold text-[#4C4340]"
              >
                Custom Audio URL <span className="font-normal text-[#827874]">(optional)</span>
              </label>
              <input
                id="custom-audio-url-input"
                type="url"
                inputMode="url"
                value={customAudioUrl}
                onChange={(e) => setCustomAudioUrl(e.target.value)}
                placeholder="https://example.com/music.mp3"
                className={`h-11 w-full rounded-xl border bg-[#FFFDF9] px-3.5 text-[13px] text-[#1A1615] focus:outline-none focus:ring-2 ${
                  hasInvalidCustomUrl
                    ? 'border-[#B8142C] focus:border-[#B8142C] focus:ring-[#B8142C]/20'
                    : 'border-[#DDD6D2] focus:border-[#D4AF37] focus:ring-[#D4AF37]/25'
                }`}
              />
              <p className="mt-1 text-[11px] text-[#7A6F6B]">
                Direct HTTPS link ending in <code className="font-mono">.mp3</code>,{' '}
                <code className="font-mono">.ogg</code>, or <code className="font-mono">.wav</code>.
                Leave blank to use the selected built-in preset (also used automatically as fallback
                if the URL fails to load).
              </p>
            </div>

            <div className="rounded-xl border border-[#ECE4DC] bg-[#FFFBF5] px-3.5 py-3 space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="audio-volume-slider"
                  className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#4C4340]"
                >
                  <Volume2 className="h-4 w-4 text-[#A97E2F]" aria-hidden="true" />
                  <span>Master Volume</span>
                </label>
                <span className="font-display text-[13px] font-bold text-[#8E0E22] tabular-nums">
                  {volume}%
                </span>
              </div>
              <input
                id="audio-volume-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-full accent-[#B8142C] cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-[#827874] tabular-nums">
                <span>0% (Silent)</span>
                <span>15% (Recommended)</span>
                <span>100%</span>
              </div>
            </div>
          </div>
        )}

        {feedback ? <StatusNotice tone={feedback.tone} message={feedback.message} /> : null}

        <div className="flex flex-col gap-2.5 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={handleTogglePreview}
            className={`press-tactile inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border px-4 text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
              previewing
                ? 'border-[#B8142C] bg-[#FDF2F3] text-[#8E0E22]'
                : 'border-[#D4AF37] bg-[#FFF9EE] text-[#7A5416] hover:bg-[#FCEEC8]'
            }`}
          >
            {previewing ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Stop Preview</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Preview</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={saving || loading}
            onClick={() => void handleSave()}
            className="press-tactile min-h-[46px] w-full rounded-xl bg-gradient-to-r from-[#B8142C] to-[#8E0E22] px-5 text-[13px] font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving Music Settings…' : 'Save Music Settings'}
          </button>

          {updatedAt ? (
            <p className="text-center text-[11px] text-[#827874]">
              Last saved: {new Date(updatedAt).toLocaleString('en-PH')}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
