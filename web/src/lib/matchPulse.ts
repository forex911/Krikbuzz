import type { BallMessage } from './types';

export interface MatchPulseBar {
  over: number;
  runs: number;
  wickets: number;
  isComplete: boolean;
  label: string;
  heightPx: number;
  tone: 'normal' | 'wicket' | 'current';
}

export interface MatchPulseData {
  bars: MatchPulseBar[];
  subtitle: string;
  ariaLabel: string;
}

const MAX_PULSE_OVERS = 6;
const PX_PER_RUN = 7;
const MAX_BAR_HEIGHT_PX = 140;
const MIN_BAR_HEIGHT_PX = 6;

export function formatPulseBarLabel(runs: number, wickets: number): string {
  if (wickets <= 0) {
    return String(runs);
  }
  return wickets === 1 ? `${runs}, W` : `${runs}, ${wickets}W`;
}

export function computePulseBarHeight(runs: number): number {
  return Math.min(MAX_BAR_HEIGHT_PX, Math.max(MIN_BAR_HEIGHT_PX, runs * PX_PER_RUN));
}

export function computeMatchPulse(
  ballsNewestFirst: readonly BallMessage[],
  currentInningsOverride?: number | null,
): MatchPulseData {
  if (ballsNewestFirst.length === 0) {
    return {
      bars: [],
      subtitle: 'The pulse starts with the first over.',
      ariaLabel: 'Match pulse: The pulse starts with the first over.',
    };
  }

  let targetInnings = currentInningsOverride ?? null;
  if (targetInnings === null) {
    let highestSeqBall = ballsNewestFirst[0];
    if (!highestSeqBall) {
      return {
        bars: [],
        subtitle: 'The pulse starts with the first over.',
        ariaLabel: 'Match pulse: The pulse starts with the first over.',
      };
    }
    for (const ball of ballsNewestFirst) {
      if (ball.seq > highestSeqBall.seq) {
        highestSeqBall = ball;
      }
    }
    targetInnings = highestSeqBall.innings;
  }

  const inningsBalls = ballsNewestFirst.filter(
    (ball) => ball.innings === targetInnings,
  );
  const firstInningsBall = inningsBalls[0];
  if (!firstInningsBall) {
    return {
      bars: [],
      subtitle: 'The pulse starts with the first over.',
      ariaLabel: 'Match pulse: The pulse starts with the first over.',
    };
  }

  let latestInningsOver = firstInningsBall.over;
  const overGroups = new Map<number, BallMessage[]>();
  for (const ball of inningsBalls) {
    if (ball.over > latestInningsOver) {
      latestInningsOver = ball.over;
    }
    const existing = overGroups.get(ball.over);
    if (existing) {
      existing.push(ball);
    } else {
      overGroups.set(ball.over, [ball]);
    }
  }

  const sortedOvers = Array.from(overGroups.keys()).sort((a, b) => a - b);
  const qualifyingBars: MatchPulseBar[] = [];

  for (const overNo of sortedOvers) {
    const overBalls = overGroups.get(overNo);
    const firstOverBall = overBalls?.[0];
    if (!overBalls || !firstOverBall) {
      continue;
    }

    let minOverSeq = firstOverBall.seq;
    let runs = 0;
    let wickets = 0;
    let legalBalls = 0;
    let inningsEndedInOver = false;

    for (const ball of overBalls) {
      if (ball.seq < minOverSeq) {
        minOverSeq = ball.seq;
      }
      runs += ball.runs;
      if (ball.wicket) {
        wickets += 1;
        if (ball.score.wickets >= 10) {
          inningsEndedInOver = true;
        }
      }
      if (ball.extraType === null) {
        legalBalls += 1;
      }
    }

    // Never show an over unless its opening delivery is confirmed (seq === 1 or an earlier delivery exists in memory).
    const hasDeliveryBeforeOver =
      minOverSeq === 1 || ballsNewestFirst.some((b) => b.seq < minOverSeq);
    if (!hasDeliveryBeforeOver) {
      continue;
    }

    const isComplete = legalBalls >= 6 || inningsEndedInOver;
    if (!isComplete && overNo !== latestInningsOver) {
      continue;
    }

    const tone: MatchPulseBar['tone'] = !isComplete
      ? 'current'
      : wickets > 0
        ? 'wicket'
        : 'normal';

    qualifyingBars.push({
      over: overNo,
      runs,
      wickets,
      isComplete,
      label: formatPulseBarLabel(runs, wickets),
      heightPx: computePulseBarHeight(runs),
      tone,
    });
  }

  const bars = qualifyingBars.slice(-MAX_PULSE_OVERS);
  const firstBar = bars[0];
  if (!firstBar) {
    return {
      bars: [],
      subtitle: 'The pulse starts with the first over.',
      ariaLabel: 'Match pulse: The pulse starts with the first over.',
    };
  }

  let bigOver = firstBar;
  for (const bar of bars) {
    if (
      bar.runs > bigOver.runs ||
      (bar.runs === bigOver.runs && bar.over > bigOver.over)
    ) {
      bigOver = bar;
    }
  }

  const runWord = bigOver.runs === 1 ? 'run' : 'runs';
  const wicketPart =
    bigOver.wickets > 0
      ? ` and ${bigOver.wickets} ${bigOver.wickets === 1 ? 'wicket' : 'wickets'}`
      : '';
  const subtitle = `Over ${bigOver.over} was the big one: ${bigOver.runs} ${runWord}${wicketPart}`;

  const ariaItems = bars.map((bar) => {
    const rWord = bar.runs === 1 ? 'run' : 'runs';
    const wText =
      bar.wickets > 0
        ? `, ${bar.wickets} ${bar.wickets === 1 ? 'wicket' : 'wickets'}`
        : '';
    const suffix = bar.isComplete ? '' : ' (current over)';
    return `Over ${bar.over}: ${bar.runs} ${rWord}${wText}${suffix}`;
  });

  return {
    bars,
    subtitle,
    ariaLabel: `Match pulse over totals: ${ariaItems.join('; ')}.`,
  };
}
