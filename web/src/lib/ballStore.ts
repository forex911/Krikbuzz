import { formatCricketBallNotation, getBallChipInfo } from './format';
import type { StoredPrediction } from './storage';
import type {
  BallMessage,
  LeaderboardEntry,
  OpenOver,
  PredictionBucket,
} from './types';

export const INITIAL_REPLAY_WINDOW = 60;
export const MAX_BALLS_IN_MEMORY = 200;

export function computeInitialSince(lastSeq: number): number {
  if (!Number.isFinite(lastSeq) || lastSeq <= INITIAL_REPLAY_WINDOW) {
    return 0;
  }
  return Math.floor(lastSeq) - INITIAL_REPLAY_WINDOW;
}

export interface ResumeReplayPlan {
  sinceSeq: number;
  targetLastSeq: number;
  isLargeJump: boolean;
}

export function computeResumeReplayPlan(
  clientHighestSeq: number,
  serverLastSeq: number,
  windowSize: number = INITIAL_REPLAY_WINDOW,
): ResumeReplayPlan {
  const safeHighest = Number.isFinite(clientHighestSeq)
    ? Math.max(0, Math.floor(clientHighestSeq))
    : 0;
  const safeServerLast = Number.isFinite(serverLastSeq)
    ? Math.max(0, Math.floor(serverLastSeq))
    : 0;
  const windowStart = Math.max(0, safeServerLast - Math.max(1, windowSize));
  const isLargeJump = windowStart > safeHighest;

  return {
    sinceSeq: isLargeJump ? windowStart : safeHighest,
    targetLastSeq: safeServerLast,
    isLargeJump,
  };
}

export function mergeBallIntoMap(
  current: ReadonlyMap<number, BallMessage>,
  incoming: BallMessage,
  maxBalls: number = MAX_BALLS_IN_MEMORY,
): { next: Map<number, BallMessage>; inserted: boolean } {
  const existing = current.get(incoming.seq);
  const next = new Map(current);

  if (existing) {
    const merged: BallMessage =
      incoming.commentary === null && existing.commentary !== null
        ? { ...incoming, commentary: existing.commentary }
        : incoming;
    next.set(incoming.seq, merged);
    return { next, inserted: false };
  }

  next.set(incoming.seq, incoming);

  if (next.size > maxBalls) {
    const seqsAscending = Array.from(next.keys()).sort((a, b) => a - b);
    const excess = seqsAscending.length - maxBalls;
    for (let i = 0; i < excess; i++) {
      const oldest = seqsAscending[i];
      if (oldest !== undefined) {
        next.delete(oldest);
      }
    }
  }

  return { next, inserted: true };
}

export function attachCommentaryToMap(
  current: ReadonlyMap<number, BallMessage>,
  ballSeq: number,
  text: string,
): Map<number, BallMessage> {
  const target = current.get(ballSeq);
  if (!target || target.commentary === text) {
    return current instanceof Map ? current : new Map(current);
  }
  const next = new Map(current);
  next.set(ballSeq, { ...target, commentary: text });
  return next;
}

export function toBallsNewestFirst(
  ballsBySeq: ReadonlyMap<number, BallMessage>,
): BallMessage[] {
  return Array.from(ballsBySeq.values()).sort((a, b) => b.seq - a.seq);
}

export function buildLiveAnnouncement(ball: BallMessage): string {
  const notation = formatCricketBallNotation(ball.over, ball.ball);
  const chip = getBallChipInfo(ball);
  return `${notation} ${ball.bowler} to ${ball.batter}, ${chip.ariaLabel}. Score ${ball.score.runs} for ${ball.score.wickets}.`;
}

export function compareOpenOver(a: OpenOver, b: OpenOver): number {
  if (a.innings !== b.innings) {
    return a.innings - b.innings;
  }
  return a.overNo - b.overNo;
}

export function parseOversToLegalBalls(oversStr: string): number {
  const [completedPart, ballsPart] = oversStr.split('.');
  const completed = Number.parseInt(completedPart ?? '0', 10);
  const balls = Number.parseInt(ballsPart ?? '0', 10);
  if (!Number.isFinite(completed) || !Number.isFinite(balls)) {
    return 0;
  }
  return completed * 6 + balls;
}

export function deriveOpenOverFromBall(ball: BallMessage): OpenOver {
  const legalBalls = parseOversToLegalBalls(ball.score.overs);
  const inningsEnded = legalBalls >= 120 || ball.score.wickets >= 10;

  if (inningsEnded) {
    return { innings: ball.innings + 1, overNo: 1 };
  }

  if (ball.extraType === null && legalBalls > 0 && legalBalls % 6 === 0) {
    return { innings: ball.innings, overNo: legalBalls / 6 + 1 };
  }

  if (ball.over < 20) {
    return { innings: ball.innings, overNo: ball.over + 1 };
  }

  return { innings: ball.innings + 1, overNo: 1 };
}

export interface OpenOverState {
  openOver: OpenOver;
  seq: number;
}

export function advanceOpenOverFromBall(
  current: OpenOverState,
  ball: BallMessage,
): OpenOverState {
  // Derive strictly from the highest seq ball seen; never move openOver backwards.
  if (ball.seq < current.seq) {
    return current;
  }

  const candidate = deriveOpenOverFromBall(ball);
  if (compareOpenOver(candidate, current.openOver) < 0) {
    return current;
  }

  return { openOver: candidate, seq: ball.seq };
}

export function advanceOpenOverFromMatch(
  current: OpenOverState | null,
  matchLastSeq: number,
  matchOpenOver: OpenOver,
): OpenOverState {
  if (!current) {
    return { openOver: matchOpenOver, seq: matchLastSeq };
  }

  // Ignore stale GET responses behind the highest WS seq or backwards openOver.
  if (matchLastSeq < current.seq) {
    return current;
  }

  if (compareOpenOver(matchOpenOver, current.openOver) < 0) {
    return current;
  }

  return { openOver: matchOpenOver, seq: matchLastSeq };
}

export type PredictionLifecycleStatus = 'open' | 'locked' | 'scored' | 'not_played';

export function getPredictionLifecycleStatus(
  prediction: StoredPrediction,
  openOver: OpenOver,
  ballsNewestFirst: readonly BallMessage[],
): PredictionLifecycleStatus {
  const cmp = compareOpenOver(
    { innings: prediction.innings, overNo: prediction.over },
    openOver,
  );

  if (cmp >= 0) {
    return 'open';
  }

  const ballsInPredInnings = ballsNewestFirst.filter(
    (b) => b.innings === prediction.innings,
  );
  const ballsInPredOver = ballsInPredInnings.filter(
    (b) => b.over === prediction.over,
  );

  if (prediction.innings < openOver.innings) {
    if (ballsInPredOver.length === 0) {
      if (ballsInPredInnings.length > 0) {
        let minOver = Infinity;
        let maxOver = 0;
        for (const b of ballsInPredInnings) {
          if (b.over < minOver) minOver = b.over;
          if (b.over > maxOver) maxOver = b.over;
        }
        if (prediction.over > maxOver) {
          return 'not_played';
        }
        if (prediction.over < minOver) {
          return 'scored';
        }
        return 'not_played';
      }
      // Innings scrolled completely out of the 200-ball buffer.
      return 'scored';
    }
  }

  if (ballsInPredOver.length > 0) {
    const latestOverBall = ballsInPredOver[0];
    if (latestOverBall) {
      const legalBalls = parseOversToLegalBalls(latestOverBall.score.overs);
      const inningsEnded =
        legalBalls >= 120 || latestOverBall.score.wickets >= 10;
      const overCompleted =
        latestOverBall.extraType === null &&
        legalBalls > 0 &&
        legalBalls % 6 === 0;
      const laterOverStarted =
        openOver.innings > prediction.innings ||
        openOver.overNo > prediction.over + 1;

      if (overCompleted || inningsEnded || laterOverStarted) {
        return 'scored';
      }
    }
    return 'locked';
  }

  // Same innings: openOver = activeOver + 1 while activeOver is being bowled.
  if (
    prediction.innings === openOver.innings &&
    prediction.over === openOver.overNo - 1
  ) {
    return 'locked';
  }

  return 'scored';
}

export interface ScopedPredictNotice {
  text: string;
  forOver?: OpenOver;
}

export function isSameOpenOver(a: OpenOver, b: OpenOver): boolean {
  return a.innings === b.innings && a.overNo === b.overNo;
}

export function resolvePredictNoticeText(
  notice: ScopedPredictNotice | null,
  openOver: OpenOver,
): string | null {
  if (!notice) {
    return null;
  }
  if (!notice.forOver || isSameOpenOver(notice.forOver, openOver)) {
    return notice.text;
  }
  return null;
}

export function findHighlightableLeaderboardName(
  entries: readonly LeaderboardEntry[],
  currentUserName: string | null | undefined,
): string | null {
  if (!currentUserName) {
    return null;
  }
  const matches = entries.filter((entry) => entry.name === currentUserName);
  // Highlight only when the name maps unambiguously to a single row.
  return matches.length === 1 ? currentUserName : null;
}

export interface CreaseState {
  striker: string;
  nonStriker: string;
  bowler: string;
  innings: number;
  seq: number;
}

export interface ExtrasState {
  innings: number;
  extras: number;
  seq: number;
}

export function deriveCreaseFromMatch(match: {
  lastSeq: number;
  currentInnings: number;
  striker?: string;
  nonStriker?: string;
  bowler?: string;
}): CreaseState | null {
  if (!match.striker || !match.nonStriker) {
    return null;
  }
  return {
    striker: match.striker,
    nonStriker: match.nonStriker,
    bowler: match.bowler ?? '—',
    innings: match.currentInnings,
    seq: match.lastSeq,
  };
}

export function updateCreaseFromMatch(
  current: CreaseState | null,
  match: {
    lastSeq: number;
    currentInnings: number;
    striker?: string;
    nonStriker?: string;
    bowler?: string;
  },
): CreaseState | null {
  const fromMatch = deriveCreaseFromMatch(match);
  if (!fromMatch) {
    return current;
  }
  if (!current || fromMatch.seq >= current.seq) {
    return fromMatch;
  }
  return current;
}

export function deriveCreaseAfterBall(
  prev: CreaseState | null,
  ball: BallMessage,
): CreaseState {
  if (prev && ball.seq <= prev.seq) {
    return prev;
  }

  let striker = ball.batter;
  let nonStriker = '—';
  if (prev && prev.innings === ball.innings) {
    if (prev.striker === ball.batter) {
      nonStriker = prev.nonStriker;
    } else if (prev.nonStriker === ball.batter) {
      nonStriker = prev.striker;
    } else {
      nonStriker = prev.nonStriker;
    }
  }

  const legalBalls = parseOversToLegalBalls(ball.score.overs);
  const inningsEnded = legalBalls >= 120 || ball.score.wickets >= 10;

  if (inningsEnded || ball.wicket) {
    return {
      striker,
      nonStriker,
      bowler: ball.bowler,
      innings: ball.innings,
      seq: ball.seq,
    };
  }

  const crossedRuns =
    ball.extraType === 'wide'
      ? Math.max(0, ball.extras - 1)
      : Math.max(0, ball.runs - ball.extras);

  if (crossedRuns % 2 === 1 && nonStriker !== '—') {
    [striker, nonStriker] = [nonStriker, striker];
  }

  const overEnded =
    ball.extraType === null && legalBalls > 0 && legalBalls % 6 === 0;
  if (overEnded && nonStriker !== '—') {
    [striker, nonStriker] = [nonStriker, striker];
  }

  return {
    striker,
    nonStriker,
    bowler: ball.bowler,
    innings: ball.innings,
    seq: ball.seq,
  };
}

export function updateExtrasFromMatch(
  current: ExtrasState | null,
  match: {
    lastSeq: number;
    currentInnings: number;
    extras?: number;
  },
): ExtrasState {
  const matchExtras = match.extras ?? 0;
  if (!current || match.lastSeq >= current.seq) {
    return {
      innings: match.currentInnings,
      extras: matchExtras,
      seq: match.lastSeq,
    };
  }
  return current;
}

export function advanceExtrasFromBall(
  current: ExtrasState | null,
  ball: BallMessage,
): ExtrasState {
  if (current && ball.seq <= current.seq) {
    return current;
  }
  const baseExtras =
    current && current.innings === ball.innings ? current.extras : 0;
  return {
    innings: ball.innings,
    extras: baseExtras + ball.extras,
    seq: ball.seq,
  };
}

export interface ScoredOverOutcome {
  runs: number;
  actualBucket: PredictionBucket;
  points: 10 | 3 | 0;
}

function classifyRunsBucket(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

function scoreBucketDistance(
  predicted: PredictionBucket,
  actual: PredictionBucket,
): 10 | 3 | 0 {
  const order: PredictionBucket[] = ['0-5', '6-10', '11+'];
  const diff = Math.abs(order.indexOf(predicted) - order.indexOf(actual));
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export function computeScoredPredictionOutcome(
  prediction: StoredPrediction,
  openOver: OpenOver,
  ballsNewestFirst: readonly BallMessage[],
): ScoredOverOutcome | null {
  if (!prediction.bucket) {
    return null;
  }
  const status = getPredictionLifecycleStatus(
    prediction,
    openOver,
    ballsNewestFirst,
  );
  if (status !== 'scored') {
    return null;
  }

  const overBalls = ballsNewestFirst.filter(
    (b) => b.innings === prediction.innings && b.over === prediction.over,
  );
  if (overBalls.length === 0) {
    return null;
  }

  const minOverSeq = Math.min(...overBalls.map((b) => b.seq));
  const hasDeliveryBeforeOver = ballsNewestFirst.some(
    (b) => b.seq < minOverSeq,
  );
  if (!hasDeliveryBeforeOver && minOverSeq !== 1) {
    return null;
  }

  let runs = 0;
  for (const b of overBalls) {
    runs += b.runs;
  }
  const actualBucket = classifyRunsBucket(runs);
  const points = scoreBucketDistance(prediction.bucket, actualBucket);
  return { runs, actualBucket, points };
}
