import { z } from 'zod';
import { booleanQueryStringSchema, entryTypeSchema, uuidSchema } from './common';

export const searchQuerySchema = z.object({
  // Client omits `q` when listing all entries with filters; reject explicitly empty or oversized `q`
  q: z.string().trim().min(1, 'Query cannot be empty').max(500, 'Query must be at most 500 characters').optional(),
  type: entryTypeSchema.optional(),
  tagId: uuidSchema.optional(),
  collectionId: uuidSchema.optional(),
  ai: booleanQueryStringSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  threshold: z.coerce.number().finite().min(0).max(1).optional(),
});
