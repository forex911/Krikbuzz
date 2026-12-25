import { formatCricketBallNotation } from '@/lib/format';
import type { BallMessage } from '@/lib/types';
import { BallChip } from './BallChip';

interface BallFeedProps {
  balls: readonly BallMessage[];
}

export function BallFeed({ balls }: BallFeedProps) {
  if (balls.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          Waiting for first delivery
        </p>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Ball-by-ball updates will appear here as soon as play begins.
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Ball by ball commentary" className="space-y-2.5">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-xs font-bold tracking-wider text-[var(--text-secondary)] uppercase">
          Ball Feed
        </h2>
        <span className="font-mono-code text-[11px] text-[var(--text-secondary)]">
          {balls.length} deliveries
        </span>
      </div>

      <ol className="space-y-2">
        {balls.map((ball, index) => {
          const notation = formatCricketBallNotation(ball.over, ball.ball);
          return (
            <li
              key={ball.seq}
              className={`rounded-xl border p-3 ${
                ball.wicket
                  ? 'border-[var(--wicket-border)]/70 bg-[#1B0E17]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="font-mono-code tabular-score text-xs font-bold text-[var(--text-primary)]">
                    {notation}
                  </span>
                  <BallChip ball={ball} size="feed" animate={index === 0} />
                </div>
                <span className="font-mono-code tabular-score shrink-0 text-[11px] font-medium text-[var(--text-secondary)]">
                  {ball.score.runs}/{ball.score.wickets} ({ball.score.overs})
                </span>
              </div>

              <p className="mt-1.5 text-xs font-semibold text-[var(--text-primary)]">
                {ball.bowler} to {ball.batter}
              </p>

              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {ball.commentary ?? 'Commentary incoming…'}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
