import type { SupabaseClient } from '@supabase/supabase-js';
import type { z } from 'zod';
import { getEmbedding } from '../gemini';
import type { createEntryBodySchema, updateEntryBodySchema } from '../schemas/entries';
import type { AttachmentRow, EntryUpdatePayload, FormattedEntry } from '../../types/db';
import { generateEntryAiMetadata, rebuildEntryDerivedData } from './entryAiPipeline';
import {
  ingestUrl as defaultIngestUrl,
  isIngestableType,
  isUrlIngestEnabled as defaultIsUrlIngestEnabled,
  type IngestSourceFields,
} from '../ingest/ingestUrl';
import {
  extractAttachmentsText,
  insertEntryAttachments,
  removeStoragePaths,
  syncEntryAttachments,
  type AttachmentInput,
} from './entryAttachments';
import { bindEntryTags, syncEntryTags } from './entryTags';
import { fetchFormattedEntryById } from './entryQueries';

export type CreateEntryBody = z.infer<typeof createEntryBodySchema>;
export type UpdateEntryBody = z.infer<typeof updateEntryBodySchema>;

export interface ServiceResult<T> {
  status: number;
  data?: T;
  error?: string;
}

export interface EntryWriteDeps {
  ingestUrl?: (url: string) => Promise<IngestSourceFields>;
  isUrlIngestEnabled?: () => boolean;
  generateAiMetadata?: typeof generateEntryAiMetadata;
  rebuildDerivedData?: typeof rebuildEntryDerivedData;
}

export async function createEntry(
  supabase: SupabaseClient,
  userId: string,
  body: CreateEntryBody,
  deps: EntryWriteDeps = {}
): Promise<ServiceResult<FormattedEntry>> {
  const { title, content, type, url, tag_ids, collection_id, is_pinned, attachments } = body;
  const incomingAttachments: AttachmentInput[] = Array.isArray(attachments) ? attachments : [];
  const uploadedPaths = incomingAttachments.map((att) => att.file_path).filter(Boolean);
  const cleanup = () =>
    removeStoragePaths(supabase, uploadedPaths, 'Failed to clean up uploaded storage files on rollback');

  const ingestEnabled = (deps.isUrlIngestEnabled ?? defaultIsUrlIngestEnabled)();
  const ingestFn = deps.ingestUrl ?? defaultIngestUrl;
  const genAi = deps.generateAiMetadata ?? generateEntryAiMetadata;
  const rebuildDerived = deps.rebuildDerivedData ?? rebuildEntryDerivedData;

  const trimmedUrl = url?.trim() || '';
  const sourceFields: IngestSourceFields | null =
    ingestEnabled && isIngestableType(type) && trimmedUrl
      ? await ingestFn(trimmedUrl)
      : null;

  const attachmentsText = await extractAttachmentsText(supabase, incomingAttachments);
  const ai = await genAi(title, type, content ?? null, attachmentsText, {
    phase: 'create',
  });

  const { data: newEntry, error: entryError } = await supabase
    .from('entries')
    .insert({
      user_id: userId,
      title,
      content: content || null,
      type,
      url: url || null,
      is_favorite: false,
      collection_id: collection_id || null,
      is_pinned: !!is_pinned,
      embedding: ai.embeddingVector ?? null,
      summary: ai.aiSummary ?? null,
      ai_tags: ai.aiTags ?? null,
      domains: ai.entryDomains ?? null,
      ...(sourceFields ? sourceFields : {}),
    })
    .select()
    .single();

  if (entryError) {
    await cleanup();
    return { status: 500, error: entryError.message };
  }

  if (Array.isArray(tag_ids) && tag_ids.length > 0) {
    const { error: joinError } = await bindEntryTags(supabase, newEntry.id, tag_ids);
    if (joinError) {
      await supabase.from('entries').delete().eq('id', newEntry.id);
      await cleanup();
      return { status: 500, error: joinError };
    }
  }

  if (incomingAttachments.length > 0) {
    const { error: attError } = await insertEntryAttachments(
      supabase,
      userId,
      newEntry.id,
      incomingAttachments
    );
    if (attError) {
      await supabase.from('entries').delete().eq('id', newEntry.id);
      await cleanup();
      return { status: 500, error: attError };
    }
  }

  await rebuildDerived(
    supabase,
    newEntry.id,
    userId,
    title,
    type,
    content || null,
    attachmentsText,
    'create',
    sourceFields?.source_content ?? null
  );

  const { entry: fullEntry, error: fetchError } = await fetchFormattedEntryById(supabase, newEntry.id);
  if (fetchError || !fullEntry) {
    return { status: 500, error: fetchError || 'Failed to load created entry' };
  }
  return { status: 201, data: fullEntry };
}

export async function updateEntry(
  supabase: SupabaseClient,
  userId: string,
  entryId: string,
  body: UpdateEntryBody,
  deps: EntryWriteDeps = {}
): Promise<ServiceResult<FormattedEntry>> {
  const { title, content, type, url, tag_ids, is_favorite, collection_id, is_pinned, attachments } = body;

  const ingestEnabled = (deps.isUrlIngestEnabled ?? defaultIsUrlIngestEnabled)();
  const ingestFn = deps.ingestUrl ?? defaultIngestUrl;
  const genAi = deps.generateAiMetadata ?? generateEntryAiMetadata;
  const rebuildDerived = deps.rebuildDerivedData ?? rebuildEntryDerivedData;

  let ai: Awaited<ReturnType<typeof generateEntryAiMetadata>> = {};
  let shouldRebuild = false;
  let finalTitle = '';
  let finalType = '';
  let finalContent: string | null = null;
  let finalAttachmentsText = '';
  let finalSourceContent: string | null = null;
  let sourceUpdate: Partial<EntryUpdatePayload> = {};

  if (
    title !== undefined ||
    type !== undefined ||
    content !== undefined ||
    attachments !== undefined ||
    url !== undefined
  ) {
    const { data: existingEntry } = await supabase
      .from('entries')
      .select('title, type, content, url, source_content, attachments(*)')
      .eq('id', entryId)
      .eq('user_id', userId)
      .maybeSingle();

    if (existingEntry) {
      finalTitle = title !== undefined ? String(title) : existingEntry.title;
      finalType = type !== undefined ? String(type) : existingEntry.type;
      finalContent =
        content !== undefined ? (content ? String(content) : null) : existingEntry.content;
      finalSourceContent = existingEntry.source_content ?? null;

      const prevUrl = existingEntry.url ? String(existingEntry.url).trim() : '';
      const nextUrl = url !== undefined ? (url ? String(url).trim() : '') : prevUrl;
      const urlChanged = url !== undefined && nextUrl !== prevUrl;

      if (urlChanged) {
        if (!nextUrl) {
          finalSourceContent = null;
          sourceUpdate = {
            source_content: null,
            source_hash: null,
            source_fetched_at: null,
            source_status: null,
            source_error: null,
            source_truncated: false,
          };
        } else if (ingestEnabled && isIngestableType(finalType)) {
          const ingested = await ingestFn(nextUrl);
          sourceUpdate = ingested;
          finalSourceContent = ingested.source_content;
        }
      }

      if (
        title !== undefined ||
        type !== undefined ||
        content !== undefined ||
        attachments !== undefined ||
        urlChanged
      ) {
        const finalAttachments =
          attachments !== undefined ? attachments : existingEntry.attachments || [];
        finalAttachmentsText = await extractAttachmentsText(supabase, finalAttachments);
        shouldRebuild = true;
        ai = await genAi(finalTitle, finalType, finalContent, finalAttachmentsText, {
          entryId,
          phase: 'update',
        });
      }
    }
  }

  const updateData: EntryUpdatePayload = { updated_at: new Date().toISOString(), ...sourceUpdate };
  if (title !== undefined) updateData.title = title;
  if (content !== undefined) updateData.content = content || null;
  if (type !== undefined) updateData.type = type;
  if (url !== undefined) updateData.url = url || null;
  if (is_favorite !== undefined) updateData.is_favorite = is_favorite;
  if (collection_id !== undefined) updateData.collection_id = collection_id || null;
  if (is_pinned !== undefined) updateData.is_pinned = is_pinned;
  if (ai.embeddingVector !== undefined) updateData.embedding = ai.embeddingVector;
  if (ai.aiSummary !== undefined) updateData.summary = ai.aiSummary;
  if (ai.aiTags !== undefined) updateData.ai_tags = ai.aiTags;
  if (ai.entryDomains !== undefined) updateData.domains = ai.entryDomains;

  const { data: updatedEntry, error: entryError } = await supabase
    .from('entries')
    .update(updateData)
    .eq('id', entryId)
    .eq('user_id', userId)
    .select()
    .maybeSingle();

  if (entryError) {
    return { status: 500, error: entryError.message };
  }
  if (!updatedEntry) {
    return { status: 404, error: 'Entry not found' };
  }

  if (Array.isArray(tag_ids)) {
    const { error: tagErr } = await syncEntryTags(supabase, entryId, tag_ids);
    if (tagErr) return { status: 500, error: tagErr };
  }

  if (Array.isArray(attachments)) {
    const { error: attErr } = await syncEntryAttachments(supabase, userId, entryId, attachments);
    if (attErr) return { status: 500, error: attErr };
  }

  if (shouldRebuild) {
    await rebuildDerived(
      supabase,
      entryId,
      userId,
      finalTitle,
      finalType,
      finalContent,
      finalAttachmentsText,
      'update',
      finalSourceContent
    );
  }

  const { entry: fullEntry, error: fetchError } = await fetchFormattedEntryById(supabase, entryId);
  if (fetchError || !fullEntry) {
    return { status: 500, error: fetchError || 'Failed to load updated entry' };
  }
  return { status: 200, data: fullEntry };
}

export async function deleteEntry(
  supabase: SupabaseClient,
  userId: string,
  entryId: string
): Promise<ServiceResult<{ message: string }>> {
  const { data: attachments, error: fetchError } = await supabase
    .from('attachments')
    .select('file_path')
    .eq('entry_id', entryId);

  if (fetchError) {
    return { status: 500, error: `Failed to fetch attachments for deletion: ${fetchError.message}` };
  }

  const { data: deletedEntry, error: deleteError } = await supabase
    .from('entries')
    .delete()
    .eq('id', entryId)
    .eq('user_id', userId)
    .select()
    .maybeSingle();

  if (deleteError) {
    return { status: 500, error: deleteError.message };
  }
  if (!deletedEntry) {
    return { status: 404, error: 'Entry not found' };
  }

  const filePaths = ((attachments || []) as Pick<AttachmentRow, 'file_path'>[]).map(
    (att) => att.file_path
  );
  await removeStoragePaths(
    supabase,
    filePaths,
    'Failed to delete attachment files from storage on entry delete',
    { entryId }
  );
  return { status: 200, data: { message: 'Entry successfully deleted' } };
}

export async function checkDuplicateEntry(
  supabase: SupabaseClient,
  body: { title: string; content?: string | null; type?: string }
): Promise<ServiceResult<{ duplicate: FormattedEntry | null }>> {
  const cleanType = body.type || 'note';
  const queryEmbedding = await getEmbedding(
    `Title: ${body.title}\nType: ${cleanType}\nContent: ${(body.content || '').trim()}`
  );

  const { data: matchedRows, error: rpcError } = await supabase.rpc('match_entries', {
    query_embedding: queryEmbedding,
    match_threshold: 0.92,
    match_count: 1,
  });

  if (rpcError) {
    return { status: 500, error: `Similarity RPC failed: ${rpcError.message}` };
  }
  if (!matchedRows || matchedRows.length === 0) {
    return { status: 200, data: { duplicate: null } };
  }

  const duplicateRow = matchedRows[0];
  const { entry, error } = await fetchFormattedEntryById(supabase, duplicateRow.id);
  if (error || !entry) {
    return { status: 200, data: { duplicate: null } };
  }
  return { status: 200, data: { duplicate: { ...entry, similarity: duplicateRow.similarity } } };
}
