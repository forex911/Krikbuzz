import { AppError } from '../../http/middleware/errors.js';
import { mapAdapterSourceToDb, type LlmAdapter } from '../../llm/adapter.js';
import {
  buildTemplateCommentary,
  formatCricketBallNotation,
  type BallCommentaryFact,
} from '../../llm/fallbacks.js';
import type { CommentaryMessage } from '../../realtime/connection.js';
import {
  calculateRunRate,
  formatOvers,
  type CommentarySource,
} from '../balls/ball.serializer.js';
import {
  setBallCommentaryOnce,
  type BallsQueryable,
} from '../balls/balls.repository.js';
import type { BallCommittedEvent } from '../balls/balls.service.js';
import { matchExists, type MatchesDb } from '../matches/matches.repository.js';
import {
  findBatterRunsFacts,
  getInningsScoreFact,
  getLastWicketFact,
  getLatestInningsNumber,
  getOverRunsFact,
  getTopScorerFact,
  getTopWicketTakerFact,
  type AiQueryable,
} from './ai.repository.js';

export const DEFAULT_COMMENTARY_CONCURRENCY = 2;
export const DEFAULT_COMMENTARY_QUEUE_LIMIT = 20;
export const DEFAULT_COMMENTARY_BATCH_SIZE = 6;
export const DEFAULT_COMMENTARY_BATCH_WINDOW_MS = 15_000;

const UNSUPPORTED_ANSWER =
  "I can only answer questions about this match's score, run rate, batters, overs, and wickets using recorded match data.";

export interface CommentaryBatchSummary {
  matchId: string;
  totalBalls: number;
  llmCount: number;
  templateCount: number;
  calledLlm: boolean;
  callsToday?: number;
  dailyLimit?: number;
}

export interface AiService {
  enqueueCommentary(event: BallCommittedEvent): void;
  askMatch(matchId: string, question: string): Promise<string>;
  drain(): Promise<void>;
}

function toBallCommentaryFact(event: BallCommittedEvent): BallCommentaryFact {
  const { ball } = event;
  return {
    seq: ball.seq,
    innings: ball.innings,
    over: ball.over,
    ball: ball.ball,
    batter: ball.batter,
    bowler: ball.bowler,
    runs: ball.runs,
    extras: ball.extras,
    extraType: ball.extraType,
    wicket: ball.wicket,
    wicketType: event.wicketType,
    score: ball.score,
  };
}

export function createAiService(deps: {
  db: AiQueryable & BallsQueryable & MatchesDb;
  llmAdapter: LlmAdapter;
  broadcastCommentary: (matchId: string, message: CommentaryMessage) => void;
  hasActiveWsClients?: (matchId: string) => boolean;
  batchSize?: number;
  batchWindowMs?: number;
  maxConcurrency?: number;
  maxQueueSize?: number;
  onCommentaryBatch?: (summary: CommentaryBatchSummary) => void;
  onError?: (err: unknown) => void;
}): AiService {
  const hasActiveWsClients = deps.hasActiveWsClients ?? (() => true);
  const batchSize = Math.max(1, deps.batchSize ?? DEFAULT_COMMENTARY_BATCH_SIZE);
  const batchWindowMs = Math.max(
    1,
    deps.batchWindowMs ?? DEFAULT_COMMENTARY_BATCH_WINDOW_MS,
  );
  const maxConcurrency = deps.maxConcurrency ?? DEFAULT_COMMENTARY_CONCURRENCY;
  const maxQueueSize = deps.maxQueueSize ?? DEFAULT_COMMENTARY_QUEUE_LIMIT;
  const onError =
    deps.onError ??
    ((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error('AI commentary worker error:', message);
    });

  let bufferMatchId: string | null = null;
  let bufferedFacts: BallCommentaryFact[] = [];
  let flushTimer: NodeJS.Timeout | null = null;
  const pendingBatches: Array<{ matchId: string; facts: BallCommentaryFact[] }> = [];
  const immediateTasks = new Set<Promise<void>>();
  let activeWorkers = 0;
  let drainWaiters: Array<() => void> = [];

  const notifyDrainIfIdle = (): void => {
    if (
      activeWorkers === 0 &&
      pendingBatches.length === 0 &&
      bufferedFacts.length === 0 &&
      immediateTasks.size === 0
    ) {
      const waiters = drainWaiters;
      drainWaiters = [];
      for (const resolve of waiters) {
        resolve();
      }
    }
  };

  const persistAndBroadcast = async (
    matchId: string,
    seq: number,
    text: string,
    source: CommentarySource,
  ): Promise<void> => {
    const stored = await setBallCommentaryOnce(deps.db, matchId, seq, text, source);
    if (stored) {
      deps.broadcastCommentary(matchId, {
        type: 'commentary',
        ballSeq: seq,
        text,
      });
    }
  };

  const emitBatchSummary = (
    matchId: string,
    totalBalls: number,
    llmCount: number,
    templateCount: number,
    calledLlm: boolean,
  ): void => {
    if (!deps.onCommentaryBatch) {
      return;
    }
    const stats = deps.llmAdapter.getCommentaryStats?.();
    deps.onCommentaryBatch({
      matchId,
      totalBalls,
      llmCount,
      templateCount,
      calledLlm,
      ...(stats
        ? { callsToday: stats.callsToday, dailyLimit: stats.dailyLimit }
        : {}),
    });
  };

  const persistTemplatesImmediately = (
    matchId: string,
    facts: readonly BallCommentaryFact[],
  ): void => {
    const task = (async () => {
      for (const fact of facts) {
        try {
          await persistAndBroadcast(
            matchId,
            fact.seq,
            buildTemplateCommentary(fact),
            'template',
          );
        } catch (err) {
          onError(err);
        }
      }
      emitBatchSummary(matchId, facts.length, 0, facts.length, false);
    })().finally(() => {
      immediateTasks.delete(task);
      notifyDrainIfIdle();
    });
    immediateTasks.add(task);
  };

  const processBatch = async (
    matchId: string,
    facts: readonly BallCommentaryFact[],
  ): Promise<void> => {
    const canUseLlm =
      hasActiveWsClients(matchId) &&
      (deps.llmAdapter.canCallCommentary ? deps.llmAdapter.canCallCommentary() : true);

    if (!canUseLlm) {
      for (const fact of facts) {
        try {
          await persistAndBroadcast(
            matchId,
            fact.seq,
            buildTemplateCommentary(fact),
            'template',
          );
        } catch (err) {
          onError(err);
        }
      }
      emitBatchSummary(matchId, facts.length, 0, facts.length, false);
      return;
    }

    try {
      const results = deps.llmAdapter.generateCommentaryBatch
        ? await deps.llmAdapter.generateCommentaryBatch(facts)
        : await Promise.all(
            facts.map(async (fact) => {
              const res = await deps.llmAdapter.generateCommentary(fact);
              return { seq: fact.seq, text: res.text, source: res.source };
            }),
          );

      const bySeq = new Map(results.map((item) => [item.seq, item]));
      let llmCount = 0;
      let templateCount = 0;
      for (const fact of facts) {
        const entry = bySeq.get(fact.seq);
        const text = entry ? entry.text : buildTemplateCommentary(fact);
        const source: CommentarySource = entry
          ? mapAdapterSourceToDb(entry.source)
          : 'template';
        if (source === 'llm') {
          llmCount++;
        } else {
          templateCount++;
        }
        await persistAndBroadcast(matchId, fact.seq, text, source);
      }
      emitBatchSummary(matchId, facts.length, llmCount, templateCount, true);
    } catch (err) {
      onError(err);
      for (const fact of facts) {
        try {
          await persistAndBroadcast(
            matchId,
            fact.seq,
            buildTemplateCommentary(fact),
            'template',
          );
        } catch (persistErr) {
          onError(persistErr);
        }
      }
      emitBatchSummary(matchId, facts.length, 0, facts.length, true);
    }
  };

  const pump = (): void => {
    while (activeWorkers < maxConcurrency && pendingBatches.length > 0) {
      const next = pendingBatches.shift();
      if (!next) {
        break;
      }
      activeWorkers++;
      void processBatch(next.matchId, next.facts).finally(() => {
        activeWorkers--;
        pump();
        notifyDrainIfIdle();
      });
    }
    notifyDrainIfIdle();
  };

  const clearFlushTimer = (): void => {
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
  };

  const flushBufferedBatch = (): void => {
    clearFlushTimer();
    if (bufferedFacts.length === 0 || bufferMatchId === null) {
      return;
    }

    const matchId = bufferMatchId;
    const batch = bufferedFacts;
    bufferMatchId = null;
    bufferedFacts = [];

    if (activeWorkers >= maxConcurrency && pendingBatches.length >= maxQueueSize) {
      // Queue full: skip LLM call and store/broadcast template lines immediately.
      persistTemplatesImmediately(matchId, batch);
      return;
    }

    pendingBatches.push({ matchId, facts: batch });
    pump();
  };

  return {
    enqueueCommentary(event: BallCommittedEvent): void {
      const fact = toBallCommentaryFact(event);
      const adapterEligible = deps.llmAdapter.canCallCommentary
        ? deps.llmAdapter.canCallCommentary()
        : true;

      if (!hasActiveWsClients(event.matchId) || !adapterEligible) {
        if (bufferMatchId === event.matchId && bufferedFacts.length > 0) {
          flushBufferedBatch();
        }
        persistTemplatesImmediately(event.matchId, [fact]);
        return;
      }

      if (bufferMatchId !== null && bufferMatchId !== event.matchId) {
        flushBufferedBatch();
      }

      bufferMatchId = event.matchId;
      bufferedFacts.push(fact);

      if (bufferedFacts.length >= batchSize) {
        flushBufferedBatch();
        return;
      }

      if (flushTimer === null) {
        flushTimer = setTimeout(() => {
          flushTimer = null;
          flushBufferedBatch();
        }, batchWindowMs);
        flushTimer.unref();
      }
    },

    async askMatch(matchId: string, question: string): Promise<string> {
      const exists = await matchExists(deps.db, matchId);
      if (!exists) {
        throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
      }

      const { intent } = await deps.llmAdapter.classifyAsk(question);
      if (intent.intent === 'unsupported') {
        return UNSUPPORTED_ANSWER;
      }

      const targetInnings =
        intent.innings ?? (await getLatestInningsNumber(deps.db, matchId));

      switch (intent.intent) {
        case 'score': {
          const fact = await getInningsScoreFact(deps.db, matchId, targetInnings);
          if (!fact) {
            return `No deliveries recorded yet for innings ${targetInnings}.`;
          }
          const overs = formatOvers(fact.inningsLegalBalls);
          const runRate = calculateRunRate(fact.inningsRuns, fact.inningsLegalBalls);
          return `Innings ${targetInnings} score: ${fact.inningsRuns}/${fact.inningsWickets} in ${overs} overs (run rate ${runRate}).`;
        }

        case 'run_rate': {
          const fact = await getInningsScoreFact(deps.db, matchId, targetInnings);
          if (!fact || fact.inningsLegalBalls === 0) {
            return `No legal deliveries bowled yet in innings ${targetInnings} to calculate run rate.`;
          }
          const overs = formatOvers(fact.inningsLegalBalls);
          const runRate = calculateRunRate(fact.inningsRuns, fact.inningsLegalBalls);
          return `Innings ${targetInnings} run rate is ${runRate} (${fact.inningsRuns} runs in ${overs} overs).`;
        }

        case 'top_scorer': {
          const fact = await getTopScorerFact(deps.db, matchId, targetInnings);
          if (!fact) {
            return `No batting data recorded yet in innings ${targetInnings}.`;
          }
          return `Top scorer in innings ${targetInnings}: ${fact.batter} with ${fact.runs} runs (${fact.balls} balls).`;
        }

        case 'top_wicket_taker': {
          const fact = await getTopWicketTakerFact(deps.db, matchId, targetInnings);
          if (!fact) {
            return `No wickets taken by a bowler yet in innings ${targetInnings}.`;
          }
          const unit = fact.wickets === 1 ? 'wicket' : 'wickets';
          return `Top wicket-taker in innings ${targetInnings}: ${fact.bowler} with ${fact.wickets} ${unit}.`;
        }

        case 'batter_runs': {
          const matches = await findBatterRunsFacts(
            deps.db,
            matchId,
            targetInnings,
            intent.batter,
          );
          if (matches.length === 0) {
            return `No batting data found for "${intent.batter}" in innings ${targetInnings}.`;
          }
          if (matches.length > 1) {
            const names = matches.map((m) => m.batter).join(', ');
            return `Multiple batters match "${intent.batter}" in innings ${targetInnings}: ${names}. Please specify the full name.`;
          }
          const only = matches[0];
          if (!only) {
            return `No batting data found for "${intent.batter}" in innings ${targetInnings}.`;
          }
          const status = only.out ? 'out' : 'not out';
          return `${only.batter} in innings ${targetInnings}: ${only.runs} runs (${only.balls} balls, ${status}).`;
        }

        case 'over_runs': {
          const fact = await getOverRunsFact(
            deps.db,
            matchId,
            targetInnings,
            intent.over,
          );
          if (fact.deliveries === 0) {
            return `No deliveries recorded yet for over ${intent.over} of innings ${targetInnings}.`;
          }
          return `Over ${intent.over} of innings ${targetInnings}: ${fact.runs} runs (${fact.legalBalls} legal ball(s)).`;
        }

        case 'last_wicket': {
          const fact = await getLastWicketFact(deps.db, matchId, targetInnings);
          if (!fact) {
            return `No wickets have fallen yet in innings ${targetInnings}.`;
          }
          const dismissal = fact.wicketType ?? 'out';
          const notation = formatCricketBallNotation(fact.overNo, fact.ballNo);
          return `Last wicket in innings ${targetInnings}: ${fact.batter} (${dismissal}, b ${fact.bowler}) at ${fact.inningsRuns}/${fact.inningsWickets} (${notation}).`;
        }
      }
    },

    drain(): Promise<void> {
      flushBufferedBatch();
      if (
        activeWorkers === 0 &&
        pendingBatches.length === 0 &&
        bufferedFacts.length === 0 &&
        immediateTasks.size === 0
      ) {
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        drainWaiters.push(resolve);
      });
    },
  };
}
