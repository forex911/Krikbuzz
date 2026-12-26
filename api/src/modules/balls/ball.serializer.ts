export type ExtraType = 'wide' | 'noball' | null;
export type WicketType = 'bowled' | 'caught' | 'lbw' | 'runout' | 'stumped' | null;
export type CommentarySource = 'llm' | 'template';

export interface BallScore {
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
}

export interface BallMessage {
  type: 'ball';
  seq: number;
  innings: number;
  over: number;
  ball: number;
  batter: string;
  bowler: string;
  runs: number;
  extras: number;
  extraType: ExtraType;
  wicket: boolean;
  commentary: string | null;
  createdAt: string;
  score: BallScore;
}

export interface BallRecord {
  matchId: string;
  seq: number;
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
  commentary: string | null;
  commentarySource?: CommentarySource | null;
  createdAt: Date;
}

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInOver = legalBalls % 6;
  return `${completedOvers}.${ballsInOver}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) {
    return 0;
  }
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function buildScore(
  inningsRuns: number,
  inningsWickets: number,
  inningsLegalBalls: number,
): BallScore {
  return {
    runs: inningsRuns,
    wickets: inningsWickets,
    overs: formatOvers(inningsLegalBalls),
    runRate: calculateRunRate(inningsRuns, inningsLegalBalls),
  };
}

export function serializeBall(record: BallRecord): BallMessage {
  return {
    type: 'ball',
    seq: record.seq,
    innings: record.innings,
    over: record.overNo,
    ball: record.ballNo,
    batter: record.batter,
    bowler: record.bowler,
    runs: record.runsBat + record.extras,
    extras: record.extras,
    extraType: record.extraType,
    wicket: record.isWicket,
    commentary: record.commentary,
    createdAt: record.createdAt.toISOString(),
    score: buildScore(
      record.inningsRuns,
      record.inningsWickets,
      record.inningsLegalBalls,
    ),
  };
}
