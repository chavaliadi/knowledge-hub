import { describe, expect, test } from 'bun:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createEntry, updateEntry } from '../entries/entryWrite';
import { ENTRY_LIST_SELECT } from '../entries/entryQueries';
import { rebuildEntryChunks } from '../chunks';
import type { IngestSourceFields } from './ingestUrl';
import type { ChunksDbClient } from '../../types/db';

interface RecordedDb {
  insertedRow: Record<string, unknown> | null;
  updatedPayload: Record<string, unknown> | null;
  existingRow: Record<string, unknown> | null;
}

function makeMockSupabase(existingRow: Record<string, unknown> | null = null): {
  supabase: SupabaseClient;
  recorded: RecordedDb;
} {
  const recorded: RecordedDb = {
    insertedRow: null,
    updatedPayload: null,
    existingRow,
  };

  const fullRow = () => ({
    id: 'entry-1',
    user_id: 'user-1',
    title: 'Sample',
    content: null,
    type: 'bookmark',
    url: 'https://example.com/a',
    is_favorite: false,
    collection_id: null,
    is_pinned: false,
    embedding: null,
    summary: null,
    ai_tags: null,
    domains: null,
    created_at: '2026-12-31T00:00:00.000Z',
    updated_at: '2026-12-31T00:00:00.000Z',
    entry_tags: [],
    collections: null,
    attachments: [],
    ...(recorded.insertedRow || {}),
    ...(recorded.updatedPayload || {}),
  });

  const client = {
    from(table: string) {
      if (table === 'entries') {
        return {
          insert(row: Record<string, unknown>) {
            recorded.insertedRow = row;
            return {
              select() {
                return {
                  async single() {
                    return { data: fullRow(), error: null };
                  },
                };
              },
            };
          },
          update(payload: Record<string, unknown>) {
            recorded.updatedPayload = payload;
            return {
              eq() {
                return {
                  eq() {
                    return {
                      select() {
                        return {
                          async maybeSingle() {
                            return { data: fullRow(), error: null };
                          },
                        };
                      },
                    };
                  },
                };
              },
            };
          },
          select() {
            const chain = {
              eq() {
                return chain;
              },
              async maybeSingle() {
                return { data: recorded.existingRow ?? fullRow(), error: null };
              },
            };
            return chain;
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return { supabase: client as unknown as SupabaseClient, recorded };
}

const OK_SOURCE: IngestSourceFields = {
  source_content: 'Readable page content about vector indexes.',
  source_hash: 'abc123',
  source_fetched_at: '2026-12-31T00:00:00.000Z',
  source_status: 'ok',
  source_error: null,
  source_truncated: false,
};

describe('URL ingestion write path', () => {
  test('bookmark with URL stores source fields and passes sourceContent to chunk rebuild', async () => {
    const { supabase, recorded } = makeMockSupabase();
    let seenSourceContent: string | null | undefined;
    let ingestCalls = 0;

    const result = await createEntry(
      supabase,
      'user-1',
      {
        title: 'Vector Indexes',
        content: '',
        type: 'bookmark',
        url: 'https://example.com/hnsw',
        tag_ids: [],
        collection_id: null,
        is_pinned: false,
      },
      {
        isUrlIngestEnabled: () => true,
        ingestUrl: async () => {
          ingestCalls += 1;
          return OK_SOURCE;
        },
        generateAiMetadata: async () => ({}),
        rebuildDerivedData: async (_sb, _id, _uid, _t, _ty, _c, _att, _phase, sourceContent) => {
          seenSourceContent = sourceContent;
        },
      }
    );

    expect(result.status).toBe(201);
    expect(ingestCalls).toBe(1);
    expect(recorded.insertedRow?.source_status).toBe('ok');
    expect(recorded.insertedRow?.source_hash).toBe('abc123');
    expect(recorded.insertedRow?.source_content).toBe(OK_SOURCE.source_content);
    expect(seenSourceContent).toBe(OK_SOURCE.source_content);
  });

  test('fetch failure still saves the entry with source_status failed', async () => {
    const { supabase, recorded } = makeMockSupabase();

    const result = await createEntry(
      supabase,
      'user-1',
      {
        title: 'Blocked Local',
        content: '',
        type: 'bookmark',
        url: 'http://localhost:3000',
        tag_ids: [],
        collection_id: null,
        is_pinned: false,
      },
      {
        isUrlIngestEnabled: () => true,
        ingestUrl: async () => ({
          source_content: null,
          source_hash: null,
          source_fetched_at: '2026-12-31T00:00:00.000Z',
          source_status: 'failed',
          source_error: 'blocked_url',
          source_truncated: false,
        }),
        generateAiMetadata: async () => ({}),
        rebuildDerivedData: async () => {},
      }
    );

    expect(result.status).toBe(201);
    expect(recorded.insertedRow?.source_status).toBe('failed');
    expect(recorded.insertedRow?.source_error).toBe('blocked_url');
    expect(recorded.insertedRow?.source_content).toBeNull();
  });

  test('does nothing when URL_INGEST_ENABLED is false', async () => {
    const { supabase, recorded } = makeMockSupabase();
    let ingestCalls = 0;

    const result = await createEntry(
      supabase,
      'user-1',
      {
        title: 'Disabled Flag',
        content: '',
        type: 'resource',
        url: 'https://example.com/page',
        tag_ids: [],
        collection_id: null,
        is_pinned: false,
      },
      {
        isUrlIngestEnabled: () => false,
        ingestUrl: async () => {
          ingestCalls += 1;
          return OK_SOURCE;
        },
        generateAiMetadata: async () => ({}),
        rebuildDerivedData: async () => {},
      }
    );

    expect(result.status).toBe(201);
    expect(ingestCalls).toBe(0);
    expect(recorded.insertedRow?.source_status).toBeUndefined();
  });

  test('does not re-fetch when URL is unchanged on update', async () => {
    const { supabase } = makeMockSupabase({
      id: 'entry-1',
      title: 'Existing',
      type: 'bookmark',
      content: 'old',
      url: 'https://example.com/same',
      source_content: 'existing page text',
      attachments: [],
    });
    let ingestCalls = 0;

    const result = await updateEntry(
      supabase,
      'user-1',
      'entry-1',
      { title: 'Renamed', url: 'https://example.com/same' },
      {
        isUrlIngestEnabled: () => true,
        ingestUrl: async () => {
          ingestCalls += 1;
          return OK_SOURCE;
        },
        generateAiMetadata: async () => ({}),
        rebuildDerivedData: async () => {},
      }
    );

    expect(result.status).toBe(200);
    expect(ingestCalls).toBe(0);
  });

  test('re-fetches when URL changes on update', async () => {
    const { supabase, recorded } = makeMockSupabase({
      id: 'entry-1',
      title: 'Existing',
      type: 'bookmark',
      content: 'old',
      url: 'https://example.com/old',
      source_content: 'old page text',
      attachments: [],
    });
    let ingestCalls = 0;
    let seenSource: string | null | undefined;

    const result = await updateEntry(
      supabase,
      'user-1',
      'entry-1',
      { url: 'https://example.com/new' },
      {
        isUrlIngestEnabled: () => true,
        ingestUrl: async (target) => {
          ingestCalls += 1;
          expect(target).toBe('https://example.com/new');
          return OK_SOURCE;
        },
        generateAiMetadata: async () => ({}),
        rebuildDerivedData: async (_sb, _id, _uid, _t, _ty, _c, _att, _phase, sourceContent) => {
          seenSource = sourceContent;
        },
      }
    );

    expect(result.status).toBe(200);
    expect(ingestCalls).toBe(1);
    expect(recorded.updatedPayload?.source_status).toBe('ok');
    expect(seenSource).toBe(OK_SOURCE.source_content);
  });

  test('list select string excludes source_content while keeping status fields', () => {
    const columns = ENTRY_LIST_SELECT.split(',').map((s) => s.trim());
    expect(columns).not.toContain('source_content');
    expect(columns).not.toContain('*');
    expect(columns).toContain('source_status');
    expect(columns).toContain('source_fetched_at');
    expect(columns).toContain('source_error');
    expect(columns).toContain('source_truncated');
  });

  test('rebuildEntryChunks prefixes source chunks with entry title', async () => {
    const insertedRows: Record<string, unknown>[] = [];
    const mockDb: ChunksDbClient = {
      from() {
        return {
          delete() {
            return {
              async eq() {
                return { error: null };
              },
            };
          },
          async insert(rows: Record<string, unknown>[]) {
            insertedRows.push(...rows);
            return { error: null };
          },
        };
      },
    };

    const sourceText = 'HNSW graphs allow fast approximate nearest neighbor search. '.repeat(25);
    await rebuildEntryChunks(
      mockDb,
      'entry-1',
      'user-1',
      'HNSW Deep Dive',
      'bookmark',
      'Short note',
      '',
      { embedFn: async () => new Array(768).fill(0.1) },
      sourceText
    );

    expect(insertedRows.length).toBeGreaterThanOrEqual(2);
    const sourceRows = insertedRows.slice(1);
    for (const row of sourceRows) {
      expect(String(row.content).startsWith('Title: HNSW Deep Dive\n\n')).toBe(true);
    }
  });
});
