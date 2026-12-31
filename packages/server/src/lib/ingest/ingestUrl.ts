import { safeFetch, type SafeFetchResult } from './safeFetch';
import { extractPage, type ExtractPageResult } from './extractPage';

export type SourceStatus = 'ok' | 'partial' | 'failed';

export interface IngestSourceFields {
  source_content: string | null;
  source_hash: string | null;
  source_fetched_at: string;
  source_status: SourceStatus;
  source_error: string | null;
  source_truncated: boolean;
}

export interface IngestUrlDeps {
  fetchPage?: (url: string) => Promise<SafeFetchResult>;
  extract?: (html: string, contentType: string) => ExtractPageResult;
  now?: () => Date;
}

export function isUrlIngestEnabled(): boolean {
  const raw = process.env.URL_INGEST_ENABLED;
  if (raw === undefined || raw.trim() === '') return true;
  return raw.trim().toLowerCase() !== 'false';
}

export function isIngestableType(type: string): boolean {
  return type === 'bookmark' || type === 'resource';
}

export async function ingestUrl(
  url: string,
  deps: IngestUrlDeps = {}
): Promise<IngestSourceFields> {
  const fetchPage = deps.fetchPage ?? ((target: string) => safeFetch(target));
  const extract = deps.extract ?? extractPage;
  const fetchedAt = (deps.now ?? (() => new Date()))().toISOString();

  const fetchResult = await fetchPage(url);
  if (!fetchResult.ok) {
    return {
      source_content: null,
      source_hash: null,
      source_fetched_at: fetchedAt,
      source_status: 'failed',
      source_error: fetchResult.reason,
      source_truncated: false,
    };
  }

  const extracted = extract(fetchResult.html, fetchResult.contentType);
  if (!extracted.ok) {
    return {
      source_content: null,
      source_hash: null,
      source_fetched_at: fetchedAt,
      source_status: 'failed',
      source_error: extracted.reason,
      source_truncated: false,
    };
  }

  return {
    source_content: extracted.text,
    source_hash: extracted.hash,
    source_fetched_at: fetchedAt,
    source_status: extracted.status,
    source_error: null,
    source_truncated: extracted.truncated,
  };
}
