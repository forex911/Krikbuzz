import { Router, type RequestHandler } from 'express';
import { requireRole } from '../../http/middleware/role.js';
import { validate, type ValidatedData } from '../../http/middleware/validate.js';
import { matchIdParamsSchema, type MatchIdParams } from '../matches/matches.schema.js';
import { ballsSinceQuerySchema, type BallsSinceQuery } from './balls.schema.js';
import type { BallsService } from './balls.service.js';

export function createBallsRouter(deps: {
  ballsService: BallsService;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();

  router.get(
    '/:id/balls',
    validate({ params: matchIdParamsSchema, query: ballsSinceQuerySchema }),
    async (req, res, next) => {
      try {
        const validated = res.locals['validated'] as
          | ValidatedData<unknown, BallsSinceQuery, MatchIdParams>
          | undefined;
        const matchId =
          validated?.params?.id ??
          (typeof req.params['id'] === 'string' ? req.params['id'] : '');
        const since = validated?.query?.since ?? 0;
        const balls = await deps.ballsService.listBallsSince(matchId, since);
        res.status(200).json({ balls });
      } catch (err) {
        next(err);
      }
    },
  );

  // Requirement #4: no delivery overrides on /simulate; works with empty body and ignores unknown fields.
  router.post(
    '/:id/simulate',
    deps.requireAuth,
    requireRole('admin'),
    validate({ params: matchIdParamsSchema }),
    async (req, res, next) => {
      try {
        const validated = res.locals['validated'] as
          | ValidatedData<unknown, unknown, MatchIdParams>
          | undefined;
        const matchId =
          validated?.params?.id ??
          (typeof req.params['id'] === 'string' ? req.params['id'] : '');
        const ball = await deps.ballsService.bowlNextBall(matchId);
        res.status(201).json({ ball });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
