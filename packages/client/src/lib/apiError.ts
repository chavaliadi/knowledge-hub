export interface ApiErrorDetail {
  path?: string;
  message?: string;
}

interface ApiErrorPayload {
  error?: unknown;
  message?: unknown;
  details?: unknown;
}

function formatDetails(details: unknown): string {
  if (!Array.isArray(details) || details.length === 0) return '';
  const parts = details
    .map((item) => {
      if (!item || typeof item !== 'object') return '';
      const d = item as ApiErrorDetail;
      const msg = typeof d.message === 'string' ? d.message.trim() : '';
      const path = typeof d.path === 'string' ? d.path.trim() : '';
      if (path && msg) return `${path}: ${msg}`;
      return msg || path;
    })
    .filter(Boolean);
  return parts.join('; ');
}

/**
 * Parses a failed HTTP response body into a human-readable error message.
 * Handles structured `{ error, details }` JSON, plain JSON, HTML/text bodies, and empty bodies.
 */
export function parseApiErrorBody(rawBody: string, status: number, statusText = ''): string {
  const fallback = statusText.trim()
    ? `Request failed (${status} ${statusText.trim()})`
    : `Request failed (HTTP ${status})`;

  const trimmed = rawBody.trim();
  if (!trimmed) return fallback;

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object') {
      const payload = parsed as ApiErrorPayload;
      const base =
        typeof payload.error === 'string' && payload.error.trim()
          ? payload.error.trim()
          : typeof payload.message === 'string' && payload.message.trim()
          ? payload.message.trim()
          : '';
      const detailText = formatDetails(payload.details);

      if (base && detailText) return `${base}: ${detailText}`;
      if (base) return base;
      if (detailText) return detailText;
    }
  } catch {
    // Non-JSON body (e.g., proxy HTML 502 page) — fall through to sanitized text handling
  }

  // Avoid dumping raw HTML markup into the UI
  if (trimmed.startsWith('<') || /<html[\s>]/i.test(trimmed)) {
    return fallback;
  }

  return trimmed.length > 200 ? `${trimmed.slice(0, 200)}...` : trimmed;
}

export async function createApiError(res: Response): Promise<Error> {
  let body = '';
  try {
    body = await res.text();
  } catch {
    body = '';
  }
  return new Error(parseApiErrorBody(body, res.status, res.statusText));
}

export function formatClientRequestError(err: unknown): Error {
  if (err instanceof Error) {
    if (err.name === 'TypeError' && /fetch|network/i.test(err.message)) {
      return new Error('Network error. Please check your connection and try again.');
    }
    return err;
  }
  return new Error('Unexpected request error.');
}
