import { Router } from 'express';
import type { Response } from 'express';
import { getSupabaseClient } from '../lib/supabase';
import type { AuthenticatedRequest } from '../middleware/auth';
import { validateAttachmentsForUser } from '../lib/storageSecurity';
import { formatValidationError, getErrorMessage } from '../lib/errors';
import { validate, type ValidatedRequest } from '../middleware/validate';
import { idParamSchema } from '../lib/schemas/common';
import {
  checkDuplicateBodySchema,
  createEntryBodySchema,
  listEntriesQuerySchema,
  updateEntryBodySchema,
} from '../lib/schemas/entries';
import { findEntryIdsByTagName } from '../lib/entries/entryTags';
import {
  fetchFormattedEntryById,
  fetchRelatedEntries,
  listFormattedEntries,
} from '../lib/entries/entryQueries';
import {
  checkDuplicateEntry,
  createEntry,
  deleteEntry,
  updateEntry,
} from '../lib/entries/entryWrite';
import { refetchEntrySource } from '../lib/ingest/refetchEntry';

const router = Router();

router.get(
  '/',
  validate({ query: listEntriesQuerySchema }),
  async (req: AuthenticatedRequest & ValidatedRequest, res: Response): Promise<void> => {
    const supabase = getSupabaseClient(req.headers.authorization);
    const userId = req.user!.id;
    const { type, tag, collectionId } = req.validated?.query || req.query;

    try {
      let entryIds: string[] | null = null;
      if (tag) {
        const tagLookup = await findEntryIdsByTagName(supabase, userId, String(tag));
        if (tagLookup.error) {
          res.status(500).json({ error: tagLookup.error });
          return;
        }
        if (tagLookup.entryIds && tagLookup.entryIds.length === 0) {
          res.json([]);
          return;
        }
        entryIds = tagLookup.entryIds;
      }

      const result = await listFormattedEntries(supabase, userId, {
        type: type ? String(type) : undefined,
        collectionId: collectionId ? String(collectionId) : undefined,
        entryIds,
      });

      if (result.error) {
        res.status(500).json({ error: result.error });
        return;
      }
      res.json(result.entries);
    } catch (err: unknown) {
      res.status(500).json({ error: getErrorMessage(err) });
    }
  }
);

router.get('/:id', validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  try {
    const { entry, error } = await fetchFormattedEntryById(supabase, String(req.params.id), req.user!.id);
    if (error) {
      res.status(500).json({ error });
      return;
    }
    if (!entry) {
      res.status(404).json({ error: 'Entry not found' });
      return;
    }
    res.json(entry);
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

router.post('/', validate({ body: createEntryBodySchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  const userId = req.user!.id;
  const attCheck = validateAttachmentsForUser(req.body.attachments, userId);
  if (!attCheck.ok) {
    res.status(400).json(formatValidationError([{ path: attCheck.path, message: attCheck.message }]));
    return;
  }

  try {
    const result = await createEntry(supabase, userId, req.body);
    if (result.error) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json(result.data);
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

router.put('/:id', validate({ params: idParamSchema, body: updateEntryBodySchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  const userId = req.user!.id;
  const attCheck = validateAttachmentsForUser(req.body.attachments, userId);
  if (!attCheck.ok) {
    res.status(400).json(formatValidationError([{ path: attCheck.path, message: attCheck.message }]));
    return;
  }

  try {
    const result = await updateEntry(supabase, userId, String(req.params.id), req.body);
    if (result.error) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json(result.data);
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

router.delete('/:id', validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  try {
    const result = await deleteEntry(supabase, req.user!.id, String(req.params.id));
    if (result.error) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json(result.data);
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

router.get('/:id/related', validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  try {
    const { entries, error } = await fetchRelatedEntries(supabase, String(req.params.id), req.user!.id);
    if (error) {
      res.status(500).json({ error });
      return;
    }
    res.json(entries);
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

router.post('/:id/refetch', validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  try {
    const result = await refetchEntrySource(supabase, req.user!.id, String(req.params.id));
    if (result.error) {
      res.status(result.httpStatus).json(formatValidationError([{ path: 'id', message: result.error }]));
      return;
    }
    res.status(result.httpStatus).json(result.data);
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

router.post('/check-duplicate', validate({ body: checkDuplicateBodySchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  try {
    const result = await checkDuplicateEntry(supabase, req.body);
    if (result.error) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json(result.data);
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

export default router;
