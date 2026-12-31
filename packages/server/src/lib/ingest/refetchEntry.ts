import type { SupabaseClient } from '@supabase/supabase-js';
import { ingestUrl as defaultIngestUrl, type IngestSourceFields } from './ingestUrl';
import { extractAttachmentsText } from '../entries/entryAttachments';
import { rebuildEntryDerivedData } from '../entries/entryAiPipeline';
import type { EntryUpdatePayload } from '../../types/db';

export interface RefetchResponse {
  changed: boolean;
  status: 'ok' | 'partial' | 'failed';
  reason?: string;
}

export interface RefetchResult {
  httpStatus: number;
  data?: RefetchResponse;
  error?: string;
}

export interface RefetchEntryDeps {
  ingestUrl?: (url: string) => Promise<IngestSourceFields>;
  rebuildDerivedData?: typeof rebuildEntryDerivedData;
}

export async function refetchEntrySource(
  supabase: SupabaseClient,
  userId: string,
  entryId: string,
  deps: RefetchEntryDeps = {}
): Promise<RefetchResult> {
  const ingestFn = deps.ingestUrl ?? defaultIngestUrl;
  const rebuildDerived = deps.rebuildDerivedData ?? rebuildEntryDerivedData;

  const { data: existing, error: fetchError } = await supabase
    .from('entries')
    .select('id, title, type, content, url, source_hash, source_content, attachments(*)')
    .eq('id', entryId)
    .eq('user_id', userId)
    .maybeSingle();

  if (fetchError) {
    return { httpStatus: 500, error: fetchError.message };
  }
  if (!existing) {
    return { httpStatus: 404, error: 'Entry not found' };
  }

  const targetUrl = existing.url ? String(existing.url).trim() : '';
  if (!targetUrl) {
    return { httpStatus: 400, error: 'Entry does not have a URL to re-fetch' };
  }

  const ingested = await ingestFn(targetUrl);

  if (ingested.source_status === 'failed') {
    const failedUpdate: EntryUpdatePayload = {
      source_status: 'failed',
      source_error: ingested.source_error,
      source_fetched_at: ingested.source_fetched_at,
      updated_at: new Date().toISOString(),
    };
    const { error: updateErr } = await supabase
      .from('entries')
      .update(failedUpdate)
      .eq('id', entryId)
      .eq('user_id', userId);

    if (updateErr) {
      return { httpStatus: 500, error: updateErr.message };
    }
    return {
      httpStatus: 200,
      data: {
        changed: false,
        status: 'failed',
        reason: ingested.source_error ?? 'network_error',
      },
    };
  }

  const unchanged =
    Boolean(existing.source_hash) &&
    Boolean(ingested.source_hash) &&
    ingested.source_hash === existing.source_hash;

  if (unchanged) {
    const touchUpdate: EntryUpdatePayload = {
      source_status: ingested.source_status,
      source_error: null,
      source_fetched_at: ingested.source_fetched_at,
      source_truncated: ingested.source_truncated,
      updated_at: new Date().toISOString(),
    };
    const { error: updateErr } = await supabase
      .from('entries')
      .update(touchUpdate)
      .eq('id', entryId)
      .eq('user_id', userId);

    if (updateErr) {
      return { httpStatus: 500, error: updateErr.message };
    }
    return {
      httpStatus: 200,
      data: {
        changed: false,
        status: ingested.source_status,
      },
    };
  }

  const changedUpdate: EntryUpdatePayload = {
    source_content: ingested.source_content,
    source_hash: ingested.source_hash,
    source_fetched_at: ingested.source_fetched_at,
    source_status: ingested.source_status,
    source_error: null,
    source_truncated: ingested.source_truncated,
    updated_at: new Date().toISOString(),
  };

  const { error: updateErr } = await supabase
    .from('entries')
    .update(changedUpdate)
    .eq('id', entryId)
    .eq('user_id', userId);

  if (updateErr) {
    return { httpStatus: 500, error: updateErr.message };
  }

  const attachmentsText = await extractAttachmentsText(supabase, existing.attachments || []);
  await rebuildDerived(
    supabase,
    entryId,
    userId,
    existing.title,
    existing.type,
    existing.content ?? null,
    attachmentsText,
    'update',
    ingested.source_content
  );

  return {
    httpStatus: 200,
    data: {
      changed: true,
      status: ingested.source_status,
    },
  };
}
