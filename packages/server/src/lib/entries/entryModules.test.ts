import { describe, expect, test } from 'bun:test';
import { getEntryEmbedText } from './entryAiPipeline';
import { diffAttachments } from './entryAttachments';
import { selectRelatedIds, sortRelatedEntries } from './entryQueries';
import type { FormattedEntry } from '../../types/db';

function makeEntry(id: string): FormattedEntry {
  return {
    id,
    user_id: 'u1',
    title: `Entry ${id}`,
    content: null,
    type: 'note',
    url: null,
    is_favorite: false,
    collection_id: null,
    collection_name: null,
    is_pinned: false,
    embedding: null,
    summary: null,
    ai_tags: null,
    domains: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    tags: [],
    attachments: [],
  };
}

describe('entries module pure helpers', () => {
  test('getEntryEmbedText formats title, type, and nullable content', () => {
    expect(getEntryEmbedText('Redis', 'note', 'Streams')).toBe(
      'Title: Redis\nType: note\nContent: Streams'
    );
    expect(getEntryEmbedText('Empty', 'bookmark', null)).toBe(
      'Title: Empty\nType: bookmark\nContent: '
    );
  });

  test('diffAttachments separates removed and newly added attachments by file_path', () => {
    const existing = [
      { id: 'a1', file_path: 'u1/keep.pdf' },
      { id: 'a2', file_path: 'u1/remove.pdf' },
    ];
    const incoming = [
      { file_path: 'u1/keep.pdf', file_name: 'keep.pdf', file_size: 100, mime_type: 'application/pdf' },
      { file_path: 'u1/new.png', file_name: 'new.png', file_size: 200, mime_type: 'image/png' },
    ];

    const diff = diffAttachments(existing, incoming);
    expect(diff.toDelete).toEqual([{ id: 'a2', file_path: 'u1/remove.pdf' }]);
    expect(diff.toInsert.map((a) => a.file_path)).toEqual(['u1/new.png']);
  });

  test('selectRelatedIds excludes self and caps result length', () => {
    const matches = [
      { id: 'self', similarity: 1 },
      { id: 'e1', similarity: 0.9 },
      { id: 'e2', similarity: 0.85 },
      { id: 'e3', similarity: 0.8 },
    ];
    expect(selectRelatedIds(matches, 'self', 2)).toEqual(['e1', 'e2']);
  });

  test('sortRelatedEntries attaches similarity scores and orders descending', () => {
    const entries = [makeEntry('low'), makeEntry('high')];
    const scores = new Map([
      ['low', 0.76],
      ['high', 0.94],
    ]);
    const sorted = sortRelatedEntries(entries, scores);
    expect(sorted.map((e) => e.id)).toEqual(['high', 'low']);
    expect(sorted[0]?.similarity).toBe(0.94);
  });
});
