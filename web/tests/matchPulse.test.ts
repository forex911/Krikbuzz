import { describe, expect, it } from 'vitest';
import { computeMatchPulse, computePulseBarHeight, formatPulseBarLabel } from '@/lib/matchPulse';
import type { BallMessage } from '@/lib/types';

function makeBall(overrides: Partial<BallMessage>): BallMessage {
  return {
    type: 'ball',
    seq: 1,
    innings: 1,
    over: 1,
    ball: 1,
    batter: 'S. Gill',
    bowler: 'M. Starc',
    runs: 1,
    extras: 0,
    extraType: null,
    wicket: false,
    commentary: null,
    createdAt: '2026-12-28T12:00:00.000Z',
    score: {
      runs: 1,
      wickets: 0,
      overs: '0.1',
      runRate: 6.0,
    },
    ...overrides,
  };
}

function makeCompleteOverBalls(params: {
  startSeq: number;
  innings: number;
  over: number;
  runsPerLegal?: number[];
  extras?: Array<{ runs: number; extraType: 'wide' | 'noball'; ballField: number }>;
  wicketAtIndex?: number;
  wicketScoreCount?: number;
}): BallMessage[] {
  const {
    startSeq,
    innings,
    over,
    runsPerLegal = [1, 1, 1, 1, 1, 1],
    extras = [],
    wicketAtIndex = -1,
    wicketScoreCount = 1,
  } = params;

  const balls: BallMessage[] = [];
  let seq = startSeq;
  for (const extra of extras) {
    balls.push(
      makeBall({
        seq,
        innings,
        over,
        ball: extra.ballField,
        runs: extra.runs,
        extras: extra.extraType === 'wide' ? extra.runs : 1,
        extraType: extra.extraType,
      }),
    );
    seq += 1;
  }

  for (let i = 0; i < runsPerLegal.length; i += 1) {
    const isWicket = i === wicketAtIndex;
    balls.push(
      makeBall({
        seq,
        innings,
        over,
        ball: i + 1,
        runs: runsPerLegal[i] ?? 0,
        extras: 0,
        extraType: null,
        wicket: isWicket,
        score: {
          runs: 20 + i,
          wickets: isWicket ? wicketScoreCount : 0,
          overs: `${over - 1}.${i + 1}`,
          runRate: 7.5,
        },
      }),
    );
    seq += 1;
  }

  return balls;
}

describe('computeMatchPulse', () => {
  it('returns the empty state when there are no deliveries', () => {
    const pulse = computeMatchPulse([]);
    expect(pulse.bars).toEqual([]);
    expect(pulse.subtitle).toBe('The pulse starts with the first over.');
    expect(pulse.ariaLabel).toContain('The pulse starts with the first over.');
  });

  it('excludes overs lacking a preceding loaded delivery (leading-wide safety guard)', () => {
    // Reconnected at seq 101 which says ball=1, over=4, innings=2, with nothing < 101 in memory
    const ov4 = makeCompleteOverBalls({
      startSeq: 101,
      innings: 2,
      over: 4,
      runsPerLegal: [2, 4, 0, 1, 1, 4],
    });
    const ov5Current = [
      makeBall({ seq: 107, innings: 2, over: 5, ball: 1, runs: 6 }),
      makeBall({ seq: 108, innings: 2, over: 5, ball: 2, runs: 4 }),
    ];

    const pulse = computeMatchPulse([...ov5Current, ...ov4], 2);
    // Over 4 has minOverSeq=101 and no seq < 101, so it is omitted.
    // Over 5 has minOverSeq=107 and seq < 107 IS loaded (seq 101..106), so it appears dashed.
    expect(pulse.bars.map((b) => b.over)).toEqual([5]);
    expect(pulse.bars[0]).toMatchObject({
      over: 5,
      runs: 10,
      isComplete: false,
      tone: 'current',
    });
  });

  it('shows Over 1 cleanly when seq === 1 or when earlier innings end delivery is loaded', () => {
    const ov1 = makeCompleteOverBalls({
      startSeq: 1,
      innings: 1,
      over: 1,
      runsPerLegal: [4, 0, 6, 1, 1, 0],
    });
    const ov2 = makeCompleteOverBalls({
      startSeq: 7,
      innings: 1,
      over: 2,
      runsPerLegal: [2, 6, 4, 0, 4, 1],
      wicketAtIndex: 3,
    });
    const ov3Current = [
      makeBall({
        seq: 13,
        innings: 1,
        over: 3,
        ball: 0,
        runs: 2,
        extras: 2,
        extraType: 'wide',
      }),
      makeBall({ seq: 14, innings: 1, over: 3, ball: 1, runs: 4 }),
    ];

    const pulse = computeMatchPulse([...ov3Current, ...ov2, ...ov1].reverse(), 1);
    expect(pulse.bars).toHaveLength(3);
    expect(pulse.bars[0]).toMatchObject({
      over: 1,
      runs: 12,
      wickets: 0,
      isComplete: true,
      label: '12',
      tone: 'normal',
      heightPx: 84,
    });
    expect(pulse.bars[1]).toMatchObject({
      over: 2,
      runs: 17,
      wickets: 1,
      isComplete: true,
      label: '17, W',
      tone: 'wicket',
      heightPx: 119,
    });
    expect(pulse.bars[2]).toMatchObject({
      over: 3,
      runs: 6,
      wickets: 0,
      isComplete: false,
      label: '6',
      tone: 'current',
      heightPx: 42,
    });
    expect(pulse.subtitle).toBe('Over 2 was the big one: 17 runs and 1 wicket');
    expect(pulse.ariaLabel).toContain('Over 2: 17 runs, 1 wicket');
    expect(pulse.ariaLabel).toContain('Over 3: 6 runs (current over)');
  });

  it('filters strictly to the current innings while accepting previous-innings seq as opening boundary', () => {
    const inn1End = [
      makeBall({
        seq: 120,
        innings: 1,
        over: 20,
        ball: 6,
        runs: 1,
        wicket: true,
        score: { runs: 180, wickets: 10, overs: '20.0', runRate: 9 },
      }),
    ];
    const inn2Ov1 = makeCompleteOverBalls({
      startSeq: 121,
      innings: 2,
      over: 1,
      runsPerLegal: [1, 4, 0, 2, 1, 0],
    });
    const inn2Ov2 = [
      makeBall({ seq: 127, innings: 2, over: 2, ball: 1, runs: 6 }),
    ];

    const pulse = computeMatchPulse([...inn1End, ...inn2Ov1, ...inn2Ov2], 2);
    // Only Innings 2 overs appear, even though seq 120 belongs to Innings 1
    expect(pulse.bars.map((b) => b.over)).toEqual([1, 2]);
    expect(pulse.bars[0]?.runs).toBe(8);
    expect(pulse.bars[0]?.isComplete).toBe(true);
    expect(pulse.bars[1]?.isComplete).toBe(false);
    expect(pulse.subtitle).toBe('Over 1 was the big one: 8 runs');
  });

  it('marks an over complete when the 10th wicket falls mid-over and caps at 6 overs', () => {
    const balls: BallMessage[] = [];
    let seq = 1;
    for (let over = 1; over <= 7; over += 1) {
      const overBalls = makeCompleteOverBalls({
        startSeq: seq,
        innings: 1,
        over,
        runsPerLegal: [2, 2, 2, 2, 2, 2],
      });
      balls.push(...overBalls);
      seq += overBalls.length;
    }
    // Over 8 ends on the 2nd legal ball via 10th wicket
    balls.push(makeBall({ seq: seq++, innings: 1, over: 8, ball: 1, runs: 4 }));
    balls.push(
      makeBall({
        seq: seq++,
        innings: 1,
        over: 8,
        ball: 2,
        runs: 0,
        wicket: true,
        score: { runs: 96, wickets: 10, overs: '7.2', runRate: 13.09 },
      }),
    );

    const pulse = computeMatchPulse(balls, 1);
    expect(pulse.bars.map((b) => b.over)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(pulse.bars[5]).toMatchObject({
      over: 8,
      runs: 4,
      wickets: 1,
      isComplete: true,
      tone: 'wicket',
      label: '4, W',
    });
  });

  it('computes bar heights clamped at 140px with a 6px floor and formats multi-wicket labels', () => {
    expect(computePulseBarHeight(0)).toBe(6);
    expect(computePulseBarHeight(12)).toBe(84);
    expect(computePulseBarHeight(25)).toBe(140);
    expect(formatPulseBarLabel(12, 0)).toBe('12');
    expect(formatPulseBarLabel(17, 1)).toBe('17, W');
    expect(formatPulseBarLabel(10, 2)).toBe('10, 2W');
  });
});
