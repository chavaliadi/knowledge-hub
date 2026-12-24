import { Router } from 'express';
import { getSupabaseClient } from '../lib/supabase';
import type { AuthenticatedRequest } from '../middleware/auth';
import type { Response } from 'express';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../lib/schemas/common';
import { createTagBodySchema } from '../lib/schemas/tags';
import { getErrorMessage } from '../lib/errors';

const router = Router();

// GET /tags - Fetch all tags for authenticated user
router.get('/', async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  const userId = req.user!.id;

  try {
    const { data, error } = await supabase
      .from('tags')
      .select('id, name')
      .eq('user_id', userId)
      .order('name', { ascending: true });

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    res.json(data || []);
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

// POST /tags - Create a new tag (with case-insensitive duplication check)
router.post('/', validate({ body: createTagBodySchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  const userId = req.user!.id;
  const { name } = req.body;
  const cleanedName = name.toLowerCase();

  try {
    // Check if the tag already exists (case-insensitive for the current user)
    const { data: existingTag, error: checkError } = await supabase
      .from('tags')
      .select('id, name')
      .eq('user_id', userId)
      .eq('name', cleanedName)
      .maybeSingle();

    if (checkError) {
      res.status(500).json({ error: checkError.message });
      return;
    }

    if (existingTag) {
      res.json(existingTag);
      return;
    }

    // Insert new tag
    const { data: newTag, error: createError } = await supabase
      .from('tags')
      .insert({
        user_id: userId,
        name: cleanedName
      })
      .select('id, name')
      .single();

    if (createError) {
      res.status(500).json({ error: createError.message });
      return;
    }

    res.status(201).json(newTag);
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

// DELETE /tags/:id - Delete a tag
router.delete('/:id', validate({ params: idParamSchema }), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const supabase = getSupabaseClient(req.headers.authorization);
  const userId = req.user!.id;
  const { id } = req.params;

  try {
    const { data, error } = await supabase
      .from('tags')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select()
      .maybeSingle();

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    if (!data) {
      res.status(404).json({ error: 'Tag not found' });
      return;
    }

    res.json({ message: 'Tag successfully deleted' });
  } catch (err: unknown) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

export default router;
