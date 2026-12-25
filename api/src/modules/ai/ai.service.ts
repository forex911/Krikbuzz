import { AppError } from '../../http/middleware/errors.js';
import type { LlmAdapter } from '../../llm/adapter.js';
import {
  buildTemplateCommentary,
  formatCricketBallNotation,
  type BallCommentaryFact,
} from '../../llm/fallbacks.js';
import type { CommentaryMessage } from '../../realtime/connection.js';
import { calculateRunRate, formatOvers } from '../balls/ball.serializer.js';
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

const UNSUPPORTED_ANSWER =
  "I can only answer questions about this match's score, run rate, batters, overs, and wickets using recorded match data.";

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
  maxConcurrency?: number;
  maxQueueSize?: number;
  onError?: (err: unknown) => void;
}): AiService {
  const maxConcurrency = deps.maxConcurrency ?? DEFAULT_COMMENTARY_CONCURRENCY;
  const maxQueueSize = deps.maxQueueSize ?? DEFAULT_COMMENTARY_QUEUE_LIMIT;
  const onError =
    deps.onError ??
    ((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error('AI commentary worker error:', message);
    });

  const pending: Array<{ matchId: string; fact: BallCommentaryFact }> = [];
  let activeWorkers = 0;
  let drainWaiters: Array<() => void> = [];

  const notifyDrainIfIdle = (): void => {
    if (activeWorkers === 0 && pending.length === 0) {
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
  ): Promise<void> => {
    const stored = await setBallCommentaryOnce(deps.db, matchId, seq, text);
    if (stored) {
      deps.broadcastCommentary(matchId, {
        type: 'commentary',
        ballSeq: seq,
        text,
      });
    }
  };

  const processItem = async (
    matchId: string,
    fact: BallCommentaryFact,
  ): Promise<void> => {
    try {
      const generated = await deps.llmAdapter.generateCommentary(fact);
      await persistAndBroadcast(matchId, fact.seq, generated.text);
    } catch (err) {
      onError(err);
    }
  };

  const pump = (): void => {
    while (activeWorkers < maxConcurrency && pending.length > 0) {
      const next = pending.shift();
      if (!next) {
        break;
      }
      activeWorkers++;
      void processItem(next.matchId, next.fact).finally(() => {
        activeWorkers--;
        pump();
        notifyDrainIfIdle();
      });
    }
    notifyDrainIfIdle();
  };

  return {
    enqueueCommentary(event: BallCommittedEvent): void {
      const fact = toBallCommentaryFact(event);

      if (activeWorkers >= maxConcurrency && pending.length >= maxQueueSize) {
        // Queue full: skip LLM call and store/broadcast template line immediately.
        const fallbackLine = buildTemplateCommentary(fact);
        void persistAndBroadcast(event.matchId, fact.seq, fallbackLine).catch(onError);
        return;
      }

      pending.push({ matchId: event.matchId, fact });
      pump();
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
      if (activeWorkers === 0 && pending.length === 0) {
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        drainWaiters.push(resolve);
      });
    },
  };
}
