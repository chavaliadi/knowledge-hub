import { z } from 'zod';
import { booleanQueryStringSchema } from './common';

export const intelligenceQuerySchema = z.object({
  refresh: booleanQueryStringSchema.optional(),
});
