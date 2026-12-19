import { z } from 'zod';

export const ENTRY_TYPES = ['note', 'bookmark', 'snippet', 'idea', 'resource'] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];

export const entryTypeSchema = z.enum(ENTRY_TYPES);

export const uuidSchema = z.string().uuid('Must be a valid UUID');

export const idParamSchema = z.object({
  id: uuidSchema,
});

/**
 * Allows an empty string (used by client forms for "no URL") or a valid http:/https: URL only.
 * Rejects javascript:, data:, file:, vbscript:, and malformed URLs.
 */
export const httpUrlSchema = z
  .string()
  .trim()
  .max(2048, 'URL must be at most 2048 characters')
  .refine(
    (val) => {
      if (val === '') return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'URL must use http:// or https:// protocol' }
  );

export const shortNameSchema = z
  .string()
  .trim()
  .min(1, 'Name is required')
  .max(60, 'Name must be at most 60 characters');

export const booleanQueryStringSchema = z.enum(['true', 'false']);
