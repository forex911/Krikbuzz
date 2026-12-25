import { Router, type RequestHandler } from 'express';
import { AppError } from '../../http/middleware/errors.js';
import { validate, type ValidatedData } from '../../http/middleware/validate.js';
import { matchIdParamsSchema, type MatchIdParams } from '../matches/matches.schema.js';
import {
  createPredictionSchema,
  type CreatePredictionInput,
} from './predictions.schema.js';
import type { PredictionsService } from './predictions.service.js';

export function createPredictionsRouter(deps: {
  predictionsService: PredictionsService;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();

  router.post(
    '/:id/predictions',
    deps.requireAuth,
    validate({ params: matchIdParamsSchema, body: createPredictionSchema }),
    async (req, res, next) => {
      try {
        if (!req.user) {
          next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
          return;
        }
        const validated = res.locals['validated'] as
          | ValidatedData<CreatePredictionInput, unknown, MatchIdParams>
          | undefined;
        const matchId =
          validated?.params?.id ??
          (typeof req.params['id'] === 'string' ? req.params['id'] : '');
        const body = validated?.body ?? (req.body as CreatePredictionInput);
        const prediction = await deps.predictionsService.placePrediction(
          req.user.id,
          matchId,
          body,
        );
        res.status(201).json({ prediction });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:id/leaderboard',
    validate({ params: matchIdParamsSchema }),
    async (req, res, next) => {
      try {
        const validated = res.locals['validated'] as
          | ValidatedData<unknown, unknown, MatchIdParams>
          | undefined;
        const matchId =
          validated?.params?.id ??
          (typeof req.params['id'] === 'string' ? req.params['id'] : '');
        const entries = await deps.predictionsService.getLeaderboard(matchId);
        res.status(200).json({ entries });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
