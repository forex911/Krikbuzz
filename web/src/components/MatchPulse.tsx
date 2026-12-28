'use client';

import { useMemo } from 'react';
import { computeMatchPulse } from '@/lib/matchPulse';
import type { BallMessage } from '@/lib/types';

interface MatchPulseProps {
  ballsNewestFirst: readonly BallMessage[];
  currentInnings?: number | null;
  isLoading?: boolean;
}

const MAX_BAR_AREA_PX = 140;

export function MatchPulse({
  ballsNewestFirst,
  currentInnings,
  isLoading = false,
}: MatchPulseProps) {
  const pulse = useMemo(
    () => computeMatchPulse(ballsNewestFirst, currentInnings),
    [ballsNewestFirst, currentInnings],
  );

  if (isLoading && ballsNewestFirst.length === 0) {
    return (
      <section
        aria-busy="true"
        aria-label="Loading match pulse"
        data-surface="light"
        className="flex-1 rounded-[28px] bg-[var(--white)] p-6 text-[var(--night)] lg:rounded-[32px] lg:px-[28px] lg:py-6"
      >
        <div className="h-6 w-32 animate-pulse rounded bg-[var(--muted)] motion-reduce:animate-none" />
        <div className="mt-2 h-4 w-56 animate-pulse rounded bg-[var(--muted)] motion-reduce:animate-none" />
        <div className="mt-6 grid grid-cols-4 items-end gap-3 pt-4">
          {[48, 84, 60, 42].map((h, i) => (
            <div
              key={i}
              style={{ height: `${h}px` }}
              className="animate-pulse rounded-[12px] bg-[var(--muted)] motion-reduce:animate-none"
            />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Match pulse"
      data-surface="light"
      data-testid="match-pulse-card"
      className="flex flex-1 flex-col justify-between rounded-[28px] bg-[var(--white)] px-6 py-6 text-[var(--night)] lg:rounded-[32px] lg:px-[28px] lg:py-6"
    >
      <div>
        <h2 className="font-display text-[22px] leading-tight font-bold text-[var(--night)]">
          Match pulse
        </h2>
        <p
          data-testid="match-pulse-subtitle"
          className="mt-1 text-[13px] leading-snug font-medium text-[var(--muted-ink)]"
        >
          {pulse.subtitle}
        </p>
      </div>

      {pulse.bars.length === 0 ? (
        <div
          role="img"
          aria-label={pulse.ariaLabel}
          className="mt-6 flex min-h-[120px] items-center justify-center rounded-[18px] border-2 border-dashed border-[var(--muted-ink)] px-4 text-center text-[13px] font-semibold text-[var(--muted-ink)]"
        >
          The pulse starts with the first over.
        </div>
      ) : (
        <div
          role="img"
          aria-label={pulse.ariaLabel}
          data-testid="match-pulse-chart"
          className="mt-5 flex items-end gap-3 pt-2"
          style={{ minHeight: `${MAX_BAR_AREA_PX + 28}px` }}
        >
          {pulse.bars.map((bar) => {
            const barStyle =
              bar.tone === 'current'
                ? 'border-[3px] border-dashed border-[var(--violet)] bg-transparent'
                : bar.tone === 'wicket'
                  ? 'bg-[var(--red)]'
                  : 'bg-[var(--violet)]';

            return (
              <div
                key={bar.over}
                data-pulse-over={bar.over}
                data-pulse-runs={bar.runs}
                data-pulse-complete={String(bar.isComplete)}
                className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
              >
                <span className="tabular-score whitespace-nowrap text-[14px] leading-none font-bold text-[var(--night)]">
                  {bar.label}
                </span>
                <div
                  className={`w-full rounded-[12px] ${barStyle}`}
                  style={{ height: `${bar.heightPx}px` }}
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
