const DEFAULT_INTERVAL_MS = 2_500;
const DEFAULT_MATCH_ID = 'demo';

export interface SimulatorLoop {
  start(): void;
  stop(): Promise<void>;
}

export function createSimulatorLoop(deps: {
  bowlNextBall: (matchId: string) => Promise<unknown>;
  matchId?: string;
  intervalMs?: number;
  onError?: (err: unknown) => void;
}): SimulatorLoop {
  const matchId = deps.matchId ?? DEFAULT_MATCH_ID;
  const intervalMs = deps.intervalMs ?? DEFAULT_INTERVAL_MS;
  const onError =
    deps.onError ??
    ((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Simulator error for match "${matchId}":`, message);
    });

  let running = false;
  let timer: NodeJS.Timeout | null = null;
  let inFlight: Promise<void> | null = null;

  const scheduleNext = (): void => {
    if (!running) {
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      void runTick();
    }, intervalMs);
    timer.unref();
  };

  const runTick = async (): Promise<void> => {
    if (!running || inFlight !== null) {
      return;
    }

    inFlight = (async () => {
      try {
        await deps.bowlNextBall(matchId);
      } catch (err) {
        onError(err);
      }
    })();

    try {
      await inFlight;
    } finally {
      inFlight = null;
      // Schedule next tick only after the current tick settles so ticks never overlap.
      scheduleNext();
    }
  };

  return {
    start(): void {
      if (running) {
        return;
      }
      running = true;
      scheduleNext();
    },

    async stop(): Promise<void> {
      running = false;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (inFlight !== null) {
        await inFlight;
      }
    },
  };
}
