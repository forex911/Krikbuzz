import type { RequestHandler } from 'express';
import { AppError } from './errors.js';

export interface RateLimiterOptions {
  maxRequests: number;
  windowMs: number;
  now?: () => number;
}

export function createUserRateLimiter(options: RateLimiterOptions): RequestHandler {
  const now = options.now ?? Date.now;
  const userHits = new Map<number, number[]>();
  let opsSinceSweep = 0;

  const pruneExpired = (cutoff: number): void => {
    for (const [userId, timestamps] of userHits.entries()) {
      const remaining = timestamps.filter((ts) => ts > cutoff);
      if (remaining.length === 0) {
        userHits.delete(userId);
      } else {
        userHits.set(userId, remaining);
      }
    }
  };

  return (req, _res, next) => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }

    const currentTime = now();
    const cutoff = currentTime - options.windowMs;

    opsSinceSweep++;
    if (opsSinceSweep >= 500) {
      opsSinceSweep = 0;
      pruneExpired(cutoff);
    }

    const existing = userHits.get(req.user.id) ?? [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= options.maxRequests) {
      userHits.set(req.user.id, recent);
      next(
        new AppError(
          429,
          'RATE_LIMITED',
          `Rate limit exceeded: max ${options.maxRequests} requests per ${Math.round(options.windowMs / 1000)}s`,
        ),
      );
      return;
    }

    recent.push(currentTime);
    userHits.set(req.user.id, recent);
    next();
  };
}
