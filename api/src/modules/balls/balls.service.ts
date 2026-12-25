import type { DbPool } from '../../db/pool.js';
import { AppError } from '../../http/middleware/errors.js';
import {
  applyDelivery,
  deriveNextBallContext,
  generateDelivery,
} from '../../simulator/engine.js';
import { matchExists } from '../matches/matches.repository.js';
import { scoreCompletedOverInTx } from '../predictions/predictions.service.js';
import { MatchQueue } from './ball.queue.js';
import { serializeBall, type BallMessage, type WicketType } from './ball.serializer.js';
import {
  getBallsSince,
  getLatestBallSnapshot,
  insertBall,
  lockMatchForUpdate,
  updateMatchLastSeq,
  type BallsQueryable,
} from './balls.repository.js';

export interface BallCommittedEvent {
  matchId: string;
  ball: BallMessage;
  wicketType: WicketType;
  overEnded: boolean;
  inningsEnded: boolean;
  overScored: boolean;
  innings: number;
  overNo: number;
}

export type BallCommittedHook = (event: BallCommittedEvent) => void;

export type ScoreOverInTx = (
  client: BallsQueryable,
  params: { matchId: string; innings: number; overNo: number },
) => Promise<void>;

export interface BallsService {
  listBallsSince(matchId: string, sinceSeq: number): Promise<BallMessage[]>;
  bowlNextBall(matchId: string): Promise<BallMessage>;
  onBallCommitted(hook: BallCommittedHook): () => void;
}

export function createBallsService(deps: {
  pool: DbPool;
  queue?: MatchQueue;
  scoreOverInTx?: ScoreOverInTx;
  rng?: () => number;
}): BallsService {
  const queue = deps.queue ?? new MatchQueue();
  const scoreOver = deps.scoreOverInTx ?? scoreCompletedOverInTx;
  const rng = deps.rng ?? Math.random;
  const afterCommitHooks = new Set<BallCommittedHook>();

  return {
    onBallCommitted(hook: BallCommittedHook): () => void {
      afterCommitHooks.add(hook);
      return () => {
        afterCommitHooks.delete(hook);
      };
    },

    async listBallsSince(matchId: string, sinceSeq: number): Promise<BallMessage[]> {
      const exists = await matchExists(deps.pool, matchId);
      if (!exists) {
        throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
      }

      const rows = await getBallsSince(deps.pool, matchId, sinceSeq);
      return rows.map(serializeBall);
    },

    bowlNextBall(matchId: string): Promise<BallMessage> {
      return queue.enqueue(matchId, async () => {
        const client = await deps.pool.connect();
        let committedEvent: BallCommittedEvent;

        try {
          await client.query('BEGIN');

          const match = await lockMatchForUpdate(client, matchId);
          if (!match) {
            throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
          }
          if (match.status === 'finished') {
            throw new AppError(409, 'MATCH_FINISHED', 'Match has already finished');
          }

          const lastBall = await getLatestBallSnapshot(client, matchId);
          const ctx = deriveNextBallContext(lastBall);
          const applied = applyDelivery(ctx, generateDelivery(rng));
          const nextSeq = match.lastSeq + 1;

          await updateMatchLastSeq(client, matchId, nextSeq);

          const inserted = await insertBall(client, {
            matchId,
            seq: nextSeq,
            innings: applied.innings,
            overNo: applied.overNo,
            ballNo: applied.ballNo,
            batter: applied.batter,
            nonStriker: applied.nonStriker,
            bowler: applied.bowler,
            runsBat: applied.runsBat,
            extras: applied.extras,
            extraType: applied.extraType,
            isWicket: applied.isWicket,
            wicketType: applied.wicketType,
            inningsRuns: applied.inningsRuns,
            inningsWickets: applied.inningsWickets,
            inningsLegalBalls: applied.inningsLegalBalls,
          });

          const overScored = applied.overEnded || applied.inningsEnded;
          if (overScored) {
            await scoreOver(client, {
              matchId,
              innings: applied.innings,
              overNo: applied.overNo,
            });
          }

          await client.query('COMMIT');

          committedEvent = {
            matchId,
            ball: serializeBall(inserted),
            wicketType: applied.wicketType,
            overEnded: applied.overEnded,
            inningsEnded: applied.inningsEnded,
            overScored,
            innings: applied.innings,
            overNo: applied.overNo,
          };
        } catch (err) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw err;
        } finally {
          client.release();
        }

        // Run after-commit hooks synchronously inside the serial queue slot so broadcasts stay in strict seq order.
        for (const hook of afterCommitHooks) {
          try {
            hook(committedEvent);
          } catch (err) {
            console.error('After-commit ball hook failed:', err);
          }
        }

        return committedEvent.ball;
      });
    },
  };
}
