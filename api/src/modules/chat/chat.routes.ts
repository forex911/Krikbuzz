import { Router, type RequestHandler } from 'express';
import { AppError } from '../../http/middleware/errors.js';
import { validate, type ValidatedData } from '../../http/middleware/validate.js';
import { matchIdParamsSchema, type MatchIdParams } from '../matches/matches.schema.js';
import { postChatSchema, type PostChatInput } from './chat.schema.js';
import type { ChatService } from './chat.service.js';

export function createChatRouter(deps: {
  chatService: ChatService;
  requireAuth: RequestHandler;
  chatRateLimit: RequestHandler;
}): Router {
  const router = Router();

  router.post(
    '/:id/chat',
    deps.requireAuth,
    validate({ params: matchIdParamsSchema, body: postChatSchema }),
    deps.chatRateLimit,
    async (req, res, next) => {
      try {
        if (!req.user) {
          next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
          return;
        }
        const validated = res.locals['validated'] as
          | ValidatedData<PostChatInput, unknown, MatchIdParams>
          | undefined;
        const matchId =
          validated?.params?.id ??
          (typeof req.params['id'] === 'string' ? req.params['id'] : '');
        const body = validated?.body ?? (req.body as PostChatInput);
        const message = await deps.chatService.postMessage(
          req.user.id,
          matchId,
          body.text,
        );
        res.status(201).json({ message });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:id/chat',
    validate({ params: matchIdParamsSchema }),
    async (req, res, next) => {
      try {
        const validated = res.locals['validated'] as
          | ValidatedData<unknown, unknown, MatchIdParams>
          | undefined;
        const matchId =
          validated?.params?.id ??
          (typeof req.params['id'] === 'string' ? req.params['id'] : '');
        const messages = await deps.chatService.listRecentMessages(matchId);
        res.status(200).json({ messages });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
