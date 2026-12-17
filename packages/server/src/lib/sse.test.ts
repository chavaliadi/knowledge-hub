import { describe, expect, test } from 'bun:test';
import { formatSseData, sendSseError } from './sse';

describe('SSE helper', () => {
  test('formatSseData serializes JSON as a single SSE frame', () => {
    expect(formatSseData({ error: 'boom' })).toBe('data: {"error":"boom"}\n\n');
    expect(formatSseData({ text: 'hello' })).toBe('data: {"text":"hello"}\n\n');
  });

  test('sendSseError writes error frame and ends response', () => {
    const chunks: string[] = [];
    let ended = false;
    const mockRes = {
      get writableEnded() {
        return ended;
      },
      write(chunk: string) {
        chunks.push(chunk);
        return true;
      },
      end() {
        ended = true;
      },
    };

    sendSseError(mockRes, 'Failed to compute query embedding.');
    expect(chunks).toEqual(['data: {"error":"Failed to compute query embedding."}\n\n']);
    expect(ended).toBe(true);

    // Calling again after end is a safe no-op
    sendSseError(mockRes, 'Duplicate error');
    expect(chunks.length).toBe(1);
  });
});
