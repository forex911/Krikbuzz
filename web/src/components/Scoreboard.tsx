'use client';

import { useEffect, useRef } from 'react';
import { getThisOverBalls } from '@/lib/format';
import type { BallMessage, ConnectionStatus, MatchDetail } from '@/lib/types';
import { BallChip } from './BallChip';

interface ScoreboardProps {
  match: MatchDetail | null;
  ballsNewestFirst: readonly BallMessage[];
  status: ConnectionStatus;
  isLoading: boolean;
}

const STATUS_DISPLAY: Record<
  ConnectionStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  sample: {
    label: 'PREVIEW',
    badgeClass: 'border-[#33486B] bg-[#142033] text-[#E2E8F0]',
    dotClass: 'bg-[#94A3B8]',
  },
  connecting: {
    label: 'CONNECTING',
    badgeClass: 'border-[#33486B] bg-[#142033] text-[#E2E8F0]',
    dotClass: 'bg-[var(--accent)]',
  },
  live: {
    label: 'LIVE',
    badgeClass: 'border-[var(--accent)] bg-[#0B2531] text-[var(--accent)]',
    dotClass: 'bg-[var(--accent)]',
  },
  reconnecting: {
    label: 'RECONNECTING',
    badgeClass: 'border-[#64748B] bg-[#1A2436] text-[#F1F5F9]',
    dotClass: 'bg-[#FBBF24]',
  },
  offline: {
    label: 'OFFLINE',
    badgeClass: 'border-[#64748B] bg-[#141D2B] text-[#E2E8F0]',
    dotClass: 'bg-[#94A3B8]',
  },
};

function deriveBattingBowling(
  match: MatchDetail | null,
  innings: number,
): { batting: string; bowling: string } {
  if (!match) {
    return { batting: 'MUM', bowling: 'DEL' };
  }
  if (innings % 2 === 1) {
    return { batting: match.teamA, bowling: match.teamB };
  }
  return { batting: match.teamB, bowling: match.teamA };
}

export function Scoreboard({
  match,
  ballsNewestFirst,
  status,
  isLoading,
}: ScoreboardProps) {
  const overStripRef = useRef<HTMLDivElement | null>(null);
  const latestBall = ballsNewestFirst[0];
  const score = latestBall?.score ?? match?.score ?? {
    runs: 0,
    wickets: 0,
    overs: '0.0',
    runRate: 0,
  };
  const activeInnings = latestBall?.innings ?? match?.currentInnings ?? 1;
  const activeOver =
    latestBall?.over ?? Math.floor(Number(score.overs)) + 1;
  const { batting, bowling } = deriveBattingBowling(match, activeInnings);
  const thisOverBalls = getThisOverBalls(
    ballsNewestFirst,
    activeInnings,
    activeOver,
  );
  const statusUi = STATUS_DISPLAY[status];

  useEffect(() => {
    const el = overStripRef.current;
    if (el) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [thisOverBalls.length]);

  return (
    <header className="border-t-2 border-b border-t-[var(--accent)] border-b-[var(--border-subtle)] bg-gradient-to-br from-[#101C2E] via-[var(--bg-surface)] to-[#09101B]">
      <div className="px-2.5 py-2 sm:px-4">
        {/* Row 1: Compact broadcast identity & live connection status */}
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-display shrink-0 text-sm font-extrabold tracking-wider whitespace-nowrap text-[var(--text-primary)] uppercase">
            Krikbuzz Live
          </h1>
          <span
            role="status"
            data-testid="connection-status"
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider whitespace-nowrap uppercase ${statusUi.badgeClass}`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${statusUi.dotClass}`}
            />
            {statusUi.label}
          </span>
        </div>

        {/* Row 2: Compact match strip + condensed tabular score */}
        <div className="mt-1.5 flex items-end justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-medium text-[var(--text-secondary)] sm:text-xs">
              {match
                ? match.title
                : isLoading
                  ? 'Loading match centre…'
                  : 'Demo Match'}
            </p>
            <div className="mt-0.5 flex items-center gap-1.5 sm:gap-2">
              <span className="font-display text-base font-bold tracking-wide text-[var(--text-primary)] sm:text-lg">
                {batting}
              </span>
              <span className="text-xs text-[var(--text-secondary)]">vs</span>
              <span className="font-display text-sm font-semibold tracking-wide text-[var(--text-secondary)] sm:text-base">
                {bowling}
              </span>
              <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[#CBD5E1] uppercase">
                Inn {activeInnings}
              </span>
            </div>
          </div>

          <div className="shrink-0 text-right">
            <div className="flex items-baseline justify-end gap-1.5 sm:gap-2">
              <span
                data-testid="scoreboard-runs"
                className="font-display tabular-score text-3xl leading-none font-extrabold tracking-tight text-[var(--text-primary)] sm:text-4xl"
              >
                {score.runs}/{score.wickets}
              </span>
              <span
                data-testid="scoreboard-overs"
                className="font-mono-code tabular-score text-xs font-semibold text-[var(--text-secondary)] sm:text-sm"
              >
                {score.overs} ov
              </span>
            </div>
            <p className="font-mono-code tabular-score mt-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
              CRR {score.runRate.toFixed(2)}
            </p>
          </div>
        </div>

        {/* Row 3: Compact This-Over strip supporting >6 chips (wides/no-balls) */}
        <div className="mt-2 flex items-center gap-2 border-t border-[var(--border-subtle)]/70 pt-1.5">
          <div className="flex shrink-0 items-center gap-1">
            <span className="text-[10px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
              This Over
            </span>
            {thisOverBalls.length > 6 && (
              <span className="font-mono-code rounded bg-[var(--bg-elevated)] px-1 py-0.5 text-[9px] font-semibold text-[var(--text-secondary)]">
                {thisOverBalls.length}b
              </span>
            )}
          </div>
          <div
            ref={overStripRef}
            data-testid="this-over-strip"
            aria-label="Current over deliveries"
            className="flex min-h-8 min-w-0 max-w-full flex-1 items-center gap-1.5 overflow-x-auto py-0.5"
          >
            {thisOverBalls.length === 0 ? (
              <span className="text-xs text-[var(--text-secondary)]">
                {isLoading ? 'Syncing deliveries…' : 'Over starting…'}
              </span>
            ) : (
              thisOverBalls.map((ball, index) => (
                <BallChip
                  key={ball.seq}
                  ball={ball}
                  size="compact"
                  animate={index === thisOverBalls.length - 1}
                />
              ))
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
