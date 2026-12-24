import type { SupabaseClient } from '@supabase/supabase-js';

export async function findEntryIdsByTagName(
  supabase: SupabaseClient,
  userId: string,
  tagName: string
): Promise<{ entryIds: string[] | null; error: string | null }> {
  const { data: tagData, error: tagError } = await supabase
    .from('tags')
    .select('id')
    .eq('user_id', userId)
    .eq('name', tagName.trim().toLowerCase())
    .maybeSingle();

  if (tagError) {
    return { entryIds: null, error: tagError.message };
  }

  if (!tagData) {
    return { entryIds: [], error: null };
  }

  const { data: etData, error: etError } = await supabase
    .from('entry_tags')
    .select('entry_id')
    .eq('tag_id', tagData.id);

  if (etError) {
    return { entryIds: null, error: etError.message };
  }

  const ids = etData ? (etData as { entry_id: string }[]).map((et) => et.entry_id) : [];
  return { entryIds: ids, error: null };
}

export async function bindEntryTags(
  supabase: SupabaseClient,
  entryId: string,
  tagIds: string[]
): Promise<{ error: string | null }> {
  if (tagIds.length === 0) return { error: null };

  const joinRows = tagIds.map((tagId) => ({
    entry_id: entryId,
    tag_id: tagId,
  }));

  const { error } = await supabase.from('entry_tags').insert(joinRows);
  return { error: error ? `Failed to bind tags: ${error.message}` : null };
}

export async function syncEntryTags(
  supabase: SupabaseClient,
  entryId: string,
  tagIds: string[]
): Promise<{ error: string | null }> {
  const { error: deleteError } = await supabase
    .from('entry_tags')
    .delete()
    .eq('entry_id', entryId);

  if (deleteError) {
    return { error: `Failed to update tags: ${deleteError.message}` };
  }

  if (tagIds.length === 0) return { error: null };

  const joinRows = tagIds.map((tagId) => ({
    entry_id: entryId,
    tag_id: tagId,
  }));

  const { error: joinError } = await supabase.from('entry_tags').insert(joinRows);
  return { error: joinError ? `Failed to insert tags: ${joinError.message}` : null };
}
