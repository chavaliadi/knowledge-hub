import { z } from 'zod';

export const IntelligenceTopicSchema = z.object({
  name: z.string().trim().min(1),
  rationale: z.string(),
});

export const IntelligenceOutputSchema = z.object({
  insight: z.string().trim().min(1),
  topics: z.array(IntelligenceTopicSchema).min(1),
});

export type IntelligenceTopic = z.infer<typeof IntelligenceTopicSchema>;
export type IntelligenceOutput = z.infer<typeof IntelligenceOutputSchema>;

export class LlmOutputValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmOutputValidationError';
  }
}

/**
 * Strips markdown code fences (``` or ```json) and surrounding prose before JSON.parse.
 */
export function parseLlmJson(raw: string): unknown {
  let text = raw.trim();

  // Extract content inside ```...``` if fenced
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    text = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(text);
  } catch {
    // Fallback: extract outermost {...} or [...] slice if wrapped in commentary
    const firstObj = text.indexOf('{');
    const lastObj = text.lastIndexOf('}');
    const firstArr = text.indexOf('[');
    const lastArr = text.lastIndexOf(']');

    if (firstObj !== -1 && lastObj > firstObj && (firstArr === -1 || firstObj < firstArr)) {
      return JSON.parse(text.slice(firstObj, lastObj + 1));
    }
    if (firstArr !== -1 && lastArr > firstArr) {
      return JSON.parse(text.slice(firstArr, lastArr + 1));
    }
    throw new SyntaxError('No valid JSON object or array found in LLM response.');
  }
}

export function isValidCachedIntelligenceReport(report: unknown): boolean {
  if (!report || typeof report !== 'object') return false;
  const r = report as Record<string, unknown>;
  if (typeof r.insights !== 'string' || r.insights.trim().length === 0) return false;
  const topicsParsed = z.array(IntelligenceTopicSchema).min(1).safeParse(r.missing_topics);
  return topicsParsed.success;
}
