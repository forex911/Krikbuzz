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

export function formatFeedChipLabel(ball: BallMessage): string {
  if (ball.wicket) {
    return 'WICKET';
  }
  if (ball.extraType === 'wide') {
    const extraRuns = ball.runs - 1;
    return extraRuns > 0 ? `WIDE +${extraRuns}` : 'WIDE';
  }
  if (ball.extraType === 'noball') {
    const batRuns = ball.runs - ball.extras;
    return batRuns > 0 ? `NO BALL +${batRuns}` : 'NO BALL';
  }
  return getBallChipInfo(ball).badgeText;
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

const TRAILING_SCORE_SUFFIX_RE =
  /\s*\(\s*\d+\/\d+\s*,\s*\d+(?:\.\d+)?\s*(?:ov)?\.?\s*\)\.?$/i;

export function formatFeedCommentary(ball: BallMessage): string {
  if (!ball.commentary) {
    return 'Commentary pending for this delivery.';
  }
  let text = ball.commentary.trim();
  const notation = formatCricketBallNotation(ball.over, ball.ball);
  const redundantPrefix = `${notation} ${ball.bowler} to ${ball.batter}:`;
  if (text.startsWith(redundantPrefix)) {
    const afterPrefix = text.slice(redundantPrefix.length).trim();
    if (afterPrefix.length > 0) {
      text = afterPrefix;
    }
  }
  const withoutScore = text.replace(TRAILING_SCORE_SUFFIX_RE, '').trim();
  return withoutScore.length > 0 ? withoutScore : text;
}
