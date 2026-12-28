'use client';

import {
  computeScoredPredictionOutcome,
  findHighlightableLeaderboardName,
  getPredictionLifecycleStatus,
  type PredictionLifecycleStatus,
} from '@/lib/ballStore';
import type { StoredPrediction } from '@/lib/storage';
import type {
  BallMessage,
  ConnectionStatus,
  LeaderboardEntry,
  MatchStatus,
  OpenOver,
  PredictionBucket,
  PublicUser,
} from '@/lib/types';
import { RefreshIcon, TrophyIcon } from './Icons';

interface PredictPanelProps {
  openOver: OpenOver;
  ballsNewestFirst: readonly BallMessage[];
  connectionStatus?: ConnectionStatus;
  matchStatus?: MatchStatus;
  closedReason?: string | null;
  user: PublicUser | null;
  selectedBucket: PredictionBucket | null;
  onSelectBucket: (bucket: PredictionBucket) => void;
  userPredictions: readonly StoredPrediction[];
  isSubmitting: boolean;
  noticeMessage: string | null;
  errorMessage: string | null;
  onSubmitPrediction: () => void;
  leaderboard: readonly LeaderboardEntry[];
  leaderboardLoading: boolean;
  leaderboardError: string | null;
  onRetryLeaderboard: () => void;
  showLeaderboard?: boolean;
  isLoading?: boolean;
}

const BUCKET_OPTIONS: ReadonlyArray<{
  bucket: PredictionBucket;
  desktopWord: string;
  phoneWord: string;
}> = [
    { bucket: '0-5', desktopWord: 'Tight one', phoneWord: 'Tight' },
    { bucket: '6-10', desktopWord: 'Steady', phoneWord: 'Steady' },
    { bucket: '11+', desktopWord: 'Fireworks', phoneWord: 'Fireworks' },
  ];

const LIFECYCLE_BADGE: Record<
  PredictionLifecycleStatus,
  { label: string; className: string }
> = {
  open: {
    label: 'Submitted',
    className: 'bg-[var(--violet)] text-[var(--white)]',
  },
  locked: {
    label: 'Locked · In play',
    className: 'bg-[var(--night)] text-[var(--lime)]',
  },
  scored: {
    label: 'Scored',
    className: 'bg-[var(--white)] text-[var(--night)]',
  },
  not_played: {
    label: 'Not played',
    className: 'bg-[var(--raised)] text-[var(--muted)]',
  },
};

export interface LeaderboardSectionProps {
  leaderboard: readonly LeaderboardEntry[];
  leaderboardLoading: boolean;
  leaderboardError: string | null;
  onRetryLeaderboard: () => void;
  user: PublicUser | null;
  openOver: OpenOver;
  embedded?: boolean;
}

export function LeaderboardSection({
  leaderboard,
  leaderboardLoading,
  leaderboardError,
  onRetryLeaderboard,
  user,
  openOver,
  embedded = false,
}: LeaderboardSectionProps) {
  const highlightName = findHighlightableLeaderboardName(leaderboard, user?.name);

  return (
    <section
      aria-label="Match leaderboard"
      className={
        embedded
          ? 'text-[var(--white)]'
          : 'rounded-[28px] bg-[var(--panel)] p-5 text-[var(--white)] lg:rounded-[32px] lg:p-6'
      }
    >
      <div className="flex items-center justify-between">
        <h3 className="inline-flex items-center gap-2 text-xs font-bold tracking-wider text-[var(--muted)] uppercase">
          <TrophyIcon className="h-4 w-4 text-[var(--lime)]" />
          <span>Leaderboard</span>
        </h3>
        <span className="text-xs font-semibold text-[var(--muted)]">Pts</span>
      </div>

      {leaderboardLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading leaderboard"
          className="mt-3 space-y-2"
        >
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-9 animate-pulse rounded-[16px] bg-[var(--raised)] motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : leaderboardError ? (
        <div
          data-surface="light"
          className="mt-3 rounded-[16px] bg-[var(--white)] p-4 text-center text-[var(--night)]"
        >
          <p className="text-[14px] font-bold text-[var(--night)]">
            {leaderboardError}
          </p>
          <button
            type="button"
            onClick={onRetryLeaderboard}
            className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--night)] px-5 py-2 text-xs font-bold text-[var(--white)] transition"
          >
            <RefreshIcon className="h-4 w-4" />
            <span>Try again</span>
          </button>
        </div>
      ) : leaderboard.length === 0 ? (
        <p className="mt-3 text-[15px] leading-relaxed text-[var(--muted)]">
          No points on the board yet. Call over {openOver.overNo} and take first
          place.
        </p>
      ) : (
        <ol
          data-testid="leaderboard-list"
          className="mt-3 space-y-1.5"
        >
          {leaderboard.map((entry, idx) => {
            const isMe = highlightName !== null && entry.name === highlightName;
            return (
              <li
                key={`${idx}-${entry.name}`}
                data-leaderboard-mine={isMe ? 'true' : 'false'}
                className={`flex items-center justify-between rounded-[16px] px-3 py-2.5 text-[15px] ${isMe
                  ? 'bg-[var(--lime)] text-[var(--night)]'
                  : 'bg-[var(--raised)] text-[var(--white)]'
                  }`}
              >
                <span className="flex min-w-0 items-center gap-2 font-semibold">
                  <span
                    className={`tabular-score w-6 shrink-0 text-xs font-bold ${isMe ? 'text-[var(--night)]' : 'text-[var(--muted)]'
                      }`}
                  >
                    #{idx + 1}
                  </span>
                  <span className="truncate">{entry.name}</span>
                  {isMe && (
                    <span className="rounded-full bg-[var(--night)] px-2 py-0.5 text-xs font-bold text-[var(--lime)]">
                      You
                    </span>
                  )}
                </span>
                <span className="tabular-score shrink-0 font-bold">
                  {entry.points}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export function PredictPanel({
  openOver,
  ballsNewestFirst,
  connectionStatus,
  matchStatus = 'live',
  closedReason = null,
  user,
  selectedBucket,
  onSelectBucket,
  userPredictions,
  isSubmitting,
  noticeMessage,
  errorMessage,
  onSubmitPrediction,
  leaderboard,
  leaderboardLoading,
  leaderboardError,
  onRetryLeaderboard,
  showLeaderboard = true,
  isLoading = false,
}: PredictPanelProps) {
  if (isLoading && ballsNewestFirst.length === 0) {
    return (
      <section
        aria-busy="true"
        aria-label="Loading predictions"
        data-surface="light"
        className="rounded-[28px] bg-[var(--lime)] p-4 text-[var(--night)] lg:rounded-[32px] lg:p-[28px]"
      >
        <div className="h-4 w-24 animate-pulse rounded bg-[var(--white)] motion-reduce:animate-none" />
        <div className="mt-3 h-9 w-56 animate-pulse rounded bg-[var(--white)] motion-reduce:animate-none" />
        <div className="mt-4 grid grid-cols-3 gap-2 lg:gap-[10px]">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-[62px] animate-pulse rounded-[18px] bg-[var(--white)] motion-reduce:animate-none lg:h-[96px] lg:rounded-[22px]"
            />
          ))}
        </div>
        <div className="mt-4 h-[46px] animate-pulse rounded-full bg-[var(--white)] motion-reduce:animate-none lg:h-[54px]" />
      </section>
    );
  }
  const currentOpenSubmission = userPredictions.find(
    (p) => p.innings === openOver.innings && p.over === openOver.overNo,
  );

  const recentSubmissions = userPredictions
    .filter(
      (p) => !(p.innings === openOver.innings && p.over === openOver.overNo),
    )
    .slice(0, 3);

  const scoredItems = recentSubmissions
    .map((item) => ({
      item,
      lifecycle: getPredictionLifecycleStatus(item, openOver, ballsNewestFirst),
      outcome: computeScoredPredictionOutcome(
        item,
        openOver,
        ballsNewestFirst,
      ),
    }))
    .filter((entry) => entry.lifecycle === 'scored');

  const latestScored = scoredItems[0] ?? null;

  const isClosed = matchStatus === 'finished' || Boolean(closedReason);
  const isLocked = Boolean(currentOpenSubmission);
  const picksDisabled = isClosed || isSubmitting || isLocked;
  const activeBucket: PredictionBucket | null = isLocked
    ? currentOpenSubmission?.bucket ?? selectedBucket
    : selectedBucket;

  let buttonText: string;
  let buttonDisabled = false;

  if (isClosed) {
    buttonText = 'Predictions closed';
    buttonDisabled = true;
  } else if (isSubmitting) {
    buttonText = 'Locking...';
    buttonDisabled = true;
  } else if (currentOpenSubmission) {
    buttonText = currentOpenSubmission.bucket
      ? `Locked: ${currentOpenSubmission.bucket} for over ${openOver.overNo}`
      : `Locked for over ${openOver.overNo}`;
    buttonDisabled = true;
  } else if (activeBucket === null) {
    buttonText = 'Pick a range';
    buttonDisabled = true;
  } else if (!user) {
    buttonText = 'Sign in to lock your pick';
  } else {
    buttonText = `Lock in: ${activeBucket} runs`;
  }

  return (
    <div className="space-y-4">
      <section
        data-surface="light"
        aria-label="Over prediction"
        className="rounded-[28px] bg-[var(--lime)] p-4 text-[var(--night)] lg:rounded-[32px] lg:p-[28px]"
      >
        {(connectionStatus === 'offline' ||
          connectionStatus === 'reconnecting') && (
            <p
              role="status"
              className="mb-3 rounded-[16px] bg-[var(--white)] px-3.5 py-2 text-xs font-semibold text-[var(--night)]"
            >
              {connectionStatus === 'offline'
                ? 'Browser offline — predictions resume once connected.'
                : 'Reconnecting — over updates will sync shortly.'}
            </p>
          )}

        {/* Desktop heading */}
        <div className="hidden lg:block">
          <div className="text-[14px] font-bold">Your turn</div>
          <h2 className="font-display mt-1 mb-[18px] text-[36px] leading-[1.1] font-extrabold">
            Call over {openOver.overNo}. How many runs?
          </h2>
        </div>

        {/* Phone heading */}
        <h2 className="font-display mb-2.5 text-[21px] leading-tight font-extrabold lg:hidden">
          Call over {openOver.overNo}. Win 10 points
        </h2>

        {isClosed && (
          <p
            role="status"
            data-testid="predict-closed-reason"
            className="mb-3 rounded-[16px] bg-[var(--white)] px-3.5 py-2 text-xs font-bold text-[var(--night)]"
          >
            {closedReason ?? 'Match complete — predictions are closed.'}
          </p>
        )}

        <fieldset disabled={picksDisabled}>
          <legend className="sr-only">
            Select predicted runs bucket for over {openOver.overNo}
          </legend>
          <div className="grid grid-cols-3 gap-2 lg:gap-[10px]">
            {BUCKET_OPTIONS.map((opt) => {
              const active = activeBucket === opt.bucket;
              return (
                <button
                  key={opt.bucket}
                  type="button"
                  data-bucket={opt.bucket}
                  aria-pressed={active}
                  onClick={() => onSelectBucket(opt.bucket)}
                  className={`flex min-h-[62px] flex-col items-center justify-center rounded-[18px] border-[3px] px-1.5 py-2 text-center transition disabled:cursor-not-allowed lg:min-h-[96px] lg:rounded-[22px] ${active
                    ? 'border-[var(--night)] bg-[var(--violet)] text-[var(--white)]'
                    : picksDisabled
                      ? 'border-[var(--muted-ink)] bg-[var(--lime)] text-[var(--muted-ink)]'
                      : 'border-[var(--night)] bg-[var(--lime)] text-[var(--night)]'
                    }`}
                >
                  <span className="font-display block text-[20px] leading-none font-extrabold lg:text-[26px]">
                    {opt.bucket}
                  </span>
                  <span className="mt-1 block text-[12px] leading-tight font-medium lg:text-[13px]">
                    <span className="hidden lg:inline">{opt.desktopWord}</span>
                    <span className="lg:hidden">{opt.phoneWord}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {errorMessage && (
          <div
            role="alert"
            data-testid="predict-error"
            className="mt-3 rounded-[16px] bg-[var(--white)] px-3.5 py-2.5 text-xs font-bold text-[var(--night)]"
          >
            {errorMessage}
          </div>
        )}

        {noticeMessage && !isLocked && (
          <p
            role="status"
            data-testid="predict-notice"
            className="mt-3 rounded-[16px] bg-[var(--white)] px-3.5 py-2 text-xs font-semibold text-[var(--night)]"
          >
            {noticeMessage}
          </p>
        )}

        <button
          type="button"
          data-testid="predict-submit-button"
          disabled={buttonDisabled}
          onClick={onSubmitPrediction}
          className="mt-2.5 h-[46px] w-full rounded-full bg-[var(--night)] px-4 text-[15px] font-bold text-[var(--white)] transition disabled:cursor-not-allowed disabled:bg-[var(--raised)] disabled:text-[var(--muted)] lg:mt-4 lg:h-[54px] lg:text-[16px]"
        >
          {buttonText}
        </button>

        {/* Footnote & scored result */}
        <div
          data-testid="predict-footnote"
          className="mt-2.5 text-center text-[13px] font-medium"
        >
          <p>Spot on wins 10 points. One step off wins 3.</p>
          {latestScored && (
            <p
              data-testid="predict-scored-summary"
              className="mt-1.5 rounded-[14px] bg-[var(--white)] px-3 py-1.5 font-bold text-[var(--night)]"
            >
              {latestScored.outcome
                ? `Over ${latestScored.item.over} result: ${latestScored.outcome.runs} runs (${latestScored.outcome.actualBucket}) · +${latestScored.outcome.points} pts`
                : `Over ${latestScored.item.over} (${latestScored.item.bucket}) scored — see Ranks for points`}
            </p>
          )}
        </div>

        {/* User Answer #3: Recent picks directly below Predict card footnote */}
        {recentSubmissions.length > 0 && (
          <section
            aria-label="Your recent picks"
            className="mt-3 rounded-[18px] bg-[var(--white)] p-3 text-[var(--night)]"
          >
            <p className="text-xs font-bold tracking-wider text-[var(--muted-ink)] uppercase">
              Your Recent Picks
            </p>
            <ul className="mt-2 space-y-1.5">
              {recentSubmissions.map((item) => {
                const lifecycle = getPredictionLifecycleStatus(
                  item,
                  openOver,
                  ballsNewestFirst,
                );
                const outcome = computeScoredPredictionOutcome(
                  item,
                  openOver,
                  ballsNewestFirst,
                );
                const badge = LIFECYCLE_BADGE[lifecycle];
                const badgeText =
                  lifecycle === 'scored' && outcome
                    ? `${outcome.runs}r · +${outcome.points} pts`
                    : badge.label;
                return (
                  <li
                    key={`${item.innings}:${item.over}`}
                    className="flex items-center justify-between gap-2 rounded-[12px] bg-[var(--lime)] px-3 py-2 text-xs font-bold text-[var(--night)]"
                  >
                    <span>
                      Inn {item.innings} · Over {item.over}
                      {item.bucket ? ` (${item.bucket})` : ''}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.className}`}
                    >
                      {badgeText}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </section>

      {showLeaderboard && (
        <LeaderboardSection
          leaderboard={leaderboard}
          leaderboardLoading={leaderboardLoading}
          leaderboardError={leaderboardError}
          onRetryLeaderboard={onRetryLeaderboard}
          user={user}
          openOver={openOver}
        />
      )}
    </div>
  );
}
