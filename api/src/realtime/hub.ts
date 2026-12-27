import type { Server } from 'node:http';
import { WebSocketServer } from 'ws';
import { z } from 'zod';
import { getBallsSinceBatch, type BallsQueryable } from '../modules/balls/balls.repository.js';
import {
  getMatchMeta,
  type MatchesDb,
  type MatchMeta,
} from '../modules/matches/matches.repository.js';
import {
  RealtimeConnection,
  type HubMessage,
  type QueuedMessage,
} from './connection.js';
import { replayMatchBalls, type FetchReplayBatch } from './replay.js';

const DEFAULT_HEARTBEAT_INTERVAL_MS = 30_000;

const wsQuerySchema = z.object({
  matchId: z.string().trim().min(1, 'matchId is required'),
  since: z
    .union([z.string(), z.undefined()])
    .transform((value, ctx) => {
      if (value === undefined || value === '') {
        return 0;
      }
      if (!/^\d+$/.test(value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'since must be a non-negative integer',
        });
        return z.NEVER;
      }
      const parsed = Number(value);
      if (!Number.isSafeInteger(parsed)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'since must be a safe integer',
        });
        return z.NEVER;
      }
      return parsed;
    }),
});

export interface RealtimeHub {
  broadcast(matchId: string, message: HubMessage): void;
  getClientCount(matchId?: string): number;
  isHeartbeatActive(): boolean;
  close(): Promise<void>;
}

export interface CreateRealtimeHubDeps {
  server: Server;
  db: MatchesDb & BallsQueryable;
  heartbeatIntervalMs?: number;
  maxLiveBufferBytes?: number;
  maxReplayQueueItems?: number;
  replayBatchSize?: number;
  checkMatchExists?: (matchId: string) => Promise<boolean>;
  fetchMatchMeta?: (matchId: string) => Promise<MatchMeta | null>;
  fetchReplayBatch?: FetchReplayBatch;
  onMatchClientConnect?: (matchId: string) => void;
}

export function parseWsConnectQuery(
  rawUrl: string | undefined,
): { matchId: string; since: number } | null {
  try {
    const url = new URL(rawUrl ?? '/ws', 'http://localhost');
    const parsed = wsQuerySchema.safeParse({
      matchId: url.searchParams.get('matchId') ?? undefined,
      since: url.searchParams.get('since') ?? undefined,
    });
    if (!parsed.success) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

export function createRealtimeHub(deps: CreateRealtimeHubDeps): RealtimeHub {
  const wss = new WebSocketServer({ server: deps.server, path: '/ws' });
  const rooms = new Map<string, Set<RealtimeConnection>>();
  const fetchMeta =
    deps.fetchMatchMeta ?? ((id) => getMatchMeta(deps.db, id));
  const fetchBatch =
    deps.fetchReplayBatch ??
    ((id, afterSeq, limit) => getBallsSinceBatch(deps.db, id, afterSeq, limit));
  const heartbeatIntervalMs =
    deps.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
  let heartbeat: NodeJS.Timeout | null = null;

  const stopHeartbeatIfEmpty = (): void => {
    if (rooms.size === 0 && heartbeat !== null) {
      clearInterval(heartbeat);
      heartbeat = null;
    }
  };

  const startHeartbeatIfNeeded = (): void => {
    if (heartbeat !== null || rooms.size === 0) {
      return;
    }
    heartbeat = setInterval(() => {
      for (const room of rooms.values()) {
        for (const conn of [...room]) {
          if (!conn.isAlive()) {
            conn.terminate();
            continue;
          }
          conn.markForPing();
          conn.pingIfOpen();
        }
      }
    }, heartbeatIntervalMs);
    heartbeat.unref();
  };

  const removeFromRoom = (matchId: string, conn: RealtimeConnection): void => {
    const room = rooms.get(matchId);
    if (!room) {
      return;
    }
    room.delete(conn);
    if (room.size === 0) {
      rooms.delete(matchId);
      stopHeartbeatIfEmpty();
    }
  };

  wss.on('connection', (ws, req) => {
    const query = parseWsConnectQuery(req.url);
    if (!query) {
      ws.close(1008, 'Invalid matchId or since parameter');
      return;
    }

    const { matchId, since } = query;
    let room = rooms.get(matchId);
    if (!room) {
      room = new Set<RealtimeConnection>();
      rooms.set(matchId, room);
    }

    // Register in buffering mode synchronously before awaiting DB checks/replay.
    const conn = new RealtimeConnection({
      socket: ws,
      sinceSeq: since,
      ...(deps.maxLiveBufferBytes !== undefined
        ? { maxLiveBufferBytes: deps.maxLiveBufferBytes }
        : {}),
      ...(deps.maxReplayQueueItems !== undefined
        ? { maxReplayQueueItems: deps.maxReplayQueueItems }
        : {}),
      onRemove: () => removeFromRoom(matchId, conn),
    });
    room.add(conn);
    startHeartbeatIfNeeded();
    deps.onMatchClientConnect?.(matchId);

    ws.on('pong', () => {
      conn.markAlive();
    });

    ws.on('close', () => {
      conn.markDisconnected();
    });

    ws.on('error', (err) => {
      console.error(`WebSocket error for match "${matchId}":`, err.message);
      conn.markDisconnected();
    });

    void (async () => {
      try {
        let shouldReplay = true;
        if (deps.checkMatchExists) {
          const exists = await deps.checkMatchExists(matchId);
          if (!exists) {
            conn.closeWithCode(1008, 'Unknown match');
            return;
          }
        } else {
          const meta = await fetchMeta(matchId);
          if (!meta) {
            conn.closeWithCode(1008, 'Unknown match');
            return;
          }
          // Skip hitting `balls` when the client is already at or ahead of `lastSeq`.
          if (since >= meta.lastSeq) {
            shouldReplay = false;
          }
        }

        if (shouldReplay) {
          await replayMatchBalls({
            conn,
            matchId,
            sinceSeq: since,
            ...(deps.replayBatchSize !== undefined
              ? { batchSize: deps.replayBatchSize }
              : {}),
            fetchBatch,
          });
        }

        conn.flushBufferAndGoLive();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`WebSocket replay failed for match "${matchId}":`, message);
        conn.closeWithCode(1011, 'Replay failed');
      }
    })();
  });

  wss.on('close', () => {
    if (heartbeat !== null) {
      clearInterval(heartbeat);
      heartbeat = null;
    }
  });

  return {
    broadcast(matchId: string, message: HubMessage): void {
      const room = rooms.get(matchId);
      if (!room || room.size === 0) {
        return;
      }

      // Serialize once per broadcast for all clients in the match room.
      const payload = JSON.stringify(message);
      const queued: QueuedMessage =
        message.type === 'ball'
          ? { type: message.type, seq: message.seq, payload }
          : { type: message.type, payload };

      for (const conn of [...room]) {
        conn.enqueueOrSend(queued);
      }
    },

    getClientCount(matchId?: string): number {
      if (matchId !== undefined) {
        return rooms.get(matchId)?.size ?? 0;
      }
      let total = 0;
      for (const room of rooms.values()) {
        total += room.size;
      }
      return total;
    },

    isHeartbeatActive(): boolean {
      return heartbeat !== null;
    },

    async close(): Promise<void> {
      if (heartbeat !== null) {
        clearInterval(heartbeat);
        heartbeat = null;
      }
      for (const room of rooms.values()) {
        for (const conn of [...room]) {
          conn.terminate();
        }
      }
      rooms.clear();
      await new Promise<void>((resolve) => {
        wss.close(() => resolve());
      });
    },
  };
}
