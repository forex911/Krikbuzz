import cors from 'cors';
import express, { type Express } from 'express';
import { AppError, errorHandler, notFoundHandler } from './middleware/errors.js';

export interface AppDependencies {
  webOrigin: string;
  checkDbHealth: () => Promise<void>;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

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

  app.get('/api/health', async (_req, res, next) => {
    try {
      await deps.checkDbHealth();
      res.status(200).json({ status: 'ok' });
    } catch {
      next(new AppError(503, 'SERVICE_UNAVAILABLE', 'Database unavailable'));
    }
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
