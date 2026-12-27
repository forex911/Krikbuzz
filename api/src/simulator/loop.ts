const DEFAULT_INTERVAL_MS = 2_500;
const DEFAULT_MATCH_ID = 'demo';

export interface SimulatorLoop {
  start(): void;
  stop(): Promise<void>;
  notifyActivity(): void;
  isPaused(): boolean;
}

export function createSimulatorLoop(deps: {
  bowlNextBall: (matchId: string) => Promise<unknown>;
  matchId?: string;
  intervalMs?: number;
  idleTimeoutMs?: number;
  hasActiveClients?: () => boolean;
  now?: () => number;
  onPause?: () => void;
  onResume?: () => void;
  onError?: (err: unknown) => void;
}): SimulatorLoop {
  const matchId = deps.matchId ?? DEFAULT_MATCH_ID;
  const intervalMs = deps.intervalMs ?? DEFAULT_INTERVAL_MS;
  const idleTimeoutMs = Math.max(0, deps.idleTimeoutMs ?? 0);
  const hasActiveClients = deps.hasActiveClients ?? (() => true);
  const now = deps.now ?? Date.now;
  const onError =
    deps.onError ??
    ((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Simulator error for match "${matchId}":`, message);
    });

  let running = false;
  let paused = false;
  let timer: NodeJS.Timeout | null = null;
  let inFlight: Promise<void> | null = null;
  let lastActivityAt = now();
  let lastBallCompletedAt = 0;

  const isActive = (): boolean => {
    if (idleTimeoutMs === 0) {
      return true;
    }
    if (hasActiveClients()) {
      return true;
    }
    return now() - lastActivityAt < idleTimeoutMs;
  };

  const clearTimer = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const enterPause = (): void => {
    if (paused) {
      return;
    }
    paused = true;
    clearTimer();
    deps.onPause?.();
  };

  const scheduleNext = (delayMs: number = intervalMs): void => {
    if (!running || paused) {
      return;
    }
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      void runTick();
    }, Math.max(0, delayMs));
    timer.unref();
  };

  const runTick = async (): Promise<void> => {
    if (!running || inFlight !== null) {
      return;
    }

    if (!isActive()) {
      enterPause();
      return;
    }

    inFlight = (async () => {
      try {
        await deps.bowlNextBall(matchId);
        lastBallCompletedAt = now();
      } catch (err) {
        onError(err);
      }
    })();

    try {
      await inFlight;
    } finally {
      inFlight = null;
      if (running) {
        if (!isActive()) {
          // Pause right away with no idle timer pending.
          enterPause();
        } else {
          // Schedule next tick only after the current tick settles so ticks never overlap.
          scheduleNext(intervalMs);
        }
      }
    }
  };

  return {
    start(): void {
      if (running) {
        return;
      }
      running = true;
      paused = false;
      lastActivityAt = now();
      scheduleNext(intervalMs);
    },

    notifyActivity(): void {
      lastActivityAt = now();
      if (!running || !paused) {
        return;
      }

      paused = false;
      deps.onResume?.();

      if (inFlight !== null) {
        return;
      }

      const elapsed =
        lastBallCompletedAt > 0
          ? Math.max(0, now() - lastBallCompletedAt)
          : intervalMs;
      const delayMs = Math.max(0, intervalMs - elapsed);
      scheduleNext(delayMs);
    },

    isPaused(): boolean {
      return paused;
    },

    async stop(): Promise<void> {
      running = false;
      paused = false;
      clearTimer();
      if (inFlight !== null) {
        await inFlight;
      }
    },
  };
}
