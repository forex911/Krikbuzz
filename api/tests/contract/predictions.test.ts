import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { runMigrations } from '../../src/db/migrate.js';
import { checkDbHealth, closePool, createPool, type DbPool } from '../../src/db/pool.js';
import { createApp } from '../../src/http/app.js';
import { seedAdmin, signup } from '../../src/modules/auth/auth.service.js';
import { createLlmAdapter } from '../../src/llm/adapter.js';
import { createAiService } from '../../src/modules/ai/ai.service.js';
import { createBallsService } from '../../src/modules/balls/balls.service.js';
import { createChatService } from '../../src/modules/chat/chat.service.js';
import {
  createLeaderboardPublisher,
  createPredictionsService,
  scoreCompletedOverInTx,
} from '../../src/modules/predictions/predictions.service.js';
import { createRealtimeHub } from '../../src/realtime/hub.js';

function makeRngQueue(values: number[], fallback = 0.2): () => number {
  let index = 0;
  return () => {
    const value = values[index];
    index++;
    return value ?? fallback;
  };
}

describe('Module 5 contract: predictions, locks, scoring, leaderboard, and rollback', () => {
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

    const adminEmail = `m5-admin-${crypto.randomUUID()}@example.com`;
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

  async function createTestUser(name: string): Promise<{ id: number; token: string }> {
    const res = await signup(
      pool,
      {
        email: `m5-${crypto.randomUUID()}@example.com`,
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
      [id, 'Predictions Test Match', 'IND', 'AUS', 'live'],
    );
    createdMatchIds.push(id);
    return id;
  }

  it('rejects unauthenticated, invalid, late, out-of-window, and duplicate/concurrent duplicate predictions', async () => {
    const matchId = await createTestMatch('m5-rules');
    const fan = await createTestUser('Rohan');
    const fan2 = await createTestUser('Meera');
    // First ball is a legal dot ball (0.5, 0.1), second is a wide (0.01, 0.5).
    const ballsService = createBallsService({
      pool,
      rng: makeRngQueue([0.5, 0.1, 0.01, 0.5]),
    });
    const predictionsService = createPredictionsService({ pool });
    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: () => checkDbHealth(pool),
      db: pool,
      jwtSecret,
      ballsService,
      predictionsService,
      chatService: createChatService({ db: pool, llmAdapter: offlineLlm }),
      aiService: createAiService({
        db: pool,
        llmAdapter: offlineLlm,
        broadcastCommentary: () => undefined,
      }),
    });

    const unauth = await request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(unauth.status).toBe(401);

    const badBucket = await request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ innings: 1, over: 1, bucket: '99+' });
    expect(badBucket.status).toBe(400);

    const missingMatch = await request(app)
      .post('/api/matches/missing-match/predictions')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(missingMatch.status).toBe(404);

    // Before ball 1, only (1, 1) is open; (1, 2) must return 409.
    const tooEarly = await request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ innings: 1, over: 2, bucket: '6-10' });
    expect(tooEarly.status).toBe(409);

    // Concurrent duplicate predictions from fan for open over (1, 1): only 1 succeeds, others 409.
    const concurrent = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post(`/api/matches/${matchId}/predictions`)
          .set('Authorization', `Bearer ${fan.token}`)
          .send({ innings: 1, over: 1, bucket: '0-5' }),
      ),
    );
    expect(concurrent.filter((r) => r.status === 201)).toHaveLength(1);
    expect(concurrent.filter((r) => r.status === 409)).toHaveLength(4);

    // Bowl ball 1.1: over 1 has started, so late prediction for (1, 1) from fan2 must get 409.
    await ballsService.bowlNextBall(matchId);

    const lateOver1 = await request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set('Authorization', `Bearer ${fan2.token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(lateOver1.status).toBe(409);

    // Over (1, 2) is now open while over 1 is being bowled.
    const validOver2 = await request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set('Authorization', `Bearer ${fan2.token}`)
      .send({ innings: 1, over: 2, bucket: '6-10' });
    expect(validOver2.status).toBe(201);
  });

  it('serializes concurrent prediction vs first ball of target over via FOR UPDATE lock', async () => {
    const matchId = await createTestMatch('m5-race');
    const fan = await createTestUser('RaceFan');
    // 6 legal dot balls finish over 1 cleanly; 7th call delivers ball 2.1.
    const ballsService = createBallsService({
      pool,
      rng: makeRngQueue(Array.from({ length: 14 }, () => 0.2)),
    });
    const predictionsService = createPredictionsService({ pool });
    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: () => checkDbHealth(pool),
      db: pool,
      jwtSecret,
      ballsService,
      predictionsService,
      chatService: createChatService({ db: pool, llmAdapter: offlineLlm }),
      aiService: createAiService({
        db: pool,
        llmAdapter: offlineLlm,
        broadcastCommentary: () => undefined,
      }),
    });

    for (let i = 0; i < 6; i++) {
      await ballsService.bowlNextBall(matchId);
    }

    // Over 1 just ended, so (1, 2) is currently open. Race prediction for (1, 2) vs /simulate (ball 2.1).
    const [predRes, simRes] = await Promise.all([
      request(app)
        .post(`/api/matches/${matchId}/predictions`)
        .set('Authorization', `Bearer ${fan.token}`)
        .send({ innings: 1, over: 2, bucket: '6-10' }),
      request(app)
        .post(`/api/matches/${matchId}/simulate`)
        .set('Authorization', `Bearer ${adminToken}`),
    ]);

    expect(simRes.status).toBe(201);
    expect([201, 409]).toContain(predRes.status);

    // After ball 2.1 is committed, another prediction for (1, 2) must always be 409.
    const fanAfter = await createTestUser('AfterFan');
    const lateRes = await request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set('Authorization', `Bearer ${fanAfter.token}`)
      .send({ innings: 1, over: 2, bucket: '6-10' });
    expect(lateRes.status).toBe(409);
  });

  it('scores predictions accurately once per over, strips email/password from leaderboard, and broadcasts leaderboard after ball without blocking', async () => {
    const matchId = await createTestMatch('m5-score');
    const fanExact = await createTestUser('ExactWinner');
    const fanNear = await createTestUser('NearRunner');
    const fanFar = await createTestUser('FarTail');

    // Six legal deliveries of 2 runs each => total 12 runs in over 1 ('11+').
    // generateDelivery: roll=0.5 (>=0.135) -> runRoll=0.75 (2 runs). Repeat 6 times.
    const ballsService = createBallsService({
      pool,
      rng: makeRngQueue([
        0.5, 0.75,
        0.5, 0.75,
        0.5, 0.75,
        0.5, 0.75,
        0.5, 0.75,
        0.5, 0.75,
      ]),
    });
    const basePredictionsService = createPredictionsService({ pool });
    // Artificially delay getLeaderboard to prove ball broadcast and bowlNextBall do not wait for it.
    const slowLeaderboardService = {
      ...basePredictionsService,
      async getLeaderboard(id: string) {
        await new Promise((r) => setTimeout(r, 80));
        return basePredictionsService.getLeaderboard(id);
      },
    };

    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: () => checkDbHealth(pool),
      db: pool,
      jwtSecret,
      ballsService,
      predictionsService: slowLeaderboardService,
      chatService: createChatService({ db: pool, llmAdapter: offlineLlm }),
      aiService: createAiService({
        db: pool,
        llmAdapter: offlineLlm,
        broadcastCommentary: () => undefined,
      }),
    });
    const server = http.createServer(app);
    const hub = createRealtimeHub({ server, db: pool });
    const publishLeaderboard = createLeaderboardPublisher({
      predictionsService: slowLeaderboardService,
      broadcast: (id, msg) => hub.broadcast(id, msg),
    });

    ballsService.onBallCommitted(({ matchId: id, ball, overScored }) => {
      hub.broadcast(id, ball);
      if (overScored) {
        publishLeaderboard(id);
      }
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    try {
      const addr = server.address();
      if (addr === null || typeof addr === 'string') {
        throw new Error('Expected numeric port');
      }

      for (const [fan, bucket] of [
        [fanExact, '11+'],
        [fanNear, '6-10'],
        [fanFar, '0-5'],
      ] as const) {
        const res = await request(app)
          .post(`/api/matches/${matchId}/predictions`)
          .set('Authorization', `Bearer ${fan.token}`)
          .send({ innings: 1, over: 1, bucket });
        expect(res.status).toBe(201);
      }

      const wsMessages: Array<Record<string, unknown>> = [];
      const ws = new WebSocket(`ws://127.0.0.1:${addr.port}/ws?matchId=${matchId}&since=0`);
      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve());
        ws.once('error', reject);
      });

      const waitLeaderboard = new Promise<void>((resolve) => {
        ws.on('message', (raw) => {
          const parsed = JSON.parse(raw.toString()) as Record<string, unknown>;
          wsMessages.push(parsed);
          if (parsed['type'] === 'leaderboard') {
            resolve();
          }
        });
      });

      await new Promise((r) => setTimeout(r, 40));

      for (let i = 0; i < 5; i++) {
        await ballsService.bowlNextBall(matchId);
      }

      const start6 = Date.now();
      await ballsService.bowlNextBall(matchId);
      const returnElapsed = Date.now() - start6;
      // bowlNextBall must return promptly without waiting for the 80ms leaderboard delay.
      expect(returnElapsed).toBeLessThan(65);

      await waitLeaderboard;
      ws.close();

      // Ball 6 must appear strictly before the leaderboard message.
      const ball6Idx = wsMessages.findIndex(
        (m) => m['type'] === 'ball' && m['seq'] === 6,
      );
      const lbIdx = wsMessages.findIndex((m) => m['type'] === 'leaderboard');
      expect(ball6Idx).toBeGreaterThanOrEqual(0);
      expect(lbIdx).toBeGreaterThan(ball6Idx);

      const overResult = await pool.query<{ runs: number }>(
        'SELECT runs FROM over_results WHERE match_id = $1 AND innings = 1 AND over_no = 1',
        [matchId],
      );
      expect(overResult.rows).toEqual([{ runs: 12 }]);

      const lbRes = await request(app).get(`/api/matches/${matchId}/leaderboard`);
      expect(lbRes.status).toBe(200);
      const entries = (lbRes.body as { entries: Array<Record<string, unknown>> }).entries;
      expect(entries).toEqual([
        { name: 'ExactWinner', points: 10 },
        { name: 'NearRunner', points: 3 },
        { name: 'FarTail', points: 0 },
      ]);
      for (const entry of entries) {
        expect(Object.keys(entry).sort()).toEqual(['name', 'points']);
      }
      expect(wsMessages[lbIdx]).toEqual({
        type: 'leaderboard',
        entries: [
          { name: 'ExactWinner', points: 10 },
          { name: 'NearRunner', points: 3 },
          { name: 'FarTail', points: 0 },
        ],
      });

      const missingLb = await request(app).get('/api/matches/missing-match/leaderboard');
      expect(missingLb.status).toBe(404);
    } finally {
      await hub.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });

  it('scores a partial final over on mid-over 10th wicket and leaves unbowled overs unscored', async () => {
    const matchId = await createTestMatch('m5-allout');
    const fanOver2 = await createTestUser('PartialOverFan');
    const fanOver3 = await createTestUser('UnbowledOverFan');

    // Over 1: 6 legal 1-run balls (0.5, 0.5 x 6).
    // Over 2: 9 wickets (0.10, 0.1 x 9 -> note 9 wickets takes 1 over + 3 balls! Wait: 6 wickets in over 2,
    // so let's instead take 6 wickets in over 1, and in over 2 take 3 wickets + 1 single + 10th wicket on 2.5!)
    // Better yet:
    // Over 1 (balls 1.1..1.6): 6 wickets (0.10, 0.1 repeated 6 times) => over 1 ends with 6 wickets.
    // Over 2 (balls 2.1..2.4): 1 four (0.5, 0.9 => 4 runs), then 3 wickets (0.10, 0.1 x3),
    // wait 6+3=9 wickets -> 2.5 is 10th wicket (0.10, 0.1) => innings ends mid-over at 2.5 with 4 runs in over 2!
    const rngRolls = [
      // Over 1: 6 wickets -> inningsWickets = 6, inningsLegalBalls = 6
      0.1, 0.1,
      0.1, 0.1,
      0.1, 0.1,
      0.1, 0.1,
      0.1, 0.1,
      0.1, 0.1,
      // Over 2 ball 1: 4 runs -> openOver is now (1, 3)
      0.5, 0.9,
      // Over 2 balls 2..4: 3 wickets -> total 9 wickets
      0.1, 0.1,
      0.1, 0.1,
      0.1, 0.1,
      // Over 2 ball 5: 10th wicket! Innings ends mid-over with 4 runs made in over 2.
      0.1, 0.1,
    ];
    const ballsService = createBallsService({
      pool,
      rng: makeRngQueue(rngRolls),
    });
    const predictionsService = createPredictionsService({ pool });
    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: () => checkDbHealth(pool),
      db: pool,
      jwtSecret,
      ballsService,
      predictionsService,
      chatService: createChatService({ db: pool, llmAdapter: offlineLlm }),
      aiService: createAiService({
        db: pool,
        llmAdapter: offlineLlm,
        broadcastCommentary: () => undefined,
      }),
    });

    // Bowl over 1 (6 balls)
    for (let i = 0; i < 6; i++) {
      await ballsService.bowlNextBall(matchId);
    }
    // Over 2 has not started yet, so fanOver2 predicts over 2 ('0-5').
    const p2 = await request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set('Authorization', `Bearer ${fanOver2.token}`)
      .send({ innings: 1, over: 2, bucket: '0-5' });
    expect(p2.status).toBe(201);

    // Bowl ball 2.1 (4 runs): over 2 started, so over 3 is now open; fanOver3 predicts over 3.
    await ballsService.bowlNextBall(matchId);
    const p3 = await request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set('Authorization', `Bearer ${fanOver3.token}`)
      .send({ innings: 1, over: 3, bucket: '0-5' });
    expect(p3.status).toBe(201);

    // Bowl balls 2.2..2.5 (4 more wickets -> 10th wicket mid-over!)
    for (let i = 0; i < 4; i++) {
      await ballsService.bowlNextBall(matchId);
    }

    const over2Res = await pool.query<{ runs: number }>(
      'SELECT runs FROM over_results WHERE match_id = $1 AND innings = 1 AND over_no = 2',
      [matchId],
    );
    expect(over2Res.rows).toEqual([{ runs: 4 }]);

    const over3Res = await pool.query<{ runs: number }>(
      'SELECT runs FROM over_results WHERE match_id = $1 AND innings = 1 AND over_no = 3',
      [matchId],
    );
    expect(over3Res.rows).toEqual([]);

    const predsRes = await pool.query<{ over_no: number; points: number | null }>(
      'SELECT over_no, points FROM predictions WHERE match_id = $1 ORDER BY over_no ASC',
      [matchId],
    );
    expect(predsRes.rows).toEqual([
      { over_no: 2, points: 10 },
      { over_no: 3, points: null },
    ]);

    const matchDetail = await request(app).get(`/api/matches/${matchId}`);
    expect(matchDetail.status).toBe(200);
    expect(matchDetail.body).toMatchObject({
      match: {
        openOver: { innings: 2, overNo: 1 },
      },
    });
  });

  it('rolls back the ball on scoring failure so next tick retries with no seq gap', async () => {
    const matchId = await createTestMatch('m5-rollback');
    const fan = await createTestUser('RollbackFan');
    const predictionsService = createPredictionsService({ pool });
    await predictionsService.placePrediction(fan.id, matchId, {
      innings: 1,
      over: 1,
      bucket: '6-10',
    });

    let failOnce = true;
    const ballsService = createBallsService({
      pool,
      // 1-run legal balls (0.5, 0.5 repeated) -> 6 balls = 6 runs in over 1.
      rng: makeRngQueue(Array.from({ length: 16 }, () => 0.5)),
      scoreOverInTx: async (client, params) => {
        if (failOnce) {
          failOnce = false;
          throw new Error('simulated scoring DB constraint failure');
        }
        await scoreCompletedOverInTx(client, params);
      },
    });

    const committedHooks = vi.fn();
    ballsService.onBallCommitted(committedHooks);

    for (let i = 0; i < 5; i++) {
      await ballsService.bowlNextBall(matchId);
    }
    expect(committedHooks).toHaveBeenCalledTimes(5);

    // 6th ball triggers over end + simulated scoring failure -> must roll back ball 6 too.
    await expect(ballsService.bowlNextBall(matchId)).rejects.toThrow(
      /simulated scoring DB constraint failure/,
    );
    expect(committedHooks).toHaveBeenCalledTimes(5);

    const afterFailMatch = await pool.query<{ last_seq: number }>(
      'SELECT last_seq FROM matches WHERE id = $1',
      [matchId],
    );
    expect(afterFailMatch.rows[0]?.last_seq).toBe(5);

    const afterFailBalls = await pool.query<{ seq: number }>(
      'SELECT seq FROM balls WHERE match_id = $1 ORDER BY seq ASC',
      [matchId],
    );
    expect(afterFailBalls.rows.map((r) => r.seq)).toEqual([1, 2, 3, 4, 5]);

    // Next tick retries cleanly and commits seq 6 with no gap + scores prediction.
    const retriedBall = await ballsService.bowlNextBall(matchId);
    expect(retriedBall.seq).toBe(6);
    expect(retriedBall.over).toBe(1);
    expect(retriedBall.ball).toBe(6);
    expect(committedHooks).toHaveBeenCalledTimes(6);

    const seqsAfterRetry = await pool.query<{ seq: number }>(
      'SELECT seq FROM balls WHERE match_id = $1 ORDER BY seq ASC',
      [matchId],
    );
    expect(seqsAfterRetry.rows.map((r) => r.seq)).toEqual([1, 2, 3, 4, 5, 6]);

    const lb = await predictionsService.getLeaderboard(matchId);
    expect(lb).toEqual([{ name: 'RollbackFan', points: 10 }]);
  });
});
