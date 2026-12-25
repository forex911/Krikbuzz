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
import { createLlmAdapter } from '../../src/llm/adapter.js';
import { createAiService } from '../../src/modules/ai/ai.service.js';
import { createBallsService } from '../../src/modules/balls/balls.service.js';
import { createChatService } from '../../src/modules/chat/chat.service.js';
import { createPredictionsService } from '../../src/modules/predictions/predictions.service.js';
import { createRealtimeHub } from '../../src/realtime/hub.js';

describe('Module 1 & 4 baseline contract: /api/health, /ws, and Postgres integration', () => {
  const databaseUrl =
    process.env['DATABASE_URL'] ?? 'postgres://krikbuzz:krikbuzz@localhost:5433/krikbuzz';
  const jwtSecret = 'test-jwt-secret-at-least-16-chars';
  let pool: DbPool;
  const offlineLlm = createLlmAdapter({
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
  });

  beforeAll(async () => {
    pool = createPool(databaseUrl);
    await runMigrations(pool);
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
      predictionsService: createPredictionsService({ pool }),
      chatService: createChatService({ db: pool, llmAdapter: offlineLlm }),
      aiService: createAiService({
        db: pool,
        llmAdapter: offlineLlm,
        broadcastCommentary: () => undefined,
      }),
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
      predictionsService: createPredictionsService({ pool }),
      chatService: createChatService({ db: pool, llmAdapter: offlineLlm }),
      aiService: createAiService({
        db: pool,
        llmAdapter: offlineLlm,
        broadcastCommentary: () => undefined,
      }),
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

  it('live WebSocket connects at /ws?matchId=demo and rejects unknown matches with 1008', async () => {
    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: () => checkDbHealth(pool),
      db: pool,
      jwtSecret,
      ballsService: createBallsService({ pool }),
      predictionsService: createPredictionsService({ pool }),
      chatService: createChatService({ db: pool, llmAdapter: offlineLlm }),
      aiService: createAiService({
        db: pool,
        llmAdapter: offlineLlm,
        broadcastCommentary: () => undefined,
      }),
    });
    const server = http.createServer(app);
    const hub = createRealtimeHub({ server, db: pool });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    try {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        throw new Error('Expected numeric server port');
      }

      const connected = await new Promise<boolean>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws?matchId=demo&since=0`);
        ws.once('open', () => {
          ws.close();
          resolve(true);
        });
        ws.once('error', reject);
      });
      expect(connected).toBe(true);

      const closeCode = await new Promise<number>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws?matchId=unknown-match`);
        ws.once('close', (code) => resolve(code));
        ws.once('error', reject);
      });
      expect(closeCode).toBe(1008);
    } finally {
      await hub.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });
});
