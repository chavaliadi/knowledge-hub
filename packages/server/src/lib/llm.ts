import './env';
import { logger } from './logger';
import { getErrorMessage } from './errors';

export type SupportedGroqModel = 'openai/gpt-oss-120b' | 'llama-3.3-70b-versatile';

function extractGroqContent(result: unknown): string {
  if (!result || typeof result !== 'object') return '';
  const choices = (result as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return '';
  const content = (choices[0] as { message?: { content?: unknown } } | undefined)?.message?.content;
  return typeof content === 'string' ? content : '';
}

function extractGeminiContent(result: unknown): string {
  if (!result || typeof result !== 'object') return '';
  const candidates = (result as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return '';
  const parts = (candidates[0] as { content?: { parts?: unknown } } | undefined)?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) return '';
  const text = (parts[0] as { text?: unknown } | undefined)?.text;
  return typeof text === 'string' ? text : '';
}

/**
 * The stable primary production model ID for Groq.
 * Using `openai/gpt-oss-120b` (GA). Verified live against Groq's model list.
 */
const GROQ_MODEL: SupportedGroqModel = 'openai/gpt-oss-120b';

/**
 * Generates text using Groq (`openai/gpt-oss-120b`) as the primary provider,
 * with transparent fallback to Google Gemini (`gemini-2.5-flash`).
 *
 * Failover policy:
 *   - 429 (rate limit), 5xx (server errors), other transient non-OK statuses,
 *     network timeouts, and 200 OK empty responses -> fall back to Gemini
 *   - 400 (bad request) and 403 (permission denied) -> throw immediately without
 *     failing over, so client/config/prompt bugs are surfaced directly
 *   - If GROQ_API_KEY is missing, skip directly to Gemini
 */
export async function generateTextWithFailover(
  prompt: string,
  systemInstruction?: string,
  responseJson: boolean = false
): Promise<string> {
  const groqKey = process.env.GROQ_API_KEY || '';
  const geminiKey = process.env.GEMINI_API_KEY || '';

  let groqAttempted = false;

  // 1. Primary: Groq (openai/gpt-oss-120b)
  if (groqKey) {
    groqAttempted = true;
    try {
      const url = 'https://api.groq.com/openai/v1/chat/completions';

      const messages: { role: 'system' | 'user'; content: string }[] = [];
      if (systemInstruction) {
        messages.push({ role: 'system', content: systemInstruction });
      }
      messages.push({ role: 'user', content: prompt });

      const body: Record<string, unknown> = {
        model: GROQ_MODEL,
        messages,
        temperature: 0.2,
      };

      if (responseJson) {
        body.response_format = { type: 'json_object' };
      }

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${groqKey}`,
        },
        body: JSON.stringify(body),
      });

      if (response.ok) {
        const result: unknown = await response.json();
        const content = extractGroqContent(result);
        if (content) {
          logger.info(`LLM answered by Groq (primary, ${GROQ_MODEL}).`);
          return content;
        }
        logger.warn('Groq returned empty content; falling back to Gemini.');
        if (!geminiKey) {
          throw new Error('Groq returned an empty response and no Gemini fallback key is configured.');
        }
      } else {
        const errorText = await response.text();
        const status = response.status;
        logger.warn(`Groq generation failed (HTTP ${status}).`);

        // 400 / 403 -> client/config error — do NOT failover, surface immediately
        if (status === 400 || status === 403) {
          throw new Error(`Groq client error (HTTP ${status}): ${errorText}`);
        }

        if (!geminiKey) {
          throw new Error(`Groq API error (HTTP ${status}) and no Gemini fallback key configured.`);
        }
        logger.warn(`Falling back to Gemini after Groq HTTP ${status}.`);
      }
    } catch (err: unknown) {
      if (getErrorMessage(err, '').includes('Groq client error')) {
        throw err;
      }
      logger.error('Groq generation error', { err });
      if (!geminiKey) {
        throw err;
      }
      logger.warn('Falling back to Gemini after Groq request error.');
    }
  }

  // 2. Fallback (or sole provider when GROQ_API_KEY is absent): Google Gemini 2.5 Flash
  if (geminiKey) {
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

    const body: Record<string, unknown> = {
      contents: [{ parts: [{ text: prompt }] }],
    };

    if (systemInstruction) {
      body.systemInstruction = { parts: [{ text: systemInstruction }] };
    }

    if (responseJson) {
      body.generationConfig = { responseMimeType: 'application/json' };
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiKey,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text();
      const status = response.status;
      if (status === 400 || status === 403) {
        throw new Error(`Gemini client error (HTTP ${status}): ${errorText}`);
      }
      throw new Error(`Gemini API failed (HTTP ${status}): ${errorText}`);
    }

    const result: unknown = await response.json();
    const text = extractGeminiContent(result);
    if (!text) {
      throw new Error('Gemini API returned 200 OK with empty text content.');
    }

    logger.info(
      `LLM answered by Gemini (${groqAttempted ? 'fallback' : 'primary'}, gemini-2.5-flash).`
    );
    return text;
  }

  throw new Error(
    'All LLM providers failed or are unconfigured. Set GROQ_API_KEY and/or GEMINI_API_KEY in your .env file.'
  );
}
