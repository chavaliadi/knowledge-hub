import { Router } from 'express';
import { getSupabaseClient } from '../lib/supabase';
import type { AuthenticatedRequest } from '../middleware/auth';
import type { Response } from 'express';
import { getEmbedding, getAISummaryAndTags, classifyEntryDomains } from '../lib/gemini';
import { extractTextFromAttachment } from '../lib/attachments';
import { rebuildEntryChunks } from '../lib/chunks';
import { rebuildEntrySemanticLinks } from '../lib/graph';
import { STORAGE_BUCKET, validateAttachmentsForUser } from '../lib/storageSecurity';
import { formatValidationError, getErrorMessage } from '../lib/errors';
import { logger } from '../lib/logger';
import { validate, type ValidatedRequest } from '../middleware/validate';
import { idParamSchema } from '../lib/schemas/common';
import {
  attachmentInputSchema,
  checkDuplicateBodySchema,
  createEntryBodySchema,
  listEntriesQuerySchema,
  updateEntryBodySchema,
} from '../lib/schemas/entries';
import type { z } from 'zod';
import {
  formatEntryRecord,
  type AttachmentRow,
  type EntryUpdatePayload,
  type EntryWithRelationsRow,
  type MatchEntryRow,
} from '../types/db';

type AttachmentInput = z.infer<typeof attachmentInputSchema>;

const getEntryEmbedText = (title: string, type: string, content: string | null) => {
  return `Title: ${title}\nType: ${type}\nContent: ${content || ''}`;
};

const router = Router();

// GET /entries - Fetch all entries for authenticated user
router.get('/', validate({ query: listEntriesQuerySchema }), async (req: AuthenticatedRequest & ValidatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  const userId = req.user!.id;
  const { type, tag, collectionId } = req.validated?.query || req.query;

  try {
    let entryIds: string[] | null = null;

    // Filter by tag name if provided
    if (tag) {
      const { data: tagData, error: tagError } = await supabase
        .from('tags')
        .select('id')
        .eq('user_id', userId)
        .eq('name', (tag as string).trim().toLowerCase())
        .maybeSingle();

      if (tagError) {
        res.status(500).json({ error: tagError.message });
        return;
      }

      if (!tagData) {
        // Tag doesn't exist, hence no entries will match
        res.json([]);
        return;
      }

      const { data: etData, error: etError } = await supabase
        .from('entry_tags')
        .select('entry_id')
        .eq('tag_id', tagData.id);

      if (etError) {
        res.status(500).json({ error: etError.message });
        return;
      }

      entryIds = etData ? (etData as { entry_id: string }[]).map((et) => et.entry_id) : [];
    }

    let dbQuery = supabase
      .from('entries')
      .select('*, entry_tags(tag:tags(id, name)), collections(name), attachments(*)')
      .eq('user_id', userId);

    if (type) {
      dbQuery = dbQuery.eq('type', type as string);
    }

    if (collectionId) {
      dbQuery = dbQuery.eq('collection_id', collectionId as string);
    }

    if (entryIds !== null) {
      dbQuery = dbQuery.in('id', entryIds);
    }

    // Sort pinned items to the top, then newest entries first
    const { data, error } = await dbQuery
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    const formattedEntries = ((data || []) as EntryWithRelationsRow[]).map((row) => formatEntryRecord(row));
    res.json(formattedEntries);
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

// GET /entries/:id - Get a single entry
router.get('/:id', validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  const userId = req.user!.id;
  const { id } = req.params;

  try {
    const { data, error } = await supabase
      .from('entries')
      .select('*, entry_tags(tag:tags(id, name)), collections(name), attachments(*)')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    if (!data) {
      res.status(404).json({ error: 'Entry not found' });
      return;
    }

    res.json(formatEntryRecord(data as EntryWithRelationsRow));
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

// POST /entries - Create a new entry
router.post('/', validate({ body: createEntryBodySchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  const userId = req.user!.id;
  const { title, content, type, url, tag_ids, collection_id, is_pinned, attachments } = req.body;

  const attCheck = validateAttachmentsForUser(attachments, userId);
  if (!attCheck.ok) {
    res.status(400).json(formatValidationError([{ path: attCheck.path, message: attCheck.message }]));
    return;
  }

  const uploadedPaths: string[] = Array.isArray(attachments)
    ? (attachments as AttachmentInput[]).map((att) => att.file_path).filter(Boolean)
    : [];

  const cleanupUploadedFiles = async () => {
    if (uploadedPaths.length === 0) return;
    try {
      const { error: cleanupError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove(uploadedPaths);
      if (cleanupError) {
        logger.error('Failed to clean up uploaded storage files on rollback', { message: cleanupError.message });
      }
    } catch (cleanupErr: unknown) {
      logger.error('Unexpected error cleaning up uploaded storage files', { err: cleanupErr });
    }
  };

  try {
    // Extract text from attachments if present
    let attachmentsText = '';
    if (attachments && Array.isArray(attachments) && attachments.length > 0) {
      const extractedTexts = [];
      for (const att of attachments) {
        const text = await extractTextFromAttachment(supabase, att.file_path, att.mime_type, att.file_name);
        if (text) {
          extractedTexts.push(`[File: ${att.file_name}]\n${text}`);
        }
      }
      if (extractedTexts.length > 0) {
        attachmentsText = extractedTexts.join('\n\n');
      }
    }

    // Generate embedding vector using Google Gemini (including attachment content)
    let embeddingVector: number[] | null = null;
    try {
      let embedText = getEntryEmbedText(title, type, content);
      if (attachmentsText) {
        embedText += `\n\nAttachments Content:\n${attachmentsText}`;
      }
      embeddingVector = await getEmbedding(embedText);
    } catch (embedErr: unknown) {
      logger.error('Failed to generate embedding for new entry', { err: embedErr });
    }

    let aiSummary: string | null = null;
    let aiTags: string[] | null = null;
    try {
      let summaryText = content || '';
      if (attachmentsText) {
        summaryText += `\n[Attachments Content Preview]: ${attachmentsText.slice(0, 1000)}`;
      }
      const aiResult = await getAISummaryAndTags(title, type, summaryText);
      aiSummary = aiResult.summary;
      aiTags = aiResult.tags;
    } catch (aiErr: unknown) {
      logger.error('Failed to generate AI summary/tags for entry', { err: aiErr });
    }

    let entryDomains: string[] | null = null;
    try {
      entryDomains = await classifyEntryDomains(title, content, type);
    } catch (classErr: unknown) {
      logger.error('Failed to classify entry domains', { err: classErr });
    }

    // 1. Insert Entry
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
        embedding: embeddingVector,
        summary: aiSummary,
        ai_tags: aiTags,
        domains: entryDomains
      })
      .select()
      .single();

    if (entryError) {
      await cleanupUploadedFiles();
      res.status(500).json({ error: entryError.message });
      return;
    }

    // 2. Associate tags if present
    if (tag_ids && Array.isArray(tag_ids) && tag_ids.length > 0) {
      const joinRows = tag_ids.map((tagId: string) => ({
        entry_id: newEntry.id,
        tag_id: tagId
      }));

      const { error: joinError } = await supabase
        .from('entry_tags')
        .insert(joinRows);

      if (joinError) {
        // Rollback entry insert and clean up uploaded files
        await supabase.from('entries').delete().eq('id', newEntry.id);
        await cleanupUploadedFiles();
        res.status(500).json({ error: `Failed to bind tags: ${joinError.message}` });
        return;
      }
    }

    // 3. Associate attachments if present
    if (attachments && Array.isArray(attachments) && attachments.length > 0) {
      const attachmentRows = (attachments as AttachmentInput[]).map((att) => ({
        user_id: userId,
        entry_id: newEntry.id,
        file_path: att.file_path,
        file_name: att.file_name,
        file_size: att.file_size,
        mime_type: att.mime_type
      }));

      const { error: attError } = await supabase
        .from('attachments')
        .insert(attachmentRows);

      if (attError) {
        // Rollback entry insert and clean up uploaded files
        await supabase.from('entries').delete().eq('id', newEntry.id);
        await cleanupUploadedFiles();
        res.status(500).json({ error: `Failed to save attachments: ${attError.message}` });
        return;
      }
    }
    
    // 3.5. Rebuild chunk-level embeddings
    try {
      await rebuildEntryChunks(
        supabase,
        newEntry.id,
        userId,
        title,
        type,
        content || null,
        attachmentsText
      );
    } catch (chunkErr: unknown) {
      logger.error('Failed to build chunks for entry', { entryId: newEntry.id, err: chunkErr });
    }

    try {
      await rebuildEntrySemanticLinks(
        supabase,
        newEntry.id,
        userId,
        title,
        content || null
      );
    } catch (linkErr: unknown) {
      logger.error('Failed to build concept links for entry', { entryId: newEntry.id, err: linkErr });
    }

    // 4. Fetch complete populated entry
    const { data: fullEntry, error: fetchError } = await supabase
      .from('entries')
      .select('*, entry_tags(tag:tags(id, name)), collections(name), attachments(*)')
      .eq('id', newEntry.id)
      .single();

    if (fetchError) {
      res.status(500).json({ error: fetchError.message });
      return;
    }

    res.status(201).json(formatEntryRecord(fullEntry as EntryWithRelationsRow));
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

// PUT /entries/:id - Update an entry
router.put('/:id', validate({ params: idParamSchema, body: updateEntryBodySchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  const userId = req.user!.id;
  const entryId = String(req.params.id);
  const { title, content, type, url, tag_ids, is_favorite, collection_id, is_pinned, attachments } = req.body;

  const attCheck = validateAttachmentsForUser(attachments, userId);
  if (!attCheck.ok) {
    res.status(400).json(formatValidationError([{ path: attCheck.path, message: attCheck.message }]));
    return;
  }

  try {
    // If text fields or attachments are updated, we need to regenerate embeddings and summary.
    let embeddingVector: number[] | undefined = undefined;
    let aiSummary: string | undefined = undefined;
    let aiTags: string[] | undefined = undefined;
    let entryDomains: string[] | undefined = undefined;

    let shouldRebuildChunks = false;
    let finalTitle = '';
    let finalType = '';
    let finalContent: string | null = null;
    let finalAttachmentsText = '';
    
    if (title !== undefined || type !== undefined || content !== undefined || attachments !== undefined) {
      const { data: existingEntry, error: fetchErr } = await supabase
        .from('entries')
        .select('title, type, content, attachments(*)')
        .eq('id', entryId)
        .eq('user_id', userId)
        .maybeSingle();

      if (existingEntry) {
        const computedTitle = title !== undefined ? String(title) : existingEntry.title;
        const computedType = type !== undefined ? String(type) : existingEntry.type;
        const computedContent = content !== undefined ? (content ? String(content) : null) : existingEntry.content;
        
        // Final attachments to be embedded
        const finalAttachments = attachments !== undefined ? attachments : (existingEntry.attachments || []);
        
        let attachmentsText = '';
        if (finalAttachments && Array.isArray(finalAttachments) && finalAttachments.length > 0) {
          const extractedTexts = [];
          for (const att of finalAttachments) {
            const text = await extractTextFromAttachment(supabase, att.file_path, att.mime_type || att.mimeType, att.file_name || att.name);
            if (text) {
              extractedTexts.push(`[File: ${att.file_name || att.name}]\n${text}`);
            }
          }
          if (extractedTexts.length > 0) {
            attachmentsText = extractedTexts.join('\n\n');
          }
        }

        shouldRebuildChunks = true;
        finalTitle = computedTitle;
        finalType = computedType;
        finalContent = computedContent || null;
        finalAttachmentsText = attachmentsText;

        try {
          let embedText = getEntryEmbedText(computedTitle, computedType, computedContent);
          if (attachmentsText) {
            embedText += `\n\nAttachments Content:\n${attachmentsText}`;
          }
          embeddingVector = await getEmbedding(embedText);
        } catch (embedErr: unknown) {
          logger.error('Failed to regenerate embedding on update', { entryId, err: embedErr });
        }

        try {
          let summaryText = computedContent || '';
          if (attachmentsText) {
            summaryText += `\n[Attachments Content Preview]: ${attachmentsText.slice(0, 1000)}`;
          }
          const aiResult = await getAISummaryAndTags(computedTitle, computedType, summaryText);
          aiSummary = aiResult.summary;
          aiTags = aiResult.tags;
        } catch (aiErr: unknown) {
          logger.error('Failed to regenerate AI summary/tags on update', { entryId, err: aiErr });
        }

        try {
          entryDomains = await classifyEntryDomains(computedTitle, computedContent, computedType);
        } catch (classErr: unknown) {
          logger.error('Failed to regenerate domains on update', { entryId, err: classErr });
        }
      }
    }

    // 1. Update Entry
    const updateData: EntryUpdatePayload = {
      updated_at: new Date().toISOString(),
    };
    if (title !== undefined) updateData.title = title;
    if (content !== undefined) updateData.content = content || null;
    if (type !== undefined) updateData.type = type;
    if (url !== undefined) updateData.url = url || null;
    if (is_favorite !== undefined) updateData.is_favorite = is_favorite;
    if (collection_id !== undefined) updateData.collection_id = collection_id || null;
    if (is_pinned !== undefined) updateData.is_pinned = is_pinned;
    if (embeddingVector !== undefined) updateData.embedding = embeddingVector;
    if (aiSummary !== undefined) updateData.summary = aiSummary;
    if (aiTags !== undefined) updateData.ai_tags = aiTags;
    if (entryDomains !== undefined) updateData.domains = entryDomains;

    const { data: updatedEntry, error: entryError } = await supabase
      .from('entries')
      .update(updateData)
      .eq('id', entryId)
      .eq('user_id', userId)
      .select()
      .maybeSingle();

    if (entryError) {
      res.status(500).json({ error: entryError.message });
      return;
    }

    if (!updatedEntry) {
      res.status(404).json({ error: 'Entry not found' });
      return;
    }

    // 2. Sync tags
    if (tag_ids && Array.isArray(tag_ids)) {
      // Delete existing join entries
      const { error: deleteError } = await supabase
        .from('entry_tags')
        .delete()
        .eq('entry_id', entryId);

      if (deleteError) {
        res.status(500).json({ error: `Failed to update tags: ${deleteError.message}` });
        return;
      }

      // Re-insert new tag mappings
      if (tag_ids.length > 0) {
        const joinRows = tag_ids.map((tagId: string) => ({
          entry_id: entryId,
          tag_id: tagId
        }));

        const { error: joinError } = await supabase
          .from('entry_tags')
          .insert(joinRows);

        if (joinError) {
          res.status(500).json({ error: `Failed to insert tags: ${joinError.message}` });
          return;
        }
      }
    }

    // 3. Sync attachments
    if (attachments && Array.isArray(attachments)) {
      // Fetch existing attachments for this entry
      const { data: existingAtts, error: fetchAttsError } = await supabase
        .from('attachments')
        .select('*')
        .eq('entry_id', entryId);

      if (fetchAttsError) {
        res.status(500).json({ error: `Failed to fetch existing attachments: ${fetchAttsError.message}` });
        return;
      }

      const existingAttsList = (existingAtts || []) as AttachmentRow[];
      const incomingAttachments = attachments as AttachmentInput[];

      // Identify deleted attachments (present in DB, but not in update payload)
      const newPaths = new Set(incomingAttachments.map((a) => a.file_path));
      const toDelete = existingAttsList.filter((a) => !newPaths.has(a.file_path));

      // Identify newly added attachments (present in update payload, but not in DB)
      const existingPaths = new Set(existingAttsList.map((a) => a.file_path));
      const toInsert = incomingAttachments.filter((a) => !existingPaths.has(a.file_path));

      // Delete removed attachments from database & Supabase Storage
      if (toDelete.length > 0) {
        const deleteIds = toDelete.map((a) => a.id);
        const deletePaths = toDelete.map((a) => a.file_path);

        const { error: dbDeleteError } = await supabase
          .from('attachments')
          .delete()
          .in('id', deleteIds);

        if (dbDeleteError) {
          res.status(500).json({ error: `Failed to delete attachments from DB: ${dbDeleteError.message}` });
          return;
        }

        // Delete files from storage
        const { error: storageDeleteError } = await supabase.storage
          .from('Knowledge-Hub')
          .remove(deletePaths);

        if (storageDeleteError) {
          logger.error('Failed to delete removed attachment files from storage', { entryId, message: storageDeleteError.message });
        }
      }

      // Insert new attachments
      if (toInsert.length > 0) {
        const insertRows = toInsert.map((att) => ({
          user_id: userId,
          entry_id: entryId,
          file_path: att.file_path,
          file_name: att.file_name,
          file_size: att.file_size,
          mime_type: att.mime_type
        }));

        const { error: insertError } = await supabase
          .from('attachments')
          .insert(insertRows);

        if (insertError) {
          res.status(500).json({ error: `Failed to insert new attachments: ${insertError.message}` });
          return;
        }
      }
    }

    // 3.5. Rebuild chunk-level embeddings
    if (shouldRebuildChunks) {
      try {
        await rebuildEntryChunks(
          supabase,
          entryId,
          userId,
          finalTitle,
          finalType,
          finalContent,
          finalAttachmentsText
        );
      } catch (chunkErr: unknown) {
        logger.error('Failed to rebuild chunks on update', { entryId, err: chunkErr });
      }

      try {
        await rebuildEntrySemanticLinks(
          supabase,
          entryId,
          userId,
          finalTitle,
          finalContent
        );
      } catch (linkErr: unknown) {
        logger.error('Failed to rebuild concept links on update', { entryId, err: linkErr });
      }
    }

    // 4. Fetch full updated entry
    const { data: fullEntry, error: fetchError } = await supabase
      .from('entries')
      .select('*, entry_tags(tag:tags(id, name)), collections(name), attachments(*)')
      .eq('id', entryId)
      .single();

    if (fetchError) {
      res.status(500).json({ error: fetchError.message });
      return;
    }

    res.json(formatEntryRecord(fullEntry as EntryWithRelationsRow));
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

// DELETE /entries/:id - Delete an entry
router.delete('/:id', validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  const userId = req.user!.id;
  const { id } = req.params;

  try {
    // 1. Fetch attachments to get file paths for storage cleanup
    const { data: attachments, error: fetchError } = await supabase
      .from('attachments')
      .select('file_path')
      .eq('entry_id', id);

    if (fetchError) {
      res.status(500).json({ error: `Failed to fetch attachments for deletion: ${fetchError.message}` });
      return;
    }

    // 2. Delete entry (cascades deletion to DB attachment rows)
    const { data: deletedEntry, error: deleteError } = await supabase
      .from('entries')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .maybeSingle();

    if (deleteError) {
      res.status(500).json({ error: deleteError.message });
      return;
    }

    if (!deletedEntry) {
      res.status(404).json({ error: 'Entry not found' });
      return;
    }

    // 3. Delete physical files from Supabase Storage
    if (attachments && attachments.length > 0) {
      const filePaths = (attachments as Pick<AttachmentRow, 'file_path'>[]).map((att) => att.file_path);
      const { error: storageDeleteError } = await supabase.storage
        .from('Knowledge-Hub')
        .remove(filePaths);

      if (storageDeleteError) {
        logger.error('Failed to delete attachment files from storage on entry delete', { entryId: id, message: storageDeleteError.message });
      }
    }

    res.json({ message: 'Entry successfully deleted' });
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

// GET /entries/:id/related - Fetch up to 5 similar entries for context
router.get('/:id/related', validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  const userId = req.user!.id;
  const { id } = req.params;

  try {
    // 1. Fetch current entry's embedding
    const { data: entry, error: fetchError } = await supabase
      .from('entries')
      .select('embedding')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();

    if (fetchError) {
      res.status(500).json({ error: fetchError.message });
      return;
    }

    if (!entry || !entry.embedding) {
      res.json([]);
      return;
    }

    // 2. Query similarity matches
    const { data: matchedRows, error: rpcError } = await supabase.rpc('match_entries', {
      query_embedding: entry.embedding,
      match_threshold: 0.75, // threshold tuned for topic relations
      match_count: 6, // 5 + 1 buffer for self
    });

    if (rpcError) {
      res.status(500).json({ error: `RPC match_entries failed: ${rpcError.message}` });
      return;
    }

    const typedMatches = (matchedRows || []) as Pick<MatchEntryRow, 'id' | 'similarity'>[];

    // 3. Filter out self and limit to 5
    const relatedIds = typedMatches
      .filter((r) => r.id !== id)
      .slice(0, 5)
      .map((r) => r.id);

    if (relatedIds.length === 0) {
      res.json([]);
      return;
    }

    // 4. Fetch complete entry details for related items
    const { data: fullEntries, error: getFullError } = await supabase
      .from('entries')
      .select('*, entry_tags(tag:tags(id, name)), collections(name), attachments(*)')
      .in('id', relatedIds);

    if (getFullError) {
      res.status(500).json({ error: getFullError.message });
      return;
    }

    // Map matched score back to full entry lists
    const similarityMap = new Map<string, number>(
      typedMatches.map((r) => [r.id, r.similarity] as [string, number])
    );

    const formattedResults = ((fullEntries || []) as EntryWithRelationsRow[])
      .map((item) => {
        const formatted = formatEntryRecord(item);
        return formatted
          ? {
              ...formatted,
              similarity: similarityMap.get(item.id),
            }
          : null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => (similarityMap.get(b.id) || 0) - (similarityMap.get(a.id) || 0));

    res.json(formattedResults);
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

// POST /entries/check-duplicate - Check for duplicates synchronously
router.post('/check-duplicate', validate({ body: checkDuplicateBodySchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { title, content, type } = req.body;

  try {
    const supabase = getSupabaseClient(req.headers.authorization);
    
    // 1. Generate text embedding synchronously using the title, type, and content
    const cleanType = type || 'note';
    const embedText = `Title: ${title}\nType: ${cleanType}\nContent: ${(content || '').trim()}`;
    const queryEmbedding = await getEmbedding(embedText);

    // 2. Call pgvector similarity search RPC
    const { data: matchedRows, error: rpcError } = await supabase.rpc('match_entries', {
      query_embedding: queryEmbedding,
      match_threshold: 0.92, // High threshold for near-duplicate identification
      match_count: 1
    });

    if (rpcError) {
      res.status(500).json({ error: `Similarity RPC failed: ${rpcError.message}` });
      return;
    }

    if (!matchedRows || matchedRows.length === 0) {
      res.json({ duplicate: null });
      return;
    }

    // 3. Retrieve populated details for the duplicate item
    const duplicateRow = matchedRows[0];
    const { data: fullEntry, error: fetchError } = await supabase
      .from('entries')
      .select('*, entry_tags(tag:tags(id, name)), collections(name), attachments(*)')
      .eq('id', duplicateRow.id)
      .maybeSingle();

    if (fetchError || !fullEntry) {
      res.json({ duplicate: null });
      return;
    }

    const formatted = formatEntryRecord(fullEntry as EntryWithRelationsRow);
    res.json({
      duplicate: formatted
        ? {
            ...formatted,
            similarity: duplicateRow.similarity,
          }
        : null,
    });
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

export default router;
