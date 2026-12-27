'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { getThisOverBalls } from '@/lib/format';
import type {
  BallMessage,
  ConnectionStatus,
  MatchDetail,
  PublicUser,
} from '@/lib/types';
import { BallChip } from './BallChip';

interface ScoreboardProps {
  match: MatchDetail | null;
  ballsNewestFirst: readonly BallMessage[];
  status: ConnectionStatus;
  isLoading: boolean;
  user?: PublicUser | null;
  onOpenAuth?: () => void;
  onLogout?: () => void;
}

const STATUS_DISPLAY: Record<
  ConnectionStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  sample: {
    label: 'Preview',
    badgeClass:
      'border-[var(--border-default)] bg-[var(--bg-muted)] text-[var(--text-secondary)]',
    dotClass: 'bg-[var(--text-secondary)]',
  },
  connecting: {
    label: 'Connecting',
    badgeClass:
      'border-[var(--border-default)] bg-[var(--bg-muted)] text-[var(--text-secondary)]',
    dotClass: 'bg-[var(--primary)]',
  },
  live: {
    label: 'Live',
    badgeClass:
      'border-[var(--status-live-border)] bg-[var(--status-live-bg)] text-[var(--status-live-text)]',
    dotClass: 'bg-[var(--four)]',
  },
  reconnecting: {
    label: 'Reconnecting',
    badgeClass:
      'border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-text)]',
    dotClass: 'bg-[var(--extra-text)]',
  },
  offline: {
    label: 'Offline',
    badgeClass:
      'border-[var(--border-default)] bg-[var(--bg-muted)] text-[var(--text-secondary)]',
    dotClass: 'bg-[var(--text-secondary)]',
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
  user = null,
  onOpenAuth,
  onLogout,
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
    <header className="border-b border-[var(--border-default)] bg-[var(--bg-card)]">
      <div className="px-2.5 pt-1 pb-1 min-[360px]:px-4">
        {/* Row 1: Brand mark & wordmark, live status, About link & top-right Sign in / Sign out */}
        <div className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 sm:gap-2">
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            <h1 className="flex shrink-0 items-center gap-1 sm:gap-2">
              <Image
                src="/brand/krikbuzz-icon.webp"
                alt=""
                width={411}
                height={404}
                priority
                unoptimized
                className="h-6 w-6 shrink-0 object-contain sm:h-8 sm:w-8"
              />
              <span className="inline-flex shrink-0 items-center rounded-md bg-[var(--text-primary)] px-1 py-0.5 min-[360px]:px-1.5 sm:px-2 sm:py-1">
                <Image
                  src="/brand/krikbuzz-wordmark.webp"
                  alt="Krikbuzz Live"
                  width={720}
                  height={136}
                  priority
                  unoptimized
                  className="h-2.5 w-auto object-contain min-[360px]:h-3 sm:h-4"
                />
              </span>
            </h1>
            {match && (
              <span className="hidden truncate text-xs text-[var(--text-secondary)] md:inline">
                · {match.title}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <span
              role="status"
              data-testid="connection-status"
              className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-1.5 text-xs font-semibold whitespace-nowrap sm:gap-1.5 sm:px-2.5 ${statusUi.badgeClass}`}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${statusUi.dotClass}`}
              />
              {statusUi.label}
            </span>
            <Link
              href="/about"
              data-testid="header-about-link"
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-[12px] px-1.5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--text-secondary)] transition hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] min-[360px]:px-2 sm:px-2.5"
            >
              About
            </Link>
            {user ? (
              <div className="flex shrink-0 items-center gap-2">
                <span className="hidden max-w-[140px] truncate text-xs font-semibold text-[var(--text-secondary)] sm:inline">
                  {user.name}
                </span>
                {onLogout && (
                  <button
                    type="button"
                    data-testid="header-auth-button"
                    aria-label={`Sign out (${user.name})`}
                    title={`Signed in as ${user.name}`}
                    onClick={onLogout}
                    className="inline-flex min-h-[44px] shrink-0 items-center rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] px-2 py-2 text-xs font-semibold whitespace-nowrap text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)] min-[360px]:px-2.5 sm:px-3"
                  >
                    Sign out
                  </button>
                )}
              </div>
            ) : (
              onOpenAuth && (
                <button
                  type="button"
                  data-testid="header-auth-button"
                  onClick={onOpenAuth}
                  className="inline-flex min-h-[44px] shrink-0 items-center rounded-[12px] border border-[var(--primary)] bg-[var(--primary-soft)] px-2 py-2 text-xs font-bold whitespace-nowrap text-[var(--primary)] transition hover:bg-[var(--primary)] hover:text-[var(--primary-ink)] min-[360px]:px-2.5 sm:px-3.5"
                >
                  Sign in
                </button>
              )
            )}
          </div>
        </div>

        {/* Row 2: Score first (Barlow Condensed >= 48px), teams and rate paired cleanly */}
        <div className="mt-0.5 flex items-center justify-between gap-4">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-bold tracking-tight text-[var(--text-primary)]">
                {batting}
              </span>
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                vs {bowling}
              </span>
              <span className="rounded-md border border-[var(--border-default)] bg-[var(--bg-muted)] px-1.5 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                Inn {activeInnings}
              </span>
            </div>
            <p className="tabular-score text-xs font-semibold text-[var(--text-secondary)]">
              <span data-testid="scoreboard-overs">{score.overs} ov</span>
              {' · '}
              <span>CRR {score.runRate.toFixed(2)}</span>
              {isLoading && !match ? ' · Syncing…' : ''}
            </p>
          </div>

          <div className="shrink-0 text-right">
            <span
              data-testid="scoreboard-runs"
              className="font-display tabular-score block text-[48px] leading-[0.95] font-extrabold tracking-tight text-[var(--text-primary)] sm:text-[54px]"
            >
              {score.runs}/{score.wickets}
            </span>
          </div>
        </div>

        {/* Row 3: This Over second — compact 32px chips */}
        <div className="mt-1 flex items-center gap-2 border-t border-[var(--border-default)] pt-1">
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              This Over
            </span>
            {thisOverBalls.length > 6 && (
              <span className="tabular-score rounded-md bg-[var(--bg-muted)] px-1.5 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                {thisOverBalls.length}b
              </span>
            )}
          </div>
          <div
            ref={overStripRef}
            data-testid="this-over-strip"
            aria-label="Current over deliveries"
            className="flex min-h-8 min-w-0 max-w-full flex-1 items-center gap-1.5 overflow-x-auto"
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
