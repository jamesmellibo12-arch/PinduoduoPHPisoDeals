/**
 * Zero-dependency audio engine for:
 * 1) Admin-editable background music supporting 4 gentle Web Audio ambient presets
 *    AND an optional custom HTTPS audio file (.mp3, .ogg, .wav) with silent fallback.
 * 2) Short crisp UI action chimes.
 *
 * Respects:
 * - Admin `is_enabled`, `preset_key`, `custom_audio_url`, and `volume` (0–100)
 * - Member/user header Sound On/Off toggle (`localStorage`)
 * - Tab/app visibility (`visibilitychange` pauses automatically when backgrounded)
 */

import { type AppAudioSettings, type AudioPresetKey } from '../types/domain';

const STORAGE_KEY = 'pdd_sound_enabled';

export interface AudioPresetOption {
  key: AudioPresetKey;
  label: string;
  description: string;
}

export const AUDIO_PRESETS: AudioPresetOption[] = [
  {
    key: 'warm_chime',
    label: 'Warm Music Box',
    description: 'Gentle pentatonic chimes over a soft warm pad.',
  },
  {
    key: 'soft_piano',
    label: 'Soft Ambient Keys',
    description: 'Mellow electric-piano chords with a calm melody.',
  },
  {
    key: 'joyful_harp',
    label: 'Bright Festive Pluck',
    description: 'Light, uplifting harp arpeggios for celebrations.',
  },
  {
    key: 'peaceful_pad',
    label: 'Calm Worship Pad',
    description: 'Slow, soothing harmonic swells with zero sharp notes.',
  },
];

export const DEFAULT_AUDIO_SETTINGS: AppAudioSettings = {
  id: 1,
  is_enabled: true,
  preset_key: 'warm_chime',
  custom_audio_url: null,
  volume: 15,
};

type SoundListener = (enabled: boolean) => void;

let audioCtx: AudioContext | null = null;
let unlocked = false;
let ambientMasterGain: GainNode | null = null;
let ambientFilter: BiquadFilterNode | null = null;
let ambientTimer: number | null = null;
let ambientStep = 0;
let ambientRunning = false;

let activeSettings: AppAudioSettings = { ...DEFAULT_AUDIO_SETTINGS };
let previewSettingsOverride: AppAudioSettings | null = null;
let customAudioEl: HTMLAudioElement | null = null;
let customAudioFailedUrl: string | null = null;

const listeners = new Set<SoundListener>();

let deliveryAlarmTimer: number | null = null;
let deliveryAlarmActive = false;
let deliveryAlarmAutoplayCb: ((blocked: boolean) => void) | null = null;
let activeAlarmNodes: Array<{ osc: OscillatorNode; gain: GainNode }> = [];
const DELIVERY_ALARM_INTERVAL_MS = 2600;

interface PresetConfig {
  stepMs: number;
  filterHz: number;
  melody: Array<number | null>;
  chords: number[][];
  chordEverySteps: number;
  padGain: number;
  pluckGain: number;
  pluckDuration: number;
  pluckWave: OscillatorType;
  overtoneRatio: number;
  overtoneLevel: number;
}

const PRESET_CONFIGS: Record<AudioPresetKey, PresetConfig> = {
  warm_chime: {
    stepMs: 1050,
    filterHz: 1400,
    melody: [523.25, 659.25, 783.99, null, 659.25, 587.33, 523.25, null, 659.25, 783.99, 880.0, null, 783.99, 659.25, 587.33, null],
    chords: [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [146.83, 220.0, 261.63, 349.23], // Dm7
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
    ],
    chordEverySteps: 8,
    padGain: 0.16,
    pluckGain: 0.42,
    pluckDuration: 1.65,
    pluckWave: 'sine',
    overtoneRatio: 2,
    overtoneLevel: 0.14,
  },
  soft_piano: {
    stepMs: 1200,
    filterHz: 1100,
    melody: [392.0, null, 440.0, null, 523.25, null, 493.88, null, 392.0, null, 329.63, null, 349.23, null, 392.0, null],
    chords: [
      [130.81, 164.81, 196.0, 246.94], // Cmaj7
      [110.0, 164.81, 196.0, 261.63],  // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 349.23], // G7sus
    ],
    chordEverySteps: 4,
    padGain: 0.14,
    pluckGain: 0.44,
    pluckDuration: 2.1,
    pluckWave: 'triangle',
    overtoneRatio: 2,
    overtoneLevel: 0.06,
  },
  joyful_harp: {
    stepMs: 620,
    filterHz: 1950,
    melody: [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 587.33, 783.99, 880.0, 1046.5, 880.0, 659.25, 523.25, 659.25, 783.99, null],
    chords: [
      [261.63, 329.63, 392.0], // C
      [196.0, 246.94, 293.66], // G
      [220.0, 261.63, 329.63], // Am
      [174.61, 220.0, 261.63], // F
    ],
    chordEverySteps: 8,
    padGain: 0.1,
    pluckGain: 0.34,
    pluckDuration: 1.25,
    pluckWave: 'sine',
    overtoneRatio: 3,
    overtoneLevel: 0.09,
  },
  peaceful_pad: {
    stepMs: 1850,
    filterHz: 780,
    melody: [261.63, null, null, null, 329.63, null, null, null, 293.66, null, null, null, 246.94, null, null, null],
    chords: [
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [110.0, 164.81, 196.0, 246.94],  // Am9
      [146.83, 196.0, 246.94, 293.66], // G/D
    ],
    chordEverySteps: 4,
    padGain: 0.22,
    pluckGain: 0.2,
    pluckDuration: 3.1,
    pluckWave: 'sine',
    overtoneRatio: 2,
    overtoneLevel: 0.04,
  },
};

export function isValidCustomAudioUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    return /\.(mp3|ogg|wav)(\?.*)?$/i.test(parsed.pathname + parsed.search);
  } catch {
    return false;
  }
}

function getEffectiveSettings(): AppAudioSettings {
  return previewSettingsOverride ?? activeSettings;
}

function clampVolume(vol: number): number {
  if (!Number.isFinite(vol)) return 15;
  return Math.max(0, Math.min(100, Math.round(vol)));
}

function volumeToAmbientGain(volumePct: number): number {
  const normalized = clampVolume(volumePct) / 100;
  // Gentle curve: 15% ≈ 0.058 gain (soft & pleasant), 100% ≈ 0.36 gain (never harsh)
  return Math.max(0.0001, normalized * 0.38);
}

function volumeToHtmlAudioGain(volumePct: number): number {
  return Math.max(0, Math.min(1, clampVolume(volumePct) / 100));
}

function getWindowAudioContext(): (typeof AudioContext) | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

function isDocumentVisible(): boolean {
  if (typeof document === 'undefined') return true;
  return document.visibilityState !== 'hidden';
}

export function getSoundEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

function getPresetConfig(key: AudioPresetKey): PresetConfig {
  return PRESET_CONFIGS[key] ?? PRESET_CONFIGS.warm_chime;
}

function ensureAmbientBus(ctx: AudioContext): { master: GainNode; filter: BiquadFilterNode } {
  if (!ambientMasterGain || !ambientFilter || ambientMasterGain.context !== ctx) {
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, ctx.currentTime);
    filter.Q.setValueAtTime(0.6, ctx.currentTime);

    filter.connect(master);
    master.connect(ctx.destination);

    ambientMasterGain = master;
    ambientFilter = filter;
  }
  return { master: ambientMasterGain, filter: ambientFilter };
}

function triggerPluckNote(
  ctx: AudioContext,
  dest: AudioNode,
  frequency: number,
  cfg: PresetConfig,
): void {
  const now = ctx.currentTime;
  const duration = cfg.pluckDuration;

  const osc = ctx.createOscillator();
  const overtone = ctx.createOscillator();
  const noteGain = ctx.createGain();
  const overtoneGain = ctx.createGain();

  osc.type = cfg.pluckWave;
  osc.frequency.setValueAtTime(frequency, now);

  overtone.type = 'triangle';
  overtone.frequency.setValueAtTime(frequency * cfg.overtoneRatio, now);
  overtoneGain.gain.setValueAtTime(cfg.overtoneLevel, now);

  noteGain.gain.setValueAtTime(0.0001, now);
  noteGain.gain.linearRampToValueAtTime(cfg.pluckGain, now + 0.03);
  noteGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(noteGain);
  overtone.connect(overtoneGain);
  overtoneGain.connect(noteGain);
  noteGain.connect(dest);

  osc.start(now);
  overtone.start(now);
  osc.stop(now + duration + 0.06);
  overtone.stop(now + duration + 0.06);
}

function triggerWarmPadChord(
  ctx: AudioContext,
  dest: AudioNode,
  frequencies: number[],
  cfg: PresetConfig,
): void {
  const now = ctx.currentTime;
  const duration = (cfg.stepMs * cfg.chordEverySteps) / 1000 + 1.8;

  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.setValueAtTime(Math.min(620, cfg.filterHz), now);
  padFilter.connect(dest);

  const chordGain = ctx.createGain();
  chordGain.gain.setValueAtTime(0.0001, now);
  chordGain.gain.linearRampToValueAtTime(cfg.padGain, now + 1.4);
  chordGain.gain.setValueAtTime(cfg.padGain * 0.88, now + Math.max(1.6, duration - 2.0));
  chordGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  chordGain.connect(padFilter);

  frequencies.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
    osc.detune.setValueAtTime(idx % 2 === 0 ? -3.5 : 3.5, now);
    osc.frequency.setValueAtTime(freq, now);
    osc.connect(chordGain);
    osc.start(now);
    osc.stop(now + duration + 0.06);
  });
}

function stopCustomAudioElement(): void {
  if (!customAudioEl) return;
  try {
    customAudioEl.pause();
  } catch {
    // Ignore pause errors
  }
}

function startWebAudioPresetLoop(settings: AppAudioSettings): void {
  if (!audioCtx || audioCtx.state === 'closed') return;
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {
      // Ignore autoplay blocks until next gesture
    });
  }

  try {
    const cfg = getPresetConfig(settings.preset_key);
    const { master, filter } = ensureAmbientBus(audioCtx);
    const now = audioCtx.currentTime;
    filter.frequency.setTargetAtTime(cfg.filterHz, now, 0.2);
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(volumeToAmbientGain(settings.volume), now, 0.3);

    if (ambientTimer !== null) {
      window.clearInterval(ambientTimer);
      ambientTimer = null;
    }

    ambientRunning = true;
    const runStep = () => {
      if (!ambientRunning || !audioCtx || audioCtx.state !== 'running') return;
      const effective = getEffectiveSettings();
      if (!isDocumentVisible() || (!previewSettingsOverride && (!getSoundEnabled() || !effective.is_enabled))) {
        stopAmbientLoop(false);
        return;
      }

      try {
        const liveCfg = getPresetConfig(effective.preset_key);
        const bus = ensureAmbientBus(audioCtx);
        bus.filter.frequency.setTargetAtTime(liveCfg.filterHz, audioCtx.currentTime, 0.15);

        if (ambientStep % liveCfg.chordEverySteps === 0) {
          const chordIdx = Math.floor(ambientStep / liveCfg.chordEverySteps) % liveCfg.chords.length;
          triggerWarmPadChord(audioCtx, bus.filter, liveCfg.chords[chordIdx], liveCfg);
        }

        const noteFreq = liveCfg.melody[ambientStep % liveCfg.melody.length];
        if (noteFreq) {
          triggerPluckNote(audioCtx, bus.filter, noteFreq, liveCfg);
        }

        ambientStep = (ambientStep + 1) % 32;
      } catch {
        // Ignore transient Web Audio errors in restricted WebViews
      }
    };

    runStep();
    ambientTimer = window.setInterval(runStep, cfg.stepMs);
  } catch {
    // Ignore audio errors
  }
}

function tryStartCustomAudio(settings: AppAudioSettings, isPreview: boolean): boolean {
  const rawUrl = settings.custom_audio_url?.trim() ?? '';
  if (!isValidCustomAudioUrl(rawUrl) || customAudioFailedUrl === rawUrl) {
    return false;
  }

  try {
    if (!customAudioEl) {
      customAudioEl = new Audio();
      customAudioEl.loop = true;
      customAudioEl.preload = 'auto';
    }

    if (customAudioEl.src !== rawUrl) {
      customAudioEl.src = rawUrl;
    }
    customAudioEl.volume = volumeToHtmlAudioGain(settings.volume);

    customAudioEl.onerror = () => {
      customAudioFailedUrl = rawUrl;
      stopCustomAudioElement();
      // Fall back cleanly to built-in Web Audio preset with zero console errors
      const effective = getEffectiveSettings();
      if (isDocumentVisible() && (isPreview || (getSoundEnabled() && effective.is_enabled))) {
        startWebAudioPresetLoop(effective);
      }
    };

    const playPromise = customAudioEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Only mark failed & fall back if playback rejected for media/network error
        if (customAudioEl && customAudioEl.error) {
          customAudioFailedUrl = rawUrl;
          stopCustomAudioElement();
          const effective = getEffectiveSettings();
          if (isDocumentVisible() && (isPreview || (getSoundEnabled() && effective.is_enabled))) {
            startWebAudioPresetLoop(effective);
          }
        }
      });
    }
    return true;
  } catch {
    customAudioFailedUrl = rawUrl;
    return false;
  }
}

export function startAmbientLoop(forcePreview = false): void {
  if (typeof window === 'undefined') return;
  if (!isDocumentVisible()) return;

  const effective = getEffectiveSettings();
  if (!forcePreview && (!getSoundEnabled() || !effective.is_enabled)) {
    stopAmbientLoop(false);
    return;
  }

  if (clampVolume(effective.volume) === 0) {
    stopAmbientLoop(false);
    return;
  }

  // Try custom HTTPS audio URL first; otherwise use Web Audio preset
  if (tryStartCustomAudio(effective, forcePreview)) {
    // Stop Web Audio loop so both don't overlap
    if (ambientTimer !== null) {
      window.clearInterval(ambientTimer);
      ambientTimer = null;
    }
    ambientRunning = false;
    if (audioCtx && ambientMasterGain) {
      try {
        ambientMasterGain.gain.cancelScheduledValues(audioCtx.currentTime);
        ambientMasterGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.08);
      } catch {
        // Ignore errors
      }
    }
    return;
  }

  stopCustomAudioElement();
  startWebAudioPresetLoop(effective);
}

export function stopAmbientLoop(suspendContext = false): void {
  if (ambientTimer !== null) {
    window.clearInterval(ambientTimer);
    ambientTimer = null;
  }
  ambientRunning = false;
  stopCustomAudioElement();

  if (audioCtx && audioCtx.state !== 'closed' && ambientMasterGain) {
    try {
      const now = audioCtx.currentTime;
      ambientMasterGain.gain.cancelScheduledValues(now);
      ambientMasterGain.gain.setTargetAtTime(0.0001, now, 0.08);
    } catch {
      // Ignore audio errors
    }
  }

  if (suspendContext && audioCtx && audioCtx.state === 'running') {
    void audioCtx.suspend().catch(() => {
      // Ignore suspend errors
    });
  }
}

export function applyAudioSettings(next: AppAudioSettings): void {
  const prevUrl = activeSettings.custom_audio_url?.trim() ?? '';
  const nextUrl = next.custom_audio_url?.trim() ?? '';
  if (prevUrl !== nextUrl) {
    customAudioFailedUrl = null;
  }

  activeSettings = {
    ...DEFAULT_AUDIO_SETTINGS,
    ...next,
    volume: clampVolume(next.volume),
    custom_audio_url: nextUrl || null,
  };

  if (previewSettingsOverride) return;

  if (!activeSettings.is_enabled || !getSoundEnabled() || !isDocumentVisible()) {
    stopAmbientLoop(false);
    return;
  }

  if (unlocked) {
    // Restart smoothly so preset/URL/volume updates take effect immediately
    ambientStep = 0;
    startAmbientLoop(false);
  }
}

export function previewAudioSettings(next: AppAudioSettings): void {
  const nextUrl = next.custom_audio_url?.trim() ?? '';
  customAudioFailedUrl = null;
  previewSettingsOverride = {
    ...DEFAULT_AUDIO_SETTINGS,
    ...next,
    is_enabled: true,
    volume: clampVolume(next.volume),
    custom_audio_url: nextUrl || null,
  };
  unlocked = true;
  unlockAudioContext();
  ambientStep = 0;
  startAmbientLoop(true);
}

export function stopAudioPreview(): void {
  previewSettingsOverride = null;
  customAudioFailedUrl = null;
  if (activeSettings.is_enabled && getSoundEnabled() && isDocumentVisible() && unlocked) {
    ambientStep = 0;
    startAmbientLoop(false);
  } else {
    stopAmbientLoop(false);
  }
}

export function setSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors in restricted WebViews
  }
  if (enabled) {
    const ctx = unlockAudioContext();
    if (ctx && isDocumentVisible() && activeSettings.is_enabled) {
      startAmbientLoop(false);
    }
  } else {
    previewSettingsOverride = null;
    stopDeliveryAlarm();
    stopAmbientLoop(true);
  }
  listeners.forEach((fn) => fn(enabled));
}

export function subscribeSoundPreference(listener: SoundListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function unlockAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = getWindowAudioContext();
  if (!Ctx) return null;

  try {
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended' && (getSoundEnabled() || previewSettingsOverride)) {
      void audioCtx
        .resume()
        .then(() => {
          if (!isDocumentVisible()) return;
          if (previewSettingsOverride) {
            startAmbientLoop(true);
          } else if (getSoundEnabled() && activeSettings.is_enabled) {
            startAmbientLoop(false);
          }
        })
        .catch(() => {
          // Ignore autoplay restrictions silently
        });
    }
    unlocked = true;
    return audioCtx;
  } catch {
    return null;
  }
}

export function initSoundUnlockListeners(): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleGesture = () => {
    if (!getSoundEnabled() && !previewSettingsOverride) return;
    const ctx = unlockAudioContext();
    if (ctx && isDocumentVisible()) {
      if (previewSettingsOverride) {
        startAmbientLoop(true);
      } else if (activeSettings.is_enabled) {
        startAmbientLoop(false);
      }
      if (ctx.state === 'running') {
        removeGestureListeners();
      }
    }
  };

  const handleVisibilityChange = () => {
    if (document.hidden) {
      stopAmbientLoop(true);
    } else if (previewSettingsOverride) {
      startAmbientLoop(true);
    } else if (getSoundEnabled() && unlocked && activeSettings.is_enabled) {
      const ctx = unlockAudioContext();
      if (ctx) {
        startAmbientLoop(false);
      }
    }
  };

  const removeGestureListeners = () => {
    window.removeEventListener('pointerdown', handleGesture);
    window.removeEventListener('keydown', handleGesture);
    window.removeEventListener('touchstart', handleGesture);
  };

  window.addEventListener('pointerdown', handleGesture, { passive: true });
  window.addEventListener('touchstart', handleGesture, { passive: true });
  window.addEventListener('keydown', handleGesture, { passive: true });
  document.addEventListener('visibilitychange', handleVisibilityChange);

  return () => {
    removeGestureListeners();
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    stopAmbientLoop(false);
  };
}

function playTone(
  ctx: AudioContext,
  frequency: number,
  startOffsetSec: number,
  durationSec: number,
  options: { type?: OscillatorType; volume?: number; endFrequency?: number } = {},
): void {
  const { type = 'sine', volume = 0.08, endFrequency } = options;
  const now = ctx.currentTime + startOffsetSec;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);
  if (endFrequency) {
    osc.frequency.exponentialRampToValueAtTime(endFrequency, now + durationSec);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

function readyContext(): AudioContext | null {
  if (!getSoundEnabled()) return null;
  const ctx = unlockAudioContext();
  if (!ctx || ctx.state === 'closed') return null;
  return ctx;
}

/** Celebratory coin-sparkle fanfare for Daily Check-In surprise points awards. */
export function playCheckInSound(): void {
  const ctx = readyContext();
  if (!ctx) return;
  try {
    playTone(ctx, 523.25, 0.0, 0.15, { type: 'triangle', volume: 0.09 }); // C5
    playTone(ctx, 659.25, 0.06, 0.16, { type: 'triangle', volume: 0.09 }); // E5
    playTone(ctx, 783.99, 0.12, 0.18, { type: 'triangle', volume: 0.1 }); // G5
    playTone(ctx, 1046.5, 0.19, 0.36, { type: 'sine', volume: 0.11 }); // C6
    playTone(ctx, 1318.51, 0.25, 0.28, { type: 'sine', volume: 0.07 }); // E6 sparkle
    playTone(ctx, 1567.98, 0.31, 0.32, { type: 'sine', volume: 0.06 }); // G6 sparkle
    playTone(ctx, 2093.0, 0.37, 0.3, { type: 'sine', volume: 0.04 }); // C7 shimmer
  } catch {
    // Ignore audio errors on restricted devices
  }
}

/** Crisp uplifting chime for reward redemption confirmation. */
export function playRedeemSound(): void {
  const ctx = readyContext();
  if (!ctx) return;
  try {
    playTone(ctx, 587.33, 0.0, 0.16, { type: 'triangle', volume: 0.08 }); // D5
    playTone(ctx, 880.0, 0.09, 0.24, { type: 'sine', volume: 0.09 }); // A5
    playTone(ctx, 1174.66, 0.18, 0.36, { type: 'sine', volume: 0.08 }); // D6
  } catch {
    // Ignore audio errors
  }
}

/** Subtle short tactile blip when copying an Order ID or tracking number. */
export function playCopySound(): void {
  const ctx = readyContext();
  if (!ctx) return;
  try {
    playTone(ctx, 840, 0.0, 0.07, { type: 'sine', volume: 0.06, endFrequency: 1120 });
  } catch {
    // Ignore audio errors
  }
}

/** Gentle two-note bell chime when a new unread notification appears. */
export function playNotificationSound(): void {
  const ctx = readyContext();
  if (!ctx) return;
  try {
    playTone(ctx, 740, 0.0, 0.16, { type: 'sine', volume: 0.06 }); // F#5
    playTone(ctx, 987.77, 0.12, 0.28, { type: 'sine', volume: 0.06 }); // B5
  } catch {
    // Ignore audio errors
  }
}

/** Soft short pop when sending a message in Freedom Chat. */
export function playChatSendSound(): void {
  const ctx = readyContext();
  if (!ctx) return;
  try {
    playTone(ctx, 560, 0.0, 0.07, { type: 'sine', volume: 0.05, endFrequency: 820 });
  } catch {
    // Ignore audio errors
  }
}

/** Gentle subtle chime when a new Freedom Chat message arrives from another member. */
export function playChatReceiveSound(): void {
  const ctx = readyContext();
  if (!ctx) return;
  try {
    playTone(ctx, 660, 0.0, 0.09, { type: 'sine', volume: 0.045, endFrequency: 880 });
  } catch {
    // Ignore audio errors
  }
}

function stopDeliveryAlarmOscillators(): void {
  const nodes = activeAlarmNodes;
  activeAlarmNodes = [];
  for (const { osc, gain } of nodes) {
    try {
      gain.gain.cancelScheduledValues(0);
      gain.gain.value = 0;
    } catch {
      // Ignore gain cleanup errors
    }
    try {
      osc.stop();
    } catch {
      // Oscillator may already have ended
    }
    try {
      osc.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    try {
      gain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }
}

function scheduleAlarmBellTone(
  ctx: AudioContext,
  frequency: number,
  startOffsetSec: number,
  durationSec: number,
  options: { type?: OscillatorType; volume?: number } = {},
): void {
  const { type = 'sine', volume = 0.1 } = options;
  const now = ctx.currentTime + startOffsetSec;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  const entry = { osc, gain };
  activeAlarmNodes.push(entry);
  osc.onended = () => {
    const idx = activeAlarmNodes.indexOf(entry);
    if (idx !== -1) {
      activeAlarmNodes.splice(idx, 1);
    }
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  };

  osc.start(now);
  osc.stop(now + durationSec + 0.04);
}

/** Warm, attention-getting two-tone bell cadence for order delivery alerts. */
function triggerDeliveryAlarmCadence(ctx: AudioContext): void {
  if (!deliveryAlarmActive || !getSoundEnabled() || ctx.state !== 'running') return;
  try {
    // First warm bell chime (E5 + subtle octave shimmer)
    scheduleAlarmBellTone(ctx, 659.25, 0.0, 0.42, { type: 'triangle', volume: 0.1 });
    scheduleAlarmBellTone(ctx, 1318.51, 0.0, 0.28, { type: 'sine', volume: 0.04 });
    // Second uplifting bell chime (G#5 + B5 harmonic)
    scheduleAlarmBellTone(ctx, 830.61, 0.22, 0.52, { type: 'triangle', volume: 0.11 });
    scheduleAlarmBellTone(ctx, 987.77, 0.28, 0.48, { type: 'sine', volume: 0.07 });
    // Soft echo tap for clear parcel-arrival cadence
    scheduleAlarmBellTone(ctx, 1046.5, 0.54, 0.46, { type: 'sine', volume: 0.085 });
  } catch {
    // Ignore audio synthesis errors in restricted WebViews
  }
}

function ensureAlarmContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = getWindowAudioContext();
  if (!Ctx) return null;
  try {
    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new Ctx();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/**
 * Starts a repeating gentle Web Audio delivery alarm chime every 2.6 seconds.
 * Respects the header Sound On/Off toggle and notifies `onAutoplayBlocked` if
 * the browser blocks audio before the first user gesture.
 */
export function startDeliveryAlarm(options?: {
  onAutoplayBlocked?: (blocked: boolean) => void;
}): boolean {
  if (typeof window === 'undefined') return false;

  if (deliveryAlarmTimer !== null) {
    window.clearInterval(deliveryAlarmTimer);
    deliveryAlarmTimer = null;
  }
  stopDeliveryAlarmOscillators();

  deliveryAlarmAutoplayCb = options?.onAutoplayBlocked ?? null;

  if (!getSoundEnabled()) {
    deliveryAlarmActive = false;
    deliveryAlarmAutoplayCb?.(false);
    return false;
  }

  const ctx = ensureAlarmContext();
  if (!ctx) {
    deliveryAlarmActive = false;
    deliveryAlarmAutoplayCb?.(false);
    return false;
  }

  deliveryAlarmActive = true;

  const fireCadence = () => {
    if (!deliveryAlarmActive || !getSoundEnabled()) {
      stopDeliveryAlarm();
      return;
    }
    const currentCtx = ensureAlarmContext();
    if (!currentCtx) return;

    if (currentCtx.state !== 'running') {
      deliveryAlarmAutoplayCb?.(true);
      void currentCtx
        .resume()
        .then(() => {
          if (!deliveryAlarmActive || !getSoundEnabled()) return;
          if (currentCtx.state === 'running') {
            deliveryAlarmAutoplayCb?.(false);
            triggerDeliveryAlarmCadence(currentCtx);
          }
        })
        .catch(() => {
          if (deliveryAlarmActive) {
            deliveryAlarmAutoplayCb?.(true);
          }
        });
      return;
    }

    deliveryAlarmAutoplayCb?.(false);
    triggerDeliveryAlarmCadence(currentCtx);
  };

  fireCadence();
  deliveryAlarmTimer = window.setInterval(fireCadence, DELIVERY_ALARM_INTERVAL_MS);
  return true;
}

/** Attempts to resume AudioContext from a user gesture and ring the active delivery alarm immediately. */
export function unlockAndTriggerDeliveryAlarm(): boolean {
  if (!deliveryAlarmActive || !getSoundEnabled()) return false;
  const ctx = ensureAlarmContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'running') {
      deliveryAlarmAutoplayCb?.(false);
      triggerDeliveryAlarmCadence(ctx);
      return true;
    }
    void ctx
      .resume()
      .then(() => {
        if (!deliveryAlarmActive || !getSoundEnabled()) return;
        if (ctx.state === 'running') {
          deliveryAlarmAutoplayCb?.(false);
          triggerDeliveryAlarmCadence(ctx);
        }
      })
      .catch(() => {
        if (deliveryAlarmActive) {
          deliveryAlarmAutoplayCb?.(true);
        }
      });
    return true;
  } catch {
    return false;
  }
}

/** Plays a single warm two-tone bell chime for non-alarm order status updates. */
export function playDeliveryStatusChime(options?: {
  onAutoplayBlocked?: (blocked: boolean) => void;
}): boolean {
  if (typeof window === 'undefined') return false;
  stopDeliveryAlarm();

  if (!getSoundEnabled()) {
    options?.onAutoplayBlocked?.(false);
    return false;
  }

  const ctx = ensureAlarmContext();
  if (!ctx) {
    options?.onAutoplayBlocked?.(false);
    return false;
  }

  const playOnce = () => {
    if (!getSoundEnabled() || ctx.state !== 'running') return;
    try {
      scheduleAlarmBellTone(ctx, 659.25, 0.0, 0.36, { type: 'triangle', volume: 0.085 });
      scheduleAlarmBellTone(ctx, 880.0, 0.16, 0.42, { type: 'sine', volume: 0.075 });
      options?.onAutoplayBlocked?.(false);
    } catch {
      // Ignore synthesis errors in restricted WebViews
    }
  };

  if (ctx.state !== 'running') {
    options?.onAutoplayBlocked?.(true);
    void ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running' && getSoundEnabled()) {
          playOnce();
        }
      })
      .catch(() => {
        options?.onAutoplayBlocked?.(true);
      });
    return true;
  }

  playOnce();
  return true;
}

/** Stops the delivery alarm timer and cuts off any active alarm oscillator immediately. */
export function stopDeliveryAlarm(): void {
  deliveryAlarmActive = false;
  deliveryAlarmAutoplayCb = null;
  if (deliveryAlarmTimer !== null) {
    window.clearInterval(deliveryAlarmTimer);
    deliveryAlarmTimer = null;
  }
  stopDeliveryAlarmOscillators();
}

/**
 * Unlocks/resumes Web Audio and plays a joyful celebratory crimson-and-gold
 * fanfare arpeggio whenever an order is placed (respects header Sound toggle).
 */
export function playOrderCelebrationSound(): void {
  if (typeof window === 'undefined' || !getSoundEnabled()) return;
  const ctx = ensureAlarmContext();
  if (!ctx) return;

  const triggerFanfare = () => {
    if (!getSoundEnabled() || ctx.state !== 'running') return;
    try {
      // Joyful bright major-9th celebratory fanfare chime
      scheduleAlarmBellTone(ctx, 523.25, 0.0, 0.24, { type: 'triangle', volume: 0.09 }); // C5
      scheduleAlarmBellTone(ctx, 659.25, 0.09, 0.24, { type: 'triangle', volume: 0.09 }); // E5
      scheduleAlarmBellTone(ctx, 783.99, 0.18, 0.28, { type: 'triangle', volume: 0.1 }); // G5
      scheduleAlarmBellTone(ctx, 1046.5, 0.28, 0.58, { type: 'sine', volume: 0.11 }); // C6
      scheduleAlarmBellTone(ctx, 1318.51, 0.34, 0.62, { type: 'sine', volume: 0.08 }); // E6
      scheduleAlarmBellTone(ctx, 1567.98, 0.42, 0.72, { type: 'sine', volume: 0.065 }); // G6
    } catch {
      // Ignore synthesis failures in restricted WebViews
    }
  };

  try {
    if (ctx.state === 'running') {
      triggerFanfare();
    } else {
      void ctx
        .resume()
        .then(() => {
          triggerFanfare();
        })
        .catch(() => {
          // Ignore autoplay rejections
        });
    }
  } catch {
    // Ignore audio context errors
  }
}

/**
 * Plays a joyful celebratory Web Audio fanfare chime with sparkling high harmonics
 * immediately after a member successfully claims a gift code.
 */
export function playGiftCodeCelebrationSound(): void {
  if (typeof window === 'undefined' || !getSoundEnabled()) return;
  const ctx = ensureAlarmContext();
  if (!ctx) return;

  const trigger = () => {
    if (!getSoundEnabled() || ctx.state !== 'running') return;
    try {
      // Bright triumphant rising fanfare + shimmer sparkle notes
      scheduleAlarmBellTone(ctx, 587.33, 0.0, 0.22, { type: 'triangle', volume: 0.095 }); // D5
      scheduleAlarmBellTone(ctx, 739.99, 0.08, 0.22, { type: 'triangle', volume: 0.095 }); // F#5
      scheduleAlarmBellTone(ctx, 880.0, 0.16, 0.26, { type: 'triangle', volume: 0.105 }); // A5
      scheduleAlarmBellTone(ctx, 1174.66, 0.26, 0.56, { type: 'sine', volume: 0.115 }); // D6
      scheduleAlarmBellTone(ctx, 1479.98, 0.32, 0.6, { type: 'sine', volume: 0.085 }); // F#6
      scheduleAlarmBellTone(ctx, 1760.0, 0.4, 0.72, { type: 'sine', volume: 0.07 }); // A6
      scheduleAlarmBellTone(ctx, 2349.32, 0.48, 0.64, { type: 'sine', volume: 0.045 }); // D7 sparkle
    } catch {
      // Ignore synthesis failures in restricted WebViews
    }
  };

  try {
    if (ctx.state === 'running') {
      trigger();
    } else {
      void ctx
        .resume()
        .then(() => {
          trigger();
        })
        .catch(() => {
          // Ignore autoplay rejections
        });
    }
  } catch {
    // Ignore audio context errors
  }
}

/**
 * Plays a crisp, dignified royal bell chime when an Official Admin Announcement
 * notification modal appears (respects header Sound toggle).
 */
export function playAnnouncementBellSound(): void {
  if (typeof window === 'undefined' || !getSoundEnabled()) return;
  const ctx = ensureAlarmContext();
  if (!ctx) return;

  const trigger = () => {
    if (!getSoundEnabled() || ctx.state !== 'running') return;
    try {
      // Warm dignified double royal brass/crystal bell resonance
      scheduleAlarmBellTone(ctx, 698.46, 0.0, 0.42, { type: 'sine', volume: 0.09 }); // F5
      scheduleAlarmBellTone(ctx, 1396.91, 0.0, 0.3, { type: 'sine', volume: 0.045 }); // F6 overtone
      scheduleAlarmBellTone(ctx, 1046.5, 0.18, 0.58, { type: 'sine', volume: 0.1 }); // C6
      scheduleAlarmBellTone(ctx, 2093.0, 0.18, 0.42, { type: 'sine', volume: 0.04 }); // C7 sparkle
    } catch {
      // Ignore synthesis failures in restricted WebViews
    }
  };

  try {
    if (ctx.state === 'running') {
      trigger();
    } else {
      void ctx
        .resume()
        .then(() => {
          trigger();
        })
        .catch(() => {
          // Ignore autoplay rejections
        });
    }
  } catch {
    // Ignore audio context errors
  }
}

