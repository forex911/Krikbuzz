'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { parseOversToLegalBalls } from '@/lib/ballStore';
import {
  countThisOverLegalBalls,
  formatTeamDisplayName,
  getThisOverBalls,
  getThisOverRuns,
} from '@/lib/format';
import type {
  BallMessage,
  ConnectionStatus,
  MatchDetail,
  PublicUser,
} from '@/lib/types';
import { BallChip } from './BallChip';
import {
  BoltIcon,
  ShieldTeamIcon,
  SparklesIcon,
  TargetIcon,
  UserIcon,
} from './Icons';

interface ScoreboardProps {
  match: MatchDetail | null;
  ballsNewestFirst: readonly BallMessage[];
  status: ConnectionStatus;
  isLoading: boolean;
  strikerName?: string;
  nonStrikerName?: string;
  bowlerName?: string;
  extrasCount?: number;
  compactMobile?: boolean;
  activeNavSection?: 'match' | 'predict' | 'ask';
  onSelectNavSection?: (section: 'match' | 'predict' | 'ask') => void;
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
      'border border-[var(--nav-border)] bg-[var(--nav-pill-bg)] text-[var(--nav-muted)]',
    dotClass: 'bg-[var(--nav-muted)]',
  },
  connecting: {
    label: 'Connecting',
    badgeClass:
      'border border-[var(--nav-border)] bg-[var(--nav-pill-bg)] text-[var(--nav-muted)]',
    dotClass: 'bg-[var(--accent-lime)]',
  },
  live: {
    label: 'Live',
    badgeClass:
      'bg-[var(--live-pill-bg)] text-[var(--live-pill-ink)]',
    dotClass: 'bg-[var(--live-pill-ink)]',
  },
  reconnecting: {
    label: 'Reconnecting',
    badgeClass:
      'bg-[var(--extra-bg)] text-[var(--extra-text)]',
    dotClass: 'bg-[var(--extra-text)]',
  },
  offline: {
    label: 'Offline',
    badgeClass:
      'border border-[var(--nav-border)] bg-[var(--nav-pill-bg)] text-[var(--nav-muted)]',
    dotClass: 'bg-[var(--nav-muted)]',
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
  strikerName,
  nonStrikerName,
  extrasCount,
  compactMobile = false,
  activeNavSection = 'match',
  onSelectNavSection,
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
  const thisOverRuns = getThisOverRuns(thisOverBalls);
  const remainingLegalSlots = Math.max(
    0,
    6 - countThisOverLegalBalls(thisOverBalls),
  );

  const displayStriker =
    strikerName ?? match?.striker ?? latestBall?.batter ?? '—';
  const displayNonStriker =
    nonStrikerName ?? match?.nonStriker ?? '—';
  const displayExtras = extrasCount ?? match?.extras ?? 0;

  const chasingTarget =
    match &&
    match.target !== null &&
    match.target !== undefined &&
    activeInnings === match.currentInnings
      ? match.target
      : null;
  const legalBallsBowled = parseOversToLegalBalls(score.overs);
  const runsNeeded =
    chasingTarget !== null ? Math.max(0, chasingTarget - score.runs) : null;
  const ballsRemaining = Math.max(0, 120 - legalBallsBowled);

  const statusUi = STATUS_DISPLAY[status];
  const battingName = formatTeamDisplayName(batting);
  const bowlingName = formatTeamDisplayName(bowling);

  useEffect(() => {
    const el = overStripRef.current;
    if (el) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [thisOverBalls.length]);

  return (
    <>
      {/* Sticky Dark Broadcast Top Bar */}
      <header className="sticky top-0 z-30 shrink-0 border-b border-[var(--nav-border)] bg-[var(--bg-nav)] text-[var(--nav-text)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-4 lg:gap-6">
            <h1 className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Image
                src="/brand/krikbuzz-icon.webp"
                alt=""
                width={411}
                height={404}
                priority
                unoptimized
                className="h-6 w-6 shrink-0 object-contain sm:h-7 sm:w-7"
              />
              <Image
                src="/brand/krikbuzz-wordmark.webp"
                alt="Krikbuzz Live"
                width={720}
                height={136}
                priority
                unoptimized
                className="h-3 w-auto object-contain min-[360px]:h-3.5 sm:h-4"
              />
            </h1>

            {onSelectNavSection && (
              <nav aria-label="Quick views" className="hidden items-center gap-1 lg:flex">
                <button
                  type="button"
                  onClick={() => onSelectNavSection('match')}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] px-3 py-2 text-xs font-semibold transition ${
                    activeNavSection === 'match'
                      ? 'bg-[var(--nav-pill-bg)] text-[var(--accent-lime)]'
                      : 'text-[var(--nav-muted)] hover:bg-[var(--nav-pill-bg)] hover:text-[var(--nav-text)]'
                  }`}
                >
                  Match
                </button>
                <button
                  type="button"
                  onClick={() => onSelectNavSection('predict')}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] px-3 py-2 text-xs font-semibold transition ${
                    activeNavSection === 'predict'
                      ? 'bg-[var(--nav-pill-bg)] text-[var(--accent-lime)]'
                      : 'text-[var(--nav-muted)] hover:bg-[var(--nav-pill-bg)] hover:text-[var(--nav-text)]'
                  }`}
                >
                  <TargetIcon className="h-3.5 w-3.5" />
                  Predict
                </button>
                <button
                  type="button"
                  onClick={() => onSelectNavSection('ask')}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] px-3 py-2 text-xs font-semibold transition ${
                    activeNavSection === 'ask'
                      ? 'bg-[var(--nav-pill-bg)] text-[var(--accent-lime)]'
                      : 'text-[var(--nav-muted)] hover:bg-[var(--nav-pill-bg)] hover:text-[var(--nav-text)]'
                  }`}
                >
                  <SparklesIcon className="h-3.5 w-3.5" />
                  Ask AI
                </button>
              </nav>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <Link
              href="/about"
              data-testid="header-about-link"
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-[10px] px-2 py-2 text-xs font-semibold whitespace-nowrap text-[var(--nav-muted)] transition hover:bg-[var(--nav-pill-bg)] hover:text-[var(--nav-text)] sm:px-3"
            >
              About
            </Link>

            {user ? (
              <div className="flex shrink-0 items-center gap-2">
                <span className="hidden max-w-[140px] truncate text-xs font-semibold text-[var(--nav-muted)] sm:inline">
                  {user.name}
                </span>
                {onLogout && (
                  <button
                    type="button"
                    data-testid="header-auth-button"
                    aria-label={`Sign out (${user.name})`}
                    title={`Signed in as ${user.name}`}
                    onClick={onLogout}
                    className="inline-flex min-h-[44px] shrink-0 items-center rounded-[10px] border border-[var(--nav-border)] bg-[var(--nav-pill-bg)] px-2.5 py-2 text-xs font-bold whitespace-nowrap text-[var(--nav-text)] transition hover:bg-[var(--bg-nav)] sm:px-3.5"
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
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[10px] bg-[var(--accent-lime)] px-2.5 py-2 text-xs font-extrabold whitespace-nowrap text-[var(--accent-lime-ink)] transition hover:bg-[var(--accent-lime-hover)] sm:px-3.5"
                >
                  <UserIcon className="hidden h-3.5 w-3.5 shrink-0 min-[360px]:inline" />
                  <span>Sign in</span>
                </button>
              )
            )}
          </div>
        </div>
      </header>

      {/* Night Stadium Hero Scoreboard + Attached Striker/This-Over White Dock */}
      <section
        aria-label="Match scoreboard"
        className="mx-auto w-full max-w-6xl shrink-0 px-3 pt-2.5 sm:px-4 sm:pt-3"
      >
        <div className="overflow-hidden rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[var(--shadow-card)]">
          {/* Dark Stadium Hero Banner */}
          <div
            className={`relative overflow-hidden bg-[var(--hero-bg)] text-[var(--hero-text)] ${
              compactMobile
                ? 'px-3.5 py-2 lg:px-6 lg:py-4'
                : 'px-4 py-3 sm:px-6 sm:py-4'
            }`}
          >
            <Image
              src="/brand/stadium-hero.webp"
              alt=""
              fill
              priority
              unoptimized
              className="pointer-events-none object-cover object-right select-none"
            />
            <div
              aria-hidden="true"
              className="hero-scrim pointer-events-none absolute inset-0"
            />

            <div className="relative z-10 max-w-2xl">
              {/* Row 1: Live badge + T20 demo innings marker */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                <span
                  role="status"
                  data-testid="connection-status"
                  className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-bold tracking-wider uppercase whitespace-nowrap ${statusUi.badgeClass}`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${statusUi.dotClass}`}
                  />
                  {statusUi.label}
                </span>
                <span className="text-[11px] font-bold tracking-wider uppercase text-[var(--hero-muted)] sm:text-xs">
                  T20 · DEMO · INNINGS {activeInnings}
                </span>
              </div>

              {/* Row 2: Match teams */}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 sm:mt-2">
                <span
                  aria-hidden="true"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--accent-lime)] text-[var(--accent-lime-ink)]"
                >
                  <ShieldTeamIcon className="h-3.5 w-3.5" />
                </span>
                <span className="text-base font-extrabold tracking-tight text-[var(--hero-text)] sm:text-xl">
                  {battingName}
                </span>
                <span className="text-xs font-medium text-[var(--hero-muted)] sm:text-sm">
                  vs {bowlingName}
                </span>
              </div>

              {/* Row 3: Giant Condensed Tabular Score */}
              <div className="mt-1 flex flex-wrap items-baseline gap-2.5 sm:mt-1.5">
                <span
                  data-testid="scoreboard-runs"
                  className="font-display tabular-score text-[48px] leading-[0.92] font-extrabold tracking-tight text-[var(--hero-text)] sm:text-[58px]"
                >
                  {score.runs}/
                  <span className="text-[var(--accent-lime)]">
                    {score.wickets}
                  </span>
                </span>
                <span className="tabular-score text-sm font-semibold text-[var(--hero-muted)] sm:text-base">
                  <span data-testid="scoreboard-overs">{score.overs} ov</span>
                  <span className="opacity-75"> / 20</span>
                </span>
              </div>

              {/* Row 4: CRR, Extras, and grounded chasing Target (when available) */}
              <div
                className={
                  compactMobile
                    ? 'hidden lg:mt-2 lg:block'
                    : 'mt-2 space-y-0.5'
                }
              >
                <p className="tabular-score flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs font-medium text-[var(--hero-muted)]">
                  <span>
                    CRR{' '}
                    <strong className="font-bold text-[var(--hero-text)]">
                      {score.runRate.toFixed(2)}
                    </strong>
                  </span>
                  <span aria-hidden="true" className="opacity-50">
                    |
                  </span>
                  <span>
                    Extras{' '}
                    <strong className="font-bold text-[var(--hero-text)]">
                      {displayExtras}
                    </strong>
                  </span>
                  {chasingTarget !== null && (
                    <>
                      <span aria-hidden="true" className="opacity-50">
                        |
                      </span>
                      <span>
                        Target{' '}
                        <strong className="font-bold text-[var(--hero-text)]">
                          {chasingTarget}
                        </strong>
                      </span>
                    </>
                  )}
                  {isLoading && !match && (
                    <span className="text-[var(--accent-lime)]">
                      · Syncing…
                    </span>
                  )}
                </p>

                {chasingTarget !== null && runsNeeded !== null && (
                  <p className="tabular-score text-xs font-bold text-[var(--accent-lime)]">
                    {runsNeeded > 0
                      ? `Need ${runsNeeded} off ${ballsRemaining}`
                      : `${batting} reached target ${chasingTarget}`}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Attached White Dock: On strike + Non-striker + This over 6 circular slots */}
          <div
            className={`border-t border-[var(--border-default)] bg-[var(--bg-card)] px-3.5 sm:px-6 ${
              compactMobile ? 'py-1.5 lg:py-2.5' : 'py-2.5'
            }`}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              {/* Left: Live Striker & Non-Striker */}
              <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center sm:gap-5">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-lime)] text-[var(--accent-lime-ink)]"
                  >
                    <BoltIcon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-[11px] leading-none font-semibold text-[var(--text-secondary)]">
                      On strike
                    </span>
                    <span
                      data-testid="striker-name"
                      className="block truncate text-xs font-bold text-[var(--text-primary)] sm:text-sm"
                    >
                      {displayStriker}
                    </span>
                  </div>
                </div>

                <span
                  aria-hidden="true"
                  className="hidden h-7 w-px bg-[var(--border-default)] sm:block"
                />

                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[var(--primary)]"
                  >
                    <UserIcon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-[11px] leading-none font-semibold text-[var(--text-secondary)]">
                      Non-striker
                    </span>
                    <span
                      data-testid="non-striker-name"
                      className="block truncate text-xs font-bold text-[var(--text-primary)] sm:text-sm"
                    >
                      {displayNonStriker}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: This over + 6 circular ball slots */}
              <div
                className={
                  compactMobile
                    ? 'hidden items-center justify-between gap-2.5 lg:flex'
                    : 'flex items-center justify-between gap-2.5 border-t border-[var(--border-default)] pt-2 sm:border-t-0 sm:pt-0'
                }
              >
                <div className="shrink-0">
                  <span className="block text-[11px] leading-none font-semibold text-[var(--text-secondary)]">
                    This over
                  </span>
                  <span className="tabular-score text-xs font-bold text-[var(--text-primary)]">
                    {thisOverRuns} run{thisOverRuns === 1 ? '' : 's'}
                    {thisOverBalls.length > 6
                      ? ` · ${thisOverBalls.length}b`
                      : ''}
                  </span>
                </div>

                <div
                  ref={overStripRef}
                  data-testid="this-over-strip"
                  aria-label="Current over deliveries"
                  className="no-scrollbar flex min-h-8 min-w-0 flex-1 items-center justify-start gap-1 overflow-x-auto min-[360px]:gap-1.5 sm:flex-initial sm:justify-end"
                >
                  {thisOverBalls.map((ball, index) => (
                    <BallChip
                      key={ball.seq}
                      ball={ball}
                      size="compact"
                      animate={index === thisOverBalls.length - 1}
                    />
                  ))}
                  {Array.from({ length: remainingLegalSlots }).map(
                    (_, slotIdx) => (
                      <span
                        key={`empty-slot-${slotIdx}`}
                        aria-hidden="true"
                        className="inline-flex h-7 w-7 shrink-0 rounded-full border border-dashed border-[var(--slot-border)] bg-[var(--bg-card)] min-[360px]:h-8 min-[360px]:w-8"
                      />
                    ),
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}