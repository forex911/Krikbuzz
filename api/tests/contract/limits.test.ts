import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { runMigrations } from '../../src/db/migrate.js';
import {
  checkDbHealth,
  closePool,
  createPool,
  getPoolStats,
  type DbPool,
} from '../../src/db/pool.js';
import { createApp } from '../../src/http/app.js';
import { createLlmAdapter } from '../../src/llm/adapter.js';
import { createAiService } from '../../src/modules/ai/ai.service.js';
import { signup } from '../../src/modules/auth/auth.service.js';
import type { BallMessage } from '../../src/modules/balls/ball.serializer.js';
import { pruneOldBallsInBatches } from '../../src/modules/balls/balls.repository.js';
import { createBallsService } from '../../src/modules/balls/balls.service.js';
import { createChatService } from '../../src/modules/chat/chat.service.js';
import { createPredictionsService } from '../../src/modules/predictions/predictions.service.js';
import { createRealtimeHub } from '../../src/realtime/hub.js';
import { createSimulatorLoop } from '../../src/simulator/loop.js';

describe('Free-tier limits contract: /api/live, idle pause/resume/restart, pool idle close, and BALL_RETENTION pruning', () => {
  const databaseUrl =
    process.env['DATABASE_URL'] ?? 'postgres://krikbuzz:krikbuzz@localhost:5433/krikbuzz';
  const jwtSecret = 'limits-contract-test-jwt-secret-16chars';
  const createdMatchIds: string[] = [];
  const createdUserIds: number[] = [];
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
      [id, 'Limits Test Match', 'MUM', 'DEL', 'live'],
    );
    createdMatchIds.push(id);
    return id;
  }

  it('GET /api/live never touches DB and health checks do not count as simulator activity', async () => {
    const dbCheckSpy = vi.fn(async () => {
      throw new Error('DB should not be called by /api/live');
    });
    const activitySpy = vi.fn<(matchId?: string) => void>();

    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: dbCheckSpy,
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
      onMatchActivity: activitySpy,
    });

    const liveRes = await request(app).get('/api/live');
    expect(liveRes.status).toBe(200);
    expect(liveRes.body).toEqual({ status: 'ok' });
    expect(dbCheckSpy).not.toHaveBeenCalled();
    expect(activitySpy).not.toHaveBeenCalled();

    // /api/health keeps calling checkDbHealth and still does NOT trigger simulator activity.
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(503);
    expect(dbCheckSpy).toHaveBeenCalledTimes(1);
    expect(activitySpy).not.toHaveBeenCalled();

    // /api/matches/:id DOES record activity.
    const matchRes = await request(app).get('/api/matches/demo');
    expect(matchRes.status).toBe(200);
    expect(activitySpy).toHaveBeenCalledWith('demo');
  });

  it('closes idle pool connections after idleTimeoutMillis', async () => {
    const idlePool = createPool(databaseUrl, { idleTimeoutMillis: 80 });
    try {
      await checkDbHealth(idlePool);
      expect(getPoolStats(idlePool).totalCount).toBeGreaterThanOrEqual(1);

      await new Promise((r) => setTimeout(r, 200));
      expect(getPoolStats(idlePool).totalCount).toBe(0);
    } finally {
      await closePool(idlePool);
    }
  });

  it('pauses when idle, preserves seq across restart while paused, and resumes within 3s on WS/HTTP connect', async () => {
    const matchId = await createTestMatch('limits-pause-resume');
    let nowMs = 5_000_000;

    // Session 1: bowls startup window -> pauses -> no further DB writes
    const ballsService1 = createBallsService({ pool, rng: () => 0.5 });
    const server1 = http.createServer();
    const hub1 = createRealtimeHub({ server: server1, db: pool });
    let loop1Ref: ReturnType<typeof createSimulatorLoop> | null = null;
    const loop1 = createSimulatorLoop({
      matchId,
      intervalMs: 20,
      idleTimeoutMs: 60,
      now: () => nowMs,
      hasActiveClients: () => hub1.getClientCount(matchId) > 0,
      bowlNextBall: (id) => ballsService1.bowlNextBall(id),
    });
    loop1Ref = loop1;
    ballsService1.onBallCommitted((e) => hub1.broadcast(e.matchId, e.ball));

    loop1.start();
    await new Promise((r) => setTimeout(r, 55));
    nowMs += 80;
    await new Promise((r) => setTimeout(r, 50));
    expect(loop1.isPaused()).toBe(true);

    const pausedBalls = await ballsService1.listBallsSince(matchId, 0);
    const seqAtPause = pausedBalls[pausedBalls.length - 1]?.seq ?? 0;
    expect(seqAtPause).toBeGreaterThanOrEqual(1);

    await loop1Ref.stop();
    await hub1.close();

    // Session 2 (restart while paused): brand-new service & hub against persisted DB
    const ballsService2 = createBallsService({ pool, rng: () => 0.5 });
    const server2 = http.createServer();
    const wakeRef: { fn?: () => void } = {};
    const hub2 = createRealtimeHub({
      server: server2,
      db: pool,
      onMatchClientConnect: (id) => {
        if (id === matchId) {
          wakeRef.fn?.();
        }
      },
    });
    const loop2 = createSimulatorLoop({
      matchId,
      intervalMs: 25,
      idleTimeoutMs: 100,
      now: () => nowMs,
      hasActiveClients: () => hub2.getClientCount(matchId) > 0,
      bowlNextBall: (id) => ballsService2.bowlNextBall(id),
    });
    wakeRef.fn = () => loop2.notifyActivity();
    ballsService2.onBallCommitted((e) => hub2.broadcast(e.matchId, e.ball));

    await new Promise<void>((resolve) => {
      server2.listen(0, '127.0.0.1', () => resolve());
    });

    try {
      const addr = server2.address();
      if (addr === null || typeof addr === 'string') {
        throw new Error('Expected numeric port');
      }

      // Start Session 2 already past its idle window -> immediately enters paused without extra balls
      loop2.start();
      nowMs += 200;
      await new Promise((r) => setTimeout(r, 45));
      expect(loop2.isPaused()).toBe(true);
      expect((await ballsService2.listBallsSince(matchId, seqAtPause))).toEqual([]);

      // Connect WS client at seqAtPause -> wakes simulator and delivers next seq with zero gap < 3s
      const connectStartedAt = Date.now();
      const ws = new WebSocket(
        `ws://127.0.0.1:${addr.port}/ws?matchId=${matchId}&since=${seqAtPause}`,
      );
      const nextBall = await new Promise<BallMessage>((resolve, reject) => {
        ws.on('message', (raw) => {
          const msg = JSON.parse(raw.toString()) as BallMessage;
          if (msg.type === 'ball') {
            resolve(msg);
          }
        });
        ws.once('error', reject);
      });
      const resumeDelayMs = Date.now() - connectStartedAt;
      ws.close();

      expect(nextBall.seq).toBe(seqAtPause + 1);
      expect(resumeDelayMs).toBeLessThan(3_000);
    } finally {
      await loop2.stop();
      await hub2.close();
      await new Promise<void>((resolve) => {
        server2.close(() => resolve());
      });
    }
  });

  it('prunes old innings in batches keeping latest retention, current innings, last_seq, and leaderboard points; logs and never stalls on failure', async () => {
    const matchId = await createTestMatch('limits-prune');
    const fan = await signup(
      pool,
      {
        email: `prune-fan-${crypto.randomUUID()}@example.com`,
        password: 'prune-password-123',
        name: 'PrunePredictor',
      },
      jwtSecret,
    );
    createdUserIds.push(fan.user.id);

    const predictionsService = createPredictionsService({ pool });
    const ballsService = createBallsService({
      pool,
      // Always bowl legal 1-run deliveries -> exact 6 runs per over ('6-10')
      rng: () => 0.5,
    });

    // Place a winning prediction in innings 1 over 1 (6-10 runs => 10 pts)
    await predictionsService.placePrediction(fan.user.id, matchId, {
      innings: 1,
      over: 1,
      bucket: '6-10',
    });

    // Seed 120 balls for innings 1 + 6 balls for innings 2 (or insert 18 rows cleanly:
    // 12 in innings 1 scored over 1, plus 6 in innings 2 as current innings via 10 wickets / fast insert).
    for (let i = 0; i < 6; i++) {
      await ballsService.bowlNextBall(matchId);
    }
    // Simulate quick innings 1 completion at seq 6 -> seq 7..12 belong to innings 1 over 20 completed -> innings 2 starts.
    // Instead, insert innings 1 remaining balls up to 120 legal balls cleanly, then bowl into innings 2!
    await pool.query(
      `
      INSERT INTO balls (
        match_id, seq, innings, over_no, ball_no, batter, non_striker, bowler,
        runs_bat, extras, extra_type, is_wicket, wicket_type,
        innings_runs, innings_wickets, innings_legal_balls
      )
      SELECT
        $1, gs, 1, 20, ((gs - 7) % 6) + 1, 'R. Sharma', 'S. Gill', 'M. Starc',
        1, 0, NULL, false, NULL, gs, 0, CASE WHEN gs = 12 THEN 120 ELSE 114 + (gs - 6) END
      FROM generate_series(7, 12) AS gs
      `,
      [matchId],
    );
    await pool.query('UPDATE matches SET last_seq = 12 WHERE id = $1', [matchId]);

    // Bowl 6 balls into innings 2 (`seq 13..18`)
    for (let i = 0; i < 6; i++) {
      const b = await ballsService.bowlNextBall(matchId);
      expect(b.innings).toBe(2);
    }

    // 1. Prune to retention = 10 in batches of 3 (deletes 8 oldest balls from innings 1 -> keeps 9..18)
    const deleted = await pruneOldBallsInBatches(pool, {
      matchId,
      retention: 10,
      batchSize: 3,
    });
    expect(deleted).toBe(8);

    const afterPrune = await ballsService.listBallsSince(matchId, 0);
    expect(afterPrune.map((b) => b.seq)).toEqual([
      9, 10, 11, 12, 13, 14, 15, 16, 17, 18,
    ]);

    // 2. Even if retention = 4 (< 6 balls of current innings 2), NEVER prune current innings!
    const deletedWithSmallRetention = await pruneOldBallsInBatches(pool, {
      matchId,
      retention: 4,
      batchSize: 2,
    });
    expect(deletedWithSmallRetention).toBe(4);
    const currentInningsOnly = await ballsService.listBallsSince(matchId, 0);
    expect(currentInningsOnly.map((b) => b.seq)).toEqual([13, 14, 15, 16, 17, 18]);

    // 3. last_seq never resets, next ball gets seq 19, and predictions/leaderboard points remain intact!
    const nextBall = await ballsService.bowlNextBall(matchId);
    expect(nextBall.seq).toBe(19);
    expect(nextBall.innings).toBe(2);
    expect(await predictionsService.getLeaderboard(matchId)).toEqual([
      { name: 'PrunePredictor', points: 10 },
    ]);

    // 4. Pruning failure inside BallsService is logged and never delays or rejects bowling.
    const pruneErrors: unknown[] = [];
    const resilientService = createBallsService({
      pool,
      rng: () => 0.5,
      retentionConfig: {
        matchId,
        retention: 5,
        checkEveryBalls: 1,
        onPruneError: (err) => pruneErrors.push(err),
      },
      pruneMatchBalls: async () => {
        throw new Error('simulated prune lock timeout');
      },
    });
    const ball20 = await resilientService.bowlNextBall(matchId);
    expect(ball20.seq).toBe(20);
    await resilientService.drainPrune?.();
    expect(pruneErrors).toHaveLength(1);
    const ball21 = await resilientService.bowlNextBall(matchId);
    expect(ball21.seq).toBe(21);
  });

  it('uses templates and makes zero LLM commentary calls with 0 WS clients even when SIMULATOR_IDLE_MINUTES=0, then resumes LLM when a viewer connects', async () => {
    const matchId = await createTestMatch('limits-ws-llm-gate');
    let llmBatchCalls = 0;

    const trackedLlm = createLlmAdapter({
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      apiKey: 'fake-key',
      fetchFn: async (_url, init) => {
        llmBatchCalls++;
        const body = JSON.parse(String(init?.body)) as {
          contents: Array<{ parts: Array<{ text: string }> }>;
        };
        const payload = JSON.parse(body.contents[0]?.parts[0]?.text ?? '{}') as {
          balls: Array<{ seq: number; ballNotation: string; bowler: string; batter: string }>;
        };
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        lines: payload.balls.map((b) => ({
                          seq: b.seq,
                          text: `${b.ballNotation} ${b.bowler} to ${b.batter}, pushed cleanly for 1.`,
                        })),
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      },
    });

    const ballsService = createBallsService({ pool, rng: () => 0.5 });
    const server = http.createServer();
    const hub = createRealtimeHub({ server, db: pool });
    const aiService = createAiService({
      db: pool,
      llmAdapter: trackedLlm,
      broadcastCommentary: (id, msg) => hub.broadcast(id, msg),
      hasActiveWsClients: (id) => hub.getClientCount(id) > 0,
      batchSize: 2,
      batchWindowMs: 25,
    });

    ballsService.onBallCommitted((event) => {
      hub.broadcast(event.matchId, event.ball);
      aiService.enqueueCommentary(event);
    });

    // SIMULATOR_IDLE_MINUTES=0 (idleTimeoutMs=0): simulator keeps bowling even with 0 viewers.
    const loop = createSimulatorLoop({
      matchId,
      intervalMs: 20,
      idleTimeoutMs: 0,
      hasActiveClients: () => hub.getClientCount(matchId) > 0,
      bowlNextBall: (id) => ballsService.bowlNextBall(id),
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    try {
      const addr = server.address();
      if (addr === null || typeof addr === 'string') {
        throw new Error('Expected numeric port');
      }

      // 1. 0 WS clients + idleTimeoutMs=0 -> keeps bowling, uses templates, 0 LLM calls
      loop.start();
      await new Promise((r) => setTimeout(r, 75));
      await loop.stop();
      await aiService.drain();

      expect(llmBatchCalls).toBe(0);
      const offlineRows = await pool.query<{ seq: number; commentary_source: string | null }>(
        'SELECT seq, commentary_source FROM balls WHERE match_id = $1 ORDER BY seq ASC',
        [matchId],
      );
      expect(offlineRows.rows.length).toBeGreaterThanOrEqual(2);
      expect(offlineRows.rows.every((r) => r.commentary_source === 'template')).toBe(true);
      const seqAfterOffline = offlineRows.rows[offlineRows.rows.length - 1]?.seq ?? 0;

      // 2. Connect WS viewer -> simulator bowls 2 more balls -> LLM batch commentary runs!
      const ws = new WebSocket(
        `ws://127.0.0.1:${addr.port}/ws?matchId=${matchId}&since=${seqAfterOffline}`,
      );
      await new Promise<void>((resolve, reject) => {
        ws.once('open', () => resolve());
        ws.once('error', reject);
      });
      await new Promise((r) => setTimeout(r, 25));

      await ballsService.bowlNextBall(matchId);
      await ballsService.bowlNextBall(matchId);
      await aiService.drain();
      expect(llmBatchCalls).toBe(1);

      // 3. Disconnect viewer -> subsequent balls go back to templates with zero extra LLM calls
      ws.close();
      await new Promise((r) => setTimeout(r, 30));
      expect(hub.getClientCount(matchId)).toBe(0);

      await ballsService.bowlNextBall(matchId);
      await ballsService.bowlNextBall(matchId);
      await aiService.drain();
      expect(llmBatchCalls).toBe(1);

      const finalRows = await pool.query<{ seq: number; commentary_source: string | null }>(
        'SELECT seq, commentary_source FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC',
        [matchId, seqAfterOffline],
      );
      expect(finalRows.rows.map((r) => r.commentary_source)).toEqual([
        'llm',
        'llm',
        'template',
        'template',
      ]);
    } finally {
      await loop.stop();
      await aiService.drain();
      await hub.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  });

  it('counts GET /api/matches/:id/balls?since= as match activity and resumes a paused simulator', async () => {
    const matchId = await createTestMatch('limits-balls-resume');
    let nowMs = 8_000_000;
    const seenActivityIds: Array<string | undefined> = [];

    const ballsService = createBallsService({ pool, rng: () => 0.5 });
    const loop = createSimulatorLoop({
      matchId,
      intervalMs: 25,
      idleTimeoutMs: 60,
      now: () => nowMs,
      hasActiveClients: () => false,
      bowlNextBall: (id) => ballsService.bowlNextBall(id),
    });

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
      onMatchActivity: (id) => {
        seenActivityIds.push(id);
        if (id === undefined || id === matchId) {
          loop.notifyActivity();
        }
      },
    });

    try {
      // Confirm exact 'demo' balls URL triggers activity tracking without altering dev demo data
      const demoBallsRes = await request(app).get('/api/matches/demo/balls?since=999999999');
      expect(demoBallsRes.status).toBe(200);
      expect(seenActivityIds).toContain('demo');

      // Let isolated match simulator bowl startup window, then pause
      loop.start();
      await new Promise((r) => setTimeout(r, 45));
      nowMs += 80;
      await new Promise((r) => setTimeout(r, 45));
      expect(loop.isPaused()).toBe(true);

      const pausedBalls = await ballsService.listBallsSince(matchId, 0);
      const seqAtPause = pausedBalls[pausedBalls.length - 1]?.seq ?? 0;
      expect(seqAtPause).toBeGreaterThanOrEqual(1);

      // GET /balls?since= on the paused match resumes the simulator immediately
      const resumeRes = await request(app).get(`/api/matches/${matchId}/balls?since=${seqAtPause}`);
      expect(resumeRes.status).toBe(200);
      expect(seenActivityIds).toContain(matchId);
      expect(loop.isPaused()).toBe(false);

      await new Promise((r) => setTimeout(r, 50));
      const resumedBalls = await ballsService.listBallsSince(matchId, seqAtPause);
      expect(resumedBalls.length).toBeGreaterThanOrEqual(1);
      expect(resumedBalls[0]?.seq).toBe(seqAtPause + 1);
    } finally {
      await loop.stop();
    }
  });
});
