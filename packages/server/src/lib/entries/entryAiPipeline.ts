import type { SupabaseClient } from '@supabase/supabase-js';
import { getEmbedding, getAISummaryAndTags, classifyEntryDomains } from '../gemini';
import { rebuildEntryChunks } from '../chunks';
import { rebuildEntrySemanticLinks } from '../graph';
import { logger } from '../logger';

export interface EntryAiMetadata {
  embeddingVector?: number[];
  aiSummary?: string;
  aiTags?: string[];
  entryDomains?: string[];
}

export function getEntryEmbedText(title: string, type: string, content: string | null): string {
  return `Title: ${title}\nType: ${type}\nContent: ${content || ''}`;
}

export async function generateEntryAiMetadata(
  title: string,
  type: string,
  content: string | null,
  attachmentsText: string,
  context: { entryId?: string; phase: 'create' | 'update' }
): Promise<EntryAiMetadata> {
  const result: EntryAiMetadata = {};
  const meta = context.entryId ? { entryId: context.entryId } : undefined;

  try {
    let embedText = getEntryEmbedText(title, type, content);
    if (attachmentsText) {
      embedText += `\n\nAttachments Content:\n${attachmentsText}`;
    }
    result.embeddingVector = await getEmbedding(embedText);
  } catch (embedErr: unknown) {
    logger.error(
      context.phase === 'create'
        ? 'Failed to generate embedding for new entry'
        : 'Failed to regenerate embedding on update',
      { ...meta, err: embedErr }
    );
  }

  try {
    let summaryText = content || '';
    if (attachmentsText) {
      summaryText += `\n[Attachments Content Preview]: ${attachmentsText.slice(0, 1000)}`;
    }
    const aiResult = await getAISummaryAndTags(title, type, summaryText);
    result.aiSummary = aiResult.summary;
    result.aiTags = aiResult.tags;
  } catch (aiErr: unknown) {
    logger.error(
      context.phase === 'create'
        ? 'Failed to generate AI summary/tags for entry'
        : 'Failed to regenerate AI summary/tags on update',
      { ...meta, err: aiErr }
    );
  }

  try {
    result.entryDomains = await classifyEntryDomains(title, content, type);
  } catch (classErr: unknown) {
    logger.error(
      context.phase === 'create'
        ? 'Failed to classify entry domains'
        : 'Failed to regenerate domains on update',
      { ...meta, err: classErr }
    );
  }

  return result;
}

export async function rebuildEntryDerivedData(
  supabase: SupabaseClient,
  entryId: string,
  userId: string,
  title: string,
  type: string,
  content: string | null,
  attachmentsText: string,
  phase: 'create' | 'update',
  sourceContent?: string | null
): Promise<void> {
  try {
    await rebuildEntryChunks(
      supabase,
      entryId,
      userId,
      title,
      type,
      content,
      attachmentsText,
      {},
      sourceContent
    );
  } catch (chunkErr: unknown) {
    logger.error(
      phase === 'create' ? 'Failed to build chunks for entry' : 'Failed to rebuild chunks on update',
      { entryId, err: chunkErr }
    );
  }

  try {
    await rebuildEntrySemanticLinks(supabase, entryId, userId, title, content);
  } catch (linkErr: unknown) {
    logger.error(
      phase === 'create'
        ? 'Failed to build concept links for entry'
        : 'Failed to rebuild concept links on update',
      { entryId, err: linkErr }
    );
  }
}
