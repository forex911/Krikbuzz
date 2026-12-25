import { z } from 'zod';

export const ballsSinceQuerySchema = z.object({
  since: z
    .union([z.string(), z.undefined()])
    .transform((value, ctx) => {
      if (value === undefined || value === '') {
        return 0;
      }
      if (!/^\d+$/.test(value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'since must be a non-negative integer',
        });
        return z.NEVER;
      }
      const parsed = Number(value);
      if (!Number.isSafeInteger(parsed)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'since must be a safe integer',
        });
        return z.NEVER;
      }
      return parsed;
    }),
});

export type BallsSinceQuery = z.infer<typeof ballsSinceQuerySchema>;
