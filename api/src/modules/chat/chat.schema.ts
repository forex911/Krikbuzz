import { z } from 'zod';

export const postChatSchema = z.object({
  text: z
    .string({ required_error: 'text is required', invalid_type_error: 'text must be a string' })
    .trim()
    .min(1, 'Message text is required')
    .max(300, 'Message text must be at most 300 characters'),
});

export type PostChatInput = z.infer<typeof postChatSchema>;
