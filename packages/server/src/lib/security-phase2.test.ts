import { describe, expect, test } from 'bun:test';
import {
  MAX_ATTACHMENT_BYTES,
  isAllowedAttachmentType,
  isOwnedStoragePath,
  isWithinAttachmentSizeLimit,
  validateAttachmentsForUser,
} from './storageSecurity';
import { extractTextFromAttachment } from './attachments';
import { generateTextWithFailover } from './llm';
import { safeUrl } from '../../../client/src/lib/safeUrl';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

describe('Storage path ownership and attachment limits', () => {
  test('isOwnedStoragePath accepts own prefix and rejects traversal, absolute, and other user paths', () => {
    expect(isOwnedStoragePath(`${USER_A}/doc.pdf`, USER_A)).toBe(true);
    expect(isOwnedStoragePath(`${USER_A}/folder/diagram.png`, USER_A)).toBe(true);

    expect(isOwnedStoragePath(`${USER_B}/doc.pdf`, USER_A)).toBe(false);
    expect(isOwnedStoragePath(`${USER_A}/../${USER_B}/doc.pdf`, USER_A)).toBe(false);
    expect(isOwnedStoragePath(`/${USER_A}/doc.pdf`, USER_A)).toBe(false);
    expect(isOwnedStoragePath(`${USER_A}\\doc.pdf`, USER_A)).toBe(false);
    expect(isOwnedStoragePath(`${USER_A}/`, USER_A)).toBe(false);
    expect(isOwnedStoragePath(`${USER_A}//doc.pdf`, USER_A)).toBe(false);
    expect(isOwnedStoragePath('doc.pdf', USER_A)).toBe(false);
    expect(isOwnedStoragePath('', USER_A)).toBe(false);
  });

  test('size and MIME/extension allow-list enforce 10 MB and PDF/PNG/JPEG/WebP only', () => {
    expect(isWithinAttachmentSizeLimit(0)).toBe(true);
    expect(isWithinAttachmentSizeLimit(MAX_ATTACHMENT_BYTES)).toBe(true);
    expect(isWithinAttachmentSizeLimit(MAX_ATTACHMENT_BYTES + 1)).toBe(false);
    expect(isWithinAttachmentSizeLimit(-1)).toBe(false);

    expect(isAllowedAttachmentType('application/pdf', 'a.pdf')).toBe(true);
    expect(isAllowedAttachmentType('image/png', 'a.png')).toBe(true);
    expect(isAllowedAttachmentType('image/jpeg', 'a.jpg')).toBe(true);
    expect(isAllowedAttachmentType('image/webp', 'a.webp')).toBe(true);
    expect(isAllowedAttachmentType('', 'notes.pdf')).toBe(true);
    expect(isAllowedAttachmentType('image/svg+xml', 'xss.svg')).toBe(false);
    expect(isAllowedAttachmentType('text/html', 'page.html')).toBe(false);
    expect(isAllowedAttachmentType('application/zip', 'archive.zip')).toBe(false);
    expect(isAllowedAttachmentType('', 'script.sh')).toBe(false);
  });

  test('validateAttachmentsForUser validates ownership, size, and MIME type', () => {
    expect(
      validateAttachmentsForUser(
        [
          {
            file_path: `${USER_A}/ok.pdf`,
            file_name: 'ok.pdf',
            file_size: 2048,
            mime_type: 'application/pdf',
          },
        ],
        USER_A
      )
    ).toEqual({ ok: true });

    const otherUser = validateAttachmentsForUser(
      [
        {
          file_path: `${USER_B}/secret.pdf`,
          file_name: 'secret.pdf',
          file_size: 2048,
          mime_type: 'application/pdf',
        },
      ],
      USER_A
    );
    expect(otherUser.ok).toBe(false);

    const tooLarge = validateAttachmentsForUser(
      [
        {
          file_path: `${USER_A}/huge.pdf`,
          file_name: 'huge.pdf',
          file_size: MAX_ATTACHMENT_BYTES + 1,
          mime_type: 'application/pdf',
        },
      ],
      USER_A
    );
    expect(tooLarge.ok).toBe(false);

    const badMime = validateAttachmentsForUser(
      [
        {
          file_path: `${USER_A}/bad.svg`,
          file_name: 'bad.svg',
          file_size: 100,
          mime_type: 'image/svg+xml',
        },
      ],
      USER_A
    );
    expect(badMime.ok).toBe(false);
  });

  test('extractTextFromAttachment blocks oversized and disallowed files without calling Gemini OCR', async () => {
    const originalFetch = globalThis.fetch;
    const originalKey = process.env.GEMINI_API_KEY;
    let fetchCalls = 0;
    let downloadCalls = 0;

    globalThis.fetch = (async () => {
      fetchCalls++;
      throw new Error('fetch should not be called for rejected attachments');
    }) as any;
    process.env.GEMINI_API_KEY = 'TEST_KEY';

    try {
      const mockClient = {
        storage: {
          from: () => ({
            download: async () => {
              downloadCalls++;
              return {
                data: {
                  size: MAX_ATTACHMENT_BYTES + 10,
                  arrayBuffer: async () => new ArrayBuffer(MAX_ATTACHMENT_BYTES + 10),
                },
                error: null,
              };
            },
          }),
        },
      };

      const svgRes = await extractTextFromAttachment(
        mockClient,
        `${USER_A}/bad.svg`,
        'image/svg+xml',
        'bad.svg'
      );
      expect(svgRes).toBe('');
      expect(downloadCalls).toBe(0);
      expect(fetchCalls).toBe(0);

      const bigRes = await extractTextFromAttachment(
        mockClient,
        `${USER_A}/big.png`,
        'image/png',
        'big.png'
      );
      expect(bigRes).toBe('');
      expect(downloadCalls).toBe(1);
      expect(fetchCalls).toBe(0);
    } finally {
      globalThis.fetch = originalFetch;
      process.env.GEMINI_API_KEY = originalKey;
    }
  });
});

describe('Gemini API key header placement', () => {
  test('OCR and LLM fallback send x-goog-api-key header instead of ?key= query param', async () => {
    const originalFetch = globalThis.fetch;
    const originalGemini = process.env.GEMINI_API_KEY;
    const originalGroq = process.env.GROQ_API_KEY;
    const captured: { url: string; headers: Headers }[] = [];

    process.env.GEMINI_API_KEY = 'TEST_GEMINI_HEADER_KEY';
    process.env.GROQ_API_KEY = '';

    globalThis.fetch = (async (url: any, init?: RequestInit) => {
      captured.push({
        url: String(url),
        headers: new Headers(init?.headers),
      });
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'ok' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as any;

    try {
      await generateTextWithFailover('hello');

      const mockStorage = {
        storage: {
          from: () => ({
            download: async () => ({
              data: {
                size: 8,
                arrayBuffer: async () => new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer,
              },
              error: null,
            }),
          }),
        },
      };
      await extractTextFromAttachment(mockStorage, `${USER_A}/img.png`, 'image/png', 'img.png');

      expect(captured.length).toBe(2);
      for (const req of captured) {
        expect(req.url.includes('key=')).toBe(false);
        expect(req.headers.get('x-goog-api-key')).toBe('TEST_GEMINI_HEADER_KEY');
      }
    } finally {
      globalThis.fetch = originalFetch;
      process.env.GEMINI_API_KEY = originalGemini;
      process.env.GROQ_API_KEY = originalGroq;
    }
  });
});

describe('safeUrl client helper', () => {
  test('allows http/https URLs and rejects javascript:, data:, file:, and invalid values', () => {
    expect(safeUrl('https://example.com/path?a=1')).toBe('https://example.com/path?a=1');
    expect(safeUrl('http://localhost:5173')).toBe('http://localhost:5173/');
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('JAVASCRIPT:alert(1)')).toBeNull();
    expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeUrl('file:///etc/passwd')).toBeNull();
    expect(safeUrl('vbscript:msgbox(1)')).toBeNull();
    expect(safeUrl('')).toBeNull();
    expect(safeUrl(null)).toBeNull();
    expect(safeUrl('not a url')).toBeNull();
  });
});
