import 'dotenv/config';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { runMigrations } from '../../src/db/migrate.js';
import { checkDbHealth, closePool, createPool, type DbPool } from '../../src/db/pool.js';
import { createApp } from '../../src/http/app.js';
import { createBallsService } from '../../src/modules/balls/balls.service.js';
import { attachTestWebSocket } from '../../src/realtime/wsTest.js';

describe('Module 1 contract: /api/health, /ws, and Postgres integration', () => {
  const databaseUrl =
    process.env['DATABASE_URL'] ?? 'postgres://krikbuzz:krikbuzz@localhost:5433/krikbuzz';
  const jwtSecret = 'test-jwt-secret-at-least-16-chars';
  let pool: DbPool;

  beforeAll(() => {
    pool = createPool(databaseUrl);
  });

  afterAll(async () => {
    await closePool(pool);
  });

  it('GET /api/health returns 200 {"status":"ok"} against live Postgres', async () => {
    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: () => checkDbHealth(pool),
      db: pool,
      jwtSecret,
      ballsService: createBallsService({ pool }),
    });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET /api/health returns 503 standard error shape when DB check fails', async () => {
    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: async () => {
        throw new Error('connection refused');
      },
      db: pool,
      jwtSecret,
      ballsService: createBallsService({ pool }),
    });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Database unavailable',
      },
    });
  });

  it('runMigrations applies pending SQL files transactionally and is idempotent against Postgres', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'krikbuzz-pg-mig-'));
    const testFilename = `999_module1_smoke_${Date.now()}.sql`;
    try {
      await fs.writeFile(path.join(tmpDir, testFilename), 'SELECT 1;', 'utf8');
      const applied = await runMigrations(pool, tmpDir);
      expect(applied).toEqual([testFilename]);

      const secondRun = await runMigrations(pool, tmpDir);
      expect(secondRun).toEqual([]);
    } finally {
      await pool.query('DELETE FROM schema_migrations WHERE filename = $1', [testFilename]);
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('live WebSocket connects at /ws and receives initial connected message', async () => {
    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: () => checkDbHealth(pool),
      db: pool,
      jwtSecret,
      ballsService: createBallsService({ pool }),
    });
    const server = http.createServer(app);
    const wss = attachTestWebSocket(server);

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    try {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        throw new Error('Expected numeric server port');
      }

      const firstMessage = await new Promise<string>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws`);
        ws.once('message', (data) => {
          const text = data.toString();
          ws.close();
          resolve(text);
        });
        ws.once('error', reject);
      });

      expect(JSON.parse(firstMessage)).toEqual({ type: 'connected' });
    } finally {
      await new Promise<void>((resolve) => {
        wss.close(() => {
          server.close(() => resolve());
        });
      });
    }
  });
});
