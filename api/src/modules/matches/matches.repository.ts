import type pg from 'pg';
import type { BallSnapshot } from '../../simulator/engine.js';
import type { ExtraType, WicketType } from '../balls/ball.serializer.js';

export type MatchStatus = 'live' | 'finished';

export interface MatchRow {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  status: MatchStatus;
  lastSeq: number;
}

export interface MatchWithLatestBall {
  match: MatchRow;
  lastBall: BallSnapshot | null;
}

interface MatchJoinRow {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  status: MatchStatus;
  lastSeq: number;
  lbInnings: number | null;
  lbOverNo: number | null;
  lbBallNo: number | null;
  lbBatter: string | null;
  lbNonStriker: string | null;
  lbBowler: string | null;
  lbRunsBat: number | null;
  lbExtras: number | null;
  lbExtraType: ExtraType;
  lbIsWicket: boolean | null;
  lbWicketType: WicketType;
  lbInningsRuns: number | null;
  lbInningsWickets: number | null;
  lbInningsLegalBalls: number | null;
}

export interface MatchesDb {
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: T[] }>;
}

function mapJoinRow(row: MatchJoinRow): MatchWithLatestBall {
  const match: MatchRow = {
    id: row.id,
    title: row.title,
    teamA: row.teamA,
    teamB: row.teamB,
    status: row.status,
    lastSeq: row.lastSeq,
  };

  if (
    row.lbInnings === null ||
    row.lbOverNo === null ||
    row.lbBallNo === null ||
    row.lbBatter === null ||
    row.lbNonStriker === null ||
    row.lbBowler === null ||
    row.lbRunsBat === null ||
    row.lbExtras === null ||
    row.lbIsWicket === null ||
    row.lbInningsRuns === null ||
    row.lbInningsWickets === null ||
    row.lbInningsLegalBalls === null
  ) {
    return { match, lastBall: null };
  }

  return {
    match,
    lastBall: {
      innings: row.lbInnings,
      overNo: row.lbOverNo,
      ballNo: row.lbBallNo,
      batter: row.lbBatter,
      nonStriker: row.lbNonStriker,
      bowler: row.lbBowler,
      runsBat: row.lbRunsBat,
      extras: row.lbExtras,
      extraType: row.lbExtraType,
      isWicket: row.lbIsWicket,
      wicketType: row.lbWicketType,
      inningsRuns: row.lbInningsRuns,
      inningsWickets: row.lbInningsWickets,
      inningsLegalBalls: row.lbInningsLegalBalls,
    },
  };
}

const SELECT_MATCH_WITH_LATEST_BALL = `
  SELECT
    m.id,
    m.title,
    m.team_a AS "teamA",
    m.team_b AS "teamB",
    m.status,
    m.last_seq AS "lastSeq",
    lb.innings AS "lbInnings",
    lb.over_no AS "lbOverNo",
    lb.ball_no AS "lbBallNo",
    lb.batter AS "lbBatter",
    lb.non_striker AS "lbNonStriker",
    lb.bowler AS "lbBowler",
    lb.runs_bat AS "lbRunsBat",
    lb.extras AS "lbExtras",
    lb.extra_type AS "lbExtraType",
    lb.is_wicket AS "lbIsWicket",
    lb.wicket_type AS "lbWicketType",
    lb.innings_runs AS "lbInningsRuns",
    lb.innings_wickets AS "lbInningsWickets",
    lb.innings_legal_balls AS "lbInningsLegalBalls"
  FROM matches m
  LEFT JOIN LATERAL (
    SELECT
      b.innings,
      b.over_no,
      b.ball_no,
      b.batter,
      b.non_striker,
      b.bowler,
      b.runs_bat,
      b.extras,
      b.extra_type,
      b.is_wicket,
      b.wicket_type,
      b.innings_runs,
      b.innings_wickets,
      b.innings_legal_balls
    FROM balls b
    WHERE b.match_id = m.id
    ORDER BY b.seq DESC
    LIMIT 1
  ) lb ON true
`;

export async function listMatchesWithLatestBall(
  db: MatchesDb,
): Promise<MatchWithLatestBall[]> {
  const result = await db.query<MatchJoinRow>(
    `${SELECT_MATCH_WITH_LATEST_BALL} ORDER BY m.id ASC`,
  );
  return result.rows.map(mapJoinRow);
}

export async function findMatchWithLatestBall(
  db: MatchesDb,
  matchId: string,
): Promise<MatchWithLatestBall | null> {
  const result = await db.query<MatchJoinRow>(
    `${SELECT_MATCH_WITH_LATEST_BALL} WHERE m.id = $1 LIMIT 1`,
    [matchId],
  );
  const row = result.rows[0];
  return row ? mapJoinRow(row) : null;
}

export interface MatchMeta {
  id: string;
  lastSeq: number;
}

export async function getMatchMeta(
  db: MatchesDb,
  matchId: string,
): Promise<MatchMeta | null> {
  const result = await db.query<MatchMeta>(
    'SELECT id, last_seq AS "lastSeq" FROM matches WHERE id = $1 LIMIT 1',
    [matchId],
  );
  return result.rows[0] ?? null;
}

export async function matchExists(
  db: MatchesDb,
  matchId: string,
): Promise<boolean> {
  const result = await db.query<{ id: string }>(
    'SELECT id FROM matches WHERE id = $1 LIMIT 1',
    [matchId],
  );
  return result.rows.length > 0;
}
