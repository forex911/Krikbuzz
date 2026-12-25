import type { RequestHandler } from 'express';
import type { UserRole } from '../../modules/auth/auth.repository.js';
import { AppError } from './errors.js';

export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'Forbidden'));
      return;
    }

    next();
  };
}
