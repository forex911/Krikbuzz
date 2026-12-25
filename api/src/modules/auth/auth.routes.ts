import { Router } from 'express';
import { validate, type ValidatedData } from '../../http/middleware/validate.js';
import type { AuthDb } from './auth.repository.js';
import { loginSchema, signupSchema, type LoginInput, type SignupInput } from './auth.schema.js';
import { login, signup } from './auth.service.js';

export interface AuthRouterDeps {
  db: AuthDb;
  jwtSecret: string;
}

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const router = Router();

  router.post('/signup', validate({ body: signupSchema }), async (req, res, next) => {
    try {
      const validated = res.locals['validated'] as ValidatedData<SignupInput> | undefined;
      const body = validated?.body ?? (req.body as SignupInput);
      const result = await signup(deps.db, body, deps.jwtSecret);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', validate({ body: loginSchema }), async (req, res, next) => {
    try {
      const validated = res.locals['validated'] as ValidatedData<LoginInput> | undefined;
      const body = validated?.body ?? (req.body as LoginInput);
      const result = await login(deps.db, body, deps.jwtSecret);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
