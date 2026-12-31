import { describe, expect, test } from 'bun:test';
import { formatRelativeFetchTime, formatSourceErrorReason } from './sourceStatus';

describe('formatSourceErrorReason', () => {
  test('maps known reason codes to plain language', () => {
    expect(formatSourceErrorReason('blocked_url')).toContain('blocked');
    expect(formatSourceErrorReason('blocked_address')).toContain('private');
    expect(formatSourceErrorReason('dns_failed')).toContain('resolve');
    expect(formatSourceErrorReason('too_many_redirects')).toContain('redirects');
    expect(formatSourceErrorReason('timeout')).toContain('too long');
    expect(formatSourceErrorReason('too_large')).toContain('2 MB');
    expect(formatSourceErrorReason('unsupported_type')).toContain('unsupported');
    expect(formatSourceErrorReason('extract_empty')).toContain('no readable text');
  });

  test('formats http status codes and unknown fallbacks', () => {
    expect(formatSourceErrorReason('http_404')).toBe('site returned HTTP 404');
    expect(formatSourceErrorReason('http_503')).toBe('site returned HTTP 503');
    expect(formatSourceErrorReason(null)).toBe('unknown error');
  });
});

describe('formatRelativeFetchTime', () => {
  const now = Date.parse('2026-12-31T12:00:00.000Z');
  test('formats minutes, hours, and days', () => {
    expect(formatRelativeFetchTime('2026-12-31T11:59:45.000Z', now)).toBe('just now');
    expect(formatRelativeFetchTime('2026-12-31T11:45:00.000Z', now)).toBe('15m ago');
    expect(formatRelativeFetchTime('2026-12-31T09:00:00.000Z', now)).toBe('3h ago');
    expect(formatRelativeFetchTime('2026-12-28T12:00:00.000Z', now)).toBe('3d ago');
  });
});
