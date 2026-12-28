import 'dotenv/config';
import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runMigrations } from '../../src/db/migrate.js';
import { checkDbHealth, closePool, createPool, type DbPool } from '../../src/db/pool.js';
import { createApp } from '../../src/http/app.js';
import { seedAdmin, signup } from '../../src/modules/auth/auth.service.js';
import type { BallMessage } from '../../src/modules/balls/ball.serializer.js';
import { createLlmAdapter } from '../../src/llm/adapter.js';
import { createAiService } from '../../src/modules/ai/ai.service.js';
import { createBallsService, type BallCommittedEvent } from '../../src/modules/balls/balls.service.js';
import { createChatService } from '../../src/modules/chat/chat.service.js';
import { createPredictionsService } from '../../src/modules/predictions/predictions.service.js';
import { deriveNextBallContext } from '../../src/simulator/engine.js';
import { getLatestBallSnapshot } from '../../src/modules/balls/balls.repository.js';

describe('Module 3 contract: matches, /balls?since=, /simulate, restart resume, and after-commit hooks', () => {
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
  let fanToken: string;
  let adminToken: string;

  beforeAll(async () => {
    pool = createPool(databaseUrl);
    await runMigrations(pool);

    const fanRes = await signup(
      pool,
      {
        email: `m3-fan-${crypto.randomUUID()}@example.com`,
        password: 'fan-password-123',
        name: 'Match Fan',
      },
      jwtSecret,
    );
    createdUserIds.push(fanRes.user.id);
    fanToken = fanRes.token;

    const adminEmail = `m3-admin-${crypto.randomUUID()}@example.com`;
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

  async function createTestMatch(idPrefix: string): Promise<string> {
    const id = `${idPrefix}-${crypto.randomUUID()}`;
    await pool.query(
      'INSERT INTO matches (id, title, team_a, team_b, status, last_seq) VALUES ($1, $2, $3, $4, $5, 0)',
      [id, 'Test Match IND vs AUS', 'IND', 'AUS', 'live'],
    );
    createdMatchIds.push(id);
    return id;
  }

  it('keeps SIMULATOR_ENABLED=false in test configuration', () => {
    expect(process.env['SIMULATOR_ENABLED']).toBe('false');
  });

  it('lists matches including seeded "demo" and returns match detail with openOver', async () => {
    const matchId = await createTestMatch('m3-list');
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

    const listRes = await request(app).get('/api/matches');
    expect(listRes.status).toBe(200);
    const matches = (listRes.body as { matches: Array<{ id: string }> }).matches;
    expect(matches.some((m) => m.id === 'demo')).toBe(true);
    expect(matches.some((m) => m.id === matchId)).toBe(true);

    const detailRes = await request(app).get(`/api/matches/${matchId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body).toMatchObject({
      match: {
        id: matchId,
        teamA: 'IND',
        teamB: 'AUS',
        status: 'live',
        lastSeq: 0,
        currentInnings: 1,
        battingTeam: 'IND',
        bowlingTeam: 'AUS',
        score: { runs: 0, wickets: 0, overs: '0.0', runRate: 0 },
        openOver: { innings: 1, overNo: 1 },
        striker: 'R. Sharma',
        nonStriker: 'S. Gill',
        bowler: 'M. Starc',
        extras: 0,
        target: null,
      },
    });

    const missingRes = await request(app).get('/api/matches/does-not-exist-match');
    expect(missingRes.status).toBe(404);
    expect(missingRes.body).toEqual({
      error: { code: 'MATCH_NOT_FOUND', message: 'Match not found' },
    });
  });

  it('enforces auth & admin role on /simulate and ignores client payload fields', async () => {
    const matchId = await createTestMatch('m3-auth');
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

    const unauth = await request(app).post(`/api/matches/${matchId}/simulate`);
    expect(unauth.status).toBe(401);

    const fanRes = await request(app)
      .post(`/api/matches/${matchId}/simulate`)
      .set('Authorization', `Bearer ${fanToken}`);
    expect(fanRes.status).toBe(403);
    expect(fanRes.body).toEqual({
      error: { code: 'FORBIDDEN', message: 'Forbidden' },
    });

    const emptyBodyRes = await request(app)
      .post(`/api/matches/${matchId}/simulate`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(emptyBodyRes.status).toBe(201);
    expect(emptyBodyRes.body).toMatchObject({
      ball: { type: 'ball', seq: 1, innings: 1, over: 1, ball: 1 },
    });

    // Unknown fields / override attempts are ignored cleanly
    const overrideIgnoredRes = await request(app)
      .post(`/api/matches/${matchId}/simulate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runsBat: 999, extraType: 'wide', customField: 'ignored' });
    expect(overrideIgnoredRes.status).toBe(201);
    const ball2 = (overrideIgnoredRes.body as { ball: BallMessage }).ball;
    expect(ball2.seq).toBe(2);
    expect(ball2.runs).toBeLessThanOrEqual(7);
  });

  it('persists score per ball so mid-innings ?since= carries exact scores, and serializes /balls in WS shape', async () => {
    const matchId = await createTestMatch('m3-since');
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

    const simulated = await Promise.all([
      request(app)
        .post(`/api/matches/${matchId}/simulate`)
        .set('Authorization', `Bearer ${adminToken}`),
      request(app)
        .post(`/api/matches/${matchId}/simulate`)
        .set('Authorization', `Bearer ${adminToken}`),
      request(app)
        .post(`/api/matches/${matchId}/simulate`)
        .set('Authorization', `Bearer ${adminToken}`),
      request(app)
        .post(`/api/matches/${matchId}/simulate`)
        .set('Authorization', `Bearer ${adminToken}`),
      request(app)
        .post(`/api/matches/${matchId}/simulate`)
        .set('Authorization', `Bearer ${adminToken}`),
    ]);
    for (const r of simulated) {
      expect(r.status).toBe(201);
    }

    const allRes = await request(app).get(`/api/matches/${matchId}/balls?since=0`);
    expect(allRes.status).toBe(200);
    const allBalls = (allRes.body as { balls: BallMessage[] }).balls;
    expect(allBalls.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5]);
    for (const ball of allBalls) {
      expect(ball.type).toBe('ball');
    }

    // Mid-innings ?since=2 must return balls 3..5 with exact cumulative score at each ball
    const sinceRes = await request(app).get(`/api/matches/${matchId}/balls?since=2`);
    expect(sinceRes.status).toBe(200);
    const sinceBalls = (sinceRes.body as { balls: BallMessage[] }).balls;
    expect(sinceBalls).toEqual(allBalls.slice(2));

    const badSince = await request(app).get(`/api/matches/${matchId}/balls?since=-1`);
    expect(badSince.status).toBe(400);

    const missingMatchBalls = await request(app).get('/api/matches/missing-match/balls?since=0');
    expect(missingMatchBalls.status).toBe(404);
  });

  it('resumes strike/non_striker and bowler accurately across service restarts and fires after-commit hooks', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const matchId = await createTestMatch('m3-resume');
      const firstService = createBallsService({ pool });
      const hookEvents: BallCommittedEvent[] = [];

      firstService.onBallCommitted((event) => {
        hookEvents.push(event);
      });
      firstService.onBallCommitted(() => {
        throw new Error('hook error must not fail commit');
      });

      for (let i = 0; i < 4; i++) {
        await firstService.bowlNextBall(matchId);
      }
      expect(hookEvents.map((e) => e.ball.seq)).toEqual([1, 2, 3, 4]);
      expect(errorSpy).toHaveBeenCalledTimes(4);

      // Verify non_striker is persisted and matches next derived state after creating a brand-new service instance
      const lastSnapshot = await getLatestBallSnapshot(pool, matchId);
      expect(lastSnapshot).not.toBeNull();
      expect(lastSnapshot?.nonStriker).toBeTruthy();
      const expectedNext = deriveNextBallContext(lastSnapshot);

      const restartedService = createBallsService({ pool });
      const resumedBall = await restartedService.bowlNextBall(matchId);
      expect(resumedBall.seq).toBe(5);
      expect(resumedBall.innings).toBe(expectedNext.innings);
      expect(resumedBall.over).toBe(expectedNext.overNo);
      expect(resumedBall.ball).toBe(expectedNext.ballNo);
      expect(resumedBall.batter).toBe(expectedNext.batter);
      expect(resumedBall.bowler).toBe(expectedNext.bowler);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('returns live striker, nonStriker, bowler, current-innings extras, and chasing target on match detail', async () => {
    const matchId = await createTestMatch('m3-target');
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

    await pool.query(
      `INSERT INTO balls (
         match_id, seq, innings, over_no, ball_no, batter, non_striker, bowler,
         runs_bat, extras, extra_type, is_wicket, wicket_type,
         innings_runs, innings_wickets, innings_legal_balls
       ) VALUES (
         $1, 1, 1, 20, 6, 'R. Sharma', 'S. Gill', 'M. Starc',
         2, 1, 'noball', false, null,
         145, 8, 120
       )`,
      [matchId],
    );
    await pool.query(`UPDATE matches SET last_seq = 1 WHERE id = $1`, [matchId]);

    const inn1Res = await request(app).get(`/api/matches/${matchId}`);
    expect(inn1Res.status).toBe(200);
    expect(inn1Res.body).toMatchObject({
      match: {
        currentInnings: 1,
        battingTeam: 'IND',
        extras: 1,
        target: null,
        striker: 'R. Sharma',
        nonStriker: 'S. Gill',
        bowler: 'M. Starc',
      },
    });

    // Bowl innings 2 ball 1 (wide, 1 extra) and ball 2 (1 legal run -> strike rotates to D. Warner)
    await pool.query(
      `INSERT INTO balls (
         match_id, seq, innings, over_no, ball_no, batter, non_striker, bowler,
         runs_bat, extras, extra_type, is_wicket, wicket_type,
         innings_runs, innings_wickets, innings_legal_balls
       ) VALUES
       ($1, 2, 2, 1, 1, 'T. Head', 'D. Warner', 'J. Bumrah', 0, 2, 'wide', false, null, 2, 0, 0),
       ($1, 3, 2, 1, 1, 'D. Warner', 'T. Head', 'J. Bumrah', 1, 0, null, false, null, 3, 0, 1)`,
      [matchId],
    );
    await pool.query(`UPDATE matches SET last_seq = 3 WHERE id = $1`, [matchId]);

    const inn2Res = await request(app).get(`/api/matches/${matchId}`);
    expect(inn2Res.status).toBe(200);
    expect(inn2Res.body).toMatchObject({
      match: {
        currentInnings: 2,
        battingTeam: 'AUS',
        bowlingTeam: 'IND',
        extras: 2,
        target: 146,
        striker: 'T. Head',
        nonStriker: 'D. Warner',
        bowler: 'J. Bumrah',
      },
    });
  });
});
