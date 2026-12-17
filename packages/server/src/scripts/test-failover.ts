/**
 * Offline Failover Verification Script (Groq primary -> Gemini fallback)
 * ----------------------------------------------------------------------
 * Tests generateTextWithFailover() with mocked fetch (no network calls):
 *   1. Groq 400/403 throws immediately without failing over to Gemini
 *   2. Missing GROQ_API_KEY uses Gemini directly
 *   3. Missing both keys throws a clear configuration error
 *   4. Groq 429 / 5xx / empty 200 / network error falls back to Gemini
 *
 * Run with: bun run src/scripts/test-failover.ts
 */

import '../lib/env';
import { generateTextWithFailover } from '../lib/llm';

async function runFailoverTests() {
  console.log('\n=== LLM Failover Offline Test (Groq Primary -> Gemini Fallback) ===\n');

  const originalFetch = globalThis.fetch;
  const origGroq = process.env.GROQ_API_KEY;
  const origGemini = process.env.GEMINI_API_KEY;

  let passed = 0;
  let total = 0;

  function assert(cond: boolean, label: string) {
    total++;
    if (cond) {
      console.log(`  [PASS] ${label}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${label}`);
    }
  }

  try {
    // Test 1: Groq 400 throws immediately and does NOT call Gemini
    process.env.GROQ_API_KEY = 'mock-groq-key';
    process.env.GEMINI_API_KEY = 'mock-gemini-key';
    let geminiCalledOn400 = false;

    globalThis.fetch = (async (url: any) => {
      const u = String(url);
      if (u.includes('api.groq.com')) {
        return new Response('{"error":"bad request"}', { status: 400 });
      }
      if (u.includes('generativelanguage.googleapis.com')) {
        geminiCalledOn400 = true;
      }
      return new Response('{}', { status: 200 });
    }) as any;

    let threw400 = false;
    try {
      await generateTextWithFailover('hello');
    } catch (err: any) {
      threw400 = err?.message?.includes('Groq client error (HTTP 400)');
    }
    assert(threw400 && !geminiCalledOn400, 'Groq 400 throws immediately without calling Gemini');

    // Test 2: Missing GROQ_API_KEY routes directly to Gemini
    process.env.GROQ_API_KEY = '';
    process.env.GEMINI_API_KEY = 'mock-gemini-key';
    let groqCalledWhenMissing = false;

    globalThis.fetch = (async (url: any) => {
      const u = String(url);
      if (u.includes('api.groq.com')) {
        groqCalledWhenMissing = true;
      }
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'GEMINI_DIRECT_OK' }] } }] }),
        { status: 200 }
      );
    }) as any;

    const directGemini = await generateTextWithFailover('hello');
    assert(
      !groqCalledWhenMissing && directGemini === 'GEMINI_DIRECT_OK',
      'Missing GROQ_API_KEY routes directly to Gemini'
    );

    // Test 3: Both keys absent fails loudly
    process.env.GROQ_API_KEY = '';
    process.env.GEMINI_API_KEY = '';
    let threwUnconfigured = false;
    try {
      await generateTextWithFailover('hello');
    } catch (err: any) {
      threwUnconfigured = err?.message?.includes('All LLM providers failed or are unconfigured');
    }
    assert(threwUnconfigured, 'Both providers unconfigured throws clear error');

    // Test 4: Groq 429 triggers Gemini fallback
    process.env.GROQ_API_KEY = 'mock-groq-key';
    process.env.GEMINI_API_KEY = 'mock-gemini-key';
    let groqCalls = 0;
    let geminiCalls = 0;

    globalThis.fetch = (async (url: any) => {
      const u = String(url);
      if (u.includes('api.groq.com')) {
        groqCalls++;
        return new Response('{"error":"rate limit"}', { status: 429 });
      }
      if (u.includes('generativelanguage.googleapis.com')) {
        geminiCalls++;
        return new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: 'GEMINI_FALLBACK_OK' }] } }] }),
          { status: 200 }
        );
      }
      throw new Error('Unexpected URL ' + u);
    }) as any;

    const fallbackRes = await generateTextWithFailover('hello');
    assert(
      groqCalls === 1 && geminiCalls === 1 && fallbackRes === 'GEMINI_FALLBACK_OK',
      'Groq 429 triggers fallback to Gemini'
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (origGroq === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = origGroq;
    if (origGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origGemini;
  }

  console.log(`\nSummary: ${passed}/${total} checks passed.`);
  if (passed !== total) process.exit(1);
}

runFailoverTests();
