import 'dotenv/config';
import http from 'node:http';
import { getEnv } from './config/env.js';
import { checkDbHealth, closePool, createPool } from './db/pool.js';
import { createApp } from './http/app.js';
import { createLlmAdapter } from './llm/adapter.js';
import { createAiService } from './modules/ai/ai.service.js';
import { seedAdmin } from './modules/auth/auth.service.js';
import { createBallsService } from './modules/balls/balls.service.js';
import { createChatService } from './modules/chat/chat.service.js';
import {
  createLeaderboardPublisher,
  createPredictionsService,
} from './modules/predictions/predictions.service.js';
import { createRealtimeHub } from './realtime/hub.js';
import { createSimulatorLoop, type SimulatorLoop } from './simulator/loop.js';

async function startServer(): Promise<void> {
  const env = getEnv();
  const pool = createPool(env.DATABASE_URL);

  try {
    await seedAdmin(pool, {
      email: env.ADMIN_EMAIL,
      password: env.ADMIN_PASSWORD,
    });
  } catch (err) {
    await closePool(pool);
    throw err;
  }

  const llmAdapter = createLlmAdapter({
    provider: env.LLM_PROVIDER,
    model: env.LLM_MODEL,
    apiKey: env.LLM_API_KEY,
    rpmLimit: env.LLM_RPM_LIMIT,
    dailyLimit: env.LLM_DAILY_LIMIT,
    commentaryRpmLimit: env.LLM_COMMENTARY_RPM_LIMIT,
    dailyCommentaryLimit: env.LLM_DAILY_COMMENTARY_LIMIT,
  });

  const ballsService = createBallsService({
    pool,
    retentionConfig: {
      matchId: 'demo',
      retention: env.BALL_RETENTION,
    },
  });
  const predictionsService = createPredictionsService({ pool });
  const chatService = createChatService({ db: pool, llmAdapter });

  const server = http.createServer();
  let simulatorLoop: SimulatorLoop | null = null;
  const wakeDemoSimulator = (matchId?: string): void => {
    if (matchId === undefined || matchId === 'demo') {
      simulatorLoop?.notifyActivity();
    }
  };

  const hub = createRealtimeHub({
    server,
    db: pool,
    onMatchClientConnect: (matchId) => wakeDemoSimulator(matchId),
  });

  const aiService = createAiService({
    db: pool,
    llmAdapter,
    broadcastCommentary: (matchId, message) => hub.broadcast(matchId, message),
    hasActiveWsClients: (matchId) => hub.getClientCount(matchId) > 0,
    onCommentaryBatch: (summary) => {
      console.log(
        `Commentary batch (${summary.matchId}): calledLlm=${summary.calledLlm} balls=${summary.totalBalls} llm=${summary.llmCount} template=${summary.templateCount} dailyCalls=${summary.callsToday ?? 0}/${summary.dailyLimit ?? 0}`,
      );
    },
  });

  const app = createApp({
    webOrigin: env.WEB_ORIGIN,
    checkDbHealth: () => checkDbHealth(pool),
    db: pool,
    jwtSecret: env.JWT_SECRET,
    ballsService,
    predictionsService,
    chatService,
    aiService,
    onMatchActivity: wakeDemoSimulator,
  });
  server.on('request', app);

  const publishLeaderboard = createLeaderboardPublisher({
    predictionsService,
    broadcast: (matchId, message) => hub.broadcast(matchId, message),
  });

  ballsService.onBallCommitted((event) => {
    hub.broadcast(event.matchId, event.ball);
    if (event.overScored) {
      publishLeaderboard(event.matchId);
    }
    aiService.enqueueCommentary(event);
  });

  chatService.onChatMessage((matchId, message) => {
    hub.broadcast(matchId, { type: 'chat', message });
  });

  if (env.SIMULATOR_ENABLED) {
    simulatorLoop = createSimulatorLoop({
      bowlNextBall: (matchId) => ballsService.bowlNextBall(matchId),
      idleTimeoutMs: env.SIMULATOR_IDLE_MINUTES * 60_000,
      hasActiveClients: () => hub.getClientCount('demo') > 0,
      onPause: () => {
        console.log('Simulator paused for match "demo" (idle)');
      },
      onResume: () => {
        console.log('Simulator resumed for match "demo"');
      },
    });
    simulatorLoop.start();
  }

  server.listen(env.PORT, () => {
    console.log(`Krikbuzz Live API listening on port ${env.PORT}`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down...`);

    void (async () => {
      if (simulatorLoop !== null) {
        await simulatorLoop.stop();
      }
      await ballsService.drainPrune?.();
      await aiService.drain();
      await hub.close();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      await closePool(pool);
      process.exit(0);
    })();

    setTimeout(() => {
      process.exit(1);
    }, 5_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error('Failed to start server:', message);
  process.exit(1);
});
