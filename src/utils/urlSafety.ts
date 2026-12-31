/**
 * Validates user- or database-supplied external URLs strictly via `new URL(...)`.
 * Blocks `javascript:`, `data:`, `vbscript:`, and relative/malformed strings.
 */
export function sanitizeExternalUrl(
  raw?: string | null,
  options: { httpsOnly?: boolean } = {},
): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const allowed = options.httpsOnly
      ? parsed.protocol === 'https:'
      : parsed.protocol === 'https:' || parsed.protocol === 'http:';
    if (!allowed || !parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
