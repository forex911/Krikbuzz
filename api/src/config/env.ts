import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce
    .number({ invalid_type_error: 'PORT must be a valid integer' })
    .int('PORT must be an integer')
    .min(1, 'PORT must be between 1 and 65535')
    .max(65535, 'PORT must be between 1 and 65535'),
  DATABASE_URL: z
    .string({ required_error: 'DATABASE_URL is required' })
    .trim()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (value) => value.startsWith('postgres://') || value.startsWith('postgresql://'),
      'DATABASE_URL must start with postgres:// or postgresql://',
    ),
  WEB_ORIGIN: z
    .string({ required_error: 'WEB_ORIGIN is required' })
    .trim()
    .min(1, 'WEB_ORIGIN is required')
    // Strip trailing slashes so CORS matches browser Origin headers exactly.
    .transform((value, ctx) => {
      try {
        const parsed = new URL(value);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'WEB_ORIGIN must use http or https',
          });
          return z.NEVER;
        }
        return parsed.origin;
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'WEB_ORIGIN must be a valid URL',
        });
        return z.NEVER;
      }
    }),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}

export function getEnv(): Env {
  return parseEnv(process.env);
}
