import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  advanceExtrasFromBall,
  attachCommentaryToMap,
  buildLiveAnnouncement,
  computeInitialSince,
  computeResumeReplayPlan,
  deriveCreaseAfterBall,
  MAX_BALLS_IN_MEMORY,
  mergeBallIntoMap,
  toBallsNewestFirst,
  updateCreaseFromMatch,
  updateExtrasFromMatch,
} from '@/lib/ballStore';
import {
  countThisOverLegalBalls,
  getThisOverBalls,
  getThisOverRuns,
} from '@/lib/format';
import type { BallMessage } from '@/lib/types';
import {
  buildMatchWsUrl,
  calculateBackoffDelayMs,
  connectMatchSocket,
  TAB_HIDDEN_DISCONNECT_MS,
} from '@/lib/ws';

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

  it('computes safe reconnect replay plan and avoids full history replay on large jumps', () => {
    // Small gap (< 60): resumes cleanly from client highest seq with no jump reset
    expect(computeResumeReplayPlan(100, 118)).toEqual({
      sinceSeq: 100,
      targetLastSeq: 118,
      isLargeJump: false,
    });

    // Long absence (> 60 behind): jumps forward to max(0, lastSeq - 60)
    expect(computeResumeReplayPlan(50, 5000)).toEqual({
      sinceSeq: 4940,
      targetLastSeq: 5000,
      isLargeJump: true,
    });
  });

  describe('2-minute hidden-tab WebSocket lifecycle', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    it('keeps WS open if returned before 2 min, closes after 2 min hidden, and reconnects with fresh seq & refetches on return', async () => {
      vi.useFakeTimers();

      type Listener = () => void;
      const docListeners = new Map<string, Set<Listener>>();
      let visibilityState: 'visible' | 'hidden' = 'visible';

      const fakeDoc = {
        get visibilityState() {
          return visibilityState;
        },
        addEventListener(event: string, fn: Listener) {
          if (!docListeners.has(event)) docListeners.set(event, new Set());
          docListeners.get(event)?.add(fn);
        },
        removeEventListener(event: string, fn: Listener) {
          docListeners.get(event)?.delete(fn);
        },
      };

      const winListeners = new Map<string, Set<Listener>>();
      const fakeWin = {
        addEventListener(event: string, fn: Listener) {
          if (!winListeners.has(event)) winListeners.set(event, new Set());
          winListeners.get(event)?.add(fn);
        },
        removeEventListener(event: string, fn: Listener) {
          winListeners.get(event)?.delete(fn);
        },
      };

      interface FakeWs {
        url: string;
        closed: boolean;
        onopen: (() => void) | null;
        onmessage: ((e: { data: string }) => void) | null;
        onerror: (() => void) | null;
        onclose: (() => void) | null;
        close: () => void;
      }

      const sockets: FakeWs[] = [];
      class MockWebSocket {
        readonly url: string;
        closed = false;
        onopen: (() => void) | null = null;
        onmessage: ((e: { data: string }) => void) | null = null;
        onerror: (() => void) | null = null;
        onclose: (() => void) | null = null;

        constructor(url: string) {
          this.url = url;
          sockets.push(this);
        }

        close(): void {
          if (this.closed) return;
          this.closed = true;
          this.onclose?.();
        }
      }

      vi.stubGlobal('document', fakeDoc);
      vi.stubGlobal('window', fakeWin);
      vi.stubGlobal('WebSocket', MockWebSocket);

      let clientHighestSeq = 100;
      let serverLastSeq = 112;
      let prepareCalls = 0;
      let refetchCalls = 0;
      const statuses: string[] = [];

      const setVisibility = (next: 'visible' | 'hidden') => {
        visibilityState = next;
        for (const fn of docListeners.get('visibilitychange') ?? []) {
          fn();
        }
      };

      const controller = connectMatchSocket({
        matchId: 'demo',
        initialLastSeq: 100,
        getHighestSeq: () => clientHighestSeq,
        onStatusChange: (s) => statuses.push(s),
        onMessage: () => undefined,
        prepareReconnect: async () => {
          prepareCalls++;
          const plan = computeResumeReplayPlan(clientHighestSeq, serverLastSeq);
          if (plan.isLargeJump) {
            clientHighestSeq = plan.sinceSeq;
          }
          return { sinceSeq: plan.sinceSeq, targetLastSeq: plan.targetLastSeq };
        },
        onReconnectAttempt: () => {
          refetchCalls++;
        },
      });

      expect(sockets).toHaveLength(1);
      sockets[0]?.onopen?.();
      expect(statuses[statuses.length - 1]).toBe('live');

      // 1. Hide tab for 60s (< 2 min) and return: WS must stay connected!
      setVisibility('hidden');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(sockets[0]?.closed).toBe(false);
      setVisibility('visible');
      await vi.advanceTimersByTimeAsync(TAB_HIDDEN_DISCONNECT_MS);
      expect(sockets).toHaveLength(1);
      expect(sockets[0]?.closed).toBe(false);

      // 2. Hide tab for full 2 min -> closes WS cleanly and does NOT reconnect while hidden
      setVisibility('hidden');
      await vi.advanceTimersByTimeAsync(TAB_HIDDEN_DISCONNECT_MS);
      expect(sockets[0]?.closed).toBe(true);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(sockets).toHaveLength(1);

      // 3. Return to visible when only 12 balls elapsed -> reconnects with since = highestSeq (100) + refetches
      setVisibility('visible');
      await vi.advanceTimersByTimeAsync(0);
      expect(prepareCalls).toBe(1);
      expect(refetchCalls).toBe(1);
      expect(sockets).toHaveLength(2);
      expect(sockets[1]?.url).toContain('since=100');
      sockets[1]?.onopen?.();

      // 4. Hide again for 2 min, jump server ahead by 4,000 balls -> skips to max(0, lastSeq - 60)
      clientHighestSeq = 112;
      serverLastSeq = 4112;
      setVisibility('hidden');
      await vi.advanceTimersByTimeAsync(TAB_HIDDEN_DISCONNECT_MS);
      expect(sockets[1]?.closed).toBe(true);

      setVisibility('visible');
      await vi.advanceTimersByTimeAsync(0);
      expect(prepareCalls).toBe(2);
      expect(refetchCalls).toBe(2);
      expect(sockets).toHaveLength(3);
      expect(sockets[2]?.url).toContain('since=4052');

      controller.close();
    });
  });

  describe('live striker, non-striker, extras, and this-over calculations', () => {
    it('rotates striker on odd runs and swaps again at legal over completion while ignoring stale replay seqs', () => {
      const initial = updateCreaseFromMatch(null, {
        lastSeq: 10,
        currentInnings: 1,
        striker: 'R. Sharma',
        nonStriker: 'S. Gill',
        bowler: 'M. Starc',
      });
      expect(initial).toEqual({
        striker: 'R. Sharma',
        nonStriker: 'S. Gill',
        bowler: 'M. Starc',
        innings: 1,
        seq: 10,
      });

      // Replayed older ball must not overwrite newer crease state
      const afterReplay = deriveCreaseAfterBall(
        initial,
        makeBall(9, { batter: 'V. Kohli', runs: 4 }),
      );
      expect(afterReplay).toEqual(initial);

      // Odd run (ball 1.5 -> 0.5): batters cross
      const afterOddRun = deriveCreaseAfterBall(
        initial,
        makeBall(11, {
          over: 2,
          ball: 5,
          batter: 'R. Sharma',
          bowler: 'P. Cummins',
          runs: 1,
          score: { runs: 45, wickets: 0, overs: '1.5', runRate: 24.5 },
        }),
      );
      expect(afterOddRun.striker).toBe('S. Gill');
      expect(afterOddRun.nonStriker).toBe('R. Sharma');

      // Over-ending odd run (ball 1.6 -> 2.0): cross on run (1) then end-of-over swap puts original batter back on strike!
      const afterOverEndOdd = deriveCreaseAfterBall(
        afterOddRun,
        makeBall(12, {
          over: 2,
          ball: 6,
          batter: 'S. Gill',
          bowler: 'P. Cummins',
          runs: 1,
          score: { runs: 46, wickets: 0, overs: '2.0', runRate: 23.0 },
        }),
      );
      expect(afterOverEndOdd.striker).toBe('S. Gill');
      expect(afterOverEndOdd.nonStriker).toBe('R. Sharma');

      // Wide +1 overthrows swaps batters (crossedRuns = extras - 1 = 1)
      const afterWideTwo = deriveCreaseAfterBall(
        afterOverEndOdd,
        makeBall(13, {
          over: 3,
          ball: 1,
          batter: 'S. Gill',
          bowler: 'M. Starc',
          runs: 2,
          extras: 2,
          extraType: 'wide',
          score: { runs: 48, wickets: 0, overs: '2.0', runRate: 24.0 },
        }),
      );
      expect(afterWideTwo.striker).toBe('R. Sharma');
      expect(afterWideTwo.nonStriker).toBe('S. Gill');
    });

    it('tracks live innings extras incrementally and computes this-over runs & legal ball count', () => {
      let extras = updateExtrasFromMatch(null, {
        lastSeq: 5,
        currentInnings: 1,
        extras: 3,
      });
      // Stale ball ignored
      extras = advanceExtrasFromBall(
        extras,
        makeBall(5, { innings: 1, extras: 1, extraType: 'wide' }),
      );
      expect(extras.extras).toBe(3);

      // Next innings 1 no-ball adds 1 extra
      extras = advanceExtrasFromBall(
        extras,
        makeBall(6, { innings: 1, runs: 5, extras: 1, extraType: 'noball' }),
      );
      expect(extras.extras).toBe(4);

      // Innings 2 starts fresh extras count
      extras = advanceExtrasFromBall(
        extras,
        makeBall(7, { innings: 2, runs: 2, extras: 2, extraType: 'wide' }),
      );
      expect(extras.innings).toBe(2);
      expect(extras.extras).toBe(2);

      const overBalls = [
        makeBall(1, { over: 1, ball: 1, runs: 1, extras: 1, extraType: 'wide' }),
        makeBall(2, { over: 1, ball: 1, runs: 4 }),
        makeBall(3, { over: 1, ball: 2, runs: 6 }),
      ];
      expect(getThisOverRuns(overBalls)).toBe(11);
      expect(countThisOverLegalBalls(overBalls)).toBe(2);
    });
  });
});
