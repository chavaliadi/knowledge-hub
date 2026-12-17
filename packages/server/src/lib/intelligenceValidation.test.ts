import { describe, expect, test } from 'bun:test';
import {
  isValidCachedIntelligenceReport,
  LlmOutputValidationError,
  parseLlmJson,
} from './intelligenceSchema';
import { generateInsightAndNextTopics } from './gemini';
import { resolveIntelligenceReport } from '../routes/intelligence';

describe('Intelligence JSON parsing, Zod validation, and cache policy', () => {
  test('parseLlmJson strips markdown code fences and surrounding prose', () => {
    const fenced = 'Here is your JSON:\n```json\n{"insight":"Good progress","topics":[{"name":"Redis","rationale":"Useful"}]}\n```\nHope this helps!';
    const parsed = parseLlmJson(fenced) as any;
    expect(parsed.insight).toBe('Good progress');
    expect(parsed.topics[0].name).toBe('Redis');

    const bareFence = '```\n{"domains":["Backend"]}\n```';
    expect(parseLlmJson(bareFence)).toEqual({ domains: ['Backend'] });
  });

  test('wrong keys fail Zod validation, trigger one retry, and throw typed error if still invalid', async () => {
    let calls = 0;
    const badGenerator = async () => {
      calls++;
      return JSON.stringify({
        insight: 'Needs work',
        topics: [
          { topic: 'Docker', description: 'Wrong keys' },
          { title: 'K8s', description: 'Also wrong' },
        ],
      });
    };

    await expect(
      generateInsightAndNextTopics({ Backend: 1 }, 1, badGenerator)
    ).rejects.toBeInstanceOf(LlmOutputValidationError);
    expect(calls).toBe(2); // Initial attempt + 1 retry

    // Succeeds on retry when second attempt returns valid schema
    let mixedCalls = 0;
    const retrySucceeds = async () => {
      mixedCalls++;
      if (mixedCalls === 1) {
        return JSON.stringify({ insight: 'x', topics: [{ title: 'Bad' }] });
      }
      return '```json\n{"insight":"Solid backend base","topics":[{"name":"Redis","rationale":"Caching"}]}\n```';
    };

    const ok = await generateInsightAndNextTopics({ Backend: 2 }, 2, retrySucceeds);
    expect(mixedCalls).toBe(2);
    expect(ok.topics[0]?.name).toBe('Redis');
  });

  test('fallback result is never saved to knowledge_reports cache, and invalid cached rows are ignored', async () => {
    let insertCalls = 0;
    const invalidCachedRow = {
      id: 'cache-1',
      generated_at: new Date().toISOString(),
      overall_score: 50,
      domain_scores: { Backend: 100 },
      missing_topics: [{ title: 'Blank name row' }, { name: '' }],
      insights: 'Stale bad cache',
    };

    const mockSupabase = {
      from(table: string) {
        if (table === 'knowledge_reports') {
          return {
            select() {
              return {
                eq() {
                  return {
                    order() {
                      return {
                        limit() {
                          return {
                            async maybeSingle() {
                              return { data: invalidCachedRow, error: null };
                            },
                          };
                        },
                      };
                    },
                  };
                },
              };
            },
            insert() {
              insertCalls++;
              return {
                select() {
                  return {
                    async single() {
                      return { data: null, error: null };
                    },
                  };
                },
              };
            },
          };
        }
        if (table === 'entries') {
          return {
            select() {
              return {
                async eq() {
                  return {
                    data: [
                      {
                        id: 'e1',
                        content: 'x'.repeat(500),
                        domains: ['Backend'],
                        created_at: new Date().toISOString(),
                        updated_at: new Date().toISOString(),
                        entry_tags: [],
                        attachments: [],
                      },
                    ],
                    error: null,
                  };
                },
              };
            },
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };

    expect(isValidCachedIntelligenceReport(invalidCachedRow)).toBe(false);

    const res = await resolveIntelligenceReport({
      supabase: mockSupabase,
      userId: 'u1',
      forceRefresh: false,
      generateInsightFn: async () => {
        throw new LlmOutputValidationError('bad keys after retry');
      },
    });

    expect(res.cacheHit).toBe(false);
    expect(insertCalls).toBe(0);
    expect(res.report.missing_topics.length).toBeGreaterThan(0);
    expect(res.report.missing_topics[0].name).toBe('Frontend');
  });
});
