import type { EntryType } from '../lib/schemas/common';

export interface EntryRow {
  id: string;
  user_id: string;
  title: string;
  content: string | null;
  type: EntryType;
  url: string | null;
  is_favorite: boolean;
  collection_id: string | null;
  is_pinned: boolean;
  embedding: number[] | string | null;
  summary: string | null;
  ai_tags: string[] | null;
  domains: string[] | null;
  created_at: string;
  updated_at: string;
}

export interface TagRow {
  id: string;
  user_id: string;
  name: string;
}

export interface TagSummary {
  id: string;
  name: string;
}

export interface CollectionRow {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
}

export interface EntryTagRow {
  entry_id: string;
  tag_id: string;
}

export interface AttachmentRow {
  id: string;
  user_id: string;
  entry_id: string;
  file_path: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  created_at: string;
}

export interface EntryChunkRow {
  id: string;
  entry_id: string;
  user_id: string;
  chunk_index: number;
  content: string;
  embedding: number[] | string | null;
  created_at: string;
}

export interface ConceptLinkRow {
  id: string;
  source_id: string;
  target_id: string;
  user_id: string;
  relationship_type: string;
  created_at: string;
}

export interface IntelligenceTopicRow {
  name: string;
  rationale: string;
}

export interface KnowledgeReportRow {
  id: string;
  user_id: string;
  generated_at: string;
  overall_score: number;
  domain_scores: Record<string, number>;
  missing_topics: IntelligenceTopicRow[];
  insights: string;
}

export interface EntryWithRelationsRow extends EntryRow {
  entry_tags?: { tag: TagSummary | null }[] | null;
  collections?: { name: string } | null;
  attachments?: AttachmentRow[] | null;
}

export interface FormattedEntry extends Omit<EntryRow, never> {
  tags: TagSummary[];
  collection_name: string | null;
  attachments: AttachmentRow[];
  similarity?: number;
}

export interface MatchEntryRow {
  id: string;
  user_id: string;
  title: string;
  content: string | null;
  type: EntryType;
  url: string | null;
  is_favorite: boolean;
  collection_id: string | null;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
  similarity: number;
}

export interface MatchChunkRow {
  id: string;
  entry_id: string;
  user_id: string;
  chunk_index: number;
  content: string;
  similarity: number;
}

export interface EntryUpdatePayload {
  title?: string;
  content?: string | null;
  type?: EntryType;
  url?: string | null;
  is_favorite?: boolean;
  collection_id?: string | null;
  is_pinned?: boolean;
  embedding?: number[];
  summary?: string;
  ai_tags?: string[];
  domains?: string[];
  updated_at: string;
}

export function formatEntryRecord(entry: EntryWithRelationsRow | null): FormattedEntry | null {
  if (!entry) return null;
  const tags = entry.entry_tags
    ? entry.entry_tags.map((et) => et.tag).filter((t): t is TagSummary => Boolean(t))
    : [];
  const collection_name = entry.collections ? entry.collections.name : null;
  const attachments = entry.attachments || [];
  const { entry_tags: _entryTags, collections: _collections, ...rest } = entry;
  return {
    ...rest,
    tags,
    collection_name,
    attachments,
  };
}

export interface SupabaseErrorLike {
  message: string;
}

export interface StorageBlobLike {
  size?: number;
  arrayBuffer(): Promise<ArrayBufferLike>;
}

export interface StorageDownloadClient {
  storage: {
    from(bucket: string): {
      download(path: string): Promise<{
        data: StorageBlobLike | null;
        error: SupabaseErrorLike | null;
      }>;
    };
  };
}

export interface ChunksDbClient {
  from(table: string): {
    delete(): {
      eq(column: string, value: string): PromiseLike<{ error: SupabaseErrorLike | null }>;
    };
    insert(rows: Record<string, unknown>[]): PromiseLike<{ error: SupabaseErrorLike | null }>;
  };
}

export interface IntelligenceQueryResult<T> {
  data: T | null;
  error: SupabaseErrorLike | null;
}

export interface IntelligenceDbClient {
  from(table: 'knowledge_reports'): {
    select(columns: string): {
      eq(column: string, value: string): {
        order(column: string, options: { ascending: boolean }): {
          limit(count: number): {
            maybeSingle(): PromiseLike<IntelligenceQueryResult<KnowledgeReportRow>>;
          };
        };
      };
    };
    insert(row: Record<string, unknown>): {
      select(): {
        single(): PromiseLike<IntelligenceQueryResult<KnowledgeReportRow>>;
      };
    };
  };
  from(table: 'entries'): {
    select(columns: string): {
      eq(column: string, value: string): PromiseLike<IntelligenceQueryResult<Record<string, unknown>[]>>;
    };
  };
}
