import { describe, expect, it } from 'vitest';
import {
  buildScore,
  calculateRunRate,
  formatOvers,
  serializeBall,
} from '../../src/modules/balls/ball.serializer.js';
import { ballsSinceQuerySchema } from '../../src/modules/balls/balls.schema.js';
import {
  applyDelivery,
  assertValidDelivery,
  deriveMatchStateSummary,
  deriveNextBallContext,
  generateDelivery,
  type BallSnapshot,
} from '../../src/simulator/engine.js';
import { createSimulatorLoop } from '../../src/simulator/loop.js';

describe('cricket engine, serializer, ?since= schema, and simulator loop', () => {
  it('calculates overs, wickets, and run rate accurately including 6th legal ball rollover', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(calculateRunRate(0, 0)).toBe(0);

    expect(buildScore(61, 2, 39)).toEqual({
      runs: 61,
      wickets: 2,
      overs: '6.3',
      runRate: 9.38,
    });
    expect(formatOvers(42)).toBe('7.0');
  });

  it('keeps ball_no unchanged on wides/no-balls and preserves bowler on wide at start of new over', () => {
    // 6th legal ball of over 1 just bowled: next ball is over 2, ball 1
    const afterOver1: BallSnapshot = {
      innings: 1,
      overNo: 1,
      ballNo: 6,
      batter: 'R. Sharma',
      nonStriker: 'S. Gill',
      bowler: 'M. Starc',
      runsBat: 2,
      extras: 0,
      extraType: null,
      isWicket: false,
      wicketType: null,
      inningsRuns: 10,
      inningsWickets: 0,
      inningsLegalBalls: 6,
    };

    const over2Ball1Ctx = deriveNextBallContext(afterOver1);
    expect(over2Ball1Ctx.overNo).toBe(2);
    expect(over2Ball1Ctx.ballNo).toBe(1);
    // Even runs on 6th legal ball -> end-of-over swap puts S. Gill on strike and rotates bowler
    expect(over2Ball1Ctx.batter).toBe('S. Gill');
    expect(over2Ball1Ctx.nonStriker).toBe('R. Sharma');
    expect(over2Ball1Ctx.bowler).toBe('P. Cummins');

    const wideOnOver2Ball1 = applyDelivery(over2Ball1Ctx, {
      runsBat: 0,
      extras: 1,
      extraType: 'wide',
      isWicket: false,
      wicketType: null,
    });
    expect(wideOnOver2Ball1.overNo).toBe(2);
    expect(wideOnOver2Ball1.ballNo).toBe(1);
    expect(wideOnOver2Ball1.inningsLegalBalls).toBe(6);
    expect(wideOnOver2Ball1.inningsRuns).toBe(11);
    expect(wideOnOver2Ball1.overEnded).toBe(false);

    // Next delivery after that wide must still be over 2, ball 1 with the same bowler and striker
    const rebowledCtx = deriveNextBallContext(wideOnOver2Ball1);
    expect(rebowledCtx.overNo).toBe(2);
    expect(rebowledCtx.ballNo).toBe(1);
    expect(rebowledCtx.batter).toBe('S. Gill');
    expect(rebowledCtx.nonStriker).toBe('R. Sharma');
    expect(rebowledCtx.bowler).toBe('P. Cummins');
  });

  it('tracks non_striker across odd runs, over ends, and wickets for exact restart resume', () => {
    const ball1Ctx = deriveNextBallContext(null);
    expect(ball1Ctx.batter).toBe('R. Sharma');
    expect(ball1Ctx.nonStriker).toBe('S. Gill');

    const ball1 = applyDelivery(ball1Ctx, {
      runsBat: 1,
      extras: 0,
      extraType: null,
      isWicket: false,
      wicketType: null,
    });
    // Odd run swaps strike -> S. Gill now on strike, R. Sharma is non_striker
    const ball2Ctx = deriveNextBallContext(ball1);
    expect(ball2Ctx.batter).toBe('S. Gill');
    expect(ball2Ctx.nonStriker).toBe('R. Sharma');

    const ball2Wicket = applyDelivery(ball2Ctx, {
      runsBat: 0,
      extras: 0,
      extraType: null,
      isWicket: true,
      wicketType: 'bowled',
    });
    // Dismissed S. Gill is replaced by V. Kohli; R. Sharma stays non_striker
    const ball3Ctx = deriveNextBallContext(ball2Wicket);
    expect(ball3Ctx.batter).toBe('V. Kohli');
    expect(ball3Ctx.nonStriker).toBe('R. Sharma');
    expect(ball3Ctx.inningsWickets).toBe(1);
  });

  it('ends innings at 20 overs or 10 wickets and alternates teams across continuous loops', () => {
    const twentyOversDone: BallSnapshot = {
      innings: 1,
      overNo: 20,
      ballNo: 6,
      batter: 'A. Patel',
      nonStriker: 'J. Bumrah',
      bowler: 'M. Starc',
      runsBat: 4,
      extras: 0,
      extraType: null,
      isWicket: false,
      wicketType: null,
      inningsRuns: 175,
      inningsWickets: 6,
      inningsLegalBalls: 120,
    };

    const innings2Ctx = deriveNextBallContext(twentyOversDone);
    expect(innings2Ctx.innings).toBe(2);
    expect(innings2Ctx.overNo).toBe(1);
    expect(innings2Ctx.ballNo).toBe(1);
    expect(innings2Ctx.inningsRuns).toBe(0);
    expect(innings2Ctx.batter).toBe('T. Head');
    expect(innings2Ctx.nonStriker).toBe('M. Marsh');
    expect(innings2Ctx.bowler).toBe('J. Bumrah');

    const tenWicketsDone: BallSnapshot = {
      ...twentyOversDone,
      innings: 2,
      overNo: 14,
      ballNo: 3,
      inningsWickets: 10,
      inningsLegalBalls: 81,
    };
    const innings3Ctx = deriveNextBallContext(tenWicketsDone);
    expect(innings3Ctx.innings).toBe(3);
    expect(innings3Ctx.overNo).toBe(1);
    expect(innings3Ctx.batter).toBe('R. Sharma');

    const summary = deriveMatchStateSummary(
      { teamA: 'MUM', teamB: 'DEL' },
      tenWicketsDone,
    );
    expect(summary.battingTeam).toBe('DEL');
    expect(summary.openOver).toEqual({ innings: 3, overNo: 1 });
  });

  it('enforces wicket rules on wides (runout/stumped only) and no-balls (runout only)', () => {
    expect(() =>
      assertValidDelivery({
        runsBat: 0,
        extras: 1,
        extraType: 'wide',
        isWicket: true,
        wicketType: 'bowled',
      }),
    ).toThrow(/wide/i);

    expect(() =>
      assertValidDelivery({
        runsBat: 0,
        extras: 1,
        extraType: 'wide',
        isWicket: true,
        wicketType: 'stumped',
      }),
    ).not.toThrow();

    expect(() =>
      assertValidDelivery({
        runsBat: 0,
        extras: 1,
        extraType: 'noball',
        isWicket: true,
        wicketType: 'caught',
      }),
    ).toThrow(/no-ball/i);

    expect(() =>
      assertValidDelivery({
        runsBat: 0,
        extras: 1,
        extraType: 'noball',
        isWicket: true,
        wicketType: 'runout',
      }),
    ).not.toThrow();

    for (let i = 0; i < 2000; i++) {
      const generated = generateDelivery();
      expect(() => assertValidDelivery(generated)).not.toThrow();
    }
  });

  it('serializes balls in the exact WebSocket "type":"ball" shape', () => {
    const serialized = serializeBall({
      matchId: 'demo',
      seq: 42,
      innings: 1,
      overNo: 7,
      ballNo: 3,
      batter: 'V. Kohli',
      nonStriker: 'S. Yadav',
      bowler: 'M. Starc',
      runsBat: 4,
      extras: 1,
      extraType: 'noball',
      isWicket: false,
      wicketType: null,
      inningsRuns: 61,
      inningsWickets: 2,
      inningsLegalBalls: 39,
      commentary: null,
      createdAt: new Date('2026-12-25T00:00:00.000Z'),
    });

    expect(serialized).toEqual({
      type: 'ball',
      seq: 42,
      innings: 1,
      over: 7,
      ball: 3,
      batter: 'V. Kohli',
      bowler: 'M. Starc',
      runs: 5,
      extras: 1,
      extraType: 'noball',
      wicket: false,
      commentary: null,
      createdAt: '2026-12-25T00:00:00.000Z',
      score: {
        runs: 61,
        wickets: 2,
        overs: '6.3',
        runRate: 9.38,
      },
    });
  });

  it('validates ?since= query parameter strictly', () => {
    expect(ballsSinceQuerySchema.parse({})).toEqual({ since: 0 });
    expect(ballsSinceQuerySchema.parse({ since: '' })).toEqual({ since: 0 });
    expect(ballsSinceQuerySchema.parse({ since: '15' })).toEqual({ since: 15 });
    expect(ballsSinceQuerySchema.safeParse({ since: '-1' }).success).toBe(false);
    expect(ballsSinceQuerySchema.safeParse({ since: '1.5' }).success).toBe(false);
    expect(ballsSinceQuerySchema.safeParse({ since: 'abc' }).success).toBe(false);
  });

  it('simulator loop does not overlap ticks and retries after DB failures', async () => {
    let activeCount = 0;
    let maxActive = 0;
    let calls = 0;
    const errors: unknown[] = [];

    const loop = createSimulatorLoop({
      intervalMs: 15,
      onError: (err) => errors.push(err),
      bowlNextBall: async () => {
        calls++;
        activeCount++;
        maxActive = Math.max(maxActive, activeCount);
        try {
          await new Promise((r) => setTimeout(r, 35));
          if (calls === 1) {
            throw new Error('simulated DB outage');
          }
        } finally {
          activeCount--;
        }
      },
    });

    loop.start();
    await new Promise((r) => setTimeout(r, 150));
    await loop.stop();

    expect(maxActive).toBe(1);
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(errors).toHaveLength(1);
  });

  it('pauses simulator when idle, stops timers, supports idleTimeoutMs=0, and resumes promptly on activity', async () => {
    let nowMs = 1_000_000;
    let clientsConnected = false;
    let bowlCalls = 0;
    let pausedEvents = 0;
    let resumedEvents = 0;

    const loop = createSimulatorLoop({
      intervalMs: 25,
      idleTimeoutMs: 60,
      now: () => nowMs,
      hasActiveClients: () => clientsConnected,
      onPause: () => {
        pausedEvents++;
      },
      onResume: () => {
        resumedEvents++;
      },
      bowlNextBall: async () => {
        bowlCalls++;
      },
    });

    // Startup bowls during the first idleTimeoutMs window
    loop.start();
    await new Promise((r) => setTimeout(r, 40));
    expect(bowlCalls).toBeGreaterThanOrEqual(1);
    expect(loop.isPaused()).toBe(false);

    // Advance past idleTimeoutMs with no WS clients or match requests -> pauses and stops bowling
    nowMs += 70;
    await new Promise((r) => setTimeout(r, 50));
    expect(loop.isPaused()).toBe(true);
    expect(pausedEvents).toBe(1);
    const pausedCount = bowlCalls;

    await new Promise((r) => setTimeout(r, 80));
    expect(bowlCalls).toBe(pausedCount);

    // Activity resumes immediately with a new ball arriving well under 3 s
    const resumeStartedAt = Date.now();
    clientsConnected = true;
    loop.notifyActivity();
    expect(loop.isPaused()).toBe(false);
    expect(resumedEvents).toBe(1);

    await new Promise((r) => setTimeout(r, 40));
    const elapsedMs = Date.now() - resumeStartedAt;
    expect(bowlCalls).toBeGreaterThan(pausedCount);
    expect(elapsedMs).toBeLessThan(3_000);

    // While WS client stays connected past idle window, simulator keeps bowling
    nowMs += 120;
    const midSessionCount = bowlCalls;
    await new Promise((r) => setTimeout(r, 50));
    expect(bowlCalls).toBeGreaterThan(midSessionCount);
    expect(loop.isPaused()).toBe(false);

    // When WS disconnects and idle window expired, pauses again
    clientsConnected = false;
    await new Promise((r) => setTimeout(r, 50));
    expect(loop.isPaused()).toBe(true);
    await loop.stop();

    // idleTimeoutMs = 0 never pauses even with zero clients
    let neverPauseCalls = 0;
    let fakeTime = 1_000;
    const neverPauseLoop = createSimulatorLoop({
      intervalMs: 15,
      idleTimeoutMs: 0,
      now: () => fakeTime,
      hasActiveClients: () => false,
      bowlNextBall: async () => {
        neverPauseCalls++;
        fakeTime += 10_000;
      },
    });
    neverPauseLoop.start();
    await new Promise((r) => setTimeout(r, 60));
    expect(neverPauseCalls).toBeGreaterThanOrEqual(2);
    expect(neverPauseLoop.isPaused()).toBe(false);
    await neverPauseLoop.stop();
  });
});
