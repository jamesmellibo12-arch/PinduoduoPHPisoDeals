const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/**
 * Formats an ISO date string (`YYYY-MM-DD`) cleanly without timezone shifts
 * (e.g. `"1998-05-14"` -> `"May 14, 1998"`).
 */
export function formatBirthdayDisplay(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const monthIdx = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31 && year >= 1900) {
      return `${MONTH_NAMES[monthIdx]} ${day}, ${year}`;
    }
  }

  try {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return trimmed;
    return parsed.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return trimmed;
  }
}

/**
 * Normalizes a birthday value for `<input type="date" />` (`YYYY-MM-DD`).
 */
export function toDateInputValue(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
  return match ? match[1] : '';
}
