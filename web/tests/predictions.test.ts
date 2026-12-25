import { describe, expect, it } from 'vitest';
import {
  advanceOpenOverFromBall,
  advanceOpenOverFromMatch,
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
