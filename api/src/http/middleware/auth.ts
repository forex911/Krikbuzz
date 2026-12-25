import type { RequestHandler } from 'express';
import { verifyAccessToken, type AuthUser } from '../../modules/auth/auth.service.js';
import { AppError } from './errors.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export function createRequireAuth(jwtSecret: string): RequestHandler {
  return (req, _res, next) => {
    const header = req.headers.authorization;
    if (typeof header !== 'string') {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }

    const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
    const token = match?.[1];
    if (!token) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }

    try {
      req.user = verifyAccessToken(token, jwtSecret);
      next();
    } catch (err) {
      next(err);
    }
  };
}
