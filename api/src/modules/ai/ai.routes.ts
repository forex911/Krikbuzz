import { Router, type RequestHandler } from 'express';
import { validate, type ValidatedData } from '../../http/middleware/validate.js';
import { matchIdParamsSchema, type MatchIdParams } from '../matches/matches.schema.js';
import { askQuestionSchema, type AskQuestionInput } from './ai.schema.js';
import type { AiService } from './ai.service.js';

export function createAiRouter(deps: {
  aiService: AiService;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();

  router.post(
    '/:id/ask',
    deps.requireAuth,
    validate({ params: matchIdParamsSchema, body: askQuestionSchema }),
    async (req, res, next) => {
      try {
        const validated = res.locals['validated'] as
          | ValidatedData<AskQuestionInput, unknown, MatchIdParams>
          | undefined;
        const matchId =
          validated?.params?.id ??
          (typeof req.params['id'] === 'string' ? req.params['id'] : '');
        const body = validated?.body ?? (req.body as AskQuestionInput);
        const answer = await deps.aiService.askMatch(matchId, body.question);
        res.status(200).json({ answer });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
