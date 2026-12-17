import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  __resetRerankerForTest,
  __setRerankerLoaderForTest,
  computeRerankScores,
  getReranker,
  isRerankerEnabled,
  isRerankerReady,
  warmupReranker,
} from './reranker';
import { selectTopChunks } from './rerankSelection';

describe('Reranker singleton, flag, and graceful degradation', () => {
  const originalFlag = process.env.RERANKER_ENABLED;

  beforeEach(() => {
    delete process.env.RERANKER_ENABLED;
    __resetRerankerForTest();
  });

  afterEach(() => {
    if (originalFlag === undefined) {
      delete process.env.RERANKER_ENABLED;
    } else {
      process.env.RERANKER_ENABLED = originalFlag;
    }
    __resetRerankerForTest();
  });

  test('concurrent getReranker / warmupReranker calls share one model load', async () => {
    let loaderCalls = 0;
    const fakeTokenizer = async (_q: any, _opts: any) => ({ input_ids: [1] });
    const fakeModel = async (_inputs: any) => ({ logits: { data: new Float32Array([0.5, -0.5]) } });

    __setRerankerLoaderForTest(async () => {
      loaderCalls++;
      await new Promise((r) => setTimeout(r, 15));
      return { tokenizer: fakeTokenizer, model: fakeModel };
    });

    expect(isRerankerReady()).toBe(false);
    const [a, b] = await Promise.all([getReranker(), getReranker(), warmupReranker()]);
    expect(loaderCalls).toBe(1);
    expect(a).toBe(b);
    expect(isRerankerReady()).toBe(true);

    const scores = await computeRerankScores('query', ['doc1', 'doc2']);
    expect(scores.length).toBe(2);
    expect(scores[0]!).toBeGreaterThan(0.5);
    expect(scores[1]!).toBeLessThan(0.5);
  });

  test('failed load resets singleton promise so a later call retries', async () => {
    let attempts = 0;
    __setRerankerLoaderForTest(async () => {
      attempts++;
      if (attempts === 1) {
        throw new Error('Transient HF download failure');
      }
      return {
        tokenizer: async () => ({}),
        model: async () => ({ logits: { data: new Float32Array([1.0]) } }),
      };
    });

    await expect(getReranker()).rejects.toThrow('Transient HF download failure');
    expect(isRerankerReady()).toBe(false);

    const loaded = await getReranker();
    expect(attempts).toBe(2);
    expect(isRerankerReady()).toBe(true);
    expect(loaded).toBeDefined();
  });

  test('with RERANKER_ENABLED=false nothing loads', async () => {
    process.env.RERANKER_ENABLED = 'FALSE';
    let loaderCalls = 0;
    __setRerankerLoaderForTest(async () => {
      loaderCalls++;
      return { tokenizer: async () => ({}), model: async () => ({}) };
    });

    expect(isRerankerEnabled()).toBe(false);
    await warmupReranker();
    const scores = await computeRerankScores('query', ['doc1', 'doc2']);
    await expect(getReranker()).rejects.toThrow('RERANKER_ENABLED=false');
    expect(loaderCalls).toBe(0);
    expect(isRerankerReady()).toBe(false);
    expect(scores).toEqual([0, 0]);
  });

  test('selectTopChunks degrades cleanly without calling reranker when not ready or disabled', async () => {
    const pool = [
      { id: 'c1', content: 'first', similarity: 0.9 },
      { id: 'c2', content: 'second', similarity: 0.8 },
      { id: 'c3', content: 'third', similarity: 0.7 },
      { id: 'c4', content: 'fourth', similarity: 0.6 },
      { id: 'c5', content: 'fifth', similarity: 0.5 },
      { id: 'c6', content: 'sixth', similarity: 0.4 },
    ];
    let scoredCalls = 0;
    const logs: string[] = [];

    const notReadyResult = await selectTopChunks(pool, {
      query: 'test',
      topK: 5,
      isEnabled: () => true,
      isReady: () => false,
      waitUntilReady: async () => false,
      scoreDocuments: async () => {
        scoredCalls++;
        return [0, 0, 0, 0, 0, 1];
      },
      timeoutMs: 10,
      log: (m) => logs.push(m),
    });

    expect(scoredCalls).toBe(0);
    expect(notReadyResult.reranked).toBe(false);
    expect(notReadyResult.selected.map((c) => c.id)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5']);
    expect(logs.length).toBe(1);
    expect(logs[0]).toContain('Reranking skipped');

    const readyResult = await selectTopChunks(pool, {
      query: 'test',
      topK: 2,
      isEnabled: () => true,
      isReady: () => true,
      waitUntilReady: async () => true,
      scoreDocuments: async () => [0.1, 0.2, 0.3, 0.4, 0.5, 0.99],
      log: () => {},
    });

    expect(readyResult.reranked).toBe(true);
    expect(readyResult.selected.map((c) => c.id)).toEqual(['c6', 'c5']);
  });
});
