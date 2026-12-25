import { Router } from 'express';
import { validate, type ValidatedData } from '../../http/middleware/validate.js';
import type { MatchesDb } from './matches.repository.js';
import { matchIdParamsSchema, type MatchIdParams } from './matches.schema.js';
import { getMatchById, listMatches } from './matches.service.js';

export function createMatchesRouter(deps: { db: MatchesDb }): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const matches = await listMatches(deps.db);
      res.status(200).json({ matches });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/:id',
    validate({ params: matchIdParamsSchema }),
    async (req, res, next) => {
      try {
        const validated = res.locals['validated'] as
          | ValidatedData<unknown, unknown, MatchIdParams>
          | undefined;
        const matchId =
          validated?.params?.id ??
          (typeof req.params['id'] === 'string' ? req.params['id'] : '');
        const match = await getMatchById(deps.db, matchId);
        res.status(200).json({ match });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
