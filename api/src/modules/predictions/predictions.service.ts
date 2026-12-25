import type { DbPool } from '../../db/pool.js';
import { AppError } from '../../http/middleware/errors.js';
import { deriveMatchStateSummary } from '../../simulator/engine.js';
import { MatchQueue } from '../balls/ball.queue.js';
import {
  getLatestBallSnapshot,
  lockMatchForUpdate,
} from '../balls/balls.repository.js';
import { matchExists } from '../matches/matches.repository.js';
import {
  DuplicatePredictionError,
  getMatchLeaderboard,
  getOverTotalRuns,
  insertOverResult,
  insertPrediction,
  scoreOverPredictions,
  toPublicPrediction,
  type LeaderboardEntry,
  type PredictionsQueryable,
  type PublicPrediction,
} from './predictions.repository.js';
import {
  getBucketForRuns,
  getNeighbourBuckets,
  type CreatePredictionInput,
} from './predictions.schema.js';

export interface PredictionsService {
  placePrediction(
    userId: number,
    matchId: string,
    input: CreatePredictionInput,
  ): Promise<PublicPrediction>;
  getLeaderboard(matchId: string): Promise<LeaderboardEntry[]>;
}

export async function scoreCompletedOverInTx(
  client: PredictionsQueryable,
  params: { matchId: string; innings: number; overNo: number },
): Promise<void> {
  const overRuns = await getOverTotalRuns(
    client,
    params.matchId,
    params.innings,
    params.overNo,
  );
  await insertOverResult(
    client,
    params.matchId,
    params.innings,
    params.overNo,
    overRuns,
  );

  const exactBucket = getBucketForRuns(overRuns);
  const neighbourBuckets = getNeighbourBuckets(exactBucket);
  await scoreOverPredictions(client, {
    matchId: params.matchId,
    innings: params.innings,
    overNo: params.overNo,
    exactBucket,
    neighbourBuckets,
  });
}

export function createPredictionsService(deps: {
  pool: DbPool;
}): PredictionsService {
  return {
    async placePrediction(
      userId: number,
      matchId: string,
      input: CreatePredictionInput,
    ): Promise<PublicPrediction> {
      const client = await deps.pool.connect();
      try {
        await client.query('BEGIN');

        // Lock the match row so a concurrent first ball of the over cannot slip in before this insert.
        const match = await lockMatchForUpdate(client, matchId);
        if (!match) {
          throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
        }
        if (match.status === 'finished') {
          throw new AppError(409, 'MATCH_FINISHED', 'Match has already finished');
        }

        const lastBall = await getLatestBallSnapshot(client, matchId);
        const { openOver } = deriveMatchStateSummary(
          { teamA: match.teamA, teamB: match.teamB },
          lastBall,
        );

        if (input.innings !== openOver.innings || input.over !== openOver.overNo) {
          throw new AppError(
            409,
            'OVER_NOT_OPEN',
            `Only over ${openOver.overNo} of innings ${openOver.innings} is open for predictions`,
          );
        }

        const created = await insertPrediction(client, {
          userId,
          matchId,
          innings: input.innings,
          overNo: input.over,
          bucket: input.bucket,
        });

        await client.query('COMMIT');
        return toPublicPrediction(created);
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        if (err instanceof DuplicatePredictionError) {
          throw new AppError(
            409,
            'PREDICTION_EXISTS',
            'Prediction already submitted for this over',
          );
        }
        throw err;
      } finally {
        client.release();
      }
    },

    async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
      const exists = await matchExists(deps.pool, matchId);
      if (!exists) {
        throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
      }
      return getMatchLeaderboard(deps.pool, matchId);
    },
  };
}

export function createLeaderboardPublisher(deps: {
  predictionsService: PredictionsService;
  broadcast: (
    matchId: string,
    message: { type: 'leaderboard'; entries: LeaderboardEntry[] },
  ) => void;
  onError?: (err: unknown) => void;
}): (matchId: string) => void {
  const queue = new MatchQueue();
  const onError =
    deps.onError ??
    ((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Leaderboard broadcast failed:', message);
    });

  return (matchId: string): void => {
    // Run on a separate queue after ball broadcast so leaderboard queries never delay balls.
    void queue
      .enqueue(matchId, async () => {
        const entries = await deps.predictionsService.getLeaderboard(matchId);
        deps.broadcast(matchId, { type: 'leaderboard', entries });
      })
      .catch(onError);
  };
}
