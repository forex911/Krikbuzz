import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PredictPanel } from '@/components/PredictPanel';
import {
  advanceOpenOverFromBall,
  advanceOpenOverFromMatch,
  computeScoredPredictionOutcome,
  deriveOpenOverFromBall,
  findHighlightableLeaderboardName,
  getPredictionLifecycleStatus,
  type OpenOverState,
} from '@/lib/ballStore';
import {
  clearAuthSession,
  loadAuthSession,
  loadUserPredictions,
  saveAuthSession,
  saveUserPrediction,
} from '@/lib/storage';
import type { BallMessage, LeaderboardEntry, PublicUser } from '@/lib/types';

function makeBall(seq: number, overrides?: Partial<BallMessage>): BallMessage {
  return {
    type: 'ball',
    seq,
    innings: 1,
    over: 1,
    ball: 1,
    batter: 'R. Sharma',
    bowler: 'M. Starc',
    runs: 1,
    extras: 0,
    extraType: null,
    wicket: false,
    commentary: null,
    createdAt: '2026-12-25T12:30:00.000Z',
    score: { runs: seq, wickets: 0, overs: '0.1', runRate: 6 },
    ...overrides,
  };
}

function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(data.keys())[index] ?? null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

describe('openOver monotonicity and derivation', () => {
  it('derives openOver from live balls including wides, no-balls, 6th balls, and innings end', () => {
    expect(
      deriveOpenOverFromBall(
        makeBall(15, {
          over: 3,
          ball: 3,
          score: { runs: 22, wickets: 1, overs: '2.3', runRate: 8.8 },
        }),
      ),
    ).toEqual({ innings: 1, overNo: 4 });

    // Wide on the 1st ball of over 3 keeps legal overs at 2.0, yet over 3 is started -> openOver is 4.
    expect(
      deriveOpenOverFromBall(
        makeBall(13, {
          over: 3,
          ball: 1,
          runs: 0,
          extras: 1,
          extraType: 'wide',
          score: { runs: 19, wickets: 0, overs: '2.0', runRate: 9.5 },
        }),
      ),
    ).toEqual({ innings: 1, overNo: 4 });

    // 6th legal ball of over 3 completes 3.0 -> openOver is 4.
    expect(
      deriveOpenOverFromBall(
        makeBall(18, {
          over: 3,
          ball: 6,
          score: { runs: 28, wickets: 1, overs: '3.0', runRate: 9.33 },
        }),
      ),
    ).toEqual({ innings: 1, overNo: 4 });

    // 10th wicket mid-over ends innings 1 -> opens innings 2 over 1.
    expect(
      deriveOpenOverFromBall(
        makeBall(70, {
          over: 12,
          ball: 2,
          wicket: true,
          score: { runs: 96, wickets: 10, overs: '11.2', runRate: 8.47 },
        }),
      ),
    ).toEqual({ innings: 2, overNo: 1 });

    // Over 20 ball 1 locks over 20 and opens innings 2 over 1.
    expect(
      deriveOpenOverFromBall(
        makeBall(115, {
          over: 20,
          ball: 1,
          score: { runs: 180, wickets: 4, overs: '19.1', runRate: 9.39 },
        }),
      ),
    ).toEqual({ innings: 2, overNo: 1 });
  });

  it('never moves openOver backwards on replayed WS balls', () => {
    const current: OpenOverState = {
      openOver: { innings: 1, overNo: 6 },
      seq: 35,
    };

    const replayedOldBall = makeBall(12, {
      innings: 1,
      over: 2,
      ball: 6,
      score: { runs: 15, wickets: 0, overs: '2.0', runRate: 7.5 },
    });

    expect(advanceOpenOverFromBall(current, replayedOldBall)).toEqual(current);

    // Even if seq matches/exceeds due to out-of-order edge, openOver must not decrease.
    const backwardsCandidateBall = makeBall(35, {
      innings: 1,
      over: 4,
      ball: 3,
      score: { runs: 30, wickets: 1, overs: '3.3', runRate: 8.57 },
    });
    expect(advanceOpenOverFromBall(current, backwardsCandidateBall)).toEqual(
      current,
    );

    // Ball 6.1 arriving live (seq 36) immediately locks Over 6 and opens Over 7.
    const over6FirstBall = makeBall(36, {
      innings: 1,
      over: 6,
      ball: 1,
      score: { runs: 50, wickets: 1, overs: '5.1', runRate: 9.67 },
    });
    expect(advanceOpenOverFromBall(current, over6FirstBall)).toEqual({
      openOver: { innings: 1, overNo: 7 },
      seq: 36,
    });
  });

  it('never moves openOver backwards on stale GET /api/matches/demo responses', () => {
    const current: OpenOverState = {
      openOver: { innings: 1, overNo: 9 },
      seq: 52,
    };

    // Stale GET response behind highest WS seq must be ignored.
    expect(
      advanceOpenOverFromMatch(current, 48, { innings: 1, overNo: 8 }),
    ).toEqual(current);

    // Even if lastSeq is equal or higher, a backwards openOver is ignored.
    expect(
      advanceOpenOverFromMatch(current, 53, { innings: 1, overNo: 8 }),
    ).toEqual(current);

    // Forward GET response updates openOver cleanly.
    expect(
      advanceOpenOverFromMatch(current, 56, { innings: 1, overNo: 10 }),
    ).toEqual({
      openOver: { innings: 1, overNo: 10 },
      seq: 56,
    });
  });
});

describe('prediction lifecycle and leaderboard helpers', () => {
  it('marks predictions open, locked in play, scored, or not_played when an innings ends early', () => {
    const baseTime = '2026-12-25T12:30:00.000Z';

    expect(
      getPredictionLifecycleStatus(
        { innings: 1, over: 13, bucket: '6-10', submittedAt: baseTime },
        { innings: 1, overNo: 13 },
        [],
      ),
    ).toBe('open');

    // Over 12 in play (11.2 ov -> openOver is 13).
    const over12Ball2 = makeBall(70, {
      innings: 1,
      over: 12,
      ball: 2,
      score: { runs: 96, wickets: 9, overs: '11.2', runRate: 8.47 },
    });
    expect(
      getPredictionLifecycleStatus(
        { innings: 1, over: 12, bucket: '6-10', submittedAt: baseTime },
        { innings: 1, overNo: 13 },
        [over12Ball2],
      ),
    ).toBe('locked');

    // Over 12 ends early on 10th wicket (11.3 ov -> openOver jumps to innings 2 over 1).
    const over12Wicket10 = makeBall(71, {
      innings: 1,
      over: 12,
      ball: 3,
      wicket: true,
      score: { runs: 96, wickets: 10, overs: '11.3', runRate: 8.35 },
    });

    // Over 12 was bowled and scored when innings ended.
    expect(
      getPredictionLifecycleStatus(
        { innings: 1, over: 12, bucket: '0-5', submittedAt: baseTime },
        { innings: 2, overNo: 1 },
        [over12Wicket10, over12Ball2],
      ),
    ).toBe('scored');

    // Over 13 in innings 1 was predicted earlier, never bowled -> Not played.
    expect(
      getPredictionLifecycleStatus(
        { innings: 1, over: 13, bucket: '11+', submittedAt: baseTime },
        { innings: 2, overNo: 1 },
        [over12Wicket10, over12Ball2],
      ),
    ).toBe('not_played');
  });

  it('highlights the user row on leaderboard only when the name is unique', () => {
    const entries: LeaderboardEntry[] = [
      { name: 'Riya', points: 23 },
      { name: 'Sam', points: 13 },
      { name: 'Riya', points: 10 },
    ];

    expect(findHighlightableLeaderboardName(entries, 'Sam')).toBe('Sam');
    expect(findHighlightableLeaderboardName(entries, 'Riya')).toBeNull();
    expect(findHighlightableLeaderboardName(entries, 'Other')).toBeNull();
    expect(findHighlightableLeaderboardName(entries, null)).toBeNull();
  });
});

describe('localStorage auth and per-user prediction persistence', () => {
  it('saves, reloads, clears auth session and isolates predictions per userId', () => {
    const store = createMemoryStorage();
    const user1: PublicUser = {
      id: 11,
      email: 'fan1@example.com',
      name: 'FanOne',
      role: 'fan',
      createdAt: '2026-12-25T12:00:00.000Z',
    };

    expect(loadAuthSession(store)).toBeNull();
    saveAuthSession({ token: 'tok-1', user: user1 }, store);
    expect(loadAuthSession(store)).toEqual({ token: 'tok-1', user: user1 });

    saveUserPrediction(
      11,
      'demo',
      {
        innings: 1,
        over: 4,
        bucket: '6-10',
        submittedAt: '2026-12-25T12:01:00.000Z',
      },
      store,
    );
    saveUserPrediction(
      22,
      'demo',
      {
        innings: 1,
        over: 4,
        bucket: '11+',
        submittedAt: '2026-12-25T12:02:00.000Z',
      },
      store,
    );

    expect(loadUserPredictions(11, 'demo', store)).toHaveLength(1);
    expect(loadUserPredictions(11, 'demo', store)[0]?.bucket).toBe('6-10');
    expect(loadUserPredictions(22, 'demo', store)[0]?.bucket).toBe('11+');

    clearAuthSession(store);
    expect(loadAuthSession(store)).toBeNull();
  });
});

describe('PredictPanel all UI_SPEC 2.4 states and scored outcome calculation', () => {
  const dummyUser: PublicUser = {
    id: 99,
    email: 'fan99@example.com',
    name: 'TesterFan',
    role: 'fan',
    createdAt: '2026-12-28T10:00:00.000Z',
  };

  function renderPredict(
    overrides: Partial<React.ComponentProps<typeof PredictPanel>>,
  ): string {
    return renderToStaticMarkup(
      createElement(PredictPanel, {
        openOver: { innings: 1, overNo: 5 },
        ballsNewestFirst: [],
        connectionStatus: 'live',
        matchStatus: 'live',
        user: dummyUser,
        selectedBucket: '6-10',
        onSelectBucket: () => {},
        userPredictions: [],
        isSubmitting: false,
        noticeMessage: null,
        errorMessage: null,
        onSubmitPrediction: () => {},
        leaderboard: [],
        leaderboardLoading: false,
        leaderboardError: null,
        onRetryLeaderboard: () => {},
        ...overrides,
      }),
    );
  }

  it('computes completed over outcome only when prior-over delivery confirms full over in memory', () => {
    const prevOverBall = makeBall(12, {
      innings: 1,
      over: 2,
      ball: 6,
      runs: 1,
      score: { runs: 14, wickets: 0, overs: '2.0', runRate: 7 },
    });
    const over3Balls = [1, 2, 3, 4, 5, 6].map((b) =>
      makeBall(12 + b, {
        innings: 1,
        over: 3,
        ball: b,
        runs: b === 6 ? 4 : 1, // 5*1 + 4 = 9 runs -> 6-10 bucket
        score: { runs: 14 + (b === 6 ? 9 : b), wickets: 0, overs: `2.${b}`, runRate: 8 },
      }),
    );
    const pred = {
      innings: 1,
      over: 3,
      bucket: '6-10' as const,
      submittedAt: '2026-12-28T10:00:00.000Z',
    };

    // Without prior-over ball (e.g. if wide before 3.1 was clipped), refuses to guess
    expect(
      computeScoredPredictionOutcome(
        pred,
        { innings: 1, overNo: 4 },
        over3Balls.slice().reverse(),
      ),
    ).toBeNull();

    // With prior-over delivery loaded -> computes exact 9 runs (6-10) = 10 pts
    const exact = computeScoredPredictionOutcome(
      pred,
      { innings: 1, overNo: 4 },
      [...over3Balls, prevOverBall].reverse(),
    );
    expect(exact).toEqual({ runs: 9, actualBucket: '6-10', points: 10 });

    // Over 1 starting with wide (seq 201 after prior innings seq 200): requires prior seq 200 loaded
    const inn1EndBall = makeBall(200, {
      innings: 1,
      over: 20,
      ball: 6,
      score: { runs: 150, wickets: 5, overs: '20.0', runRate: 7.5 },
    });
    const over1WithExtrasAndWicket10 = [
      makeBall(201, {
        innings: 2,
        over: 1,
        ball: 1,
        runs: 2,
        extras: 2,
        extraType: 'wide',
        score: { runs: 2, wickets: 0, overs: '0.0', runRate: 0 },
      }),
      makeBall(202, {
        innings: 2,
        over: 1,
        ball: 1,
        runs: 5,
        extras: 1,
        extraType: 'noball',
        score: { runs: 7, wickets: 0, overs: '0.1', runRate: 42 },
      }),
      makeBall(203, {
        innings: 2,
        over: 1,
        ball: 2,
        runs: 0,
        wicket: true,
        score: { runs: 7, wickets: 10, overs: '0.2', runRate: 21 },
      }),
    ];
    const inn2Pred = {
      innings: 2,
      over: 1,
      bucket: '0-5' as const, // 7 runs = 6-10 bucket -> 1 step off = 3 pts
      submittedAt: '2026-12-28T10:00:00.000Z',
    };
    expect(
      computeScoredPredictionOutcome(
        inn2Pred,
        { innings: 3, overNo: 1 },
        over1WithExtrasAndWicket10.slice().reverse(),
      ),
    ).toBeNull();
    expect(
      computeScoredPredictionOutcome(
        inn2Pred,
        { innings: 3, overNo: 1 },
        [...over1WithExtrasAndWicket10, inn1EndBall].reverse(),
      ),
    ).toEqual({ runs: 7, actualBucket: '6-10', points: 3 });
  });

  it('renders signed out, no pick, sending, locked, scored, error, and predictions closed states', () => {
    const signedOutHtml = renderPredict({ user: null, selectedBucket: '6-10' });
    expect(signedOutHtml).toContain('Sign in to lock your pick');
    expect(signedOutHtml).toContain('aria-pressed="true"');

    const noPickHtml = renderPredict({ selectedBucket: null });
    expect(noPickHtml).toContain('>Pick a range<');
    expect(noPickHtml).toMatch(/data-testid="predict-submit-button"[^>]*disabled/);

    const sendingHtml = renderPredict({ isSubmitting: true, selectedBucket: '11+' });
    expect(sendingHtml).toContain('>Locking...<');
    expect(sendingHtml).toMatch(/data-testid="predict-submit-button"[^>]*disabled/);

    const lockedHtml = renderPredict({
      selectedBucket: '0-5',
      userPredictions: [
        {
          innings: 1,
          over: 5,
          bucket: '6-10',
          submittedAt: '2026-12-28T10:00:00.000Z',
        },
      ],
    });
    expect(lockedHtml).toContain('>Locked: 6-10 for over 5<');
    expect(lockedHtml).toMatch(/<fieldset[^>]*disabled/);

    const prevBall = makeBall(12, { over: 2, ball: 6, runs: 1 });
    const over3Balls = [1, 2, 3, 4, 5, 6].map((b) =>
      makeBall(12 + b, {
        over: 3,
        ball: b,
        runs: b === 3 ? 4 : 1, // 9 runs -> 6-10
        score: { runs: 20 + b, wickets: 0, overs: `2.${b}`, runRate: 8 },
      }),
    );
    const scoredHtml = renderPredict({
      openOver: { innings: 1, overNo: 4 },
      ballsNewestFirst: [...over3Balls, prevBall].reverse(),
      userPredictions: [
        {
          innings: 1,
          over: 3,
          bucket: '6-10',
          submittedAt: '2026-12-28T10:00:00.000Z',
        },
      ],
    });
    expect(scoredHtml).toContain('Spot on wins 10 points. One step off wins 3.');
    expect(scoredHtml).toContain('Over 3 result: 9 runs (6-10) · +10 pts');

    const errorHtml = renderPredict({
      errorMessage: 'Predictions are only open for the next unstarted over',
    });
    expect(errorHtml).toContain('data-testid="predict-error"');
    expect(errorHtml).toContain(
      'Predictions are only open for the next unstarted over',
    );

    const closedHtml = renderPredict({
      matchStatus: 'finished',
      closedReason: 'Match finished — predictions are closed.',
    });
    expect(closedHtml).toContain('>Predictions closed<');
    expect(closedHtml).toContain('Match finished — predictions are closed.');
    expect(closedHtml).toMatch(/<fieldset[^>]*disabled/);
  });
});
