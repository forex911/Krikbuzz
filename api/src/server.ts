import 'dotenv/config';
import http from 'node:http';
import { getEnv } from './config/env.js';
import { checkDbHealth, closePool, createPool } from './db/pool.js';
import { createApp } from './http/app.js';
import { seedAdmin } from './modules/auth/auth.service.js';
import { attachTestWebSocket } from './realtime/wsTest.js';

async function startServer(): Promise<void> {
  const env = getEnv();
  const pool = createPool(env.DATABASE_URL);

  try {
    await seedAdmin(pool, {
      email: env.ADMIN_EMAIL,
      password: env.ADMIN_PASSWORD,
    });
  } catch (err) {
    await closePool(pool);
    throw err;
  }

  const app = createApp({
    webOrigin: env.WEB_ORIGIN,
    checkDbHealth: () => checkDbHealth(pool),
    db: pool,
    jwtSecret: env.JWT_SECRET,
  });

  const server = http.createServer(app);
  const wss = attachTestWebSocket(server);

  server.listen(env.PORT, () => {
    console.log(`Krikbuzz Live API listening on port ${env.PORT}`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down...`);

    wss.close(() => {
      server.close(async () => {
        await closePool(pool);
        process.exit(0);
      });
    });

    setTimeout(() => {
      process.exit(1);
    }, 5_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error('Failed to start server:', message);
  process.exit(1);
});
