import { z } from 'zod';
import { shortNameSchema } from './common';

export const createTagBodySchema = z.object({
  name: shortNameSchema,
});
