import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { runMigrations } from '../../src/db/migrate.js';
import { checkDbHealth, closePool, createPool, type DbPool } from '../../src/db/pool.js';
import { createApp } from '../../src/http/app.js';
import { createUserRateLimiter } from '../../src/http/middleware/rateLimit.js';
import type { LlmAdapter, ModerationResult } from '../../src/llm/adapter.js';
import { createAiService } from '../../src/modules/ai/ai.service.js';
import { signup } from '../../src/modules/auth/auth.service.js';
import { createBallsService } from '../../src/modules/balls/balls.service.js';
import { createChatService } from '../../src/modules/chat/chat.service.js';
import { createPredictionsService } from '../../src/modules/predictions/predictions.service.js';
import { createRealtimeHub } from '../../src/realtime/hub.js';

describe('Module 6 contract: fan chat rate limit, moderation, WS broadcast, and LLM-down fallback', () => {
  const databaseUrl =
    process.env['DATABASE_URL'] ?? 'postgres://krikbuzz:krikbuzz@localhost:5433/krikbuzz';
  const jwtSecret = 'contract-test-jwt-secret-at-least-16-chars';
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

  async function createTestUser(name: string): Promise<{ id: number; token: string }> {
    const res = await signup(
      pool,
      {
        email: `m6-${crypto.randomUUID()}@example.com`,
        password: 'fan-password-123',
        name,
      },
      jwtSecret,
    );
    createdUserIds.push(res.user.id);
    return { id: res.user.id, token: res.token };
  }

  async function createTestMatch(prefix: string): Promise<string> {
    const id = `${prefix}-${crypto.randomUUID()}`;
    await pool.query(
      'INSERT INTO matches (id, title, team_a, team_b, status, last_seq) VALUES ($1, $2, $3, $4, $5, 0)',
      [id, 'Chat Test Match', 'IND', 'AUS', 'live'],
    );
    createdMatchIds.push(id);
    return id;
  }

  it('stores clean cricket slang, broadcasts chat over WS, blocks abuse with 422, and returns recent chat', async () => {
    const matchId = await createTestMatch('m6-chat');
    const fan = await createTestUser('Kabir');

    const moderateText = vi.fn(async (text: string): Promise<ModerationResult> => {
      if (text.includes('subtle-hate-phrase')) {
        return { allowed: false, source: 'llm' };
      }
      return { allowed: true, source: 'llm' };
    });
    const mockLlm: LlmAdapter = {
      moderateText,
      async generateCommentary() {
        return { text: 'stub commentary', source: 'fallback' };
      },
      async classifyAsk() {
        return { intent: { intent: 'unsupported' }, source: 'fallback' };
      },
    };

    const chatService = createChatService({ db: pool, llmAdapter: mockLlm });
    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: () => checkDbHealth(pool),
      db: pool,
      jwtSecret,
      ballsService: createBallsService({ pool }),
      predictionsService: createPredictionsService({ pool }),
      chatService,
      aiService: createAiService({
        db: pool,
        llmAdapter: mockLlm,
        broadcastCommentary: () => undefined,
      }),
    });
    const server = http.createServer(app);
    const hub = createRealtimeHub({ server, db: pool });
    chatService.onChatMessage((id, message) => {
      hub.broadcast(id, { type: 'chat', message });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    try {
      const addr = server.address();
      if (addr === null || typeof addr === 'string') {
        throw new Error('Expected numeric port');
      }

      const wsMessages: Array<Record<string, unknown>> = [];
      const ws = new WebSocket(`ws://127.0.0.1:${addr.port}/ws?matchId=${matchId}&since=0`);
      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve());
        ws.once('error', reject);
      });
      ws.on('message', (raw) => {
        wsMessages.push(JSON.parse(raw.toString()) as Record<string, unknown>);
      });
      await new Promise((r) => setTimeout(r, 40));

      // Auth & input validation checks
      const unauth = await request(app)
        .post(`/api/matches/${matchId}/chat`)
        .send({ text: 'hello' });
      expect(unauth.status).toBe(401);

      const empty = await request(app)
        .post(`/api/matches/${matchId}/chat`)
        .set('Authorization', `Bearer ${fan.token}`)
        .send({ text: '   ' });
      expect(empty.status).toBe(400);

      const missingMatch = await request(app)
        .post('/api/matches/missing-match/chat')
        .set('Authorization', `Bearer ${fan.token}`)
        .send({ text: 'hello' });
      expect(missingMatch.status).toBe(404);

      // Allowed cricket slang
      const slang1 = await request(app)
        .post(`/api/matches/${matchId}/chat`)
        .set('Authorization', `Bearer ${fan.token}`)
        .send({ text: "he's killing it" });
      expect(slang1.status).toBe(201);
      expect(slang1.body).toMatchObject({
        message: { name: 'Kabir', text: "he's killing it" },
      });

      const slang2 = await request(app)
        .post(`/api/matches/${matchId}/chat`)
        .set('Authorization', `Bearer ${fan.token}`)
        .send({ text: 'what a killer yorker' });
      expect(slang2.status).toBe(201);

      // Word-list blocked message must return 422 without invoking the LLM
      const callsBeforeWordList = moderateText.mock.calls.length;
      const wordListBlocked = await request(app)
        .post(`/api/matches/${matchId}/chat`)
        .set('Authorization', `Bearer ${fan.token}`)
        .send({ text: 'what a chutiya umpire' });
      expect(wordListBlocked.status).toBe(422);
      expect(wordListBlocked.body).toMatchObject({
        error: { code: 'MODERATION_BLOCKED' },
      });
      expect(moderateText).toHaveBeenCalledTimes(callsBeforeWordList);

      // LLM-blocked message must return 422 and never be persisted or broadcast
      const llmBlocked = await request(app)
        .post(`/api/matches/${matchId}/chat`)
        .set('Authorization', `Bearer ${fan.token}`)
        .send({ text: 'this has subtle-hate-phrase inside' });
      expect(llmBlocked.status).toBe(422);

      await new Promise((r) => setTimeout(r, 40));
      ws.close();

      const recentRes = await request(app).get(`/api/matches/${matchId}/chat`);
      expect(recentRes.status).toBe(200);
      const messages = (recentRes.body as { messages: Array<Record<string, unknown>> }).messages;
      expect(messages).toHaveLength(2);
      expect(messages.map((m) => m['text'])).toEqual([
        "he's killing it",
        'what a killer yorker',
      ]);
      for (const msg of messages) {
        expect(Object.keys(msg).sort()).toEqual(['createdAt', 'id', 'name', 'text']);
      }

      const chatEvents = wsMessages.filter((m) => m['type'] === 'chat');
      expect(chatEvents).toHaveLength(2);
      expect(chatEvents[0]).toEqual({
        type: 'chat',
        message: messages[0],
      });
    } finally {
      await hub.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });

  it('falls back to word list when LLM is down and enforces 5-per-10s user rate limit', async () => {
    const matchId = await createTestMatch('m6-fallback-ratelimit');
    const fan1 = await createTestUser('Ananya');
    const fan2 = await createTestUser('Vikram');

    let nowMs = 5_000_000;
    const errors: unknown[] = [];
    // Simulate LLM completely down (network error on every fetch call) without ever calling a real LLM.
    const downAdapter = (await import('../../src/llm/adapter.js')).createLlmAdapter({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      apiKey: 'mock-key-never-hits-network',
      fetchFn: async () => {
        throw new Error('ECONNREFUSED upstream LLM');
      },
      onError: (err) => errors.push(err),
    });

    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: () => checkDbHealth(pool),
      db: pool,
      jwtSecret,
      ballsService: createBallsService({ pool }),
      predictionsService: createPredictionsService({ pool }),
      chatService: createChatService({ db: pool, llmAdapter: downAdapter }),
      aiService: createAiService({
        db: pool,
        llmAdapter: downAdapter,
        broadcastCommentary: () => undefined,
      }),
      chatRateLimit: createUserRateLimiter({
        maxRequests: 5,
        windowMs: 10_000,
        now: () => nowMs,
      }),
    });

    // When LLM is down, clean messages pass (201) via word-list fallback.
    for (let i = 1; i <= 5; i++) {
      const ok = await request(app)
        .post(`/api/matches/${matchId}/chat`)
        .set('Authorization', `Bearer ${fan1.token}`)
        .send({ text: `Cheer #${i}` });
      expect(ok.status).toBe(201);
      nowMs += 500;
    }
    expect(errors).toHaveLength(5);

    // 6th message within 10s gets 429; fan2 still succeeds; word-list abuse still gets 422.
    const rateLimited = await request(app)
      .post(`/api/matches/${matchId}/chat`)
      .set('Authorization', `Bearer ${fan1.token}`)
      .send({ text: 'Cheer #6' });
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.body).toMatchObject({ error: { code: 'RATE_LIMITED' } });

    const fan2Blocked = await request(app)
      .post(`/api/matches/${matchId}/chat`)
      .set('Authorization', `Bearer ${fan2.token}`)
      .send({ text: 'total madarchod' });
    expect(fan2Blocked.status).toBe(422);

    const fan2Allowed = await request(app)
      .post(`/api/matches/${matchId}/chat`)
      .set('Authorization', `Bearer ${fan2.token}`)
      .send({ text: 'Great bowling!' });
    expect(fan2Allowed.status).toBe(201);

    // Advance window > 10s from first message of fan1 -> fan1 can send again.
    nowMs = 5_010_001;
    const fan1Recovered = await request(app)
      .post(`/api/matches/${matchId}/chat`)
      .set('Authorization', `Bearer ${fan1.token}`)
      .send({ text: 'Back after 10s!' });
    expect(fan1Recovered.status).toBe(201);
  });
});
