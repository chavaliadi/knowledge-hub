import { z } from 'zod';

export const chatHistoryItemSchema = z.object({
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string().min(1).max(4000),
});

export const chatBodySchema = z.object({
  message: z.string().trim().min(1, 'Message is required').max(4000, 'Message must be at most 4000 characters'),
  history: z.array(chatHistoryItemSchema).max(50, 'History must contain at most 50 messages').optional(),
});
