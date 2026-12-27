import cors from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import { createAiRouter } from '../modules/ai/ai.routes.js';
import type { AiService } from '../modules/ai/ai.service.js';
import type { AuthDb } from '../modules/auth/auth.repository.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import { createBallsRouter } from '../modules/balls/balls.routes.js';
import type { BallsService } from '../modules/balls/balls.service.js';
import { createChatRouter } from '../modules/chat/chat.routes.js';
import type { ChatService } from '../modules/chat/chat.service.js';
import type { MatchesDb } from '../modules/matches/matches.repository.js';
import { createMatchesRouter } from '../modules/matches/matches.routes.js';
import { createPredictionsRouter } from '../modules/predictions/predictions.routes.js';
import type { PredictionsService } from '../modules/predictions/predictions.service.js';
import { createRequireAuth } from './middleware/auth.js';
import { AppError, errorHandler, notFoundHandler } from './middleware/errors.js';
import { createUserRateLimiter } from './middleware/rateLimit.js';

export interface AppDependencies {
  webOrigin: string;
  checkDbHealth: () => Promise<void>;
  db: AuthDb & MatchesDb;
  jwtSecret: string;
  ballsService: BallsService;
  predictionsService: PredictionsService;
  chatService: ChatService;
  aiService: AiService;
  chatRateLimit?: RequestHandler;
  onMatchActivity?: (matchId?: string) => void;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();
  const requireAuth = createRequireAuth(deps.jwtSecret);
  const chatRateLimit =
    deps.chatRateLimit ??
    createUserRateLimiter({ maxRequests: 5, windowMs: 10_000 });

  app.disable('x-powered-by');
  app.use(
    cors({
      origin: (requestOrigin, callback) => {
        if (!requestOrigin || requestOrigin === deps.webOrigin) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
    }),
  );
  app.use(express.json());

  // DB-free liveness probe for Render health checks and keep-warm pingers.
  app.get('/api/live', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.get('/api/health', async (_req, res, next) => {
    try {
      await deps.checkDbHealth();
      res.status(200).json({ status: 'ok' });
    } catch {
      next(new AppError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable'));
    }
  });

  app.use('/api/auth', createAuthRouter({ db: deps.db, jwtSecret: deps.jwtSecret }));

  if (deps.onMatchActivity) {
    const recordActivity = deps.onMatchActivity;
    app.use('/api/matches', (req, _res, next) => {
      if (req.method !== 'OPTIONS' && req.method !== 'HEAD') {
        const trimmedPath = req.path.replace(/^\/+|\/+$/g, '');
        const firstSegment =
          trimmedPath.length > 0 ? trimmedPath.split('/')[0] : undefined;
        recordActivity(firstSegment);
      }
      next();
    });
  }

  app.use('/api/matches', createMatchesRouter({ db: deps.db }));
  app.use(
    '/api/matches',
    createBallsRouter({ ballsService: deps.ballsService, requireAuth }),
  );
  app.use(
    '/api/matches',
    createPredictionsRouter({
      predictionsService: deps.predictionsService,
      requireAuth,
    }),
  );
  app.use(
    '/api/matches',
    createChatRouter({
      chatService: deps.chatService,
      requireAuth,
      chatRateLimit,
    }),
  );
  app.use(
    '/api/matches',
    createAiRouter({
      aiService: deps.aiService,
      requireAuth,
    }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
