import { describe, expect, test } from 'bun:test';
import { buildEntryPayload } from './entryPayload';

describe('buildEntryPayload', () => {
  const base = {
    title: '  Docs  ',
    content: '  Summary  ',
    tag_ids: ['t1'],
    collection_id: null,
    is_pinned: false,
    attachments: [],
  };

  test('editing a resource with untouched URL preserves it', () => {
    const payload = buildEntryPayload({
      ...base,
      type: 'resource',
      url: 'https://example.com/resource',
      urlTouched: false,
      existingEntry: { url: 'https://example.com/resource' },
    });
    expect(payload.url).toBe('https://example.com/resource');
    expect(payload.title).toBe('Docs');
  });

  test('editing a resource and explicitly clearing URL clears it', () => {
    const payload = buildEntryPayload({
      ...base,
      type: 'resource',
      url: '   ',
      urlTouched: true,
      existingEntry: { url: 'https://example.com/resource' },
    });
    expect(payload.url).toBe('');
  });

  test('editing a resource and changing URL updates it', () => {
    const payload = buildEntryPayload({
      ...base,
      type: 'resource',
      url: 'https://example.com/updated',
      urlTouched: true,
      existingEntry: { url: 'https://example.com/resource' },
    });
    expect(payload.url).toBe('https://example.com/updated');
  });

  test('switching an existing entry with URL to note preserves untouched URL', () => {
    const payload = buildEntryPayload({
      ...base,
      type: 'note',
      url: '',
      urlTouched: false,
      existingEntry: { url: 'https://example.com/keep-me' },
    });
    expect(payload.url).toBe('https://example.com/keep-me');
  });

  test('creating a new note sends empty URL string', () => {
    const payload = buildEntryPayload({
      ...base,
      type: 'note',
      url: 'https://ignored.example.com',
      urlTouched: true,
      existingEntry: null,
    });
    expect(payload.url).toBe('');
  });

  test('creating a bookmark sends trimmed URL', () => {
    const payload = buildEntryPayload({
      ...base,
      type: 'bookmark',
      url: '  https://example.com/bm  ',
      urlTouched: true,
      existingEntry: null,
    });
    expect(payload.url).toBe('https://example.com/bm');
  });
});
