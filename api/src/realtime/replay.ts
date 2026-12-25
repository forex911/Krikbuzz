import { serializeBall, type BallRecord } from '../modules/balls/ball.serializer.js';
import type { RealtimeConnection } from './connection.js';

export const DEFAULT_REPLAY_BATCH_SIZE = 200;

export type FetchReplayBatch = (
  matchId: string,
  afterSeq: number,
  limit: number,
) => Promise<BallRecord[]>;

export async function replayMatchBalls(options: {
  conn: RealtimeConnection;
  matchId: string;
  sinceSeq: number;
  batchSize?: number;
  fetchBatch: FetchReplayBatch;
}): Promise<void> {
  const batchSize = options.batchSize ?? DEFAULT_REPLAY_BATCH_SIZE;
  let cursorSeq = options.sinceSeq;

  while (!options.conn.isClosed()) {
    const rows = await options.fetchBatch(options.matchId, cursorSeq, batchSize);
    if (rows.length === 0) {
      break;
    }

    await options.conn.sendReplayBatch(rows.map(serializeBall));

    const lastRow = rows[rows.length - 1];
    if (!lastRow) {
      break;
    }
    cursorSeq = lastRow.seq;

    if (rows.length < batchSize) {
      break;
    }
  }
}
