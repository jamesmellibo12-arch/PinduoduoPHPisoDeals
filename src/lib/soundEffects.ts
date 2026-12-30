/**
 * Lightweight zero-dependency Web Audio API helper for short action-triggered cues.
 * Strictly NO continuous background music or looping soundtrack.
 */

const STORAGE_KEY = 'pdd_sound_enabled';

type SoundListener = (enabled: boolean) => void;

let audioCtx: AudioContext | null = null;
let unlocked = false;
const listeners = new Set<SoundListener>();

function getWindowAudioContext(): (typeof AudioContext) | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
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

export function setSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors in restricted WebViews
  }
  if (enabled) {
    unlockAudioContext();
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
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {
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
    unlockAudioContext();
    if (unlocked && audioCtx && audioCtx.state === 'running') {
      cleanup();
    }
  };

  const cleanup = () => {
    window.removeEventListener('pointerdown', handleGesture);
    window.removeEventListener('keydown', handleGesture);
    window.removeEventListener('touchstart', handleGesture);
  };

  window.addEventListener('pointerdown', handleGesture, { passive: true });
  window.addEventListener('touchstart', handleGesture, { passive: true });
  window.addEventListener('keydown', handleGesture, { passive: true });

  return cleanup;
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

