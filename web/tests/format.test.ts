import { describe, expect, it } from 'vitest';
import {
  formatCricketBallNotation,
  formatFeedChipLabel,
  formatFeedCommentary,
  formatPendingCommentary,
  getBallChipInfo,
  getThisOverBalls,
} from '@/lib/format';
import { SAMPLE_BALLS, SAMPLE_MATCH } from '@/lib/sampleData';
import type { BallMessage } from '@/lib/types';

function makeBall(overrides: Partial<BallMessage>): BallMessage {
  return {
    type: 'ball',
    seq: 1,
    innings: 1,
    over: 1,
    ball: 1,
    batter: 'V. Kohli',
    bowler: 'M. Starc',
    runs: 0,
    extras: 0,
    extraType: null,
    wicket: false,
    commentary: null,
    createdAt: '2026-12-25T12:30:00.000Z',
    score: { runs: 0, wickets: 0, overs: '0.1', runRate: 0 },
    ...overrides,
  };
}

describe('cricket formatting, ball chips, and sample data contracts', () => {
  it('formats completed-over.ball cricket notation accurately', () => {
    expect(formatCricketBallNotation(1, 5)).toBe('0.5');
    expect(formatCricketBallNotation(1, 6)).toBe('0.6');
    expect(formatCricketBallNotation(7, 3)).toBe('6.3');
  });

  it('maps all 7 ball outcomes to distinct chip kinds and text labels', () => {
    expect(getBallChipInfo(makeBall({ runs: 0 }))).toMatchObject({
      kind: 'dot',
      shortLabel: '0',
      badgeText: 'DOT',
    });
    expect(getBallChipInfo(makeBall({ runs: 2 }))).toMatchObject({
      kind: 'run',
      shortLabel: '2',
      badgeText: '2 RUNS',
    });
    expect(getBallChipInfo(makeBall({ runs: 4 }))).toMatchObject({
      kind: 'four',
      shortLabel: '4',
      badgeText: 'FOUR',
    });
    expect(getBallChipInfo(makeBall({ runs: 6 }))).toMatchObject({
      kind: 'six',
      shortLabel: '6',
      badgeText: 'SIX',
    });
    expect(getBallChipInfo(makeBall({ wicket: true }))).toMatchObject({
      kind: 'wicket',
      shortLabel: 'W',
      badgeText: 'WICKET',
    });
    expect(
      getBallChipInfo(makeBall({ runs: 1, extras: 1, extraType: 'wide' })),
    ).toMatchObject({
      kind: 'wide',
      shortLabel: 'wd',
      badgeText: 'WIDE',
    });
    expect(
      getBallChipInfo(makeBall({ runs: 5, extras: 1, extraType: 'noball' })),
    ).toMatchObject({
      kind: 'noball',
      shortLabel: 'nb+4',
      badgeText: 'NO BALL',
    });
  });

  it('matches demo match team names and builds chronological This Over strip', () => {
    expect(SAMPLE_MATCH.id).toBe('demo');
    expect(SAMPLE_MATCH.teamA).toBe('MUM');
    expect(SAMPLE_MATCH.teamB).toBe('DEL');
    expect(SAMPLE_MATCH.title).toContain('Mumbai Mavericks vs Delhi Capitals');

    const thisOver = getThisOverBalls(SAMPLE_BALLS, 1, 7);
    expect(thisOver.map((b) => b.seq)).toEqual([38, 39, 40, 41, 42, 43, 44]);
    const kinds = new Set(thisOver.map((b) => getBallChipInfo(b).kind));
    expect(kinds).toEqual(
      new Set(['wicket', 'wide', 'run', 'noball', 'four', 'six', 'dot']),
    );
  });

  it('formats non-redundant feed chip labels (1 RUN, not 1 1 RUN)', () => {
    expect(formatFeedChipLabel(makeBall({ runs: 0 }))).toBe('DOT');
    expect(formatFeedChipLabel(makeBall({ runs: 1 }))).toBe('1 RUN');
    expect(formatFeedChipLabel(makeBall({ runs: 2 }))).toBe('2 RUNS');
    expect(formatFeedChipLabel(makeBall({ runs: 4 }))).toBe('FOUR');
    expect(formatFeedChipLabel(makeBall({ runs: 6 }))).toBe('SIX');
    expect(formatFeedChipLabel(makeBall({ wicket: true }))).toBe('WICKET');
    expect(
      formatFeedChipLabel(makeBall({ runs: 1, extras: 1, extraType: 'wide' })),
    ).toBe('WIDE');
    expect(
      formatFeedChipLabel(makeBall({ runs: 2, extras: 2, extraType: 'wide' })),
    ).toBe('WIDE +1');
    expect(
      formatFeedChipLabel(
        makeBall({ runs: 5, extras: 1, extraType: 'noball' }),
      ),
    ).toBe('NO BALL +4');
  });

  it('formats pending delivery text cleanly and shows bowler to batter once without trailing score', () => {
    const withPrefixAndScore = makeBall({
      over: 7,
      ball: 5,
      bowler: 'P. Cummins',
      batter: 'S. Yadav',
      score: { runs: 68, wickets: 2, overs: '6.5', runRate: 9.95 },
      commentary:
        '6.5 P. Cummins to S. Yadav: Dot ball, tight line from the bowler. (68/2, 6.5 ov)',
    });
    expect(formatFeedCommentary(withPrefixAndScore)).toBe(
      'P. Cummins to S. Yadav: Dot ball, tight line from the bowler.',
    );

    const llmColonStyle = makeBall({
      over: 13,
      ball: 1,
      bowler: 'J. Hazlewood',
      batter: 'A. Patel',
      score: { runs: 109, wickets: 8, overs: '12.1', runRate: 8.96 },
      commentary: '12.1: J. Hazlewood to A. Patel, single pushed to cover.',
    });
    expect(formatFeedCommentary(llmColonStyle)).toBe(
      'J. Hazlewood to A. Patel, single pushed to cover.',
    );

    const freeformLlm = makeBall({
      bowler: 'P. Cummins',
      batter: 'S. Yadav',
      commentary: 'Cracked straight down the ground for four! (153/7, 17.5 ov)',
    });
    expect(formatFeedCommentary(freeformLlm)).toBe(
      'P. Cummins to S. Yadav · Cracked straight down the ground for four!',
    );

    expect(
      formatFeedCommentary(
        makeBall({
          bowler: 'J. Hazlewood',
          batter: 'J. Bumrah',
          runs: 1,
          commentary: null,
        }),
      ),
    ).toBe('J. Hazlewood to J. Bumrah · 1 run');
    expect(
      formatPendingCommentary(
        makeBall({
          bowler: 'J. Hazlewood',
          batter: 'J. Bumrah',
          runs: 1,
          extras: 1,
          extraType: 'wide',
        }),
      ),
    ).toBe('J. Hazlewood to J. Bumrah · wide');
    expect(
      formatPendingCommentary(
        makeBall({
          bowler: 'J. Hazlewood',
          batter: 'J. Bumrah',
          runs: 1,
          extras: 1,
          extraType: 'noball',
        }),
      ),
    ).toBe('J. Hazlewood to J. Bumrah · no-ball');
    expect(
      formatPendingCommentary(
        makeBall({
          bowler: 'J. Hazlewood',
          batter: 'J. Bumrah',
          wicket: true,
        }),
      ),
    ).toBe('J. Hazlewood to J. Bumrah · wicket');
    expect(
      formatPendingCommentary(
        makeBall({
          bowler: 'J. Hazlewood',
          batter: 'J. Bumrah',
          runs: 4,
        }),
      ),
    ).toBe('J. Hazlewood to J. Bumrah · four');
    expect(
      formatPendingCommentary(
        makeBall({
          bowler: 'J. Hazlewood',
          batter: 'J. Bumrah',
          runs: 6,
        }),
      ),
    ).toBe('J. Hazlewood to J. Bumrah · six');
  });
});
