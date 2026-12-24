import type { CreateAttachmentInput, CreateEntryInput, Entry, EntryType } from './types';

export interface BuildEntryPayloadInput {
  title: string;
  content: string;
  type: EntryType;
  url: string;
  urlTouched: boolean;
  tag_ids: string[];
  collection_id: string | null;
  is_pinned: boolean;
  attachments: CreateAttachmentInput[];
  existingEntry?: Pick<Entry, 'url'> | null;
}

/**
 * Builds the API payload for creating or updating an entry.
 * Preserves an existing URL (e.g. on `resource` entries) when the user did not explicitly edit/clear it.
 */
export function buildEntryPayload(input: BuildEntryPayloadInput): CreateEntryInput {
  const trimmedUrl = input.url.trim();
  const supportsUrlField = input.type === 'bookmark' || input.type === 'resource';

  let resolvedUrl: string;
  if (supportsUrlField) {
    resolvedUrl = trimmedUrl;
  } else if (!input.urlTouched && input.existingEntry?.url) {
    resolvedUrl = input.existingEntry.url;
  } else {
    resolvedUrl = '';
  }

  return {
    title: input.title.trim(),
    content: input.content.trim(),
    type: input.type,
    url: resolvedUrl,
    tag_ids: input.tag_ids,
    collection_id: input.collection_id,
    is_pinned: input.is_pinned,
    attachments: input.attachments,
  };
}
