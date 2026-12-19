/**
 * Returns the URL only when it parses with an http: or https: protocol; otherwise returns null.
 * Use before rendering any user-supplied or stored URL inside `<a href={...}>`.
 */
export function safeUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}
