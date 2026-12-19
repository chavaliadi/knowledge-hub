import { z } from 'zod';
import { shortNameSchema } from './common';

export const createCollectionBodySchema = z.object({
  name: shortNameSchema,
});
