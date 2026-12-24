import type { SupabaseClient } from '@supabase/supabase-js';
import { extractSemanticLinks } from './gemini';
import { logger } from './logger';

/**
 * Rebuilds semantic concept connections (edges) for a given entry.
 * 1. Fetches other entries belonging to the user.
 * 2. Queries Gemini to detect relationships between the target entry and existing ones.
 * 3. Deletes existing links originating from this entry.
 * 4. Inserts new relationships into the database.
 */
export async function rebuildEntrySemanticLinks(
  supabaseClient: SupabaseClient,
  entryId: string,
  userId: string,
  title: string,
  content: string | null
): Promise<void> {
  try {
    // 1. Fetch other entries titles
    const { data: otherEntries, error: fetchError } = await supabaseClient
      .from('entries')
      .select('id, title')
      .eq('user_id', userId)
      .neq('id', entryId)
      .order('created_at', { ascending: false });

    if (fetchError) {
      logger.error('Failed to fetch entries for graph linking', { message: fetchError.message });
      return;
    }

    if (!otherEntries || otherEntries.length === 0) {
      return;
    }

    const links = await extractSemanticLinks(title, content, otherEntries);
    logger.debug('Detected concept links', { entryId, count: links.length });

    const { error: deleteError } = await supabaseClient
      .from('concept_links')
      .delete()
      .eq('source_id', entryId);

    if (deleteError) {
      logger.warn('Failed to clear old concept links', { entryId, message: deleteError.message });
    }

    if (links.length > 0) {
      const rows = links.map((link) => ({
        source_id: entryId,
        target_id: link.targetId,
        user_id: userId,
        relationship_type: link.type
      }));

      const { error: insertError } = await supabaseClient
        .from('concept_links')
        .insert(rows);

      if (insertError) {
        logger.error('Failed to save concept links', { entryId, message: insertError.message });
      } else {
        logger.debug('Indexed concept links', { entryId, count: links.length });
      }
    }
  } catch (err: unknown) {
    logger.error('Graph builder pipeline failed', { entryId, err });
  }
}
