import { getBallChipInfo } from '@/lib/format';
import { getOverRingBallVisual } from '@/lib/overRing';
import type { BallMessage } from '@/lib/types';

interface BallChipProps {
  ball: BallMessage;
  size?: 'compact' | 'feed';
  animate?: boolean;
}

function getAnimationClass(ball: BallMessage, animate: boolean): string {
  if (!animate) return '';
  if (ball.wicket || ball.runs === 4 || ball.runs === 6) {
    return 'animate-ring-ball-pop motion-reduce:animate-none';
  }
  return '';
}

export function BallChip({
  ball,
  size = 'compact',
  animate = false,
}: BallChipProps) {
  const info = getBallChipInfo(ball);
  const visual = getOverRingBallVisual(ball);
  const animClass = getAnimationClass(ball, animate);
  const isLongLabel = visual.shortText.length > 2;

  if (size === 'compact') {
    return (
      <span
        aria-label={visual.ariaLabel}
        title={visual.resultWord}
        style={{
          backgroundColor: visual.fillVar,
          color: visual.textVar,
        }}
        className={`tabular-score inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-1.5 font-display text-xs font-extrabold ${animClass}`}
      >
        {visual.shortText}
      </span>
    );
  }

  return (
    <span
      aria-label={info.ariaLabel}
      title={visual.resultWord}
      style={{
        backgroundColor: visual.fillVar,
        color: visual.textVar,
      }}
      className={`tabular-score inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display font-extrabold ${
        isLongLabel ? 'text-[11px] leading-none' : 'text-[15px] leading-none'
      } ${animClass}`}
    >
      {visual.shortText}
    </span>
  );
}
