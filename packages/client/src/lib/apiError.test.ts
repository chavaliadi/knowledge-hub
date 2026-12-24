import { describe, expect, test } from 'bun:test';
import { createApiError, formatClientRequestError, parseApiErrorBody } from './apiError';

describe('apiError helpers', () => {
  test('formats structured validation error JSON with details', () => {
    const body = JSON.stringify({
      error: 'Validation failed',
      details: [{ path: 'url', message: 'URL must use http:// or https:// protocol' }],
    });
    expect(parseApiErrorBody(body, 400, 'Bad Request')).toBe(
      'Validation failed: url: URL must use http:// or https:// protocol'
    );
  });

  test('formats JSON error without details', () => {
    const body = JSON.stringify({ error: 'Entry not found' });
    expect(parseApiErrorBody(body, 404, 'Not Found')).toBe('Entry not found');
  });

  test('returns clean fallback for HTML 502 error page', () => {
    const html = '<!DOCTYPE html><html><body><h1>502 Bad Gateway</h1></body></html>';
    expect(parseApiErrorBody(html, 502, 'Bad Gateway')).toBe('Request failed (502 Bad Gateway)');
  });

  test('returns clean fallback for empty body', () => {
    expect(parseApiErrorBody('', 500, 'Internal Server Error')).toBe(
      'Request failed (500 Internal Server Error)'
    );
    expect(parseApiErrorBody('   ', 429)).toBe('Request failed (HTTP 429)');
  });

  test('handles plain text body and truncates overly long text', () => {
    expect(parseApiErrorBody('Rate limit exceeded', 429)).toBe('Rate limit exceeded');
    const longText = 'x'.repeat(250);
    expect(parseApiErrorBody(longText, 500).length).toBe(203);
  });

  test('createApiError reads Response text into an Error', async () => {
    const res = new Response(
      JSON.stringify({
        error: 'Validation failed',
        details: [{ path: 'title', message: 'Title is required' }],
      }),
      { status: 400, statusText: 'Bad Request' }
    );
    const err = await createApiError(res);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('Validation failed: title: Title is required');
  });

  test('formatClientRequestError translates network fetch failure', () => {
    const err = formatClientRequestError(new TypeError('Failed to fetch'));
    expect(err.message).toBe('Network error. Please check your connection and try again.');

    const existing = new Error('Validation failed: bad url');
    expect(formatClientRequestError(existing)).toBe(existing);
  });
});
