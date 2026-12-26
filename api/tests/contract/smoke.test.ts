import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { runMigrations } from '../../src/db/migrate.js';
import { checkDbHealth, closePool, createPool, type DbPool } from '../../src/db/pool.js';
import { createApp } from '../../src/http/app.js';
import { createLlmAdapter } from '../../src/llm/adapter.js';
import { createAiService } from '../../src/modules/ai/ai.service.js';
import { seedAdmin } from '../../src/modules/auth/auth.service.js';
import type { BallMessage } from '../../src/modules/balls/ball.serializer.js';
import { createBallsService } from '../../src/modules/balls/balls.service.js';
import { createChatService } from '../../src/modules/chat/chat.service.js';
import {
  createLeaderboardPublisher,
  createPredictionsService,
} from '../../src/modules/predictions/predictions.service.js';
import { createRealtimeHub } from '../../src/realtime/hub.js';

describe('Module 9 end-to-end backend contract smoke test', () => {
  const databaseUrl =
    process.env['DATABASE_URL'] ?? 'postgres://krikbuzz:krikbuzz@localhost:5433/krikbuzz';
  const jwtSecret = 'contract-smoke-jwt-secret-at-least-16-chars';
  const createdMatchIds: string[] = [];
  const createdUserIds: number[] = [];
  let pool: DbPool;

  beforeAll(async () => {
    pool = createPool(databaseUrl);
    await runMigrations(pool);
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

  it('exercises every REST endpoint, error shape, and all 4 WebSocket message types end-to-end', async () => {
    const matchId = `m9-smoke-${crypto.randomUUID()}`;
    await pool.query(
      'INSERT INTO matches (id, title, team_a, team_b, status, last_seq) VALUES ($1, $2, $3, $4, $5, 0)',
      [matchId, 'Smoke Test Match', 'MUM', 'DEL', 'live'],
    );
    createdMatchIds.push(matchId);

    const adminEmail = `m9-admin-${crypto.randomUUID()}@example.com`;
    const adminPassword = 'smoke-admin-password';
    const adminUser = await seedAdmin(pool, { email: adminEmail, password: adminPassword });
    createdUserIds.push(adminUser.id);

    const offlineLlm = createLlmAdapter({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
    });

    // Deterministic legal 1-run deliveries (0.5, 0.5) => 6 runs in over 1 ('6-10').
    const ballsService = createBallsService({
      pool,
      rng: () => 0.5,
    });
    const predictionsService = createPredictionsService({ pool });
    const chatService = createChatService({ db: pool, llmAdapter: offlineLlm });

    const server = http.createServer();
    const hub = createRealtimeHub({ server, db: pool });
    const aiService = createAiService({
      db: pool,
      llmAdapter: offlineLlm,
      broadcastCommentary: (id, msg) => hub.broadcast(id, msg),
    });
    const publishLeaderboard = createLeaderboardPublisher({
      predictionsService,
      broadcast: (id, msg) => hub.broadcast(id, msg),
    });

    ballsService.onBallCommitted((event) => {
      hub.broadcast(event.matchId, event.ball);
      if (event.overScored) {
        publishLeaderboard(event.matchId);
      }
      aiService.enqueueCommentary(event);
    });
    chatService.onChatMessage((id, message) => {
      hub.broadcast(id, { type: 'chat', message });
    });

    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: () => checkDbHealth(pool),
      db: pool,
      jwtSecret,
      ballsService,
      predictionsService,
      chatService,
      aiService,
    });
    server.on('request', app);

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    try {
      const addr = server.address();
      if (addr === null || typeof addr === 'string') {
        throw new Error('Expected numeric server port');
      }
      const base = `http://127.0.0.1:${addr.port}`;

      // 1. Health & Auth
      expect((await request(base).get('/api/health')).status).toBe(200);

      const badLogin = await request(base)
        .post('/api/auth/login')
        .send({ email: 'not-an-email', password: '' });
      expect(badLogin.status).toBe(400);

      const fanEmail = `m9-fan-${crypto.randomUUID()}@example.com`;
      const signupRes = await request(base).post('/api/auth/signup').send({
        email: fanEmail,
        password: 'smoke-fan-password',
        name: 'SmokeFan',
      });
      expect(signupRes.status).toBe(201);
      const fanBody = signupRes.body as { token: string; user: { id: number } };
      createdUserIds.push(fanBody.user.id);

      const adminLogin = await request(base).post('/api/auth/login').send({
        email: adminEmail,
        password: adminPassword,
      });
      expect(adminLogin.status).toBe(200);
      const adminToken = (adminLogin.body as { token: string }).token;

      // 2. Match discovery & missing-match 404 edge checks
      expect((await request(base).get('/api/matches')).status).toBe(200);
      expect((await request(base).get(`/api/matches/${matchId}`)).status).toBe(200);
      expect(
        (
          await request(base)
            .post('/api/matches/missing-match/simulate')
            .set('Authorization', `Bearer ${adminToken}`)
        ).status,
      ).toBe(404);
      expect((await request(base).get('/api/matches/missing-match/chat')).status).toBe(404);

      // 3. Connect WS client and receive all 4 message types
      const wsEvents: Array<Record<string, unknown>> = [];
      const ws = new WebSocket(`ws://127.0.0.1:${addr.port}/ws?matchId=${matchId}&since=0`);
      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve());
        ws.once('error', reject);
      });
      ws.on('message', (raw) => {
        wsEvents.push(JSON.parse(raw.toString()) as Record<string, unknown>);
      });
      await new Promise((r) => setTimeout(r, 40));

      // 4. Predict over 1 ('6-10') -> simulate 6 legal balls -> chat -> ask
      const predRes = await request(base)
        .post(`/api/matches/${matchId}/predictions`)
        .set('Authorization', `Bearer ${fanBody.token}`)
        .send({ innings: 1, over: 1, bucket: '6-10' });
      expect(predRes.status).toBe(201);

      for (let i = 0; i < 6; i++) {
        const simRes = await request(base)
          .post(`/api/matches/${matchId}/simulate`)
          .set('Authorization', `Bearer ${adminToken}`);
        expect(simRes.status).toBe(201);
      }

      const chatRes = await request(base)
        .post(`/api/matches/${matchId}/chat`)
        .set('Authorization', `Bearer ${fanBody.token}`)
        .send({ text: 'Great opening over!' });
      expect(chatRes.status).toBe(201);

      await aiService.drain();
      await new Promise((r) => setTimeout(r, 60));
      ws.close();

      expect(wsEvents.filter((m) => m['type'] === 'ball')).toHaveLength(6);
      expect(wsEvents.filter((m) => m['type'] === 'commentary')).toHaveLength(6);
      expect(wsEvents.filter((m) => m['type'] === 'chat')).toHaveLength(1);
      expect(wsEvents.filter((m) => m['type'] === 'leaderboard')).toHaveLength(1);

      // 5. Verify REST reads agree with WS stream
      const ballsRes = await request(base).get(`/api/matches/${matchId}/balls?since=0`);
      expect(ballsRes.status).toBe(200);
      const balls = (ballsRes.body as { balls: BallMessage[] }).balls;
      expect(balls).toHaveLength(6);
      expect(balls[5]?.commentary).toContain('0.6');

      const sourceRows = await pool.query<{ commentary_source: string | null }>(
        'SELECT commentary_source FROM balls WHERE match_id = $1 ORDER BY seq ASC',
        [matchId],
      );
      expect(sourceRows.rows.map((r) => r.commentary_source)).toEqual([
        'template',
        'template',
        'template',
        'template',
        'template',
        'template',
      ]);

      const lbRes = await request(base).get(`/api/matches/${matchId}/leaderboard`);
      expect(lbRes.status).toBe(200);
      expect(lbRes.body).toEqual({ entries: [{ name: 'SmokeFan', points: 10 }] });

      const recentChat = await request(base).get(`/api/matches/${matchId}/chat`);
      expect(recentChat.status).toBe(200);
      expect((recentChat.body as { messages: Array<{ text: string }> }).messages).toHaveLength(1);

      const askRes = await request(base)
        .post(`/api/matches/${matchId}/ask`)
        .set('Authorization', `Bearer ${fanBody.token}`)
        .send({ question: "what's the score" });
      expect(askRes.status).toBe(200);
      expect((askRes.body as { answer: string }).answer).toContain('6/0 in 1.0 overs');
    } finally {
      await aiService.drain();
      await hub.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });
});
