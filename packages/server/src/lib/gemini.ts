import './env';
import { z } from 'zod';
import { generateTextWithFailover } from './llm';
import {
  IntelligenceOutputSchema,
  LlmOutputValidationError,
  parseLlmJson,
} from './intelligenceSchema';
import { logger } from './logger';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

if (!GEMINI_API_KEY) {
  logger.warn('GEMINI_API_KEY is not defined in environment variables.');
}

const SummaryAndTagsSchema = z.object({
  summary: z.string().default(''),
  tags: z.array(z.string()).default([]),
});

const DomainsSchema = z.object({
  domains: z.array(z.string()).default([]),
});

const SemanticLinksSchema = z.object({
  links: z
    .array(
      z.object({
        targetId: z.string(),
        type: z.string(),
      })
    )
    .default([]),
});

/**
 * Generates a 768-dimensional embedding vector for the provided text
 * using Google's gemini-embedding-001 model.
 */
export async function getEmbedding(text: string): Promise<number[]> {
  const t0 = Date.now();
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is missing from environment variables.');
  }

  const trimmedText = text.trim();
  if (!trimmedText) {
    // Return a zero-vector if the text is empty to prevent API errors
    return new Array(768).fill(0);
  }

  const url = 'https://generativelanguage.googleapis.com/v1/models/gemini-embedding-001:embedContent';

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': GEMINI_API_KEY,
    },
    body: JSON.stringify({
      content: {
        parts: [
          {
            text: trimmedText,
          },
        ],
      },
      outputDimensionality: 768
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Gemini embedding API failed with status ${response.status}: ${errorText}`);
  }

  const result: unknown = await response.json();
  const embedding = result && typeof result === 'object' ? (result as { embedding?: { values?: unknown } }).embedding : undefined;
  const values = embedding?.values;

  if (!Array.isArray(values) || values.length !== 768 || !values.every((v) => typeof v === 'number')) {
    throw new Error(`Unexpected embedding format or length received from Gemini API.`);
  }

  logger.debug('Gemini embedding completed', { ms: Date.now() - t0 });
  return values;
}

/**
 * Uses LLM failover to generate a one-sentence summary
 * and auto-suggest tags for the provided entry details.
 */
export async function getAISummaryAndTags(
  title: string,
  type: string,
  content: string | null
): Promise<{ summary: string; tags: string[] }> {
  const t0 = Date.now();
  const prompt = `Analyze the following developer save entry and generate:
1. A concise, one-sentence summary (max 15-20 words).
2. Up to 3 relevant technical tags/concepts (lowercase, alphanumeric, e.g. "redis", "database", "react").

[Entry details]
Title: ${title}
Type: ${type}
Content: ${content || 'No text content'}

You MUST return a JSON object with EXACTLY this structure:
{
  "summary": "your one-sentence summary here",
  "tags": ["tag1", "tag2", "tag3"]
}`;

  const responseText = await generateTextWithFailover(prompt, undefined, true);
  const parsed = SummaryAndTagsSchema.parse(parseLlmJson(responseText));
  logger.debug('Generated AI summary and tags', { ms: Date.now() - t0 });
  return {
    summary: parsed.summary,
    tags: parsed.tags.map((t) => t.trim().toLowerCase()).filter(Boolean),
  };
}

const FIXED_DOMAINS = [
  'Backend',
  'Frontend',
  'AI/ML',
  'System Design',
  'Databases',
  'DevOps/Cloud'
];

/**
 * Classifies an entry into one or two core domains from our fixed list.
 */
export async function classifyEntryDomains(
  title: string,
  content: string | null,
  type: string
): Promise<string[]> {
  const t0 = Date.now();
  const prompt = `Analyze this developer knowledge base entry:
Title: ${title}
Type: ${type}
Content: ${content || 'No text content'}

Classify this entry into one or more of these specific domains: ${FIXED_DOMAINS.join(', ')}.
You MUST respond with a JSON object containing a "domains" key, which holds an array of matched domains (max 2 matched domains). E.g.
{
  "domains": ["Backend", "Databases"]
}
If nothing matches, return:
{
  "domains": []
}`;

  try {
    const responseText = await generateTextWithFailover(prompt, undefined, true);
    const parsed = DomainsSchema.parse(parseLlmJson(responseText));
    const resDomains = parsed.domains.filter((d) => FIXED_DOMAINS.includes(d));
    logger.debug('Classified entry domains', { ms: Date.now() - t0 });
    return resDomains;
  } catch (e) {
    logger.error('Failed to parse domain classification response', { err: e });
  }
  return [];
}

/**
 * Generates an insight and next topic suggestions from the user's domain analysis data.
 * Validates output with Zod and retries once on schema/parse failure before throwing.
 */
export async function generateInsightAndNextTopics(
  domainCounts: Record<string, number>,
  totalEntries: number,
  generateFn: (
    prompt: string,
    systemInstruction?: string,
    responseJson?: boolean
  ) => Promise<string> = generateTextWithFailover
): Promise<{ insight: string; topics: { name: string; rationale: string }[] }> {
  const t0 = Date.now();
  const summaryData = Object.entries(domainCounts)
    .map(([domain, count]) => `- ${domain}: ${count} entries`)
    .join('\n');

  const prompt = `Analyze this developer's knowledge base state.
They have a total of ${totalEntries} entries across these categories:
${summaryData}

Provide:
1. One short, natural-language, technical summary insight (max 20 words, developer-focused, e.g. "Your database skills are solid, but you could document more of your system design learnings.")
2. A list of 3 suggested concepts/technologies to study next, matching their domain profile, with a 1-sentence explanation of why it fits.

You MUST respond with a JSON object matching this exact structure (use "name" and "rationale" keys):
{
  "insight": "insight text here",
  "topics": [
    { "name": "Topic/Tech Name", "rationale": "one sentence explaining why they should study it next" }
  ]
}`;

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const responseText = await generateFn(prompt, undefined, true);
    try {
      const rawJson = parseLlmJson(responseText);
      const validated = IntelligenceOutputSchema.parse(rawJson);
      logger.debug('Generated intelligence insight', { ms: Date.now() - t0 });
      return validated;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        logger.warn('Intelligence LLM output failed validation; retrying once.');
      }
    }
  }

  const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
  throw new LlmOutputValidationError(
    `Intelligence LLM output failed validation after retry: ${msg}`
  );
}

/**
 * Parses a new entry's content and extracts semantic links/edges to other existing entries.
 */
export async function extractSemanticLinks(
  title: string,
  content: string | null,
  otherEntries: { id: string; title: string }[]
): Promise<{ targetId: string; type: string }[]> {
  const t0 = Date.now();
  if (otherEntries.length === 0) return [];

  // Limit other entries context size to avoid token limit boundaries
  const candidatesStr = otherEntries
    .slice(0, 100) // inspect top 100 most recent entries for relationship linking
    .map(e => `ID: ${e.id} | Title: ${e.title}`)
    .join('\n');

  const prompt = `Analyze this developer knowledge base entry:
Title: ${title}
Content: ${content || 'No content'}

We have a list of other saved entry titles:
${candidatesStr}

Does the active entry have a conceptual connection, dependency, implementation detail, or alternative relationship to any of the other saved entries?
If yes, return a JSON object with a "links" key containing an array of matched links. E.g.
{
  "links": [
    { "targetId": "uuid-here", "type": "depends_on" }
  ]
}
Allowed relationship types: "depends_on", "implements", "relates_to", "alternative_to".
Only return links that have strong relevance. If no links are relevant, return:
{
  "links": []
}`;

  try {
    const responseText = await generateTextWithFailover(prompt, undefined, true);
    const parsed = SemanticLinksSchema.parse(parseLlmJson(responseText));
    const validLinks = parsed.links.filter(
      (link) =>
        otherEntries.some((e) => e.id === link.targetId) &&
        ['depends_on', 'implements', 'relates_to', 'alternative_to'].includes(link.type)
    );
    logger.debug('Extracted semantic links', { ms: Date.now() - t0, count: validLinks.length });
    return validLinks;
  } catch (e) {
    logger.error('Failed to parse semantic links response', { err: e });
  }
  return [];
}
