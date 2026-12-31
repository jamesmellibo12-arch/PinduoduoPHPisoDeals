const DEVICE_ID_STORAGE_KEY = 'pdd_device_id';

function generateDeviceId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `pdd_${crypto.randomUUID()}`;
    }
  } catch {
    // Fallback below
  }
  const rand = Math.random().toString(36).slice(2, 12);
  const ts = Date.now().toString(36);
  return `pdd_${ts}_${rand}`;
}

/**
 * Returns a stable browser device identifier persisted in localStorage (`pdd_device_id`).
 * Used strictly as an advisory anti-abuse signal on referral invite review.
 */
export function getOrCreateDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY)?.trim();
    if (existing && existing.length >= 8) {
      return existing;
    }
    const created = generateDeviceId();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return generateDeviceId();
  }
}
