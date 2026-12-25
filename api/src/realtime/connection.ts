import { WebSocket } from 'ws';
import type { BallMessage } from '../modules/balls/ball.serializer.js';

export const MAX_LIVE_BUFFER_BYTES = 1024 * 1024;
export const MAX_REPLAY_QUEUE_ITEMS = 500;

export interface CommentaryMessage {
  type: 'commentary';
  ballSeq: number;
  text: string;
}

export interface ChatHubMessage {
  type: 'chat';
  message: {
    id: number;
    name: string;
    text: string;
    createdAt: string;
  };
}

export interface LeaderboardMessage {
  type: 'leaderboard';
  entries: Array<{
    name: string;
    points: number;
  }>;
}

export type HubMessage =
  | BallMessage
  | CommentaryMessage
  | ChatHubMessage
  | LeaderboardMessage;

export interface QueuedMessage {
  type: HubMessage['type'];
  seq?: number;
  payload: string;
}

export interface RealtimeSocket {
  readonly readyState: number;
  readonly bufferedAmount: number;
  send(data: string, cb?: (err?: Error) => void): void;
  close(code?: number, reason?: string): void;
  terminate(): void;
  ping(): void;
}

export interface ConnectionOptions {
  socket: RealtimeSocket;
  sinceSeq: number;
  maxLiveBufferBytes?: number;
  maxReplayQueueItems?: number;
  onRemove: () => void;
}

export class RealtimeConnection {
  private readonly socket: RealtimeSocket;
  private readonly maxLiveBufferBytes: number;
  private readonly maxReplayQueueItems: number;
  private readonly onRemove: () => void;
  private readonly buffer: QueuedMessage[] = [];
  private mode: 'buffering' | 'live' = 'buffering';
  private lastSentSeq: number;
  private alive = true;
  private closed = false;

  constructor(options: ConnectionOptions) {
    this.socket = options.socket;
    this.lastSentSeq = options.sinceSeq;
    this.maxLiveBufferBytes = options.maxLiveBufferBytes ?? MAX_LIVE_BUFFER_BYTES;
    this.maxReplayQueueItems = options.maxReplayQueueItems ?? MAX_REPLAY_QUEUE_ITEMS;
    this.onRemove = options.onRemove;
  }

  getMode(): 'buffering' | 'live' {
    return this.mode;
  }

  getLastSentSeq(): number {
    return this.lastSentSeq;
  }

  isClosed(): boolean {
    return this.closed;
  }

  isAlive(): boolean {
    return this.alive;
  }

  markAlive(): void {
    this.alive = true;
  }

  markForPing(): void {
    this.alive = false;
  }

  markDisconnected(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.buffer.length = 0;
    this.onRemove();
  }

  closeWithCode(code: number, reason: string): void {
    if (this.closed) {
      return;
    }
    this.markDisconnected();
    if (
      this.socket.readyState === WebSocket.OPEN ||
      this.socket.readyState === WebSocket.CONNECTING
    ) {
      this.socket.close(code, reason);
    }
  }

  terminate(): void {
    this.markDisconnected();
    this.socket.terminate();
  }

  pingIfOpen(): void {
    if (!this.closed && this.socket.readyState === WebSocket.OPEN) {
      this.socket.ping();
    }
  }

  enqueueOrSend(message: QueuedMessage): void {
    if (this.closed || this.socket.readyState !== WebSocket.OPEN) {
      return;
    }

    if (this.mode === 'buffering') {
      if (this.buffer.length >= this.maxReplayQueueItems) {
        this.closeWithCode(1013, 'Slow client');
        return;
      }
      this.buffer.push(message);
      return;
    }

    if (this.socket.bufferedAmount > this.maxLiveBufferBytes) {
      this.closeWithCode(1013, 'Slow client');
      return;
    }

    // Deduplicate strictly by seq for ball messages; non-ball messages always deliver.
    if (message.type === 'ball' && message.seq !== undefined) {
      if (message.seq <= this.lastSentSeq) {
        return;
      }
      this.lastSentSeq = message.seq;
    }

    this.socket.send(message.payload);

    if (this.socket.bufferedAmount > this.maxLiveBufferBytes) {
      this.closeWithCode(1013, 'Slow client');
    }
  }

  async sendReplayBatch(balls: BallMessage[]): Promise<void> {
    if (balls.length === 0 || this.closed || this.socket.readyState !== WebSocket.OPEN) {
      return;
    }

    const flushes: Promise<void>[] = [];

    for (const ball of balls) {
      if (this.closed || this.socket.readyState !== WebSocket.OPEN) {
        return;
      }
      if (ball.seq <= this.lastSentSeq) {
        continue;
      }
      this.lastSentSeq = ball.seq;
      const payload = JSON.stringify(ball);
      flushes.push(
        new Promise<void>((resolve) => {
          this.socket.send(payload, () => resolve());
        }),
      );
    }

    await Promise.all(flushes);
  }

  flushBufferAndGoLive(): void {
    if (this.closed || this.socket.readyState !== WebSocket.OPEN) {
      return;
    }

    while (this.buffer.length > 0) {
      const item = this.buffer.shift();
      if (!item) {
        continue;
      }
      if (item.type === 'ball' && item.seq !== undefined) {
        if (item.seq <= this.lastSentSeq) {
          continue;
        }
        this.lastSentSeq = item.seq;
      }
      if (this.socket.readyState !== WebSocket.OPEN) {
        this.markDisconnected();
        return;
      }
      this.socket.send(item.payload);
    }

    this.mode = 'live';
  }
}
