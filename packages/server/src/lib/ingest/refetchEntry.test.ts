import { describe, expect, test } from 'bun:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { refetchEntrySource } from './refetchEntry';
import type { IngestSourceFields } from './ingestUrl';

function makeMockSupabase(existingRow: Record<string, unknown> | null) {
  let updatedPayload: Record<string, unknown> | null = null;

  const client = {
    from(table: string) {
      if (table !== 'entries') throw new Error(`Unexpected table: ${table}`);
      return {
        select() {
          const chain = {
            eq() {
              return chain;
            },
            async maybeSingle() {
              return { data: existingRow, error: null };
            },
          };
          return chain;
        },
        update(payload: Record<string, unknown>) {
          updatedPayload = payload;
          const chain = {
            eq() {
              return chain;
            },
            then(resolve: (val: { error: null }) => void) {
              return Promise.resolve({ error: null }).then(resolve);
            },
          };
          return chain;
        },
      };
    },
  };

  return {
    supabase: client as unknown as SupabaseClient,
    getUpdated: () => updatedPayload,
  };
}

const EXISTING = {
  id: 'entry-1',
  title: 'RAG Guide',
  type: 'bookmark',
  content: 'Saved note',
  url: 'https://example.com/rag',
  source_hash: 'hash-same',
  source_content: 'Old stored page text',
  attachments: [],
};

describe('refetchEntrySource', () => {
  test('unchanged hash updates timestamp only and skips chunk rebuild', async () => {
    const mock = makeMockSupabase(EXISTING);
    let rebuildCalls = 0;

    const result = await refetchEntrySource(mock.supabase, 'user-1', 'entry-1', {
      ingestUrl: async (): Promise<IngestSourceFields> => ({
        source_content: 'Old stored page text',
        source_hash: 'hash-same',
        source_fetched_at: '2026-12-31T12:00:00.000Z',
        source_status: 'ok',
        source_error: null,
        source_truncated: false,
      }),
      rebuildDerivedData: async () => {
        rebuildCalls += 1;
      },
    });

    expect(result).toEqual({
      httpStatus: 200,
      data: { changed: false, status: 'ok' },
    });
    expect(rebuildCalls).toBe(0);
    expect(mock.getUpdated()?.source_content).toBeUndefined();
    expect(mock.getUpdated()?.source_fetched_at).toBe('2026-12-31T12:00:00.000Z');
  });

  test('changed hash stores new content and rebuilds chunks', async () => {
    const mock = makeMockSupabase(EXISTING);
    let rebuildCalls = 0;
    let passedSource: string | null | undefined;

    const result = await refetchEntrySource(mock.supabase, 'user-1', 'entry-1', {
      ingestUrl: async (): Promise<IngestSourceFields> => ({
        source_content: 'Updated article body',
        source_hash: 'hash-new',
        source_fetched_at: '2026-12-31T12:00:00.000Z',
        source_status: 'ok',
        source_error: null,
        source_truncated: true,
      }),
      rebuildDerivedData: async (_sb, _id, _uid, _t, _ty, _c, _att, _phase, src) => {
        rebuildCalls += 1;
        passedSource = src;
      },
    });

    expect(result).toEqual({
      httpStatus: 200,
      data: { changed: true, status: 'ok' },
    });
    expect(rebuildCalls).toBe(1);
    expect(passedSource).toBe('Updated article body');
    expect(mock.getUpdated()?.source_hash).toBe('hash-new');
    expect(mock.getUpdated()?.source_content).toBe('Updated article body');
    expect(mock.getUpdated()?.source_truncated).toBe(true);
  });

  test('failed fetch keeps previously stored source_content and returns 200', async () => {
    const mock = makeMockSupabase(EXISTING);
    let rebuildCalls = 0;

    const result = await refetchEntrySource(mock.supabase, 'user-1', 'entry-1', {
      ingestUrl: async (): Promise<IngestSourceFields> => ({
        source_content: null,
        source_hash: null,
        source_fetched_at: '2026-12-31T12:00:00.000Z',
        source_status: 'failed',
        source_error: 'timeout',
        source_truncated: false,
      }),
      rebuildDerivedData: async () => {
        rebuildCalls += 1;
      },
    });

    expect(result).toEqual({
      httpStatus: 200,
      data: { changed: false, status: 'failed', reason: 'timeout' },
    });
    expect(rebuildCalls).toBe(0);
    expect(mock.getUpdated()?.source_status).toBe('failed');
    expect(mock.getUpdated()?.source_error).toBe('timeout');
    expect(mock.getUpdated()?.source_content).toBeUndefined();
    expect(mock.getUpdated()?.source_hash).toBeUndefined();
  });

  test('returns 404 when entry is not found', async () => {
    const mock = makeMockSupabase(null);
    const result = await refetchEntrySource(mock.supabase, 'user-1', 'missing-id');
    expect(result.httpStatus).toBe(404);
  });

  test('returns 400 when entry has no URL', async () => {
    const mock = makeMockSupabase({ ...EXISTING, url: null });
    const result = await refetchEntrySource(mock.supabase, 'user-1', 'entry-1');
    expect(result.httpStatus).toBe(400);
  });
});
