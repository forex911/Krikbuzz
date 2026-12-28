'use client';

import Image from 'next/image';
import { parseOversToLegalBalls } from '@/lib/ballStore';
import {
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
import { OverRing } from './OverRing';

interface ArenaSharedProps {
  match: MatchDetail | null;
  ballsNewestFirst: readonly BallMessage[];
  status: ConnectionStatus;
  isLoading: boolean;
  strikerName?: string;
  nonStrikerName?: string;
  bowlerName?: string;
  extrasCount?: number;
  user?: PublicUser | null;
  onOpenAuth?: () => void;
  onLogout?: () => void;
}

const STATUS_UI: Record<
  ConnectionStatus,
  { label: string; badgeClass: string }
> = {
  sample: {
    label: 'Preview',
    badgeClass: 'bg-[var(--raised)] text-[var(--muted)]',
  },
  connecting: {
    label: 'Connecting',
    badgeClass: 'bg-[var(--raised)] text-[var(--muted)]',
  },
  live: {
    label: 'LIVE',
    badgeClass: 'bg-[var(--red)] text-[var(--white)]',
  },
  reconnecting: {
    label: 'Reconnecting',
    badgeClass: 'bg-[var(--amber)] text-[var(--night)]',
  },
  offline: {
    label: 'Offline',
    badgeClass: 'bg-[var(--raised)] text-[var(--muted)]',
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

export function ArenaHeader({
  match,
  ballsNewestFirst,
  status,
  user = null,
  onOpenAuth,
  onLogout,
}: Pick<
  ArenaSharedProps,
  'match' | 'ballsNewestFirst' | 'status' | 'user' | 'onOpenAuth' | 'onLogout'
>) {
  const latestBall = ballsNewestFirst[0];
  const activeInnings = latestBall?.innings ?? match?.currentInnings ?? 1;
  const { batting, bowling } = deriveBattingBowling(match, activeInnings);
  const battingName = formatTeamDisplayName(batting);
  const bowlingName = formatTeamDisplayName(bowling);
  const statusUi = STATUS_UI[status];

  return (
    <header className="w-full bg-[var(--night)] text-[var(--white)]">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 md:gap-5 md:px-8 md:py-[18px]">
        <h1 className="font-display flex shrink-0 items-center gap-2 text-[20px] leading-none font-extrabold tracking-tight text-[var(--white)] min-[360px]:text-[21px] md:text-[28px]">
          <Image
            src="/brand/krikbuzz-icon.webp"
            alt=""
            width={411}
            height={404}
            priority
            unoptimized
            className="h-6 w-6 shrink-0 rounded-full object-contain md:h-7 md:w-7"
          />
          <span>
            Krikbuzz <span className="text-[var(--lime)]">Live</span>
          </span>
        </h1>

        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            role="status"
            data-testid="connection-status"
            className={`inline-flex shrink-0 items-center rounded-[20px] px-2.5 py-1 text-[11px] font-bold tracking-wider uppercase md:text-xs ${statusUi.badgeClass}`}
          >
            {statusUi.label}
          </span>
          <span className="hidden truncate text-[14px] text-[var(--muted)] md:inline">
            {battingName} vs {bowlingName}, Innings {activeInnings}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <>
              <span className="hidden max-w-[140px] truncate text-sm font-semibold text-[var(--muted)] md:inline">
                {user.name}
              </span>
              {onLogout && (
                <button
                  type="button"
                  data-testid="header-auth-button"
                  aria-label={`Sign out (${user.name})`}
                  title={`Signed in as ${user.name}`}
                  onClick={onLogout}
                  className="inline-flex h-[44px] shrink-0 items-center rounded-full border border-[var(--input-line)] bg-[var(--raised)] px-[18px] text-sm font-bold whitespace-nowrap text-[var(--white)] transition hover:bg-[var(--panel)] md:h-[46px] md:px-6 md:text-[15px]"
                >
                  Sign out
                </button>
              )}
            </>
          ) : (
            onOpenAuth && (
              <button
                type="button"
                data-testid="header-auth-button"
                onClick={onOpenAuth}
                className="inline-flex h-[44px] shrink-0 items-center rounded-full bg-[var(--lime)] px-[18px] text-sm font-bold whitespace-nowrap text-[var(--night)] transition md:h-[46px] md:px-6 md:text-[15px]"
              >
                <span className="hidden md:inline">Join the game</span>
                <span className="md:hidden">Join</span>
              </button>
            )
          )}
        </div>
      </div>

      {status === 'reconnecting' && (
        <div className="mx-auto max-w-[1360px] px-4 pb-2.5 md:px-8">
          <span
            role="status"
            className="inline-flex items-center rounded-full bg-[var(--amber)] px-3.5 py-1 text-xs font-bold text-[var(--night)]"
          >
            Reconnecting...
          </span>
        </div>
      )}
    </header>
  );
}

function deriveScoreSummary(
  match: MatchDetail | null,
  ballsNewestFirst: readonly BallMessage[],
) {
  const latestBall = ballsNewestFirst[0];
  const score = latestBall?.score ?? match?.score ?? {
    runs: 0,
    wickets: 0,
    overs: '0.0',
    runRate: 0,
  };
  const activeInnings = latestBall?.innings ?? match?.currentInnings ?? 1;
  const legalBallsBowled = parseOversToLegalBalls(score.overs);
  const completedOvers = Math.floor(legalBallsBowled / 6);
  const inningsEndedOnBoundary =
    legalBallsBowled > 0 &&
    legalBallsBowled % 6 === 0 &&
    (match?.status === 'finished' ||
      score.wickets >= 10 ||
      legalBallsBowled >= 120);
  const activeOver =
    latestBall?.over ??
    (inningsEndedOnBoundary ? completedOvers : Math.min(20, completedOvers + 1));
  const { batting } = deriveBattingBowling(match, activeInnings);
  const battingName = formatTeamDisplayName(batting);
  const chasingTarget =
    match &&
      match.target !== null &&
      match.target !== undefined &&
      activeInnings === match.currentInnings
      ? match.target
      : null;
  const runsNeeded =
    chasingTarget !== null ? Math.max(0, chasingTarget - score.runs) : null;
  const ballsRemaining = Math.max(0, 120 - legalBallsBowled);

  return {
    latestBall,
    score,
    activeInnings,
    activeOver,
    batting,
    battingName,
    chasingTarget,
    runsNeeded,
    ballsRemaining,
  };
}

export function CompactScoreBar({
  match,
  ballsNewestFirst,
}: Pick<ArenaSharedProps, 'match' | 'ballsNewestFirst'>) {
  const summary = deriveScoreSummary(match, ballsNewestFirst);

  return (
    <section
      aria-label="Live score summary"
      data-testid="compact-score-bar"
      className="flex items-center justify-between gap-2 rounded-[18px] bg-[var(--violet)] px-4 py-2.5 text-[var(--white)]"
    >
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="font-display truncate text-[14px] font-bold">
          {summary.batting}
        </span>
        <span className="font-display tabular-score shrink-0 text-[22px] leading-none font-extrabold">
          {summary.score.runs}
          <span className="text-[var(--lime)]">/</span>
          {summary.score.wickets}
        </span>
      </div>
      <div className="tabular-score shrink-0 text-right text-xs font-semibold text-[var(--violet-text)]">
        <span>
          {summary.score.overs} ov · rate {summary.score.runRate.toFixed(2)}
        </span>
        {summary.runsNeeded !== null && (
          <span className="ml-2 font-bold text-[var(--lime)]">
            Need {summary.runsNeeded}
          </span>
        )}
      </div>
    </section>
  );
}

export function ScoreCard({
  match,
  ballsNewestFirst,
  isLoading,
  strikerName,
  nonStrikerName,
  bowlerName,
  extrasCount,
}: Omit<ArenaSharedProps, 'user' | 'onOpenAuth' | 'onLogout' | 'status'>) {
  const summary = deriveScoreSummary(match, ballsNewestFirst);
  const {
    latestBall,
    score,
    activeInnings,
    activeOver,
    battingName,
    chasingTarget,
    runsNeeded,
    ballsRemaining,
  } = summary;

  const thisOverBalls = getThisOverBalls(
    ballsNewestFirst,
    activeInnings,
    activeOver,
  );
  const thisOverRuns = getThisOverRuns(thisOverBalls);

  const displayStriker =
    strikerName ?? match?.striker ?? latestBall?.batter ?? '—';
  const displayNonStriker =
    nonStrikerName ?? match?.nonStriker ?? '—';
  const displayBowler =
    bowlerName ?? match?.bowler ?? latestBall?.bowler ?? '—';
  const displayExtras = extrasCount ?? match?.extras ?? 0;

  if (isLoading && !match && ballsNewestFirst.length === 0) {
    return (
      <section
        aria-busy="true"
        aria-label="Loading live score"
        className="flex flex-1 flex-col items-center justify-between gap-4 rounded-[28px] bg-[var(--violet)] px-4 py-5 text-[var(--white)] md:h-full md:rounded-[32px] lg:gap-5 lg:px-8 lg:py-[30px]"
      >
        <div className="flex w-full items-end justify-between gap-3">
          <div className="space-y-2">
            <div className="hidden h-5 w-28 animate-pulse rounded bg-[var(--violet-deep)] motion-reduce:animate-none lg:block" />
            <div className="h-14 w-36 animate-pulse rounded-[16px] bg-[var(--violet-deep)] motion-reduce:animate-none lg:h-24 lg:w-52" />
          </div>
          <div className="space-y-2">
            <div className="h-4 w-28 animate-pulse rounded bg-[var(--violet-deep)] motion-reduce:animate-none" />
            <div className="h-4 w-24 animate-pulse rounded bg-[var(--violet-deep)] motion-reduce:animate-none" />
          </div>
        </div>
        <div className="h-[268px] w-[268px] animate-pulse rounded-full bg-[var(--violet-deep)] motion-reduce:animate-none lg:h-[340px] lg:w-[340px]" />
        <div className="hidden w-full grid-cols-2 gap-3 lg:grid">
          <div className="h-[70px] animate-pulse rounded-[18px] bg-[var(--violet-deep)] motion-reduce:animate-none" />
          <div className="h-[70px] animate-pulse rounded-[18px] bg-[var(--violet-deep)] motion-reduce:animate-none" />
        </div>
      </section>
    );
  }

  const legalBallsThisInnings = parseOversToLegalBalls(score.overs);
  const isInningsComplete =
    Boolean(latestBall) &&
    (score.wickets >= 10 || legalBallsThisInnings >= 120);

  return (
    <section
      aria-label="Live score"
      className="flex flex-1 flex-col items-center gap-2.5 rounded-[28px] bg-[var(--violet)] px-4 py-4 text-[var(--white)] md:h-full md:justify-between md:rounded-[32px] lg:gap-5 lg:px-8 lg:py-[30px]"
    >
      {/* Top score & rate row */}
      <div className="font-display flex w-full flex-nowrap items-end justify-between gap-2 self-stretch lg:flex-wrap lg:gap-3">
        <div className="shrink-0">
          <div className="hidden text-[20px] font-bold leading-tight text-[var(--white)] lg:block">
            {battingName}
          </div>
          <span
            data-testid="scoreboard-runs"
            className="font-display tabular-score block text-[52px] leading-none font-extrabold tracking-tight text-[var(--white)] min-[360px]:text-[64px] lg:text-[112px]"
          >
            {score.runs}
            <span className="text-[var(--lime)]">/</span>
            {score.wickets}
          </span>
        </div>

        <div className="min-w-0 text-right font-sans">
          <div className="font-display text-[14px] font-semibold leading-snug text-[var(--white)] lg:hidden">
            {battingName}
          </div>
          <div
            data-testid="scoreboard-overs"
            className="tabular-score text-[14px] font-semibold text-[var(--violet-text)] lg:text-[18px] lg:leading-[1.6] lg:text-[var(--white)]"
          >
            <span className="lg:hidden">
              {score.overs} overs, rate {score.runRate.toFixed(2)}
            </span>
            <span className="hidden lg:inline">
              {score.overs} of 20 overs
            </span>
          </div>
          <div className="tabular-score hidden text-[18px] font-semibold leading-[1.6] text-[var(--violet-text)] lg:block">
            {score.runRate.toFixed(2)} runs an over
          </div>
          {chasingTarget !== null && runsNeeded !== null && (
            <div className="tabular-score mt-0.5 text-[13px] font-semibold text-[var(--lime)] lg:text-[14px]">
              Target {chasingTarget}.{' '}
              {runsNeeded > 0
                ? `Need ${runsNeeded} off ${ballsRemaining}`
                : 'Target reached'}
            </div>
          )}
          {isLoading && !match && (
            <div className="text-xs font-semibold text-[var(--lime)]">
              Syncing…
            </div>
          )}
        </div>
      </div>

      {/* Interactive OverRing */}
      <OverRing overNo={activeOver} deliveries={thisOverBalls} />

      {/* Caption under ring */}
      <p className="hidden text-center text-[14px] text-[var(--violet-text)] lg:block">
        {isInningsComplete
          ? `Innings ${activeInnings} complete · Final over ${activeOver} (${thisOverRuns} ${thisOverRuns === 1 ? 'run' : 'runs'}).`
          : `Over ${activeOver}: ${thisOverRuns} ${thisOverRuns === 1 ? 'run' : 'runs'} so far. Tap any ball to relive it.`}
      </p>
      <p className="text-center text-[13px] lg:hidden">
        {isInningsComplete ? (
          <span className="text-[var(--violet-text)]">
            Innings {activeInnings} complete · Final over {activeOver}.
          </span>
        ) : (
          <>
            <strong className="font-bold text-[var(--white)]">
              {displayStriker}
            </strong>{' '}
            <span className="text-[var(--violet-text)]">
              is on strike. Tap a ball to relive it.
            </span>
          </>
        )}
      </p>

      {/* Desktop Batter Cards + Bowler/Extras line */}
      <div className="hidden w-full grid-cols-2 gap-3 self-stretch lg:grid">
        <div className="rounded-[18px] bg-[var(--white)] px-[18px] py-[14px] text-[var(--night)]">
          <div className="text-[12px] font-bold text-[var(--violet)]">
            Batting now
          </div>
          <span
            data-testid="striker-name"
            className="block truncate text-[18px] font-bold text-[var(--night)]"
          >
            {displayStriker}
          </span>
        </div>

        <div className="rounded-[18px] bg-[var(--violet-deep)] px-[18px] py-[14px] text-[var(--white)]">
          <div className="text-[12px] font-bold text-[var(--violet-text)]">
            Other end
          </div>
          <span
            data-testid="non-striker-name"
            className="block truncate text-[18px] font-bold text-[var(--white)]"
          >
            {displayNonStriker}
          </span>
        </div>
      </div>

      <p className="tabular-score hidden text-center text-[14px] text-[var(--violet-text)] lg:block">
        Bowler: {displayBowler} · Extras: {displayExtras}
      </p>
    </section>
  );
}

export function Scoreboard(props: ArenaSharedProps) {
  return (
    <>
      <ArenaHeader
        match={props.match}
        ballsNewestFirst={props.ballsNewestFirst}
        status={props.status}
        user={props.user}
        onOpenAuth={props.onOpenAuth}
        onLogout={props.onLogout}
      />
      <div className="mx-auto max-w-[1360px] px-3 md:px-8">
        <ScoreCard
          match={props.match}
          ballsNewestFirst={props.ballsNewestFirst}
          isLoading={props.isLoading}
          strikerName={props.strikerName}
          nonStrikerName={props.nonStrikerName}
          bowlerName={props.bowlerName}
          extrasCount={props.extrasCount}
        />
      </div>
    </>
  );
}