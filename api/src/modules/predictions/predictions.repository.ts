import type pg from 'pg';
import type { PredictionBucket } from './predictions.schema.js';

export interface PredictionsQueryable {
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: T[] }>;
}

export interface PredictionRow {
  id: number;
  userId: number;
  matchId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  points: number | null;
  createdAt: Date;
}

export interface PublicPrediction {
  id: number;
  userId: number;
  matchId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  points: number | null;
  createdAt: string;
}

export interface LeaderboardEntry {
  name: string;
  points: number;
}

export class DuplicatePredictionError extends Error {
  constructor() {
    super('Prediction already submitted for this over');
    this.name = 'DuplicatePredictionError';
  }
}

export function toPublicPrediction(row: PredictionRow): PublicPrediction {
  return {
    id: row.id,
    userId: row.userId,
    matchId: row.matchId,
    innings: row.innings,
    over: row.over,
    bucket: row.bucket,
    points: row.points,
    createdAt: row.createdAt.toISOString(),
  };
}

function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) {
    return false;
  }
  return (err as { code?: unknown }).code === '23505';
}

export async function insertPrediction(
  client: PredictionsQueryable,
  input: {
    userId: number;
    matchId: string;
    innings: number;
    overNo: number;
    bucket: PredictionBucket;
  },
): Promise<PredictionRow> {
  try {
    const result = await client.query<PredictionRow>(
      `
      INSERT INTO predictions (user_id, match_id, innings, over_no, bucket)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING
        id,
        user_id AS "userId",
        match_id AS "matchId",
        innings,
        over_no AS "over",
        bucket,
        points,
        created_at AS "createdAt"
      `,
      [input.userId, input.matchId, input.innings, input.overNo, input.bucket],
    );
    const row = result.rows[0];
    if (!row) {
      throw new Error('Failed to insert prediction');
    }
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new DuplicatePredictionError();
    }
    throw err;
  }
}

export async function getOverTotalRuns(
  client: PredictionsQueryable,
  matchId: string,
  innings: number,
  overNo: number,
): Promise<number> {
  const result = await client.query<{ runs: number }>(
    `
    SELECT COALESCE(SUM(runs_bat + extras), 0)::int AS runs
    FROM balls
    WHERE match_id = $1 AND innings = $2 AND over_no = $3
    `,
    [matchId, innings, overNo],
  );
  return result.rows[0]?.runs ?? 0;
}

export async function insertOverResult(
  client: PredictionsQueryable,
  matchId: string,
  innings: number,
  overNo: number,
  runs: number,
): Promise<void> {
  await client.query(
    `
    INSERT INTO over_results (match_id, innings, over_no, runs)
    VALUES ($1, $2, $3, $4)
    `,
    [matchId, innings, overNo, runs],
  );
}

export async function scoreOverPredictions(
  client: PredictionsQueryable,
  input: {
    matchId: string;
    innings: number;
    overNo: number;
    exactBucket: PredictionBucket;
    neighbourBuckets: PredictionBucket[];
  },
): Promise<void> {
  await client.query(
    `
    UPDATE predictions
    SET points = CASE
      WHEN bucket = $4 THEN 10
      WHEN bucket = ANY($5::text[]) THEN 3
      ELSE 0
    END
    WHERE match_id = $1
      AND innings = $2
      AND over_no = $3
      AND points IS NULL
    `,
    [
      input.matchId,
      input.innings,
      input.overNo,
      input.exactBucket,
      input.neighbourBuckets,
    ],
  );
}

export async function getMatchLeaderboard(
  db: PredictionsQueryable,
  matchId: string,
  limit = 50,
): Promise<LeaderboardEntry[]> {
  const result = await db.query<{ name: string; points: number }>(
    `
    SELECT
      u.name,
      COALESCE(SUM(p.points), 0)::int AS points
    FROM predictions p
    JOIN users u ON u.id = p.user_id
    WHERE p.match_id = $1
    GROUP BY u.id, u.name
    ORDER BY points DESC, MIN(p.created_at) ASC, u.id ASC
    LIMIT $2
    `,
    [matchId, limit],
  );
  return result.rows.map((row) => ({
    name: row.name,
    points: Number(row.points),
  }));
}
