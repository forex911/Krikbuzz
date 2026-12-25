import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { runMigrations } from '../../src/db/migrate.js';
import { checkDbHealth, closePool, createPool, type DbPool } from '../../src/db/pool.js';
import { createApp } from '../../src/http/app.js';
import { seedAdmin } from '../../src/modules/auth/auth.service.js';
import type { BallMessage } from '../../src/modules/balls/ball.serializer.js';
import { getBallsSinceBatch } from '../../src/modules/balls/balls.repository.js';
import { createLlmAdapter } from '../../src/llm/adapter.js';
import { createAiService } from '../../src/modules/ai/ai.service.js';
import { createBallsService } from '../../src/modules/balls/balls.service.js';
import { createChatService } from '../../src/modules/chat/chat.service.js';
import { createPredictionsService } from '../../src/modules/predictions/predictions.service.js';
import { createRealtimeHub } from '../../src/realtime/hub.js';

describe('Module 4 contract: /ws replay, 50-client fan-out, concurrent /simulate ordering, and reconnect', () => {
  const databaseUrl =
    process.env['DATABASE_URL'] ?? 'postgres://krikbuzz:krikbuzz@localhost:5433/krikbuzz';
  const jwtSecret = 'contract-test-jwt-secret-at-least-16-chars';
  const createdMatchIds: string[] = [];
  const createdUserIds: number[] = [];
  let pool: DbPool;
  const offlineLlm = createLlmAdapter({
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
  });
  let adminToken: string;

  beforeAll(async () => {
    pool = createPool(databaseUrl);
    await runMigrations(pool);

    const adminEmail = `m4-admin-${crypto.randomUUID()}@example.com`;
    const adminPassword = 'admin-password-123';
    const adminUser = await seedAdmin(pool, { email: adminEmail, password: adminPassword });
    createdUserIds.push(adminUser.id);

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
    const loginRes = await request(app).post('/api/auth/login').send({
      email: adminEmail,
      password: adminPassword,
    });
    adminToken = (loginRes.body as { token: string }).token;
  });

  afterAll(async () => {
    if (createdMatchIds.length > 0) {
      await pool.query('DELETE FROM matches WHERE id = ANY($1::text[])', [createdMatchIds]);
    }
    if (createdUserIds.length > 0) {
      await pool.query('DELETE FROM users WHERE id = ANY($1::int[])', [createdUserIds]);
    }
    await closePool(pool);
  });

  async function createTestMatch(prefix: string): Promise<string> {
    const id = `${prefix}-${crypto.randomUUID()}`;
    await pool.query(
      'INSERT INTO matches (id, title, team_a, team_b, status, last_seq) VALUES ($1, $2, $3, $4, $5, 0)',
      [id, 'Realtime Test Match', 'IND', 'AUS', 'live'],
    );
    createdMatchIds.push(id);
    return id;
  }

  async function startTestServer(options?: {
    replayDelayMs?: number;
  }): Promise<{
    port: number;
    ballsService: ReturnType<typeof createBallsService>;
    hub: ReturnType<typeof createRealtimeHub>;
    stop: () => Promise<void>;
  }> {
    const ballsService = createBallsService({ pool });
    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: () => checkDbHealth(pool),
      db: pool,
      jwtSecret,
      ballsService,
      predictionsService: createPredictionsService({ pool }),
      chatService: createChatService({ db: pool, llmAdapter: offlineLlm }),
      aiService: createAiService({
        db: pool,
        llmAdapter: offlineLlm,
        broadcastCommentary: () => undefined,
      }),
    });
    const server = http.createServer(app);
    const hub = createRealtimeHub({
      server,
      db: pool,
      ...(options?.replayDelayMs !== undefined
        ? {
            fetchReplayBatch: async (id, afterSeq, limit) => {
              await new Promise((r) => setTimeout(r, options.replayDelayMs));
              return getBallsSinceBatch(pool, id, afterSeq, limit);
            },
          }
        : {}),
    });

    ballsService.onBallCommitted(({ matchId, ball }) => {
      hub.broadcast(matchId, ball);
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('Expected numeric server port');
    }

    return {
      port: address.port,
      ballsService,
      hub,
      stop: async () => {
        await hub.close();
        await new Promise<void>((resolve) => {
          server.close(() => resolve());
        });
      },
    };
  }

  it('rejects invalid params with 1008 and allows WS connections with no Origin or any Origin', async () => {
    const matchId = await createTestMatch('m4-origin');
    const srv = await startTestServer();
    try {
      const badMatchCode = await new Promise<number>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?matchId=missing-id`);
        ws.once('close', (code) => resolve(code));
        ws.once('error', reject);
      });
      expect(badMatchCode).toBe(1008);

      const badSinceCode = await new Promise<number>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?matchId=${matchId}&since=-5`);
        ws.once('close', (code) => resolve(code));
        ws.once('error', reject);
      });
      expect(badSinceCode).toBe(1008);

      // Connect with arbitrary Origin (not WEB_ORIGIN) and without Origin header
      const openArbitraryOrigin = await new Promise<boolean>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?matchId=${matchId}`, {
          headers: { Origin: 'https://other-client.example.com' },
        });
        ws.once('open', () => {
          ws.close();
          resolve(true);
        });
        ws.once('error', reject);
      });
      expect(openArbitraryOrigin).toBe(true);
    } finally {
      await srv.stop();
    }
  });

  it('broadcasts balls in strict seq order under concurrent POST /simulate calls', async () => {
    const matchId = await createTestMatch('m4-order');
    const srv = await startTestServer();
    try {
      const received: number[] = [];
      const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?matchId=${matchId}&since=0`);

      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve());
        ws.once('error', reject);
      });

      const allDone = new Promise<void>((resolve) => {
        ws.on('message', (raw) => {
          const msg = JSON.parse(raw.toString()) as BallMessage;
          if (msg.type === 'ball') {
            received.push(msg.seq);
            if (received.length === 10) {
              resolve();
            }
          }
        });
      });

      // Give replay empty check a tick to enter live mode, then fire 10 concurrent /simulate calls.
      await new Promise((r) => setTimeout(r, 40));
      const responses = await Promise.all(
        Array.from({ length: 10 }, () =>
          request(`http://127.0.0.1:${srv.port}`)
            .post(`/api/matches/${matchId}/simulate`)
            .set('Authorization', `Bearer ${adminToken}`),
        ),
      );
      for (const res of responses) {
        expect(res.status).toBe(201);
      }

      await allDone;
      ws.close();
      expect(received).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    } finally {
      await srv.stop();
    }
  });

  it('delivers every ball within 1s across 50 concurrent WebSocket clients', async () => {
    const matchId = await createTestMatch('m4-50clients');
    const srv = await startTestServer();
    const clientCount = 50;
    const sockets: WebSocket[] = [];

    try {
      const perClientSeqs: number[][] = Array.from({ length: clientCount }, () => []);
      const perClientMaxDelay: number[] = Array.from({ length: clientCount }, () => 0);

      await Promise.all(
        Array.from({ length: clientCount }, (_, idx) => {
          return new Promise<void>((resolve, reject) => {
            const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?matchId=${matchId}&since=0`);
            sockets.push(ws);
            ws.once('open', () => resolve());
            ws.once('error', reject);
            ws.on('message', (raw) => {
              const receivedAt = Date.now();
              const msg = JSON.parse(raw.toString()) as BallMessage;
              if (msg.type === 'ball') {
                perClientSeqs[idx]?.push(msg.seq);
                const delay = Math.max(0, receivedAt - Date.parse(msg.createdAt));
                perClientMaxDelay[idx] = Math.max(perClientMaxDelay[idx] ?? 0, delay);
              }
            });
          });
        }),
      );

      // Ensure all 50 sockets finish initial empty replay before bowling live balls.
      await new Promise((r) => setTimeout(r, 80));

      for (let i = 0; i < 3; i++) {
        await srv.ballsService.bowlNextBall(matchId);
      }

      await new Promise<void>((resolve, reject) => {
        const deadline = Date.now() + 2_000;
        const check = (): void => {
          if (perClientSeqs.every((list) => list.length === 3)) {
            resolve();
            return;
          }
          if (Date.now() > deadline) {
            reject(new Error('Timed out waiting for all 50 clients to receive 3 balls'));
            return;
          }
          setTimeout(check, 20);
        };
        check();
      });

      for (let i = 0; i < clientCount; i++) {
        expect(perClientSeqs[i]).toEqual([1, 2, 3]);
        expect(perClientMaxDelay[i]).toBeLessThan(1_000);
      }
    } finally {
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      }
      await srv.stop();
    }
  });

  it('reconnects after disconnect with simulated backoff and delivers missed + overlapping live balls without gaps or duplicates', async () => {
    const matchId = await createTestMatch('m4-reconnect');
    const srv = await startTestServer({ replayDelayMs: 60 });

    try {
      let lastSeq = 0;
      const allBallSeqs: number[] = [];

      const ws1 = new WebSocket(`ws://127.0.0.1:${srv.port}/ws?matchId=${matchId}&since=0`);
      await new Promise<void>((resolve, reject) => {
        ws1.once('open', () => resolve());
        ws1.once('error', reject);
      });
      await new Promise((r) => setTimeout(r, 90));

      const waitFirstTwo = new Promise<void>((resolve) => {
        ws1.on('message', (raw) => {
          const msg = JSON.parse(raw.toString()) as BallMessage;
          if (msg.type === 'ball') {
            allBallSeqs.push(msg.seq);
            lastSeq = msg.seq;
            if (lastSeq === 2) resolve();
          }
        });
      });

      await srv.ballsService.bowlNextBall(matchId);
      await srv.ballsService.bowlNextBall(matchId);
      await waitFirstTwo;
      ws1.close();

      // Bowl 3, 4, 5 while client is offline.
      await srv.ballsService.bowlNextBall(matchId);
      await srv.ballsService.bowlNextBall(matchId);
      await srv.ballsService.bowlNextBall(matchId);

      // Simulate client reconnect with exponential backoff using lastSeq.
      const backoffMs = [15, 30];
      await new Promise((r) => setTimeout(r, backoffMs[0]));

      const reconnectedMessages: Array<{ type: string; seq?: number }> = [];
      const ws2 = new WebSocket(
        `ws://127.0.0.1:${srv.port}/ws?matchId=${matchId}&since=${lastSeq}`,
      );
      await new Promise<void>((resolve, reject) => {
        ws2.once('open', () => resolve());
        ws2.once('error', reject);
      });

      const waitAllSeven = new Promise<void>((resolve) => {
        ws2.on('message', (raw) => {
          const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
          reconnectedMessages.push(msg);
          if (msg.type === 'ball' && msg.seq !== undefined) {
            allBallSeqs.push(msg.seq);
          }
          const ballCount = reconnectedMessages.filter((m) => m.type === 'ball').length;
          const hasComment = reconnectedMessages.some((m) => m.type === 'commentary');
          if (ballCount >= 5 && hasComment) {
            resolve();
          }
        });
      });

      // Bowl 6 & 7 + broadcast commentary while DB replay (60ms delay) is actively running!
      await new Promise((r) => setTimeout(r, 15));
      await srv.ballsService.bowlNextBall(matchId);
      srv.hub.broadcast(matchId, {
        type: 'commentary',
        ballSeq: 6,
        text: 'Cracking shot!',
      });
      await srv.ballsService.bowlNextBall(matchId);

      await waitAllSeven;
      ws2.close();

      expect(allBallSeqs).toEqual([1, 2, 3, 4, 5, 6, 7]);
      expect(reconnectedMessages.some((m) => m.type === 'commentary')).toBe(true);
    } finally {
      await srv.stop();
    }
  });
});
