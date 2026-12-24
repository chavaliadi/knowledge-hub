import { Router } from 'express';
import { getSupabaseClient } from '../lib/supabase';
import type { AuthenticatedRequest } from '../middleware/auth';
import type { Response } from 'express';
import { generateInsightAndNextTopics } from '../lib/gemini';
import { computeKnowledgeHealthScore, FIXED_DOMAINS } from '../lib/healthScore';
import { isValidCachedIntelligenceReport } from '../lib/intelligenceSchema';
import { validate, type ValidatedRequest } from '../middleware/validate';
import { intelligenceQuerySchema } from '../lib/schemas/intelligence';
import { logger } from '../lib/logger';
import { getErrorMessage } from '../lib/errors';
import type { IntelligenceDbClient } from '../types/db';

const router = Router();

export interface BuildIntelligenceDeps {
  supabase: IntelligenceDbClient;
  userId: string;
  forceRefresh: boolean;
  generateInsightFn?: (
    domainCounts: Record<string, number>,
    totalEntries: number
  ) => Promise<{ insight: string; topics: { name: string; rationale: string }[] }>;
}

export async function resolveIntelligenceReport({
  supabase,
  userId,
  forceRefresh,
  generateInsightFn = generateInsightAndNextTopics,
}: BuildIntelligenceDeps) {
  // 1. Check for existing cached report in database
  if (!forceRefresh) {
    const { data: cachedReport, error: cacheErr } = await supabase
      .from('knowledge_reports')
      .select('*')
      .eq('user_id', userId)
      .order('generated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!cacheErr && cachedReport) {
      const cacheAgeMs = Date.now() - new Date(cachedReport.generated_at).getTime();
      const oneDayMs = 24 * 60 * 60 * 1000;
      if (cacheAgeMs < oneDayMs && isValidCachedIntelligenceReport(cachedReport)) {
        logger.debug('Returning cached intelligence report');
        return { report: cachedReport, cacheHit: true };
      }
      if (cacheAgeMs < oneDayMs) {
        logger.warn('Ignoring invalid cached knowledge_reports row; treating as cache miss.');
      }
    }
  }

  logger.debug('Generating fresh intelligence report');

  // 2. Fetch all user entries with tags and attachments counts
  const { data: entries, error: fetchErr } = await supabase
    .from('entries')
    .select('id, content, domains, created_at, updated_at, entry_tags(tag_id), attachments(id)')
    .eq('user_id', userId);

  if (fetchErr) {
    throw new Error(`Failed to fetch entries: ${fetchErr.message}`);
  }

  if (!entries || entries.length === 0) {
    return {
      report: {
        user_id: userId,
        generated_at: new Date().toISOString(),
        overall_score: 0,
        domain_scores: FIXED_DOMAINS.reduce((acc, d) => ({ ...acc, [d]: 0 }), {}),
        missing_topics: FIXED_DOMAINS.map((d) => ({
          name: d,
          rationale: `Create your first note in ${d} to start tracking metrics.`,
        })),
        insights:
          'Welcome to KnowledgeHub! Create or clip your first developer save entries to build your AI intelligence report.',
      },
      cacheHit: false,
    };
  }

  // 3. Compute score stats using deterministic helper
  const totalEntries = entries.length;
  const scoreResult = computeKnowledgeHealthScore(entries, FIXED_DOMAINS);
  const overallScore = scoreResult.overall_score;
  const domainScores = scoreResult.domain_scores;
  const domainCounts: Record<string, number> = FIXED_DOMAINS.reduce(
    (acc, d) => ({ ...acc, [d]: 0 }),
    {} as Record<string, number>
  );
  for (const entry of entries) {
    if (entry.domains && Array.isArray(entry.domains)) {
      entry.domains.forEach((d: string) => {
        if (FIXED_DOMAINS.includes(d)) {
          domainCounts[d] = (domainCounts[d] || 0) + 1;
        }
      });
    }
  }

  // 4. Run Insight service (only cache validated non-fallback results)
  let aiInsight = '';
  let suggestions: { name: string; rationale: string }[] = [];
  let usedFallback = false;

  try {
    const aiResult = await generateInsightFn(domainCounts, totalEntries);
    aiInsight = aiResult.insight;
    suggestions = aiResult.topics;
  } catch (aiErr: unknown) {
    usedFallback = true;
    logger.error('Failed to generate intelligence dashboard analysis', { err: aiErr });
    aiInsight = 'Continue saving notes and bookmarks to generate tailored domain insights.';
    suggestions = FIXED_DOMAINS.filter((d) => domainCounts[d] === 0)
      .slice(0, 3)
      .map((d) => ({
        name: d,
        rationale: `You currently have 0 saves mapped to the ${d} domain. Start exploring items here.`,
      }));
  }

  const reportPayload = {
    user_id: userId,
    generated_at: new Date().toISOString(),
    overall_score: overallScore,
    domain_scores: domainScores,
    missing_topics: suggestions,
    insights: aiInsight,
  };

  // 5. Save validated report to DB cache (never cache fallback/failed results)
  if (!usedFallback) {
    const { data: newReport, error: saveErr } = await supabase
      .from('knowledge_reports')
      .insert({
        user_id: userId,
        overall_score: overallScore,
        domain_scores: domainScores,
        missing_topics: suggestions,
        insights: aiInsight,
      })
      .select()
      .single();

    if (saveErr) {
      logger.error('Failed to cache knowledge report in DB', { message: saveErr.message });
    } else if (newReport) {
      return { report: newReport, cacheHit: false };
    }
  }

  return { report: reportPayload, cacheHit: false };
}

// GET /intelligence - Fetch intelligence report analytics
router.get('/', validate({ query: intelligenceQuerySchema }), async (req: AuthenticatedRequest & ValidatedRequest, res: Response): Promise<void> => {
  const t0 = Date.now();
  const supabase = getSupabaseClient(req.headers.authorization);
  const userId = req.user!.id;
  const { refresh } = req.validated?.query || req.query;

  try {
    const dbAdapter: IntelligenceDbClient = {
      from: ((table: 'knowledge_reports' | 'entries') => {
        if (table === 'knowledge_reports') {
          return {
            select: (columns: string) => ({
              eq: (col: string, val: string) => ({
                order: (orderCol: string, opts: { ascending: boolean }) => ({
                  limit: (count: number) => ({
                    maybeSingle: () =>
                      supabase
                        .from('knowledge_reports')
                        .select(columns)
                        .eq(col, val)
                        .order(orderCol, opts)
                        .limit(count)
                        .maybeSingle(),
                  }),
                }),
              }),
            }),
            insert: (row: Record<string, unknown>) => ({
              select: () => ({
                single: () => supabase.from('knowledge_reports').insert(row).select().single(),
              }),
            }),
          };
        }
        return {
          select: (columns: string) => ({
            eq: (col: string, val: string) => supabase.from('entries').select(columns).eq(col, val),
          }),
        };
      }) as IntelligenceDbClient['from'],
    };

    const { report, cacheHit } = await resolveIntelligenceReport({
      supabase: dbAdapter,
      userId,
      forceRefresh: refresh === 'true',
    });
    logger.debug('Intelligence report served', { cacheHit, ms: Date.now() - t0 });
    res.json(report);
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err, 'Internal server error occurred.') });
  }
});

export default router;
