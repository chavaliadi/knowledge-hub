import type { SupabaseClient } from '@supabase/supabase-js';
import type { z } from 'zod';
import { extractTextFromAttachment } from '../attachments';
import { STORAGE_BUCKET } from '../storageSecurity';
import { logger } from '../logger';
import type { attachmentInputSchema } from '../schemas/entries';
import type { AttachmentRow } from '../../types/db';

export type AttachmentInput = z.infer<typeof attachmentInputSchema>;

interface ExtractableAttachment {
  file_path: string;
  mime_type?: string;
  mimeType?: string;
  file_name?: string;
  name?: string;
}

export function diffAttachments(
  existing: Pick<AttachmentRow, 'id' | 'file_path'>[],
  incoming: AttachmentInput[]
): { toDelete: Pick<AttachmentRow, 'id' | 'file_path'>[]; toInsert: AttachmentInput[] } {
  const newPaths = new Set(incoming.map((a) => a.file_path));
  const existingPaths = new Set(existing.map((a) => a.file_path));
  return {
    toDelete: existing.filter((a) => !newPaths.has(a.file_path)),
    toInsert: incoming.filter((a) => !existingPaths.has(a.file_path)),
  };
}

export async function extractAttachmentsText(
  supabase: SupabaseClient,
  attachments: ExtractableAttachment[] | undefined
): Promise<string> {
  if (!attachments || !Array.isArray(attachments) || attachments.length === 0) {
    return '';
  }

  const extractedTexts: string[] = [];
  for (const att of attachments) {
    const mime = att.mime_type || att.mimeType || '';
    const name = att.file_name || att.name || '';
    const text = await extractTextFromAttachment(supabase, att.file_path, mime, name);
    if (text) {
      extractedTexts.push(`[File: ${name}]\n${text}`);
    }
  }
  return extractedTexts.join('\n\n');
}

export async function removeStoragePaths(
  supabase: SupabaseClient,
  paths: string[],
  logMessage: string,
  meta?: Record<string, unknown>
): Promise<void> {
  if (paths.length === 0) return;
  try {
    const { error } = await supabase.storage.from(STORAGE_BUCKET).remove(paths);
    if (error) {
      logger.error(logMessage, { ...meta, message: error.message });
    }
  } catch (err: unknown) {
    logger.error('Unexpected error cleaning up uploaded storage files', { ...meta, err });
  }
}

export async function insertEntryAttachments(
  supabase: SupabaseClient,
  userId: string,
  entryId: string,
  attachments: AttachmentInput[]
): Promise<{ error: string | null }> {
  if (attachments.length === 0) return { error: null };

  const rows = attachments.map((att) => ({
    user_id: userId,
    entry_id: entryId,
    file_path: att.file_path,
    file_name: att.file_name,
    file_size: att.file_size,
    mime_type: att.mime_type,
  }));

  const { error } = await supabase.from('attachments').insert(rows);
  return { error: error ? `Failed to save attachments: ${error.message}` : null };
}

export async function syncEntryAttachments(
  supabase: SupabaseClient,
  userId: string,
  entryId: string,
  attachments: AttachmentInput[]
): Promise<{ error: string | null }> {
  const { data: existingAtts, error: fetchAttsError } = await supabase
    .from('attachments')
    .select('*')
    .eq('entry_id', entryId);

  if (fetchAttsError) {
    return { error: `Failed to fetch existing attachments: ${fetchAttsError.message}` };
  }

  const { toDelete, toInsert } = diffAttachments((existingAtts || []) as AttachmentRow[], attachments);

  if (toDelete.length > 0) {
    const { error: dbDeleteError } = await supabase
      .from('attachments')
      .delete()
      .in(
        'id',
        toDelete.map((a) => a.id)
      );

    if (dbDeleteError) {
      return { error: `Failed to delete attachments from DB: ${dbDeleteError.message}` };
    }

    await removeStoragePaths(
      supabase,
      toDelete.map((a) => a.file_path),
      'Failed to delete removed attachment files from storage',
      { entryId }
    );
  }

  if (toInsert.length > 0) {
    const rows = toInsert.map((att) => ({
      user_id: userId,
      entry_id: entryId,
      file_path: att.file_path,
      file_name: att.file_name,
      file_size: att.file_size,
      mime_type: att.mime_type,
    }));

    const { error: insertError } = await supabase.from('attachments').insert(rows);
    if (insertError) {
      return { error: `Failed to insert new attachments: ${insertError.message}` };
    }
  }

  return { error: null };
}
