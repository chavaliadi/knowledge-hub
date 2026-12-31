import type { SupabaseClient } from '@supabase/supabase-js';
import {
  formatEntryRecord,
  type EntryWithRelationsRow,
  type FormattedEntry,
  type MatchEntryRow,
} from '../../types/db';

export const ENTRY_RELATIONS_SELECT =
  '*, entry_tags(tag:tags(id, name)), collections(name), attachments(*)';

export const ENTRY_LIST_SELECT =
  'id, user_id, title, content, type, url, is_favorite, collection_id, is_pinned, embedding, summary, ai_tags, domains, source_hash, source_fetched_at, source_status, source_error, source_truncated, created_at, updated_at, entry_tags(tag:tags(id, name)), collections(name), attachments(*)';

export function selectRelatedIds(
  matches: Pick<MatchEntryRow, 'id' | 'similarity'>[],
  currentEntryId: string,
  limit = 5
): string[] {
  return matches
    .filter((r) => r.id !== currentEntryId)
    .slice(0, limit)
    .map((r) => r.id);
}

export function sortRelatedEntries(
  entries: FormattedEntry[],
  similarityMap: Map<string, number>
): FormattedEntry[] {
  return entries
    .map((item) => ({
      ...item,
      similarity: similarityMap.get(item.id),
    }))
    .sort((a, b) => (similarityMap.get(b.id) || 0) - (similarityMap.get(a.id) || 0));
}

export async function fetchFormattedEntryById(
  supabase: SupabaseClient,
  entryId: string,
  userId?: string
): Promise<{ entry: FormattedEntry | null; error: string | null }> {
  let query = supabase
    .from('entries')
    .select(ENTRY_RELATIONS_SELECT)
    .eq('id', entryId);

  if (userId) {
    query = query.eq('user_id', userId);
  }

  const { data, error } = await query.maybeSingle();
  if (error) {
    return { entry: null, error: error.message };
  }
  return { entry: data ? formatEntryRecord(data as EntryWithRelationsRow) : null, error: null };
}

export async function listFormattedEntries(
  supabase: SupabaseClient,
  userId: string,
  filters: { type?: string; collectionId?: string; entryIds: string[] | null }
): Promise<{ entries: FormattedEntry[]; error: string | null }> {
  let dbQuery = supabase
    .from('entries')
    .select(ENTRY_LIST_SELECT)
    .eq('user_id', userId);

  if (filters.type) {
    dbQuery = dbQuery.eq('type', filters.type);
  }
  if (filters.collectionId) {
    dbQuery = dbQuery.eq('collection_id', filters.collectionId);
  }
  if (filters.entryIds !== null) {
    dbQuery = dbQuery.in('id', filters.entryIds);
  }

  const { data, error } = await dbQuery
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    return { entries: [], error: error.message };
  }

  const entries = ((data || []) as unknown as EntryWithRelationsRow[])
    .map((row) => formatEntryRecord(row))
    .filter((row): row is FormattedEntry => row !== null);

  return { entries, error: null };
}

export async function fetchRelatedEntries(
  supabase: SupabaseClient,
  entryId: string,
  userId: string
): Promise<{ entries: FormattedEntry[]; error: string | null }> {
  const { data: entry, error: fetchError } = await supabase
    .from('entries')
    .select('embedding')
    .eq('id', entryId)
    .eq('user_id', userId)
    .maybeSingle();

  if (fetchError) {
    return { entries: [], error: fetchError.message };
  }

  if (!entry || !entry.embedding) {
    return { entries: [], error: null };
  }

  const { data: matchedRows, error: rpcError } = await supabase.rpc('match_entries', {
    query_embedding: entry.embedding,
    match_threshold: 0.75,
    match_count: 6,
  });

  if (rpcError) {
    return { entries: [], error: `RPC match_entries failed: ${rpcError.message}` };
  }

  const typedMatches = (matchedRows || []) as Pick<MatchEntryRow, 'id' | 'similarity'>[];
  const relatedIds = selectRelatedIds(typedMatches, entryId, 5);
  if (relatedIds.length === 0) {
    return { entries: [], error: null };
  }

  const { data: fullEntries, error: getFullError } = await supabase
    .from('entries')
    .select(ENTRY_LIST_SELECT)
    .in('id', relatedIds);

  if (getFullError) {
    return { entries: [], error: getFullError.message };
  }

  const similarityMap = new Map<string, number>(
    typedMatches.map((r) => [r.id, r.similarity] as [string, number])
  );

  const formatted = ((fullEntries || []) as unknown as EntryWithRelationsRow[])
    .map((row) => formatEntryRecord(row))
    .filter((item): item is FormattedEntry => item !== null);

  return { entries: sortRelatedEntries(formatted, similarityMap), error: null };
}
