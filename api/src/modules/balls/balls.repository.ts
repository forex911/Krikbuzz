import type pg from 'pg';
import type { BallSnapshot } from '../../simulator/engine.js';
import type { MatchRow } from '../matches/matches.repository.js';
import type { BallRecord, CommentarySource, ExtraType, WicketType } from './ball.serializer.js';

export interface BallsQueryable {
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: T[] }>;
}

export interface InsertBallInput {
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
}

const BALL_SELECT_COLUMNS = `
  match_id AS "matchId",
  seq,
  innings,
  over_no AS "overNo",
  ball_no AS "ballNo",
  batter,
  non_striker AS "nonStriker",
  bowler,
  runs_bat AS "runsBat",
  extras,
  extra_type AS "extraType",
  is_wicket AS "isWicket",
  wicket_type AS "wicketType",
  innings_runs AS "inningsRuns",
  innings_wickets AS "inningsWickets",
  innings_legal_balls AS "inningsLegalBalls",
  commentary,
  commentary_source AS "commentarySource",
  created_at AS "createdAt"
`;

export async function getBallsSince(
  db: BallsQueryable,
  matchId: string,
  sinceSeq: number,
): Promise<BallRecord[]> {
  const result = await db.query<BallRecord>(
    `
    SELECT ${BALL_SELECT_COLUMNS}
    FROM balls
    WHERE match_id = $1 AND seq > $2
    ORDER BY seq ASC
    `,
    [matchId, sinceSeq],
  );
  return result.rows;
}

export async function getBallsSinceBatch(
  db: BallsQueryable,
  matchId: string,
  sinceSeq: number,
  limit: number,
): Promise<BallRecord[]> {
  const result = await db.query<BallRecord>(
    `
    SELECT ${BALL_SELECT_COLUMNS}
    FROM balls
    WHERE match_id = $1 AND seq > $2
    ORDER BY seq ASC
    LIMIT $3
    `,
    [matchId, sinceSeq, limit],
  );
  return result.rows;
}

export async function lockMatchForUpdate(
  client: BallsQueryable,
  matchId: string,
): Promise<MatchRow | null> {
  const result = await client.query<MatchRow>(
    `
    SELECT
      id,
      title,
      team_a AS "teamA",
      team_b AS "teamB",
      status,
      last_seq AS "lastSeq"
    FROM matches
    WHERE id = $1
    FOR UPDATE
    `,
    [matchId],
  );
  return result.rows[0] ?? null;
}

export async function getLatestBallSnapshot(
  client: BallsQueryable,
  matchId: string,
): Promise<BallSnapshot | null> {
  const result = await client.query<BallSnapshot>(
    `
    SELECT
      innings,
      over_no AS "overNo",
      ball_no AS "ballNo",
      batter,
      non_striker AS "nonStriker",
      bowler,
      runs_bat AS "runsBat",
      extras,
      extra_type AS "extraType",
      is_wicket AS "isWicket",
      wicket_type AS "wicketType",
      innings_runs AS "inningsRuns",
      innings_wickets AS "inningsWickets",
      innings_legal_balls AS "inningsLegalBalls"
    FROM balls
    WHERE match_id = $1
    ORDER BY seq DESC
    LIMIT 1
    `,
    [matchId],
  );
  return result.rows[0] ?? null;
}

export async function updateMatchLastSeq(
  client: BallsQueryable,
  matchId: string,
  lastSeq: number,
): Promise<void> {
  await client.query(
    'UPDATE matches SET last_seq = $2 WHERE id = $1',
    [matchId, lastSeq],
  );
}

export async function insertBall(
  client: BallsQueryable,
  input: InsertBallInput,
): Promise<BallRecord> {
  const result = await client.query<BallRecord>(
    `
    INSERT INTO balls (
      match_id,
      seq,
      innings,
      over_no,
      ball_no,
      batter,
      non_striker,
      bowler,
      runs_bat,
      extras,
      extra_type,
      is_wicket,
      wicket_type,
      innings_runs,
      innings_wickets,
      innings_legal_balls
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
    RETURNING ${BALL_SELECT_COLUMNS}
    `,
    [
      input.matchId,
      input.seq,
      input.innings,
      input.overNo,
      input.ballNo,
      input.batter,
      input.nonStriker,
      input.bowler,
      input.runsBat,
      input.extras,
      input.extraType,
      input.isWicket,
      input.wicketType,
      input.inningsRuns,
      input.inningsWickets,
      input.inningsLegalBalls,
    ],
  );

  const inserted = result.rows[0];
  if (!inserted) {
    throw new Error('Failed to insert ball');
  }
  return inserted;
}

export async function setBallCommentaryOnce(
  db: BallsQueryable,
  matchId: string,
  seq: number,
  commentary: string,
  source: CommentarySource = 'template',
): Promise<boolean> {
  const result = await db.query<{ seq: number }>(
    `
    UPDATE balls
    SET commentary = $3, commentary_source = $4
    WHERE match_id = $1 AND seq = $2 AND commentary IS NULL
    RETURNING seq
    `,
    [matchId, seq, commentary, source],
  );
  return result.rows.length > 0;
}

export const DEFAULT_PRUNE_BATCH_SIZE = 500;
export const DEFAULT_MAX_PRUNE_BATCHES = 20;

export async function pruneOldBallsInBatches(
  db: BallsQueryable,
  input: {
    matchId: string;
    retention: number;
    batchSize?: number;
    maxBatches?: number;
  },
): Promise<number> {
  const retention = Math.floor(input.retention);
  if (retention <= 0) {
    return 0;
  }

  const batchSize = Math.max(
    1,
    Math.floor(input.batchSize ?? DEFAULT_PRUNE_BATCH_SIZE),
  );
  const maxBatches = Math.max(
    1,
    Math.floor(input.maxBatches ?? DEFAULT_MAX_PRUNE_BATCHES),
  );

  const latestInningsResult = await db.query<{ innings: number }>(
    `
    SELECT innings
    FROM balls
    WHERE match_id = $1
    ORDER BY seq DESC
    LIMIT 1
    `,
    [input.matchId],
  );
  const currentInnings = latestInningsResult.rows[0]?.innings;
  if (currentInnings === undefined || currentInnings <= 1) {
    return 0;
  }

  const cutoffResult = await db.query<{ seq: number }>(
    `
    SELECT seq
    FROM balls
    WHERE match_id = $1
    ORDER BY seq DESC
    OFFSET $2
    LIMIT 1
    `,
    [input.matchId, retention - 1],
  );
  const cutoffSeq = cutoffResult.rows[0]?.seq;
  if (cutoffSeq === undefined) {
    return 0;
  }

  let totalDeleted = 0;
  for (let i = 0; i < maxBatches; i++) {
    const deletedResult = await db.query<{ seq: number }>(
      `
      WITH target AS (
        SELECT seq
        FROM balls
        WHERE match_id = $1
          AND seq < $2
          AND innings < $3
        ORDER BY seq ASC
        LIMIT $4
      )
      DELETE FROM balls b
      USING target t
      WHERE b.match_id = $1
        AND b.seq = t.seq
      RETURNING b.seq
      `,
      [input.matchId, cutoffSeq, currentInnings, batchSize],
    );
    const deleted = deletedResult.rows.length;
    totalDeleted += deleted;
    if (deleted < batchSize) {
      break;
    }
  }

  return totalDeleted;
}
