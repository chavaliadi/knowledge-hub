const REASON_MESSAGES: Record<string, string> = {
  blocked_url: 'URL is blocked by security policy',
  blocked_address: 'address points to a private or restricted network',
  dns_failed: 'could not resolve the domain name',
  too_many_redirects: 'too many redirects',
  timeout: 'the page took too long to respond',
  too_large: 'page exceeded the 2 MB size limit',
  unsupported_type: 'unsupported content type (only HTML and plain text are fetched)',
  network_error: 'network error while contacting the site',
  extract_empty: 'no readable text was found on the page',
};

export function formatSourceErrorReason(reason?: string | null): string {
  if (!reason) return 'unknown error';
  const mapped = REASON_MESSAGES[reason];
  if (mapped) return mapped;
  if (/^http_\d{3}$/.test(reason)) {
    return `site returned HTTP ${reason.slice(5)}`;
  }
  return reason;
}

export function formatRelativeFetchTime(iso?: string | null, nowMs: number = Date.now()): string {
  if (!iso) return 'recently';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'recently';
  const diffMins = Math.floor((nowMs - ts) / 60_000);
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
