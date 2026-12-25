import { getThisOverBalls } from '@/lib/format';
import type { BallMessage, ConnectionStatus, MatchDetail } from '@/lib/types';
import { BallChip } from './BallChip';

interface ScoreboardProps {
  match: MatchDetail;
  ballsNewestFirst: readonly BallMessage[];
  status: ConnectionStatus;
  isSample?: boolean;
}

const STATUS_DISPLAY: Record<
  ConnectionStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  sample: {
    label: 'SAMPLE DATA',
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
    dotClass: 'bg-[#CBD5E1]',
  },
  offline: {
    label: 'OFFLINE',
    badgeClass: 'border-[#475569] bg-[#141D2B] text-[#CBD5E1]',
    dotClass: 'bg-[#64748B]',
  },
};

export function Scoreboard({
  match,
  ballsNewestFirst,
  status,
  isSample = false,
}: ScoreboardProps) {
  const latestBall = ballsNewestFirst[0];
  const score = latestBall?.score ?? match.score;
  const activeOver = latestBall?.over ?? Math.floor(Number(score.overs)) + 1;
  const thisOverBalls = getThisOverBalls(
    ballsNewestFirst,
    match.currentInnings,
    activeOver,
  );
  const statusUi = STATUS_DISPLAY[status];

  return (
    <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur">
      <div className="px-3 py-2 sm:px-4">
        {/* Row 1: Compact single-line broadcast identity & connection/sample status */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="font-display shrink-0 text-sm font-extrabold tracking-wider whitespace-nowrap text-[var(--text-primary)] uppercase">
              Krikbuzz Live
            </span>
            {isSample && (
              <span className="shrink-0 rounded bg-[#1E293B] px-1.5 py-0.5 text-[10px] font-semibold tracking-wider whitespace-nowrap text-[#CBD5E1] uppercase">
                Step 1 Preview
              </span>
            )}
          </div>
          <span
            role="status"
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
        <div className="mt-1.5 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-[var(--text-secondary)]">
              {match.title}
            </p>
            <div className="mt-0.5 flex items-center gap-2">
              <span className="font-display text-lg font-bold tracking-wide text-[var(--text-primary)]">
                {match.battingTeam}
              </span>
              <span className="text-xs text-[var(--text-secondary)]">vs</span>
              <span className="font-display text-base font-semibold tracking-wide text-[var(--text-secondary)]">
                {match.bowlingTeam}
              </span>
              <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] uppercase">
                Inn {match.currentInnings}
              </span>
            </div>
          </div>

          <div className="shrink-0 text-right">
            <div className="flex items-baseline justify-end gap-2">
              <span className="font-display tabular-score text-4xl leading-none font-extrabold tracking-tight text-[var(--text-primary)]">
                {score.runs}/{score.wickets}
              </span>
              <span className="font-mono-code tabular-score text-sm font-semibold text-[var(--text-secondary)]">
                {score.overs} ov
              </span>
            </div>
            <p className="font-mono-code tabular-score mt-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
              CRR {score.runRate.toFixed(2)}
            </p>
          </div>
        </div>

        {/* Row 3: Compact This-Over strip */}
        <div className="mt-2 flex items-center gap-2 border-t border-[var(--border-subtle)]/70 pt-1.5">
          <span className="shrink-0 text-[10px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
            This Over
          </span>
          <div
            aria-label="Current over deliveries"
            className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5"
          >
            {thisOverBalls.length === 0 ? (
              <span className="text-xs text-[var(--text-secondary)]">
                Over starting…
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
