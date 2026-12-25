import { z } from 'zod';

export const askQuestionSchema = z.object({
  question: z
    .string({
      required_error: 'question is required',
      invalid_type_error: 'question must be a string',
    })
    .trim()
    .min(1, 'question is required')
    .max(300, 'question must be at most 300 characters'),
});

export type AskQuestionInput = z.infer<typeof askQuestionSchema>;

const inningsField = z.number().int().min(1).optional();

export const askIntentSchema = z.discriminatedUnion('intent', [
  z.object({ intent: z.literal('score'), innings: inningsField }).strict(),
  z.object({ intent: z.literal('run_rate'), innings: inningsField }).strict(),
  z.object({ intent: z.literal('top_scorer'), innings: inningsField }).strict(),
  z.object({ intent: z.literal('top_wicket_taker'), innings: inningsField }).strict(),
  z
    .object({
      intent: z.literal('batter_runs'),
      batter: z.string().trim().min(1).max(60),
      innings: inningsField,
    })
    .strict(),
  z
    .object({
      intent: z.literal('over_runs'),
      over: z.number().int().min(1).max(20),
      innings: inningsField,
    })
    .strict(),
  z.object({ intent: z.literal('last_wicket'), innings: inningsField }).strict(),
  z.object({ intent: z.literal('unsupported') }).strict(),
]);

export type AskIntent = z.infer<typeof askIntentSchema>;
