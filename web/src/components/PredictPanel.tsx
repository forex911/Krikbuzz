'use client';

import {
  findHighlightableLeaderboardName,
  getPredictionLifecycleStatus,
  type PredictionLifecycleStatus,
} from '@/lib/ballStore';
import type { StoredPrediction } from '@/lib/storage';
import type {
  BallMessage,
  ConnectionStatus,
  LeaderboardEntry,
  OpenOver,
  PredictionBucket,
  PublicUser,
} from '@/lib/types';
import { AlertCircleIcon, RefreshIcon } from './Icons';

interface PredictPanelProps {
  openOver: OpenOver;
  ballsNewestFirst: readonly BallMessage[];
  connectionStatus?: ConnectionStatus;
  user: PublicUser | null;
  selectedBucket: PredictionBucket;
  onSelectBucket: (bucket: PredictionBucket) => void;
  userPredictions: readonly StoredPrediction[];
  isSubmitting: boolean;
  noticeMessage: string | null;
  errorMessage: string | null;
  onSubmitPrediction: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  leaderboard: readonly LeaderboardEntry[];
  leaderboardLoading: boolean;
  leaderboardError: string | null;
  onRetryLeaderboard: () => void;
}

const BUCKETS: readonly PredictionBucket[] = ['0-5', '6-10', '11+'];

const LIFECYCLE_BADGE: Record<
  PredictionLifecycleStatus,
  { label: string; className: string }
> = {
  open: {
    label: 'Submitted',
    className:
      'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]',
  },
  locked: {
    label: 'Locked · In play',
    className:
      'border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-text)]',
  },
  scored: {
    label: 'Scored',
    className:
      'border-[var(--status-live-border)] bg-[var(--status-live-bg)] text-[var(--status-live-text)]',
  },
  not_played: {
    label: 'Not played',
    className:
      'border-[var(--border-default)] bg-[var(--bg-muted)] text-[var(--text-secondary)]',
  },
};

export function PredictPanel({
  openOver,
  ballsNewestFirst,
  connectionStatus,
  user,
  selectedBucket,
  onSelectBucket,
  userPredictions,
  isSubmitting,
  noticeMessage,
  errorMessage,
  onSubmitPrediction,
  onOpenAuth,
  onLogout,
  leaderboard,
  leaderboardLoading,
  leaderboardError,
  onRetryLeaderboard,
}: PredictPanelProps) {
  const currentOpenSubmission = userPredictions.find(
    (p) => p.innings === openOver.innings && p.over === openOver.overNo,
  );

  const recentSubmissions = userPredictions
    .filter(
      (p) => !(p.innings === openOver.innings && p.over === openOver.overNo),
    )
    .slice(0, 3);

  const highlightName = findHighlightableLeaderboardName(
    leaderboard,
    user?.name,
  );

  return (
    <div className="space-y-4">
      {/* Current Open Over Prediction Card */}
      <section className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)]">
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3">
          {user ? (
            <>
              <p className="min-w-0 truncate text-sm text-[var(--text-secondary)]">
                Playing as{' '}
                <span className="font-bold text-[var(--text-primary)]">
                  {user.name}
                </span>
              </p>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex min-h-[44px] shrink-0 items-center rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-[var(--text-secondary)]">
                Sign in when ready to lock a pick.
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex min-h-[44px] shrink-0 items-center rounded-[12px] border border-[var(--primary)] bg-[var(--primary-soft)] px-4 py-2 text-xs font-bold text-[var(--primary)] transition hover:bg-[var(--primary)] hover:text-[var(--primary-ink)]"
              >
                Sign in
              </button>
            </>
          )}
        </div>

        {(connectionStatus === 'offline' ||
          connectionStatus === 'reconnecting') && (
            <p
              role="status"
              className="mb-4 flex items-center gap-2 rounded-[12px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2.5 text-xs font-semibold text-[var(--status-warn-text)]"
            >
              {connectionStatus === 'offline' ? (
                <AlertCircleIcon className="h-4 w-4 shrink-0" />
              ) : (
                <RefreshIcon className="h-4 w-4 shrink-0" />
              )}
              <span>
                {connectionStatus === 'offline'
                  ? 'Browser offline — predictions resume once connected.'
                  : 'Reconnecting to live stream — over updates will sync shortly.'}
              </span>
            </p>
          )}

        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
              Over {openOver.overNo} Prediction
            </h2>
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Innings {openOver.innings} · Next unstarted over
            </p>
          </div>
          {currentOpenSubmission ? (
            <span className="rounded-full border border-[var(--primary)] bg-[var(--primary-soft)] px-3 py-1 text-xs font-bold text-[var(--primary)]">
              Submitted
            </span>
          ) : (
            <span className="rounded-full border border-[var(--primary)] bg-[var(--primary-soft)] px-3 py-1 text-xs font-bold text-[var(--primary)]">
              Open
            </span>
          )}
        </div>

        {noticeMessage && (
          <p
            role="status"
            className="mt-3 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-muted)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            {noticeMessage}
          </p>
        )}

        {errorMessage && (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-[12px] border border-[var(--wicket)] bg-[var(--bg-card)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--wicket)]" />
            <span>{errorMessage}</span>
          </p>
        )}

        {currentOpenSubmission ? (
          <div className="mt-4 rounded-[12px] border border-[var(--primary)] bg-[var(--primary-soft)] p-4">
            <p className="text-[15px] font-bold text-[var(--text-primary)]">
              {currentOpenSubmission.bucket
                ? `Pick locked: ${currentOpenSubmission.bucket} runs`
                : 'Prediction already submitted for this over'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Over {openOver.overNo} locks when its first ball is bowled and scores automatically at over end.
            </p>
          </div>
        ) : (
          <>
            <fieldset className="mt-4" disabled={isSubmitting}>
              <legend className="sr-only">
                Select predicted runs bucket for over {openOver.overNo}
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {BUCKETS.map((bucket) => {
                  const active = selectedBucket === bucket;
                  return (
                    <button
                      key={bucket}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectBucket(bucket)}
                      className={`min-h-[44px] rounded-[12px] border px-2 py-2.5 text-center text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${active
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]'
                        : 'border-[var(--border-default)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)]'
                        }`}
                    >
                      {bucket} runs
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={onSubmitPrediction}
              className="mt-3 min-h-[44px] w-full rounded-[12px] bg-[var(--primary)] px-4 py-2.5 text-sm font-bold text-[var(--primary-ink)] transition hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting
                ? 'Locking Prediction…'
                : user
                  ? `Lock ${selectedBucket} for Over ${openOver.overNo}`
                  : `Sign in to Lock ${selectedBucket} for Over ${openOver.overNo}`}
            </button>
          </>
        )}

        <p className="mt-3 text-xs text-[var(--text-secondary)]">
          10 pts exact bucket · 3 pts neighbouring bucket.
        </p>
      </section>

      {/* Live Leaderboard Section (Public — rendered before Recent Picks so rankings stay immediately visible) */}
      <section
        aria-label="Match leaderboard"
        className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)]"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold tracking-wider text-[var(--text-secondary)] uppercase">
            Leaderboard
          </h3>
          <span className="text-xs font-semibold text-[var(--text-secondary)]">
            Pts
          </span>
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
                className="h-9 animate-pulse rounded-[12px] bg-[var(--bg-muted)] motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : leaderboardError ? (
          <div className="mt-3 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-muted)] p-4 text-center">
            <p className="text-[15px] font-semibold text-[var(--text-primary)]">
              {leaderboardError}
            </p>
            <button
              type="button"
              onClick={onRetryLeaderboard}
              className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--primary-ink)] transition hover:bg-[var(--primary-hover)]"
            >
              <RefreshIcon className="h-4 w-4" />
              <span>Retry</span>
            </button>
          </div>
        ) : leaderboard.length === 0 ? (
          <p className="mt-3 py-2 text-[15px] text-[var(--text-secondary)]">
            No predictions scored yet. Lock your pick above to join the board.
          </p>
        ) : (
          <ol
            data-testid="leaderboard-list"
            className="mt-3 divide-y divide-[var(--border-default)]"
          >
            {leaderboard.map((entry, idx) => {
              const isMe =
                highlightName !== null && entry.name === highlightName;
              return (
                <li
                  key={`${idx}-${entry.name}`}
                  className={`flex items-center justify-between px-2 py-3 text-[15px] ${isMe ? 'rounded-[12px] bg-[var(--primary-soft)]' : ''
                    }`}
                >
                  <span className="flex min-w-0 items-center gap-2 font-semibold text-[var(--text-primary)]">
                    <span className="tabular-score w-6 shrink-0 text-xs font-bold text-[var(--text-secondary)]">
                      #{idx + 1}
                    </span>
                    <span className="truncate">{entry.name}</span>
                    {isMe && (
                      <span className="rounded-full border border-[var(--primary)] bg-[var(--bg-card)] px-2 py-0.5 text-xs font-bold text-[var(--primary)]">
                        You
                      </span>
                    )}
                  </span>
                  <span className="tabular-score shrink-0 font-bold text-[var(--text-primary)]">
                    {entry.points}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {recentSubmissions.length > 0 && (
        <section
          aria-label="Your recent picks"
          className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)]"
        >
          <p className="text-xs font-bold tracking-wider text-[var(--text-secondary)] uppercase">
            Your Recent Picks
          </p>
          <ul className="mt-3 space-y-2">
            {recentSubmissions.map((item) => {
              const lifecycle = getPredictionLifecycleStatus(
                item,
                openOver,
                ballsNewestFirst,
              );
              const badge = LIFECYCLE_BADGE[lifecycle];
              return (
                <li
                  key={`${item.innings}:${item.over}`}
                  className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-muted)] px-3 py-2.5 text-sm"
                >
                  <span className="font-medium text-[var(--text-primary)]">
                    Inn {item.innings} · Over {item.over}
                    {item.bucket ? ` (${item.bucket})` : ''}
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
