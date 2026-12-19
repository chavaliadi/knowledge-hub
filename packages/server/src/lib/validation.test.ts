import { describe, expect, test } from 'bun:test';
import { validate, type ValidatedRequest } from '../middleware/validate';
import { idParamSchema } from './schemas/common';
import {
  checkDuplicateBodySchema,
  createEntryBodySchema,
  listEntriesQuerySchema,
  updateEntryBodySchema,
} from './schemas/entries';
import { searchQuerySchema } from './schemas/search';
import { chatBodySchema } from './schemas/chat';
import { createTagBodySchema } from './schemas/tags';
import { createCollectionBodySchema } from './schemas/collections';
import { intelligenceQuerySchema } from './schemas/intelligence';
import {
  buildEntriesSearchOrFilter,
  escapeLikeWildcards,
  sanitizePostgrestLikeTerm,
} from './sanitize';

const VALID_UUID = '11111111-2222-4333-8444-555555555555';

function runMiddleware(
  mw: ReturnType<typeof validate>,
  input: { body?: any; params?: any; query?: any; getterOnlyQuery?: boolean }
) {
  let statusCode: number | null = null;
  let jsonBody: any = null;
  let nextCalled = false;

  const req: ValidatedRequest = {
    body: input.body,
    params: input.params ?? {},
  } as ValidatedRequest;

  if (input.getterOnlyQuery) {
    Object.defineProperty(req, 'query', {
      get: () => input.query ?? {},
      enumerable: true,
    });
  } else {
    (req as any).query = input.query ?? {};
  }

  const res: any = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: any) {
      jsonBody = payload;
      return this;
    },
  };

  mw(req, res, () => {
    nextCalled = true;
  });

  return {
    statusCode: statusCode as number | null,
    jsonBody,
    nextCalled,
    req,
  };
}

function expectValidationError(result: ReturnType<typeof runMiddleware>, expectedPath?: string) {
  expect(result.nextCalled).toBe(false);
  expect(result.statusCode).toBe(400);
  expect(result.jsonBody).toBeTruthy();
  expect(result.jsonBody.error).toBe('Validation failed');
  expect(Array.isArray(result.jsonBody.details)).toBe(true);
  expect(result.jsonBody.details.length).toBeGreaterThan(0);
  for (const detail of result.jsonBody.details) {
    expect(typeof detail.path).toBe('string');
    expect(typeof detail.message).toBe('string');
  }
  if (expectedPath) {
    expect(result.jsonBody.details.some((d: any) => d.path === expectedPath)).toBe(true);
  }
}

describe('Input validation middleware and Zod schemas', () => {
  test('accepts valid entry create payload with https url, empty url, and arrays within limits', () => {
    const mw = validate({ body: createEntryBodySchema });

    const r1 = runMiddleware(mw, {
      body: {
        title: '  Redis Streams  ',
        type: 'bookmark',
        content: 'Notes on XREADGROUP',
        url: 'https://redis.io/docs/data-types/streams/',
        tag_ids: [VALID_UUID],
        collection_id: VALID_UUID,
        is_pinned: true,
        attachments: [
          {
            file_path: `${VALID_UUID}/doc.pdf`,
            file_name: 'doc.pdf',
            file_size: 1024,
            mime_type: 'application/pdf',
          },
        ],
      },
    });
    expect(r1.nextCalled).toBe(true);
    expect(r1.req.body.title).toBe('Redis Streams');

    const r2 = runMiddleware(mw, {
      body: {
        title: 'Plain note',
        type: 'note',
        url: '',
        collection_id: null,
        tag_ids: [],
      },
    });
    expect(r2.nextCalled).toBe(true);
    expect(r2.req.body.url).toBe('');
  });

  test('rejects invalid entry type with shared 400 error shape', () => {
    const mw = validate({ body: createEntryBodySchema });
    const res = runMiddleware(mw, {
      body: { title: 'Test', type: 'article' },
    });
    expectValidationError(res, 'type');
  });

  test('rejects javascript:, data:, and file: URLs with 400', () => {
    const mw = validate({ body: createEntryBodySchema });
    for (const badUrl of [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'file:///etc/passwd',
      'not-a-url',
    ]) {
      const res = runMiddleware(mw, {
        body: { title: 'Bad URL', type: 'bookmark', url: badUrl },
      });
      expectValidationError(res, 'url');
    }
  });

  test('rejects oversized title, oversized content, and oversized arrays', () => {
    const mw = validate({ body: createEntryBodySchema });

    expectValidationError(
      runMiddleware(mw, { body: { title: 'a'.repeat(301), type: 'note' } }),
      'title'
    );
    expectValidationError(
      runMiddleware(mw, { body: { title: 'Valid', type: 'note', content: 'x'.repeat(100001) } }),
      'content'
    );
    expectValidationError(
      runMiddleware(mw, {
        body: {
          title: 'Too many tags',
          type: 'note',
          tag_ids: Array.from({ length: 21 }, () => VALID_UUID),
        },
      }),
      'tag_ids'
    );
    expectValidationError(
      runMiddleware(mw, {
        body: {
          title: 'Too many files',
          type: 'note',
          attachments: Array.from({ length: 11 }, (_, i) => ({
            file_path: `${VALID_UUID}/file-${i}.pdf`,
            file_name: `file-${i}.pdf`,
            file_size: 100,
            mime_type: 'application/pdf',
          })),
        },
      }),
      'attachments'
    );
  });

  test('rejects bad UUIDs in params, body, and query', () => {
    expectValidationError(
      runMiddleware(validate({ params: idParamSchema }), { params: { id: 'not-a-uuid' } }),
      'id'
    );
    expectValidationError(
      runMiddleware(validate({ body: updateEntryBodySchema }), {
        body: { collection_id: '12345' },
      }),
      'collection_id'
    );
    expectValidationError(
      runMiddleware(validate({ query: listEntriesQuerySchema }), {
        query: { collectionId: 'bad-id' },
      }),
      'collectionId'
    );
    expectValidationError(
      runMiddleware(validate({ query: searchQuerySchema }), {
        query: { tagId: 'bad-tag-id' },
      }),
      'tagId'
    );
  });

  test('validates search query including Express 5 getter-only req.query', () => {
    const mw = validate({ query: searchQuerySchema });

    const validNoQ = runMiddleware(mw, {
      query: { type: 'note', collectionId: VALID_UUID },
      getterOnlyQuery: true,
    });
    expect(validNoQ.nextCalled).toBe(true);
    expect(validNoQ.req.validated?.query).toEqual({ type: 'note', collectionId: VALID_UUID });

    const validWithBounds = runMiddleware(mw, {
      query: { q: '  postgres  ', ai: 'true', limit: '25', threshold: '0.5' },
      getterOnlyQuery: true,
    });
    expect(validWithBounds.nextCalled).toBe(true);
    expect(validWithBounds.req.validated?.query.q).toBe('postgres');
    expect(validWithBounds.req.validated?.query.limit).toBe(25);
    expect(validWithBounds.req.validated?.query.threshold).toBe(0.5);

    expectValidationError(
      runMiddleware(mw, { query: { q: '' }, getterOnlyQuery: true }),
      'q'
    );
    expectValidationError(
      runMiddleware(mw, { query: { q: 'z'.repeat(501) }, getterOnlyQuery: true }),
      'q'
    );
    expectValidationError(
      runMiddleware(mw, { query: { limit: '101' }, getterOnlyQuery: true }),
      'limit'
    );
    expectValidationError(
      runMiddleware(mw, { query: { threshold: '1.5' }, getterOnlyQuery: true }),
      'threshold'
    );
  });

  test('validates chat, tag, collection, duplicate check, and intelligence schemas', () => {
    expect(
      runMiddleware(validate({ body: chatBodySchema }), {
        body: {
          message: 'Explain RLS',
          history: [{ role: 'user', content: 'Hi' }],
        },
      }).nextCalled
    ).toBe(true);
    expectValidationError(
      runMiddleware(validate({ body: chatBodySchema }), {
        body: { message: '   ' },
      }),
      'message'
    );
    expectValidationError(
      runMiddleware(validate({ body: chatBodySchema }), {
        body: { message: 'a'.repeat(4001) },
      }),
      'message'
    );

    expect(
      runMiddleware(validate({ body: createTagBodySchema }), { body: { name: ' backend ' } })
        .nextCalled
    ).toBe(true);
    expectValidationError(
      runMiddleware(validate({ body: createTagBodySchema }), { body: { name: 'x'.repeat(61) } }),
      'name'
    );
    expectValidationError(
      runMiddleware(validate({ body: createCollectionBodySchema }), { body: { name: '' } }),
      'name'
    );
    expect(
      runMiddleware(validate({ body: checkDuplicateBodySchema }), {
        body: { title: 'Note A', type: 'note', content: '' },
      }).nextCalled
    ).toBe(true);
    expect(
      runMiddleware(validate({ query: intelligenceQuerySchema }), {
        query: { refresh: 'true' },
      }).nextCalled
    ).toBe(true);
    expectValidationError(
      runMiddleware(validate({ query: intelligenceQuerySchema }), {
        query: { refresh: 'yes' },
      }),
      'refresh'
    );
  });
});

describe('PostgREST filter sanitization', () => {
  test('neutralizes hostile filter injection input such as "a,id.eq.1" and "%)"', () => {
    const filter1 = buildEntriesSearchOrFilter('a,id.eq.1');
    expect(filter1).not.toBeNull();
    // Exactly 2 commas separating the 3 intended clauses (title, content, url)
    expect(filter1!.split(',').length).toBe(3);
    expect(filter1).toBe('title.ilike.%a id.eq.1%,content.ilike.%a id.eq.1%,url.ilike.%a id.eq.1%');

    const filter2 = buildEntriesSearchOrFilter('%)');
    expect(filter2).not.toBeNull();
    expect(filter2!.includes(')')).toBe(false);
    expect(filter2!.split(',').length).toBe(3);
    expect(filter2).toBe('title.ilike.%\\%%,content.ilike.%\\%%,url.ilike.%\\%%');
  });

  test('strips boundary dots, quotes, parens, asterisks, backslashes, and escapes _ and %', () => {
    expect(sanitizePostgrestLikeTerm('...node.js...')).toBe('node.js');
    expect(sanitizePostgrestLikeTerm('my_func')).toBe('my\\_func');
    expect(sanitizePostgrestLikeTerm('100% (fast)*"\\test')).toBe('100\\% fast test');
    expect(buildEntriesSearchOrFilter(',,,()..."*\\')).toBeNull();
    expect(escapeLikeWildcards('a\\b%c_d')).toBe('a\\\\b\\%c\\_d');
  });
});
