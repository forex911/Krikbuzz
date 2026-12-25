import 'dotenv/config';
import http from 'node:http';
import { getEnv } from './config/env.js';
import { checkDbHealth, closePool, createPool } from './db/pool.js';
import { createApp } from './http/app.js';
import { attachTestWebSocket } from './realtime/wsTest.js';

function startServer(): void {
  const env = getEnv();
  const pool = createPool(env.DATABASE_URL);

  const app = createApp({
    webOrigin: env.WEB_ORIGIN,
    checkDbHealth: () => checkDbHealth(pool),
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

startServer();
