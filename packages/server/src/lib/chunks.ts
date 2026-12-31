import { chunkText } from './chunker';
import { getEmbedding } from './gemini';
import { logger } from './logger';
import { getErrorMessage } from './errors';
import type { ChunksDbClient } from '../types/db';

export interface RebuildChunksOptions {
  embedFn?: (text: string) => Promise<number[]>;
  maxRetries?: number;
  baseDelayMs?: number;
}

function isTransientEmbeddingError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  if (/\bstatus\s+(429|5\d{2})\b/i.test(message)) return true;
  if (/\bstatus\s+4\d{2}\b/i.test(message)) return false;
  if (/GEMINI_API_KEY is missing/i.test(message)) return false;
  // Network/fetch failures without HTTP 4xx status are treated as transient
  return true;
}

async function embedWithRetry(
  text: string,
  embedFn: (text: string) => Promise<number[]>,
  maxRetries: number,
  baseDelayMs: number
): Promise<number[]> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await embedFn(text);
    } catch (err) {
      lastError = err;
      if (attempt === maxRetries || !isTransientEmbeddingError(err)) {
        break;
      }
      const delayMs = baseDelayMs * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

/**
 * Rebuilds the chunk-level embeddings for a specific entry.
 * 1. Computes the combined text (title, type, content, and attachment contents).
 * 2. Splits the combined text into chunks using recursive splitting.
 * 3. Generates vector embeddings for each chunk via Gemini API (with transient retry).
 * 4. Only after all embeddings succeed, deletes pre-existing chunks and inserts new ones.
 */
export async function rebuildEntryChunks(
  supabaseClient: ChunksDbClient,
  entryId: string,
  userId: string,
  title: string,
  type: string,
  content: string | null,
  attachmentsText: string,
  options: RebuildChunksOptions = {},
  sourceContent?: string | null
): Promise<void> {
  const embedFn = options.embedFn ?? getEmbedding;
  const maxRetries = options.maxRetries ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 500;

  // 1. Construct text to chunk
  let textToChunk = `Title: ${title}\nType: ${type}\nContent: ${content || ''}`;
  if (attachmentsText) {
    textToChunk += `\n\nAttachments Content:\n${attachmentsText}`;
  }

  const baseChunks = chunkText(textToChunk, { chunkSize: 1000, chunkOverlap: 200 });
  const sourceChunks = sourceContent && sourceContent.trim()
    ? chunkText(sourceContent.trim(), { chunkSize: 1000, chunkOverlap: 200 }).map(
        (chunk) => `Title: ${title}\n\n${chunk}`
      )
    : [];
  const chunks = [...baseChunks, ...sourceChunks].filter(Boolean);
  logger.debug('Rebuilding entry chunks', { entryId, count: chunks.length });

  // 3. Generate embeddings for each chunk (abort before deleting existing chunks on failure)
  const chunkEmbeddings: number[][] = [];
  for (let i = 0; i < chunks.length; i++) {
    const chunkTextToEmbed = chunks[i];
    if (!chunkTextToEmbed) continue;
    try {
      const embedding = await embedWithRetry(chunkTextToEmbed, embedFn, maxRetries, baseDelayMs);
      chunkEmbeddings.push(embedding);
      // Brief delay to prevent rate limits on large uploads
      if (chunks.length > 5 && i < chunks.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    } catch (err: unknown) {
      const msg = getErrorMessage(err);
      throw new Error(
        `Aborted chunk rebuild for entry ${entryId} at chunk ${i + 1}/${chunks.length} (existing chunks preserved): ${msg}`
      );
    }
  }

  // 4. Delete existing chunks for this entry (only reached if all embeddings succeeded)
  const { error: deleteError } = await supabaseClient
    .from('entry_chunks')
    .delete()
    .eq('entry_id', entryId);

  if (deleteError) {
    throw new Error(`Failed to clear old chunks for entry ${entryId}: ${deleteError.message}`);
  }

  // 5. Insert new chunks
  if (chunks.length > 0) {
    const rows = chunks.map((chunk, index) => ({
      entry_id: entryId,
      user_id: userId,
      chunk_index: index,
      content: chunk,
      embedding: chunkEmbeddings[index]
    }));

    const { error: insertError } = await supabaseClient
      .from('entry_chunks')
      .insert(rows);

    if (insertError) {
      throw new Error(`Failed to insert entry chunks: ${insertError.message}`);
    }
    logger.debug('Saved entry chunks', { entryId, count: chunks.length });
  }
}
