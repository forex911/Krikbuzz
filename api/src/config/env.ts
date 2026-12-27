import { z } from 'zod';

export const DEFAULT_LLM_MODELS = {
  gemini: 'gemini-3.5-flash-lite',
  groq: 'openai/gpt-oss-20b',
} as const;

export type LlmProviderName = keyof typeof DEFAULT_LLM_MODELS;

const envSchema = z
  .object({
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
    JWT_SECRET: z
      .string({ required_error: 'JWT_SECRET is required' })
      .min(16, 'JWT_SECRET must be at least 16 characters'),
    ADMIN_EMAIL: z
      .string({ required_error: 'ADMIN_EMAIL is required' })
      .trim()
      .email('ADMIN_EMAIL must be a valid email')
      .transform((value) => value.toLowerCase()),
    ADMIN_PASSWORD: z
      .string({ required_error: 'ADMIN_PASSWORD is required' })
      .min(6, 'ADMIN_PASSWORD must be at least 6 characters')
      .refine(
        (value) => Buffer.byteLength(value, 'utf8') <= 72,
        'ADMIN_PASSWORD must be at most 72 bytes',
      ),
    SIMULATOR_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    SIMULATOR_IDLE_MINUTES: z.coerce
      .number({
        invalid_type_error: 'SIMULATOR_IDLE_MINUTES must be a valid integer',
      })
      .int('SIMULATOR_IDLE_MINUTES must be an integer')
      .min(0, 'SIMULATOR_IDLE_MINUTES must be at least 0')
      .default(10),
    BALL_RETENTION: z.coerce
      .number({
        invalid_type_error: 'BALL_RETENTION must be a valid integer',
      })
      .int('BALL_RETENTION must be an integer')
      .min(0, 'BALL_RETENTION must be at least 0')
      .default(20_000),
    LLM_PROVIDER: z.enum(['gemini', 'groq']).default('gemini'),
    LLM_MODEL: z
      .string()
      .optional()
      .transform((value) => {
        const trimmed = value?.trim();
        return trimmed && trimmed.length > 0 ? trimmed : undefined;
      }),
    LLM_API_KEY: z
      .string()
      .optional()
      .transform((value) => {
        const trimmed = value?.trim();
        return trimmed && trimmed.length > 0 ? trimmed : undefined;
      }),
    LLM_RPM_LIMIT: z.coerce
      .number({
        invalid_type_error: 'LLM_RPM_LIMIT must be a valid integer',
      })
      .int('LLM_RPM_LIMIT must be an integer')
      .min(0, 'LLM_RPM_LIMIT must be at least 0')
      .default(10),
    LLM_DAILY_LIMIT: z.coerce
      .number({
        invalid_type_error: 'LLM_DAILY_LIMIT must be a valid integer',
      })
      .int('LLM_DAILY_LIMIT must be an integer')
      .min(0, 'LLM_DAILY_LIMIT must be at least 0')
      .default(400),
    LLM_COMMENTARY_RPM_LIMIT: z.coerce
      .number({
        invalid_type_error: 'LLM_COMMENTARY_RPM_LIMIT must be a valid integer',
      })
      .int('LLM_COMMENTARY_RPM_LIMIT must be an integer')
      .min(0, 'LLM_COMMENTARY_RPM_LIMIT must be at least 0')
      .default(4),
    LLM_DAILY_COMMENTARY_LIMIT: z.coerce
      .number({
        invalid_type_error: 'LLM_DAILY_COMMENTARY_LIMIT must be a valid integer',
      })
      .int('LLM_DAILY_COMMENTARY_LIMIT must be an integer')
      .min(0, 'LLM_DAILY_COMMENTARY_LIMIT must be at least 0')
      .default(350),
  })
  .transform((data) => ({
    PORT: data.PORT,
    DATABASE_URL: data.DATABASE_URL,
    WEB_ORIGIN: data.WEB_ORIGIN,
    JWT_SECRET: data.JWT_SECRET,
    ADMIN_EMAIL: data.ADMIN_EMAIL,
    ADMIN_PASSWORD: data.ADMIN_PASSWORD,
    SIMULATOR_ENABLED: data.SIMULATOR_ENABLED,
    SIMULATOR_IDLE_MINUTES: data.SIMULATOR_IDLE_MINUTES,
    BALL_RETENTION: data.BALL_RETENTION,
    LLM_PROVIDER: data.LLM_PROVIDER,
    LLM_MODEL: data.LLM_MODEL ?? DEFAULT_LLM_MODELS[data.LLM_PROVIDER],
    LLM_API_KEY: data.LLM_API_KEY,
    LLM_RPM_LIMIT: data.LLM_RPM_LIMIT,
    LLM_DAILY_LIMIT: data.LLM_DAILY_LIMIT,
    LLM_COMMENTARY_RPM_LIMIT: data.LLM_COMMENTARY_RPM_LIMIT,
    LLM_DAILY_COMMENTARY_LIMIT: data.LLM_DAILY_COMMENTARY_LIMIT,
  }));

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
