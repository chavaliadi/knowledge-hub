import { createHash } from 'node:crypto';
import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';
import TurndownService from 'turndown';
import { logger } from '../logger';

export const MAX_SOURCE_CHARS = 80_000;
const MIN_ARTICLE_CHARS = 200;

export type ExtractPageResult =
  | {
      ok: true;
      status: 'ok' | 'partial';
      title: string | null;
      text: string;
      hash: string;
      truncated: boolean;
    }
  | {
      ok: false;
      reason: 'extract_empty';
    };

export function normalizeWhitespace(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function contentHash(text: string): string {
  const normalized = normalizeWhitespace(text);
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function capText(raw: string): { text: string; truncated: boolean } {
  const normalized = normalizeWhitespace(raw);
  if (normalized.length <= MAX_SOURCE_CHARS) {
    return { text: normalized, truncated: false };
  }
  return {
    text: normalized.slice(0, MAX_SOURCE_CHARS).trimEnd(),
    truncated: true,
  };
}

interface QueryableDocument {
  querySelector(selector: string): { getAttribute(name: string): string | null } | null;
}

function readMetaContent(doc: QueryableDocument, selectors: string[]): string | null {
  for (const selector of selectors) {
    const el = doc.querySelector(selector);
    const val = el?.getAttribute('content')?.trim();
    if (val) return val;
  }
  return null;
}

function createTurndown(): TurndownService {
  const td = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
  });
  td.remove(['script', 'style', 'noscript', 'iframe']);
  return td;
}

/**
 * Extracts readable markdown text from fetched HTML or plain text.
 * Falls back to title + meta/og description (status: 'partial') when Readability
 * yields fewer than 200 characters. Returns 'extract_empty' when nothing useful exists.
 */
export function extractPage(rawHtml: string, contentType: string): ExtractPageResult {
  const normalizedType = (contentType.split(';')[0] ?? '').trim().toLowerCase();

  if (normalizedType === 'text/plain') {
    const { text, truncated } = capText(rawHtml);
    if (!text) {
      return { ok: false, reason: 'extract_empty' };
    }
    return {
      ok: true,
      status: 'ok',
      title: null,
      text,
      hash: contentHash(text),
      truncated,
    };
  }

  try {
    const { document } = parseHTML(rawHtml);
    const pageTitle = document.title?.trim() || null;
    const ogTitle = readMetaContent(document, ['meta[property="og:title"]', 'meta[name="twitter:title"]']);
    const metaDescription = readMetaContent(document, [
      'meta[property="og:description"]',
      'meta[name="description"]',
      'meta[name="twitter:description"]',
    ]);

    let articleTitle: string | null = null;
    let articleMarkdown = '';

    try {
      const reader = new Readability(document as unknown as globalThis.Document);
      const parsed = reader.parse();
      if (parsed?.content) {
        articleTitle = parsed.title?.trim() || null;
        const td = createTurndown();
        articleMarkdown = normalizeWhitespace(td.turndown(parsed.content));
      }
    } catch {
      logger.warn('Readability parse failed; falling back to page metadata', { reason: 'readability_fallback' });
    }

    if (articleMarkdown.length >= MIN_ARTICLE_CHARS) {
      const { text, truncated } = capText(articleMarkdown);
      return {
        ok: true,
        status: 'ok',
        title: articleTitle || ogTitle || pageTitle,
        text,
        hash: contentHash(text),
        truncated,
      };
    }

    const fallbackParts = [articleTitle || ogTitle || pageTitle, metaDescription].filter(
      (part): part is string => Boolean(part && part.trim())
    );
    const fallbackText = fallbackParts.join('\n\n');
    if (fallbackText.length > 0) {
      const { text, truncated } = capText(fallbackText);
      return {
        ok: true,
        status: 'partial',
        title: articleTitle || ogTitle || pageTitle,
        text,
        hash: contentHash(text),
        truncated,
      };
    }

    return { ok: false, reason: 'extract_empty' };
  } catch {
    logger.warn('HTML extraction failed', { reason: 'extract_empty' });
    return { ok: false, reason: 'extract_empty' };
  }
}
