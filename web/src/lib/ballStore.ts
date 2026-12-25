import { formatCricketBallNotation, getBallChipInfo } from './format';
import type { BallMessage } from './types';

export const INITIAL_REPLAY_WINDOW = 60;
export const MAX_BALLS_IN_MEMORY = 200;

export function computeInitialSince(lastSeq: number): number {
  if (!Number.isFinite(lastSeq) || lastSeq <= INITIAL_REPLAY_WINDOW) {
    return 0;
  }
  return Math.floor(lastSeq) - INITIAL_REPLAY_WINDOW;
}

export function mergeBallIntoMap(
  current: ReadonlyMap<number, BallMessage>,
  incoming: BallMessage,
  maxBalls: number = MAX_BALLS_IN_MEMORY,
): { next: Map<number, BallMessage>; inserted: boolean } {
  const existing = current.get(incoming.seq);
  const next = new Map(current);

  if (existing) {
    // Keep any already-attached commentary if the replayed/duplicate ball didn't carry it yet.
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
