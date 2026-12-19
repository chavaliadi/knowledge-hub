import { z } from 'zod';
import { entryTypeSchema, httpUrlSchema, shortNameSchema, uuidSchema } from './common';

export const attachmentInputSchema = z.object({
  file_path: z.string().trim().min(1, 'file_path is required').max(500),
  file_name: z.string().trim().min(1, 'file_name is required').max(255),
  file_size: z.number().finite().nonnegative('file_size must be a non-negative number'),
  mime_type: z.string().trim().min(1, 'mime_type is required').max(120),
});

export const listEntriesQuerySchema = z.object({
  type: entryTypeSchema.optional(),
  tag: shortNameSchema.optional(),
  collectionId: uuidSchema.optional(),
});

export const createEntryBodySchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(300, 'Title must be at most 300 characters'),
  type: entryTypeSchema,
  content: z.string().max(100000, 'Content must be at most 100000 characters').nullable().optional(),
  url: httpUrlSchema.nullable().optional(),
  tag_ids: z.array(uuidSchema).max(20, 'At most 20 tags are allowed').optional(),
  collection_id: uuidSchema.nullable().optional(),
  is_pinned: z.boolean().optional(),
  attachments: z.array(attachmentInputSchema).max(10, 'At most 10 attachments are allowed').optional(),
});

export const updateEntryBodySchema = z.object({
  title: z.string().trim().min(1, 'Title cannot be empty').max(300, 'Title must be at most 300 characters').optional(),
  type: entryTypeSchema.optional(),
  content: z.string().max(100000, 'Content must be at most 100000 characters').nullable().optional(),
  url: httpUrlSchema.nullable().optional(),
  tag_ids: z.array(uuidSchema).max(20, 'At most 20 tags are allowed').optional(),
  collection_id: uuidSchema.nullable().optional(),
  is_pinned: z.boolean().optional(),
  is_favorite: z.boolean().optional(),
  attachments: z.array(attachmentInputSchema).max(10, 'At most 10 attachments are allowed').optional(),
});

export const checkDuplicateBodySchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(300, 'Title must be at most 300 characters'),
  content: z.string().max(100000, 'Content must be at most 100000 characters').nullable().optional(),
  type: entryTypeSchema.optional(),
});
