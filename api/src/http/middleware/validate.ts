import type { RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from './errors.js';

export interface ValidationSchemas<
  TBody = unknown,
  TQuery = unknown,
  TParams = unknown,
> {
  body?: z.ZodType<TBody, z.ZodTypeDef, unknown>;
  query?: z.ZodType<TQuery, z.ZodTypeDef, unknown>;
  params?: z.ZodType<TParams, z.ZodTypeDef, unknown>;
}

export interface ValidatedData<
  TBody = unknown,
  TQuery = unknown,
  TParams = unknown,
> {
  body?: TBody;
  query?: TQuery;
  params?: TParams;
}

function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
    .join('; ');
}

export function validate<TBody = unknown, TQuery = unknown, TParams = unknown>(
  schemas: ValidationSchemas<TBody, TQuery, TParams>,
): RequestHandler {
  return (req, res, next) => {
    const validated: ValidatedData<TBody, TQuery, TParams> = {};

    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        next(new AppError(400, 'VALIDATION_ERROR', formatZodIssues(parsed.error)));
        return;
      }
      validated.params = parsed.data;
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        next(new AppError(400, 'VALIDATION_ERROR', formatZodIssues(parsed.error)));
        return;
      }
      validated.query = parsed.data;
    }

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body);
      if (!parsed.success) {
        next(new AppError(400, 'VALIDATION_ERROR', formatZodIssues(parsed.error)));
        return;
      }
      req.body = parsed.data;
      validated.body = parsed.data;
    }

    res.locals['validated'] = validated;
    next();
  };
}
