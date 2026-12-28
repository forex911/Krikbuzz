import type { BallMessage } from '@/lib/types';

export function makeOverRingFixtureBall(
  seq: number,
  over: number,
  ball: number,
  overrides?: Partial<BallMessage>,
): BallMessage {
  return {
    type: 'ball',
    seq,
    innings: 1,
    over,
    ball,
    batter: 'S. Yadav',
    bowler: 'P. Cummins',
    runs: 1,
    extras: 0,
    extraType: null,
    wicket: false,
    commentary: null,
    createdAt: '2026-12-28T10:00:00.000Z',
    score: {
      runs: 50 + seq,
      wickets: 1,
      overs: `${Math.max(0, over - 1)}.${ball}`,
      runRate: 9.2,
    },
    ...overrides,
  };
}

export const EMPTY_OVER_FIXTURE: BallMessage[] = [];

export const NORMAL_WICKET_SIX_OVER_FIXTURE: BallMessage[] = [
  makeOverRingFixtureBall(111, 4, 1, {
    runs: 1,
    commentary: '3.1 P. Cummins to S. Yadav: Single tucked to deep square.',
  }),
  makeOverRingFixtureBall(112, 4, 2, {
    batter: 'R. Sharma',
    runs: 4,
    commentary: '3.2 P. Cummins to R. Sharma: FOUR! Cracking cover drive.',
  }),
  makeOverRingFixtureBall(113, 4, 3, {
    batter: 'R. Sharma',
    runs: 6,
    commentary: '3.3 P. Cummins to R. Sharma: SIX! Dispatched high over long-on!',
  }),
  makeOverRingFixtureBall(114, 4, 4, {
    batter: 'R. Sharma',
    runs: 0,
    commentary: '3.4 P. Cummins to R. Sharma: Dot ball, beat the outside edge.',
  }),
  makeOverRingFixtureBall(115, 4, 5, {
    batter: 'R. Sharma',
    runs: 0,
    wicket: true,
    commentary: '3.5 P. Cummins to R. Sharma: WICKET! Knocked him over!',
  }),
  makeOverRingFixtureBall(116, 4, 6, {
    batter: 'V. Kohli',
    runs: 2,
    commentary: '3.6 P. Cummins to V. Kohli: Two runs punched into the gap.',
  }),
];

export const WICKET_SIX_OVER_FIXTURE: BallMessage[] = [
  makeOverRingFixtureBall(101, 4, 1, {
    runs: 4,
    commentary: '3.1 P. Cummins to S. Yadav: FOUR! Driven cleanly past point.',
  }),
  makeOverRingFixtureBall(102, 4, 2, {
    runs: 0,
    commentary: '3.2 P. Cummins to S. Yadav: Dot ball, sharp length.',
  }),
  makeOverRingFixtureBall(103, 4, 3, {
    runs: 6,
    commentary: '3.3 P. Cummins to S. Yadav: SIX! Launched deep over mid-wicket.',
  }),
  makeOverRingFixtureBall(104, 4, 3, {
    runs: 1,
    extras: 1,
    extraType: 'wide',
    commentary: '3.3 P. Cummins to S. Yadav: Wide down leg side.',
  }),
  makeOverRingFixtureBall(105, 4, 4, {
    runs: 0,
    wicket: true,
    commentary: '3.4 P. Cummins to S. Yadav: WICKET! Caught at deep cover.',
  }),
];

export const SEVEN_BALL_OVER_FIXTURE: BallMessage[] = [
  makeOverRingFixtureBall(201, 4, 1, { runs: 4 }),
  makeOverRingFixtureBall(202, 4, 2, { runs: 0 }),
  makeOverRingFixtureBall(203, 4, 3, { runs: 4 }),
  makeOverRingFixtureBall(204, 4, 3, { runs: 1, extras: 1, extraType: 'wide' }),
  makeOverRingFixtureBall(205, 4, 4, { runs: 0 }),
  makeOverRingFixtureBall(206, 4, 5, { runs: 1 }),
  makeOverRingFixtureBall(207, 4, 6, { runs: 2 }),
];

export const TWELVE_BALL_OVER_FIXTURE: BallMessage[] = [
  makeOverRingFixtureBall(301, 5, 1, {
    batter: 'V. Kohli',
    bowler: 'M. Starc',
    runs: 1,
    extras: 1,
    extraType: 'wide',
    commentary: '4.1 M. Starc to V. Kohli: Wide outside off.',
  }),
  makeOverRingFixtureBall(302, 5, 1, { batter: 'V. Kohli', bowler: 'M. Starc', runs: 0 }),
  makeOverRingFixtureBall(303, 5, 1, {
    batter: 'V. Kohli',
    bowler: 'M. Starc',
    runs: 5,
    extras: 1,
    extraType: 'noball',
    commentary: '4.1 M. Starc to V. Kohli: No-ball and four over slips.',
  }),
  makeOverRingFixtureBall(304, 5, 2, { batter: 'V. Kohli', bowler: 'M. Starc', runs: 1 }),
  makeOverRingFixtureBall(305, 5, 2, { batter: 'S. Yadav', bowler: 'M. Starc', runs: 2, extras: 2, extraType: 'wide' }),
  makeOverRingFixtureBall(306, 5, 3, { batter: 'V. Kohli', bowler: 'M. Starc', runs: 4 }),
  makeOverRingFixtureBall(307, 5, 3, { batter: 'V. Kohli', bowler: 'M. Starc', runs: 1, extras: 1, extraType: 'noball' }),
  makeOverRingFixtureBall(308, 5, 4, { batter: 'V. Kohli', bowler: 'M. Starc', runs: 6 }),
  makeOverRingFixtureBall(309, 5, 4, { batter: 'V. Kohli', bowler: 'M. Starc', runs: 1, extras: 1, extraType: 'wide' }),
  makeOverRingFixtureBall(310, 5, 5, { batter: 'V. Kohli', bowler: 'M. Starc', runs: 2 }),
  makeOverRingFixtureBall(311, 5, 5, { batter: 'V. Kohli', bowler: 'M. Starc', runs: 1, extras: 1, extraType: 'wide' }),
  makeOverRingFixtureBall(312, 5, 6, {
    batter: 'V. Kohli',
    bowler: 'M. Starc',
    runs: 0,
    wicket: true,
    commentary: '4.6 M. Starc to V. Kohli: WICKET! Yorked off stump!',
  }),
];
