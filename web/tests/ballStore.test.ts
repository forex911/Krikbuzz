import { describe, expect, it } from 'vitest';
import {
  attachCommentaryToMap,
  buildLiveAnnouncement,
  computeInitialSince,
  MAX_BALLS_IN_MEMORY,
  mergeBallIntoMap,
  toBallsNewestFirst,
} from '@/lib/ballStore';
import { getThisOverBalls } from '@/lib/format';
import type { BallMessage } from '@/lib/types';
import { buildMatchWsUrl, calculateBackoffDelayMs } from '@/lib/ws';

function makeBall(seq: number, overrides?: Partial<BallMessage>): BallMessage {
  return {
    type: 'ball',
    seq,
    innings: 1,
    over: Math.floor((seq - 1) / 6) + 1,
    ball: ((seq - 1) % 6) + 1,
    batter: 'V. Kohli',
    bowler: 'M. Starc',
    runs: 1,
    extras: 0,
    extraType: null,
    wicket: false,
    commentary: null,
    createdAt: '2026-12-25T12:30:00.000Z',
    score: { runs: seq, wickets: 0, overs: `0.${((seq - 1) % 6) + 1}`, runRate: 6 },
    ...overrides,
  };
}

describe('ballStore and WebSocket reconnect helpers', () => {
  it('computes initial since = max(0, lastSeq - 60) and never loads full history', () => {
    expect(computeInitialSince(0)).toBe(0);
    expect(computeInitialSince(42)).toBe(0);
    expect(computeInitialSince(60)).toBe(0);
    expect(computeInitialSince(61)).toBe(1);
    expect(computeInitialSince(500)).toBe(440);
  });

  it('deduplicates balls by seq, preserves existing commentary, and caps memory at 200 balls', () => {
    let map = new Map<number, BallMessage>();

    for (let seq = 1; seq <= MAX_BALLS_IN_MEMORY + 25; seq++) {
      map = mergeBallIntoMap(map, makeBall(seq)).next;
    }

    expect(map.size).toBe(MAX_BALLS_IN_MEMORY);
    const newestFirst = toBallsNewestFirst(map);
    expect(newestFirst[0]?.seq).toBe(MAX_BALLS_IN_MEMORY + 25);
    expect(newestFirst[newestFirst.length - 1]?.seq).toBe(26);

    // Attach commentary by ballSeq
    map = attachCommentaryToMap(map, 225, 'Cracking shot!');
    expect(map.get(225)?.commentary).toBe('Cracking shot!');

    // Replayed duplicate without commentary must not wipe already attached commentary
    const dup = mergeBallIntoMap(map, makeBall(225, { commentary: null }));
    expect(dup.inserted).toBe(false);
    expect(dup.next.get(225)?.commentary).toBe('Cracking shot!');
  });

  it('handles This Over with more than 6 chips (wides + no-balls)', () => {
    const overBalls: BallMessage[] = [
      makeBall(1, { over: 1, ball: 1, runs: 1, extras: 1, extraType: 'wide' }),
      makeBall(2, { over: 1, ball: 1, runs: 0 }),
      makeBall(3, { over: 1, ball: 2, runs: 1 }),
      makeBall(4, { over: 1, ball: 3, runs: 5, extras: 1, extraType: 'noball' }),
      makeBall(5, { over: 1, ball: 3, runs: 4 }),
      makeBall(6, { over: 1, ball: 4, runs: 1, extras: 1, extraType: 'wide' }),
      makeBall(7, { over: 1, ball: 4, runs: 0 }),
      makeBall(8, { over: 1, ball: 5, runs: 2 }),
      makeBall(9, { over: 1, ball: 6, runs: 6 }),
    ];

    const newestFirst = overBalls.slice().reverse();
    const strip = getThisOverBalls(newestFirst, 1, 1);
    expect(strip).toHaveLength(9);
    expect(strip.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('builds reconnect WS URL from highest seq and computes exponential jittered backoff', () => {
    expect(buildMatchWsUrl('demo', 137)).toBe('ws://localhost:3001/ws?matchId=demo&since=137');

    const minDelay = calculateBackoffDelayMs(0, () => 0);
    const maxDelay = calculateBackoffDelayMs(10, () => 1);
    expect(minDelay).toBe(375); // 500 * 0.75
    expect(maxDelay).toBe(12500); // 10_000 * 1.25
  });

  it('formats a concise single-line screen reader announcement for live balls', () => {
    const line = buildLiveAnnouncement(
      makeBall(10, {
        over: 1,
        ball: 5,
        runs: 4,
        score: { runs: 25, wickets: 1, overs: '0.5', runRate: 30 },
      }),
    );
    expect(line).toBe('0.5 M. Starc to V. Kohli, Four runs. Score 25 for 1.');
  });
});
