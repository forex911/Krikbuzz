import { getWsBaseUrl } from './env';
import type { BallMessage, ConnectionStatus, HubMessage } from './types';

export const WS_BASE_BACKOFF_MS = 500;
export const WS_MAX_BACKOFF_MS = 10_000;
export const REPLAY_SETTLE_WINDOW_MS = 350;
export const TAB_HIDDEN_DISCONNECT_MS = 2 * 60 * 1000;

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
  hiddenDisconnectMs?: number;
  onStatusChange: (status: ConnectionStatus) => void;
  onMessage: (message: HubMessage, meta: { isReplay: boolean }) => void;
  prepareReconnect?: () => Promise<{
    sinceSeq: number;
    targetLastSeq?: number;
  } | null | undefined>;
  onReconnectAttempt?: (sinceSeq: number) => void;
}

export interface MatchSocketController {
  close: () => void;
}

export function connectMatchSocket(
  options: ConnectMatchSocketOptions,
): MatchSocketController {
  const hiddenDisconnectMs = Math.max(
    0,
    options.hiddenDisconnectMs ?? TAB_HIDDEN_DISCONNECT_MS,
  );
  let disposed = false;
  let pausedHidden = false;
  let socket: WebSocket | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let replaySettleTimer: ReturnType<typeof setTimeout> | null = null;
  let hiddenTimer: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;
  let hasConnectedOnce = false;
  let inReplayWindow = true;
  let replayTargetSeq = options.initialLastSeq;
  let openGeneration = 0;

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

  const clearHiddenTimer = (): void => {
    if (hiddenTimer !== null) {
      clearTimeout(hiddenTimer);
      hiddenTimer = null;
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
    if (ball.seq <= replayTargetSeq) {
      return true;
    }
    return inReplayWindow;
  };

  const scheduleReconnect = (): void => {
    if (disposed || pausedHidden || reconnectTimer !== null) {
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

  const launchSocketWithSince = (
    sinceSeq: number,
    isReconnect: boolean,
    gen: number,
  ): void => {
    if (disposed || pausedHidden || gen !== openGeneration) {
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      options.onStatusChange('offline');
      return;
    }

    if (isReconnect) {
      options.onReconnectAttempt?.(sinceSeq);
    }
    options.onStatusChange(isReconnect ? 'reconnecting' : 'connecting');

    const url = buildMatchWsUrl(options.matchId, sinceSeq);
    const ws = new WebSocket(url);
    socket = ws;

    ws.onopen = () => {
      if (disposed || pausedHidden || socket !== ws) {
        ws.close();
        return;
      }
      hasConnectedOnce = true;
      attempt = 0;
      armReplayWindow();
      options.onStatusChange('live');
    };

    ws.onmessage = (event) => {
      if (disposed || pausedHidden || socket !== ws) {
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
      if (disposed || pausedHidden) {
        return;
      }
      scheduleReconnect();
    };
  };

  const openSocket = (): void => {
    if (disposed || pausedHidden) {
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      options.onStatusChange('offline');
      return;
    }

    const gen = ++openGeneration;
    const isReconnect = hasConnectedOnce;

    if (isReconnect && options.prepareReconnect) {
      options.onStatusChange('reconnecting');
      void options
        .prepareReconnect()
        .then((prep) => {
          if (prep?.targetLastSeq !== undefined) {
            replayTargetSeq = Math.max(replayTargetSeq, prep.targetLastSeq);
          }
          launchSocketWithSince(
            prep?.sinceSeq ?? options.getHighestSeq(),
            true,
            gen,
          );
        })
        .catch(() => {
          launchSocketWithSince(options.getHighestSeq(), true, gen);
        });
      return;
    }

    launchSocketWithSince(options.getHighestSeq(), isReconnect, gen);
  };

  const closeForHiddenTab = (): void => {
    if (
      disposed ||
      pausedHidden ||
      (typeof document !== 'undefined' && document.visibilityState !== 'hidden')
    ) {
      return;
    }
    pausedHidden = true;
    hasConnectedOnce = true;
    openGeneration++;
    clearTimers();
    if (socket) {
      const closing = socket;
      socket = null;
      closing.close();
    }
    options.onStatusChange('reconnecting');
  };

  const handleVisibilityChange = (): void => {
    if (disposed || typeof document === 'undefined') {
      return;
    }
    if (document.visibilityState === 'hidden') {
      if (!pausedHidden && hiddenTimer === null && hiddenDisconnectMs > 0) {
        hiddenTimer = setTimeout(() => {
          hiddenTimer = null;
          closeForHiddenTab();
        }, hiddenDisconnectMs);
      }
      return;
    }

    // Returned to visible tab: cancel pending close or reconnect immediately.
    clearHiddenTimer();
    if (pausedHidden) {
      pausedHidden = false;
      attempt = 0;
      openSocket();
    }
  };

  const handleOnline = (): void => {
    if (disposed || pausedHidden) return;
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
      const closing = socket;
      socket = null;
      closing.close();
    }
    options.onStatusChange('offline');
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  openSocket();

  return {
    close(): void {
      disposed = true;
      openGeneration++;
      clearTimers();
      clearHiddenTimer();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (socket) {
        const closing = socket;
        socket = null;
        closing.close();
      }
    },
  };
}
