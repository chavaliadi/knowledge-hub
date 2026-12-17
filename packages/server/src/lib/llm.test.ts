import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { generateTextWithFailover } from './llm';

describe('LLM Failover (Groq primary -> Gemini fallback)', () => {
  const originalFetch = globalThis.fetch;
  const origGroq = process.env.GROQ_API_KEY;
  const origGemini = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    process.env.GROQ_API_KEY = 'mock-groq-key';
    process.env.GEMINI_API_KEY = 'mock-gemini-key';
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (origGroq === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = origGroq;
    if (origGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origGemini;
  });

  test('calls Groq first when GROQ_API_KEY is configured', async () => {
    const called: string[] = [];
    globalThis.fetch = (async (url: any) => {
      called.push(String(url));
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'GROQ_OK' } }] }),
        { status: 200 }
      );
    }) as any;

    const out = await generateTextWithFailover('hi');
    expect(out).toBe('GROQ_OK');
    expect(called.length).toBe(1);
    expect(called[0]).toContain('api.groq.com');
  });

  test('falls back to Gemini on 429, 5xx, empty 200, and network errors', async () => {
    for (const mode of ['429', '503', 'empty200', 'network'] as const) {
      const called: string[] = [];
      globalThis.fetch = (async (url: any) => {
        const u = String(url);
        called.push(u);
        if (u.includes('api.groq.com')) {
          if (mode === 'network') throw new Error('ECONNRESET');
          if (mode === 'empty200') {
            return new Response(JSON.stringify({ choices: [{ message: { content: '' } }] }), {
              status: 200,
            });
          }
          return new Response('err', { status: mode === '429' ? 429 : 503 });
        }
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: `GEMINI_${mode}` }] } }] }),
          { status: 200 }
        );
      }) as any;

      const out = await generateTextWithFailover('hi');
      expect(out).toBe(`GEMINI_${mode}`);
      expect(called.length).toBe(2);
      expect(called[0]).toContain('api.groq.com');
      expect(called[1]).toContain('generativelanguage.googleapis.com');
    }
  });

  test('throws immediately on Groq 400 and 403 without calling Gemini', async () => {
    for (const status of [400, 403]) {
      let geminiCalled = false;
      globalThis.fetch = (async (url: any) => {
        if (String(url).includes('generativelanguage.googleapis.com')) {
          geminiCalled = true;
        }
        return new Response('client error', { status });
      }) as any;

      await expect(generateTextWithFailover('hi')).rejects.toThrow(`Groq client error (HTTP ${status})`);
      expect(geminiCalled).toBe(false);
    }
  });

  test('uses Gemini directly when GROQ_API_KEY is missing', async () => {
    process.env.GROQ_API_KEY = '';
    const called: string[] = [];
    globalThis.fetch = (async (url: any) => {
      called.push(String(url));
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'GEMINI_ONLY' }] } }] }),
        { status: 200 }
      );
    }) as any;

    const out = await generateTextWithFailover('hi');
    expect(out).toBe('GEMINI_ONLY');
    expect(called.length).toBe(1);
    expect(called[0]).toContain('generativelanguage.googleapis.com');
  });
});
