import { describe, expect, test } from 'bun:test';
import { getSupabaseClient } from './supabase';
import { rebuildEntryChunks } from './chunks';

function createMockSupabase(initialChunks: { id: string; content: string }[]) {
  const store = [...initialChunks];
  let deleteCalls = 0;
  let insertCalls = 0;

  const client = {
    from(table: string) {
      if (table !== 'entry_chunks') {
        throw new Error(`Unexpected table: ${table}`);
      }
      return {
        delete() {
          deleteCalls++;
          return {
            async eq(_col: string, _val: string) {
              store.length = 0;
              return { error: null };
            },
          };
        },
        async insert(rows: { id?: string; content: string }[]) {
          insertCalls++;
          for (const row of rows) {
            store.push({ id: row.id || `new-${store.length}`, content: row.content });
          }
          return { error: null };
        },
      };
    },
  };

  return {
    client,
    getStore: () => [...store],
    getCounts: () => ({ deleteCalls, insertCalls }),
  };
}

describe('Security & reliability hotfixes', () => {
  test('getSupabaseClient throws when authHeader is missing or blank', () => {
    expect(() => getSupabaseClient()).toThrow('Authorization header is required');
    expect(() => getSupabaseClient('')).toThrow('Authorization header is required');
    expect(() => getSupabaseClient('   ')).toThrow('Authorization header is required');
  });

  test('rebuildEntryChunks retries transient 429 errors and succeeds within 3 retries', async () => {
    const mock = createMockSupabase([{ id: 'old-1', content: 'old chunk' }]);
    let attempts = 0;

    await rebuildEntryChunks(
      mock.client,
      'entry-1',
      'user-1',
      'Title',
      'note',
      'Short content',
      '',
      {
        maxRetries: 3,
        baseDelayMs: 1,
        embedFn: async () => {
          attempts++;
          if (attempts < 3) {
            throw new Error('Gemini embedding API failed with status 429: rate limited');
          }
          return new Array(768).fill(0.1);
        },
      }
    );

    expect(attempts).toBe(3);
    expect(mock.getCounts()).toEqual({ deleteCalls: 1, insertCalls: 1 });
    expect(mock.getStore().length).toBe(1);
    expect(mock.getStore()[0]?.content).toContain('Short content');
  });

  test('rebuildEntryChunks preserves existing chunks and throws after 3 failed transient retries', async () => {
    const existing = [{ id: 'old-1', content: 'valid existing chunk' }];
    const mock = createMockSupabase(existing);
    let attempts = 0;

    await expect(
      rebuildEntryChunks(
        mock.client,
        'entry-1',
        'user-1',
        'Title',
        'note',
        'Updated content',
        '',
        {
          maxRetries: 3,
          baseDelayMs: 1,
          embedFn: async () => {
            attempts++;
            throw new Error('Gemini embedding API failed with status 503: unavailable');
          },
        }
      )
    ).rejects.toThrow('Aborted chunk rebuild for entry entry-1');

    expect(attempts).toBe(4); // 1 initial attempt + 3 retries
    expect(mock.getCounts()).toEqual({ deleteCalls: 0, insertCalls: 0 });
    expect(mock.getStore()).toEqual(existing);
  });

  test('rebuildEntryChunks fails immediately on non-transient 400 error without touching existing chunks', async () => {
    const existing = [{ id: 'old-1', content: 'valid existing chunk' }];
    const mock = createMockSupabase(existing);
    let attempts = 0;

    await expect(
      rebuildEntryChunks(
        mock.client,
        'entry-1',
        'user-1',
        'Title',
        'note',
        'Updated content',
        '',
        {
          maxRetries: 3,
          baseDelayMs: 1,
          embedFn: async () => {
            attempts++;
            throw new Error('Gemini embedding API failed with status 400: bad request');
          },
        }
      )
    ).rejects.toThrow('Aborted chunk rebuild');

    expect(attempts).toBe(1);
    expect(mock.getCounts()).toEqual({ deleteCalls: 0, insertCalls: 0 });
    expect(mock.getStore()).toEqual(existing);
  });
});
