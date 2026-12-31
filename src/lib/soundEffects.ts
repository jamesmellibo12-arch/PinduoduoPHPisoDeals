/**
 * Zero-dependency Web Audio API engine for:
 * 1) Gentle warm ambient soundtrack loop (~0.06 master gain, pentatonic music-box + warm pad chords)
 * 2) Short crisp UI action chimes
 *
 * Strictly synced to the header Sound On/Off toggle and paused automatically
 * when the tab or app moves to the background via `visibilitychange`.
 */

const STORAGE_KEY = 'pdd_sound_enabled';
const AMBIENT_TARGET_GAIN = 0.058;
const STEP_INTERVAL_MS = 1050;

type SoundListener = (enabled: boolean) => void;

let audioCtx: AudioContext | null = null;
let unlocked = false;
let ambientMasterGain: GainNode | null = null;
let ambientFilter: BiquadFilterNode | null = null;
let ambientTimer: number | null = null;
let ambientStep = 0;
let ambientRunning = false;
const listeners = new Set<SoundListener>();

// Warm C-major pentatonic music-box notes (gentle, uplifting, non-fatiguing)
const PENTATONIC_MELODY: Array<number | null> = [
  523.25, // C5
  659.25, // E5
  783.99, // G5
  null,
  659.25, // E5
  587.33, // D5
  523.25, // C5
  null,
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  null,
  783.99, // G5
  659.25, // E5
  587.33, // D5
  null,
];

// Gentle warm pad chords every 8 steps (Fmaj7 → Cmaj7 → Dm7 → Cmaj7)
const WARM_PAD_CHORDS: number[][] = [
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [130.81, 196.0, 246.94, 329.63], // Cmaj7
  [146.83, 220.0, 261.63, 349.23], // Dm7
  [130.81, 196.0, 246.94, 329.63], // Cmaj7
];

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

function triggerPluckNote(ctx: AudioContext, dest: AudioNode, frequency: number): void {
  const now = ctx.currentTime;
  const duration = 1.65;

  const osc = ctx.createOscillator();
  const overtone = ctx.createOscillator();
  const noteGain = ctx.createGain();
  const overtoneGain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(frequency, now);

  overtone.type = 'triangle';
  overtone.frequency.setValueAtTime(frequency * 2, now);
  overtoneGain.gain.setValueAtTime(0.14, now);

  noteGain.gain.setValueAtTime(0.0001, now);
  noteGain.gain.linearRampToValueAtTime(0.42, now + 0.025);
  noteGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(noteGain);
  overtone.connect(overtoneGain);
  overtoneGain.connect(noteGain);
  noteGain.connect(dest);

  osc.start(now);
  overtone.start(now);
  osc.stop(now + duration + 0.05);
  overtone.stop(now + duration + 0.05);
}

function triggerWarmPadChord(ctx: AudioContext, dest: AudioNode, frequencies: number[]): void {
  const now = ctx.currentTime;
  const duration = (STEP_INTERVAL_MS * 8) / 1000 + 1.4;

  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.setValueAtTime(560, now);
  padFilter.connect(dest);

  const chordGain = ctx.createGain();
  chordGain.gain.setValueAtTime(0.0001, now);
  chordGain.gain.linearRampToValueAtTime(0.16, now + 1.4);
  chordGain.gain.setValueAtTime(0.14, now + duration - 2.0);
  chordGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  chordGain.connect(padFilter);

  frequencies.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
    // Gentle micro-detune for warm analog shimmer
    osc.detune.setValueAtTime(idx % 2 === 0 ? -3.5 : 3.5, now);
    osc.frequency.setValueAtTime(freq, now);
    osc.connect(chordGain);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  });
}

function scheduleAmbientStep(): void {
  if (!ambientRunning || !audioCtx || audioCtx.state !== 'running') return;
  if (!getSoundEnabled() || !isDocumentVisible()) {
    stopAmbientLoop(false);
    return;
  }

  try {
    const { filter } = ensureAmbientBus(audioCtx);
    const step = ambientStep;

    if (step % 8 === 0) {
      const chordIdx = Math.floor(step / 8) % WARM_PAD_CHORDS.length;
      triggerWarmPadChord(audioCtx, filter, WARM_PAD_CHORDS[chordIdx]);
    }

    const noteFreq = PENTATONIC_MELODY[step % PENTATONIC_MELODY.length];
    if (noteFreq) {
      triggerPluckNote(audioCtx, filter, noteFreq);
    }

    ambientStep = (step + 1) % 32;
  } catch {
    // Ignore transient Web Audio errors in restricted WebViews
  }
}

export function startAmbientLoop(): void {
  if (typeof window === 'undefined') return;
  if (!getSoundEnabled() || !isDocumentVisible()) return;
  if (!audioCtx || audioCtx.state === 'closed') return;

  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {
      // Ignore autoplay blocks until next gesture
    });
  }

  try {
    const { master } = ensureAmbientBus(audioCtx);
    const now = audioCtx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(AMBIENT_TARGET_GAIN, now, 0.35);

    if (ambientRunning) return;
    ambientRunning = true;

    scheduleAmbientStep();
    ambientTimer = window.setInterval(scheduleAmbientStep, STEP_INTERVAL_MS);
  } catch {
    // Ignore audio errors
  }
}

export function stopAmbientLoop(suspendContext = false): void {
  if (ambientTimer !== null) {
    window.clearInterval(ambientTimer);
    ambientTimer = null;
  }
  ambientRunning = false;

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

export function setSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors in restricted WebViews
  }
  if (enabled) {
    const ctx = unlockAudioContext();
    if (ctx && isDocumentVisible()) {
      startAmbientLoop();
    }
  } else {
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
    if (audioCtx.state === 'suspended' && getSoundEnabled()) {
      void audioCtx
        .resume()
        .then(() => {
          if (getSoundEnabled() && isDocumentVisible()) {
            startAmbientLoop();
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
    if (!getSoundEnabled()) return;
    const ctx = unlockAudioContext();
    if (ctx && ctx.state === 'running' && isDocumentVisible()) {
      startAmbientLoop();
      if (unlocked) {
        removeGestureListeners();
      }
    }
  };

  const handleVisibilityChange = () => {
    if (document.hidden) {
      stopAmbientLoop(true);
    } else if (getSoundEnabled() && unlocked) {
      const ctx = unlockAudioContext();
      if (ctx) {
        startAmbientLoop();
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

/** Cheerful rising coin-chime arpeggio for Daily Check-In points awards. */
export function playCheckInSound(): void {
  const ctx = readyContext();
  if (!ctx) return;
  try {
    playTone(ctx, 523.25, 0.0, 0.14, { type: 'triangle', volume: 0.09 }); // C5
    playTone(ctx, 659.25, 0.07, 0.16, { type: 'triangle', volume: 0.09 }); // E5
    playTone(ctx, 783.99, 0.14, 0.18, { type: 'triangle', volume: 0.1 }); // G5
    playTone(ctx, 1046.5, 0.22, 0.34, { type: 'sine', volume: 0.1 }); // C6
    playTone(ctx, 1567.98, 0.28, 0.26, { type: 'sine', volume: 0.05 }); // G6 sparkle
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
