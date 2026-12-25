import type pg from 'pg';
import type { WicketType } from '../balls/ball.serializer.js';

export interface AiQueryable {
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: T[] }>;
}

export interface InningsScoreFact {
  inningsRuns: number;
  inningsWickets: number;
  inningsLegalBalls: number;
}

export interface TopScorerFact {
  batter: string;
  runs: number;
  balls: number;
}

export interface TopWicketTakerFact {
  bowler: string;
  wickets: number;
}

export interface BatterRunsFact {
  batter: string;
  runs: number;
  balls: number;
  out: boolean;
}

export interface OverRunsFact {
  runs: number;
  deliveries: number;
  legalBalls: number;
}

export interface LastWicketFact {
  batter: string;
  wicketType: WicketType;
  bowler: string;
  overNo: number;
  ballNo: number;
  inningsRuns: number;
  inningsWickets: number;
}

export async function getLatestInningsNumber(
  db: AiQueryable,
  matchId: string,
): Promise<number> {
  const result = await db.query<{ innings: number }>(
    `
    SELECT innings
    FROM balls
    WHERE match_id = $1
    ORDER BY seq DESC
    LIMIT 1
    `,
    [matchId],
  );
  return result.rows[0]?.innings ?? 1;
}

export async function getInningsScoreFact(
  db: AiQueryable,
  matchId: string,
  innings: number,
): Promise<InningsScoreFact | null> {
  const result = await db.query<InningsScoreFact>(
    `
    SELECT
      innings_runs AS "inningsRuns",
      innings_wickets AS "inningsWickets",
      innings_legal_balls AS "inningsLegalBalls"
    FROM balls
    WHERE match_id = $1 AND innings = $2
    ORDER BY seq DESC
    LIMIT 1
    `,
    [matchId, innings],
  );
  return result.rows[0] ?? null;
}

export async function getTopScorerFact(
  db: AiQueryable,
  matchId: string,
  innings: number,
): Promise<TopScorerFact | null> {
  const result = await db.query<TopScorerFact>(
    `
    SELECT
      batter,
      SUM(runs_bat)::int AS runs,
      COUNT(*) FILTER (WHERE extra_type IS DISTINCT FROM 'wide')::int AS balls
    FROM balls
    WHERE match_id = $1 AND innings = $2
    GROUP BY batter
    ORDER BY runs DESC, balls ASC, batter ASC
    LIMIT 1
    `,
    [matchId, innings],
  );
  return result.rows[0] ?? null;
}

export async function getTopWicketTakerFact(
  db: AiQueryable,
  matchId: string,
  innings: number,
): Promise<TopWicketTakerFact | null> {
  const result = await db.query<TopWicketTakerFact>(
    `
    SELECT
      bowler,
      COUNT(*)::int AS wickets
    FROM balls
    WHERE match_id = $1
      AND innings = $2
      AND is_wicket = true
      AND wicket_type <> 'runout'
    GROUP BY bowler
    ORDER BY wickets DESC, bowler ASC
    LIMIT 1
    `,
    [matchId, innings],
  );
  return result.rows[0] ?? null;
}

export async function findBatterRunsFacts(
  db: AiQueryable,
  matchId: string,
  innings: number,
  batterQuery: string,
): Promise<BatterRunsFact[]> {
  const escaped = batterQuery.replace(/[\\%_]/g, '\\$&');
  const result = await db.query<BatterRunsFact>(
    `
    SELECT
      batter,
      SUM(runs_bat)::int AS runs,
      COUNT(*) FILTER (WHERE extra_type IS DISTINCT FROM 'wide')::int AS balls,
      BOOL_OR(is_wicket) AS out
    FROM balls
    WHERE match_id = $1
      AND innings = $2
      AND batter ILIKE $3 ESCAPE '\\'
    GROUP BY batter
    ORDER BY runs DESC, batter ASC
    `,
    [matchId, innings, `%${escaped}%`],
  );
  return result.rows;
}

export async function getOverRunsFact(
  db: AiQueryable,
  matchId: string,
  innings: number,
  overNo: number,
): Promise<OverRunsFact> {
  const result = await db.query<OverRunsFact>(
    `
    SELECT
      COALESCE(SUM(runs_bat + extras), 0)::int AS runs,
      COUNT(*)::int AS deliveries,
      COUNT(*) FILTER (WHERE extra_type IS NULL)::int AS "legalBalls"
    FROM balls
    WHERE match_id = $1 AND innings = $2 AND over_no = $3
    `,
    [matchId, innings, overNo],
  );
  return result.rows[0] ?? { runs: 0, deliveries: 0, legalBalls: 0 };
}

export async function getLastWicketFact(
  db: AiQueryable,
  matchId: string,
  innings: number,
): Promise<LastWicketFact | null> {
  const result = await db.query<LastWicketFact>(
    `
    SELECT
      batter,
      wicket_type AS "wicketType",
      bowler,
      over_no AS "overNo",
      ball_no AS "ballNo",
      innings_runs AS "inningsRuns",
      innings_wickets AS "inningsWickets"
    FROM balls
    WHERE match_id = $1 AND innings = $2 AND is_wicket = true
    ORDER BY seq DESC
    LIMIT 1
    `,
    [matchId, innings],
  );
  return result.rows[0] ?? null;
}
