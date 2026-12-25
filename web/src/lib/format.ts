import type { BallMessage } from './types';

export type BallChipKind =
  | 'dot'
  | 'run'
  | 'four'
  | 'six'
  | 'wicket'
  | 'wide'
  | 'noball';

export interface BallChipInfo {
  kind: BallChipKind;
  shortLabel: string;
  badgeText: string;
  ariaLabel: string;
}

export function formatCricketBallNotation(over: number, ball: number): string {
  return `${Math.max(0, over - 1)}.${ball}`;
}

export function getBallChipInfo(ball: BallMessage): BallChipInfo {
  if (ball.wicket) {
    return {
      kind: 'wicket',
      shortLabel: 'W',
      badgeText: 'WICKET',
      ariaLabel: `Wicket${ball.extraType ? ` (${ball.extraType})` : ''}`,
    };
  }

  if (ball.extraType === 'wide') {
    const label = ball.runs > 1 ? `wd+${ball.runs - 1}` : 'wd';
    return {
      kind: 'wide',
      shortLabel: label,
      badgeText: 'WIDE',
      ariaLabel: `Wide ball, ${ball.runs} run${ball.runs === 1 ? '' : 's'}`,
    };
  }

  if (ball.extraType === 'noball') {
    const batRuns = ball.runs - ball.extras;
    const label = batRuns > 0 ? `nb+${batRuns}` : 'nb';
    return {
      kind: 'noball',
      shortLabel: label,
      badgeText: 'NO BALL',
      ariaLabel: `No-ball, ${ball.runs} run${ball.runs === 1 ? '' : 's'}`,
    };
  }

  if (ball.runs === 6) {
    return {
      kind: 'six',
      shortLabel: '6',
      badgeText: 'SIX',
      ariaLabel: 'Six runs',
    };
  }

  if (ball.runs === 4) {
    return {
      kind: 'four',
      shortLabel: '4',
      badgeText: 'FOUR',
      ariaLabel: 'Four runs',
    };
  }

  if (ball.runs === 0) {
    return {
      kind: 'dot',
      shortLabel: '0',
      badgeText: 'DOT',
      ariaLabel: 'Dot ball, 0 runs',
    };
  }

  return {
    kind: 'run',
    shortLabel: String(ball.runs),
    badgeText: `${ball.runs} RUN${ball.runs === 1 ? '' : 'S'}`,
    ariaLabel: `${ball.runs} run${ball.runs === 1 ? '' : 's'}`,
  };
}

export function getThisOverBalls(
  ballsNewestFirst: readonly BallMessage[],
  innings: number,
  activeOver: number,
): BallMessage[] {
  return ballsNewestFirst
    .filter((b) => b.innings === innings && b.over === activeOver)
    .slice()
    .sort((a, b) => a.seq - b.seq);
}

export function formatFeedCommentary(ball: BallMessage): string {
  if (!ball.commentary) {
    return 'Commentary pending for this delivery.';
  }
  const notation = formatCricketBallNotation(ball.over, ball.ball);
  const redundantPrefix = `${notation} ${ball.bowler} to ${ball.batter}:`;
  if (ball.commentary.startsWith(redundantPrefix)) {
    const trimmed = ball.commentary.slice(redundantPrefix.length).trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }
  return ball.commentary;
}
