import {
  buildScore,
  type BallScore,
  type ExtraType,
  type WicketType,
} from '../modules/balls/ball.serializer.js';

export const MAX_OVERS_PER_INNINGS = 20;
export const MAX_LEGAL_BALLS_PER_INNINGS = MAX_OVERS_PER_INNINGS * 6;
export const MAX_WICKETS_PER_INNINGS = 10;

const TEAM_A_BATTERS = [
  'R. Sharma',
  'S. Gill',
  'V. Kohli',
  'S. Yadav',
  'K. Rahul',
  'H. Pandya',
  'R. Jadeja',
  'A. Patel',
  'K. Yadav',
  'J. Bumrah',
  'M. Siraj',
] as const;

const TEAM_A_BOWLERS = [
  'J. Bumrah',
  'M. Siraj',
  'H. Pandya',
  'R. Jadeja',
  'K. Yadav',
] as const;

const TEAM_B_BATTERS = [
  'T. Head',
  'M. Marsh',
  'S. Smith',
  'G. Maxwell',
  'M. Stoinis',
  'J. Inglis',
  'T. David',
  'P. Cummins',
  'M. Starc',
  'A. Zampa',
  'J. Hazlewood',
] as const;

const TEAM_B_BOWLERS = [
  'M. Starc',
  'P. Cummins',
  'J. Hazlewood',
  'A. Zampa',
  'G. Maxwell',
] as const;

export const KNOWN_MATCH_PLAYERS: readonly string[] = [
  ...TEAM_A_BATTERS,
  ...TEAM_B_BATTERS,
];

export interface MatchTeams {
  teamA: string;
  teamB: string;
}

export interface BallSnapshot {
  innings: number;
  overNo: number;
  ballNo: number;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsBat: number;
  extras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: WicketType;
  inningsRuns: number;
  inningsWickets: number;
  inningsLegalBalls: number;
}

export interface NextBallContext {
  innings: number;
  overNo: number;
  ballNo: number;
  batter: string;
  nonStriker: string;
  bowler: string;
  inningsRuns: number;
  inningsWickets: number;
  inningsLegalBalls: number;
}

export interface DeliveryInput {
  runsBat: number;
  extras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: WicketType;
}

export interface AppliedDelivery {
  innings: number;
  overNo: number;
  ballNo: number;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsBat: number;
  extras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: WicketType;
  inningsRuns: number;
  inningsWickets: number;
  inningsLegalBalls: number;
  overEnded: boolean;
  inningsEnded: boolean;
}

export interface OpenOver {
  innings: number;
  overNo: number;
}

export interface MatchStateSummary {
  currentInnings: number;
  battingTeam: string;
  bowlingTeam: string;
  score: BallScore;
  openOver: OpenOver;
}

function getLineupForInnings(innings: number): {
  batters: readonly string[];
  bowlers: readonly string[];
} {
  if (innings % 2 === 1) {
    return { batters: TEAM_A_BATTERS, bowlers: TEAM_B_BOWLERS };
  }
  return { batters: TEAM_B_BATTERS, bowlers: TEAM_A_BOWLERS };
}

export function getTeamsForInnings(
  teams: MatchTeams,
  innings: number,
): { battingTeam: string; bowlingTeam: string } {
  if (innings % 2 === 1) {
    return { battingTeam: teams.teamA, bowlingTeam: teams.teamB };
  }
  return { battingTeam: teams.teamB, bowlingTeam: teams.teamA };
}

export function isInningsEnded(
  inningsLegalBalls: number,
  inningsWickets: number,
): boolean {
  return (
    inningsLegalBalls >= MAX_LEGAL_BALLS_PER_INNINGS ||
    inningsWickets >= MAX_WICKETS_PER_INNINGS
  );
}

export function assertValidDelivery(delivery: DeliveryInput): void {
  if (!delivery.isWicket && delivery.wicketType !== null) {
    throw new Error('wicketType must be null when isWicket is false');
  }
  if (delivery.isWicket && delivery.wicketType === null) {
    throw new Error('wicketType is required when isWicket is true');
  }
  if (delivery.runsBat < 0 || delivery.extras < 0) {
    throw new Error('Delivery runs cannot be negative');
  }

  if (delivery.extraType === null) {
    if (delivery.extras !== 0) {
      throw new Error('extras must be 0 on a legal delivery');
    }
    return;
  }

  if (delivery.extraType === 'wide') {
    if (delivery.runsBat !== 0 || delivery.extras < 1) {
      throw new Error('A wide must have runsBat = 0 and extras >= 1');
    }
    if (
      delivery.isWicket &&
      delivery.wicketType !== 'runout' &&
      delivery.wicketType !== 'stumped'
    ) {
      throw new Error('On a wide, only runout or stumped wickets are allowed');
    }
    return;
  }

  if (delivery.extraType === 'noball') {
    if (delivery.extras < 1) {
      throw new Error('A no-ball must have extras >= 1');
    }
    if (delivery.isWicket && delivery.wicketType !== 'runout') {
      throw new Error('On a no-ball, only runout wickets are allowed');
    }
  }
}

export function deriveNextBallContext(lastBall: BallSnapshot | null): NextBallContext {
  if (lastBall === null) {
    const { batters, bowlers } = getLineupForInnings(1);
    return {
      innings: 1,
      overNo: 1,
      ballNo: 1,
      batter: batters[0] ?? 'Batter 1',
      nonStriker: batters[1] ?? 'Batter 2',
      bowler: bowlers[0] ?? 'Bowler 1',
      inningsRuns: 0,
      inningsWickets: 0,
      inningsLegalBalls: 0,
    };
  }

  if (isInningsEnded(lastBall.inningsLegalBalls, lastBall.inningsWickets)) {
    const nextInnings = lastBall.innings + 1;
    const { batters, bowlers } = getLineupForInnings(nextInnings);
    return {
      innings: nextInnings,
      overNo: 1,
      ballNo: 1,
      batter: batters[0] ?? 'Batter 1',
      nonStriker: batters[1] ?? 'Batter 2',
      bowler: bowlers[0] ?? 'Bowler 1',
      inningsRuns: 0,
      inningsWickets: 0,
      inningsLegalBalls: 0,
    };
  }

  const innings = lastBall.innings;
  const { batters, bowlers } = getLineupForInnings(innings);

  let batter = lastBall.batter;
  let nonStriker = lastBall.nonStriker;

  if (lastBall.isWicket) {
    // Next unused batter replaces the dismissed striker; non-striker stays at their end.
    const incomingIndex = lastBall.inningsWickets + 1;
    batter = batters[incomingIndex] ?? `Batter ${incomingIndex + 1}`;
  } else {
    const crossedRuns =
      lastBall.extraType === 'wide'
        ? Math.max(0, lastBall.extras - 1)
        : lastBall.runsBat;
    if (crossedRuns % 2 === 1) {
      [batter, nonStriker] = [nonStriker, batter];
    }
  }

  // Only a legal 6th ball completes an over; a wide/noball on ball 1 of a new over keeps the same over.
  const prevOverEnded =
    lastBall.extraType === null &&
    lastBall.inningsLegalBalls > 0 &&
    lastBall.inningsLegalBalls % 6 === 0;

  let overNo: number;
  let ballNo: number;
  let bowler: string;

  if (prevOverEnded) {
    [batter, nonStriker] = [nonStriker, batter];
    overNo = lastBall.inningsLegalBalls / 6 + 1;
    ballNo = 1;
    bowler = bowlers[(overNo - 1) % bowlers.length] ?? lastBall.bowler;
  } else {
    overNo = Math.floor(lastBall.inningsLegalBalls / 6) + 1;
    ballNo = (lastBall.inningsLegalBalls % 6) + 1;
    bowler = lastBall.bowler;
  }

  return {
    innings,
    overNo,
    ballNo,
    batter,
    nonStriker,
    bowler,
    inningsRuns: lastBall.inningsRuns,
    inningsWickets: lastBall.inningsWickets,
    inningsLegalBalls: lastBall.inningsLegalBalls,
  };
}

export function applyDelivery(
  ctx: NextBallContext,
  delivery: DeliveryInput,
): AppliedDelivery {
  assertValidDelivery(delivery);

  const isLegal = delivery.extraType === null;
  const inningsRuns = ctx.inningsRuns + delivery.runsBat + delivery.extras;
  const inningsWickets = ctx.inningsWickets + (delivery.isWicket ? 1 : 0);
  const inningsLegalBalls = ctx.inningsLegalBalls + (isLegal ? 1 : 0);
  const overEnded = isLegal && inningsLegalBalls % 6 === 0;
  const inningsEnded = isInningsEnded(inningsLegalBalls, inningsWickets);

  return {
    innings: ctx.innings,
    overNo: ctx.overNo,
    ballNo: ctx.ballNo,
    batter: ctx.batter,
    nonStriker: ctx.nonStriker,
    bowler: ctx.bowler,
    runsBat: delivery.runsBat,
    extras: delivery.extras,
    extraType: delivery.extraType,
    isWicket: delivery.isWicket,
    wicketType: delivery.wicketType,
    inningsRuns,
    inningsWickets,
    inningsLegalBalls,
    overEnded,
    inningsEnded,
  };
}

export function generateDelivery(rng: () => number = Math.random): DeliveryInput {
  const roll = rng();

  // ~5% wide: only runout or stumped wickets allowed
  if (roll < 0.05) {
    const wicketRoll = rng();
    if (wicketRoll < 0.02) {
      return {
        runsBat: 0,
        extras: 1,
        extraType: 'wide',
        isWicket: true,
        wicketType: 'stumped',
      };
    }
    if (wicketRoll < 0.03) {
      return {
        runsBat: 0,
        extras: 1,
        extraType: 'wide',
        isWicket: true,
        wicketType: 'runout',
      };
    }
    return {
      runsBat: 0,
      extras: 1,
      extraType: 'wide',
      isWicket: false,
      wicketType: null,
    };
  }

  // ~3% no-ball: only runout wickets allowed
  if (roll < 0.08) {
    if (rng() < 0.02) {
      return {
        runsBat: 0,
        extras: 1,
        extraType: 'noball',
        isWicket: true,
        wicketType: 'runout',
      };
    }
    const batRoll = rng();
    const runsBat =
      batRoll < 0.35 ? 0 : batRoll < 0.65 ? 1 : batRoll < 0.8 ? 2 : batRoll < 0.94 ? 4 : 6;
    return {
      runsBat,
      extras: 1,
      extraType: 'noball',
      isWicket: false,
      wicketType: null,
    };
  }

  // ~5.5% wicket on a legal delivery
  if (roll < 0.135) {
    const types = ['caught', 'bowled', 'lbw', 'runout', 'stumped'] as const;
    const picked = types[Math.floor(rng() * types.length)] ?? 'caught';
    return {
      runsBat: 0,
      extras: 0,
      extraType: null,
      isWicket: true,
      wicketType: picked,
    };
  }

  const runRoll = rng();
  const runsBat =
    runRoll < 0.35
      ? 0
      : runRoll < 0.72
        ? 1
        : runRoll < 0.81
          ? 2
          : runRoll < 0.83
            ? 3
            : runRoll < 0.94
              ? 4
              : 6;

  return {
    runsBat,
    extras: 0,
    extraType: null,
    isWicket: false,
    wicketType: null,
  };
}

export function deriveMatchStateSummary(
  teams: MatchTeams,
  lastBall: BallSnapshot | null,
): MatchStateSummary {
  if (lastBall === null) {
    const { battingTeam, bowlingTeam } = getTeamsForInnings(teams, 1);
    return {
      currentInnings: 1,
      battingTeam,
      bowlingTeam,
      score: buildScore(0, 0, 0),
      openOver: { innings: 1, overNo: 1 },
    };
  }

  const { battingTeam, bowlingTeam } = getTeamsForInnings(teams, lastBall.innings);
  const score = buildScore(
    lastBall.inningsRuns,
    lastBall.inningsWickets,
    lastBall.inningsLegalBalls,
  );

  let openOver: OpenOver;
  if (isInningsEnded(lastBall.inningsLegalBalls, lastBall.inningsWickets)) {
    openOver = { innings: lastBall.innings + 1, overNo: 1 };
  } else if (
    lastBall.extraType === null &&
    lastBall.inningsLegalBalls > 0 &&
    lastBall.inningsLegalBalls % 6 === 0
  ) {
    openOver = {
      innings: lastBall.innings,
      overNo: lastBall.inningsLegalBalls / 6 + 1,
    };
  } else if (lastBall.overNo < MAX_OVERS_PER_INNINGS) {
    openOver = { innings: lastBall.innings, overNo: lastBall.overNo + 1 };
  } else {
    openOver = { innings: lastBall.innings + 1, overNo: 1 };
  }

  return {
    currentInnings: lastBall.innings,
    battingTeam,
    bowlingTeam,
    score,
    openOver,
  };
}
