import { getWsBaseUrl } from './env';
import type { BallMessage, ConnectionStatus, HubMessage } from './types';

export const WS_BASE_BACKOFF_MS = 500;
export const WS_MAX_BACKOFF_MS = 10_000;
export const REPLAY_SETTLE_WINDOW_MS = 350;

export function calculateBackoffDelayMs(
  attempt: number,
  rng: () => number = Math.random,
): number {
  const exp = Math.min(WS_MAX_BACKOFF_MS, WS_BASE_BACKOFF_MS * 2 ** Math.max(0, attempt));
  // Full-ish centered jitter (0.75x..1.25x) clamped within [250, 12500]
  const jittered = Math.round(exp * (0.75 + 0.5 * rng()));
  return Math.max(250, jittered);
}

export function buildMatchWsUrl(matchId: string, sinceSeq: number): string {
  const base = getWsBaseUrl();
  const separator = base.includes('?') ? '&' : '?';
  return `${base}${separator}matchId=${encodeURIComponent(matchId)}&since=${Math.max(0, Math.floor(sinceSeq))}`;
}

export interface ConnectMatchSocketOptions {
  matchId: string;
  initialLastSeq: number;
  getHighestSeq: () => number;
  onStatusChange: (status: ConnectionStatus) => void;
  onMessage: (message: HubMessage, meta: { isReplay: boolean }) => void;
  onReconnectAttempt?: (sinceSeq: number) => void;
}

export interface MatchSocketController {
  close: () => void;
}

export function connectMatchSocket(
  options: ConnectMatchSocketOptions,
): MatchSocketController {
  let disposed = false;
  let socket: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let replaySettleTimer: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;
  let hasConnectedOnce = false;
  let inReplayWindow = true;

  const clearTimers = (): void => {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (replaySettleTimer !== null) {
      clearTimeout(replaySettleTimer);
      replaySettleTimer = null;
    }
  };

  const armReplayWindow = (): void => {
    inReplayWindow = true;
    if (replaySettleTimer !== null) {
      clearTimeout(replaySettleTimer);
    }
    replaySettleTimer = setTimeout(() => {
      inReplayWindow = false;
      replaySettleTimer = null;
    }, REPLAY_SETTLE_WINDOW_MS);
  };

  const isBallHistory = (ball: BallMessage): boolean => {
    if (ball.seq <= options.initialLastSeq) {
      return true;
    }
    return inReplayWindow;
  };

  const scheduleReconnect = (): void => {
    if (disposed || reconnectTimer !== null) {
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      options.onStatusChange('offline');
      return;
    }

    options.onStatusChange('reconnecting');
    const delayMs = calculateBackoffDelayMs(attempt);
    attempt++;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      openSocket();
    }, delayMs);
  };

  const openSocket = (): void => {
    if (disposed) {
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      options.onStatusChange('offline');
      return;
    }

    const sinceSeq = options.getHighestSeq();
    if (hasConnectedOnce) {
      options.onReconnectAttempt?.(sinceSeq);
    }
    options.onStatusChange(hasConnectedOnce ? 'reconnecting' : 'connecting');

    const url = buildMatchWsUrl(options.matchId, sinceSeq);
    const ws = new WebSocket(url);
    socket = ws;

    ws.onopen = () => {
      if (disposed || socket !== ws) {
        ws.close();
        return;
      }
      hasConnectedOnce = true;
      attempt = 0;
      armReplayWindow();
      options.onStatusChange('live');
    };

    ws.onmessage = (event) => {
      if (disposed || socket !== ws) {
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (typeof parsed !== 'object' || parsed === null) {
        return;
      }
      const message = parsed as HubMessage;
      if (message.type === 'ball') {
        const isReplay = isBallHistory(message);
        if (inReplayWindow) {
          armReplayWindow();
        }
        options.onMessage(message, { isReplay });
        return;
      }
      options.onMessage(message, { isReplay: false });
    };

    ws.onerror = () => {
      // Browser always fires onclose right after onerror.
    };

    ws.onclose = () => {
      if (socket === ws) {
        socket = null;
      }
      if (disposed) {
        return;
      }
      scheduleReconnect();
    };
  };

  const handleOnline = (): void => {
    if (disposed) return;
    if (socket === null) {
      clearTimers();
      attempt = 0;
      openSocket();
    }
  };

  const handleOffline = (): void => {
    if (disposed) return;
    clearTimers();
    if (socket) {
      socket.close();
      socket = null;
    }
    options.onStatusChange('offline');
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
  }

  openSocket();

  return {
    close(): void {
      disposed = true;
      clearTimers();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
      if (socket) {
        socket.close();
        socket = null;
      }
    },
  };
}
