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
      'border-[var(--accent)]/60 bg-[#0B2531] text-[var(--accent)]',
  },
  locked: {
    label: 'Locked · In play',
    className: 'border-[#64748B] bg-[#182438] text-[#F1F5F9]',
  },
  scored: {
    label: 'Scored',
    className: 'border-[#33486B] bg-[#142033] text-[#CBD5E1]',
  },
  not_played: {
    label: 'Not played',
    className: 'border-[#475569] bg-[#131C2B] text-[#CBD5E1]',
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
    <div className="space-y-3">
      {/* Current Open Over Prediction Card */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-3.5">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)]/70 pb-2.5">
          {user ? (
            <>
              <p className="min-w-0 truncate text-xs text-[var(--text-secondary)]">
                Playing as{' '}
                <span className="font-semibold text-[var(--text-primary)]">
                  {user.name}
                </span>
              </p>
              <button
                type="button"
                onClick={onLogout}
                className="shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[#E2E8F0] hover:text-[var(--text-primary)]"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <p className="text-xs text-[var(--text-secondary)]">
                Sign in when ready to lock a pick.
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="shrink-0 rounded-md border border-[var(--accent)]/60 bg-[#0B2531] px-2.5 py-1 text-[11px] font-bold text-[var(--accent)]"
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
            className="mb-2.5 rounded-lg border border-[#475569] bg-[#131C2B] px-3 py-1.5 text-[11px] text-[#E2E8F0]"
          >
            {connectionStatus === 'offline'
              ? 'Browser offline — predictions resume once connected.'
              : 'Reconnecting to live stream — over updates will sync shortly.'}
          </p>
        )}

        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Over {openOver.overNo} Prediction
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Innings {openOver.innings} · Next unstarted over
            </p>
          </div>
          {currentOpenSubmission ? (
            <span className="rounded-full border border-[var(--accent)] bg-[#0B2531] px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase">
              Submitted
            </span>
          ) : (
            <span className="rounded-full border border-[var(--accent)]/60 bg-[#0B2531] px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase">
              Open
            </span>
          )}
        </div>

        {noticeMessage && (
          <p
            role="status"
            className="mt-2.5 rounded-lg border border-[#475569] bg-[#131C2B] px-3 py-2 text-xs text-[#E2E8F0]"
          >
            {noticeMessage}
          </p>
        )}

        {errorMessage && (
          <p
            role="alert"
            className="mt-2.5 rounded-lg border border-[#475569] bg-[#182235] px-3 py-2 text-xs text-[#F1F5F9]"
          >
            {errorMessage}
          </p>
        )}

        {currentOpenSubmission ? (
          <div className="mt-3 rounded-lg border border-[var(--accent)]/40 bg-[#0B2531]/60 p-3">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              {currentOpenSubmission.bucket
                ? `Pick locked: ${currentOpenSubmission.bucket} runs`
                : 'Prediction already submitted for this over'}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              Over {openOver.overNo} locks when its first ball is bowled and scores automatically at over end.
            </p>
          </div>
        ) : (
          <>
            <fieldset className="mt-3" disabled={isSubmitting}>
              <legend className="sr-only">
                Select predicted runs bucket for over {openOver.overNo}
              </legend>
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                {BUCKETS.map((bucket) => {
                  const active = selectedBucket === bucket;
                  return (
                    <button
                      key={bucket}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectBucket(bucket)}
                      className={`rounded-lg border px-1.5 py-2.5 text-center text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-60 sm:px-2 sm:text-xs ${
                        active
                          ? 'border-[var(--accent)] bg-[#0D2C3A] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[#CBD5E1] hover:text-[var(--text-primary)]'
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
              className="mt-3 w-full rounded-lg bg-[var(--accent)] px-3 py-2.5 text-xs font-bold text-[var(--accent-ink)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting
                ? 'Locking Prediction…'
                : user
                  ? `Lock ${selectedBucket} for Over ${openOver.overNo}`
                  : `Sign in to Lock ${selectedBucket} for Over ${openOver.overNo}`}
            </button>
          </>
        )}

        <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
          10 pts exact bucket · 3 pts neighbouring bucket.
        </p>

        {recentSubmissions.length > 0 && (
          <div className="mt-3 border-t border-[var(--border-subtle)]/70 pt-2.5">
            <p className="text-[11px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
              Your Recent Picks
            </p>
            <ul className="mt-1.5 space-y-1.5">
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
                    className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
                  >
                    <span className="text-[var(--text-primary)]">
                      Inn {item.innings} · Over {item.over}
                      {item.bucket ? ` (${item.bucket})` : ''}
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* Live Leaderboard Section (Public) */}
      <section
        aria-label="Match leaderboard"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold tracking-wider text-[var(--text-secondary)] uppercase">
            Leaderboard
          </h3>
          <span className="text-[11px] text-[var(--text-secondary)]">Pts</span>
        </div>

        {leaderboardLoading ? (
          <div aria-busy="true" aria-label="Loading leaderboard" className="mt-2.5 space-y-2">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-7 animate-pulse rounded bg-[var(--bg-elevated)] motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : leaderboardError ? (
          <div className="mt-2.5 rounded-lg border border-[#475569] bg-[#131C2B] p-3 text-center text-xs">
            <p className="text-[var(--text-primary)]">{leaderboardError}</p>
            <button
              type="button"
              onClick={onRetryLeaderboard}
              className="mt-2 rounded bg-[var(--accent)] px-3 py-1 text-[11px] font-bold text-[var(--accent-ink)]"
            >
              Retry
            </button>
          </div>
        ) : leaderboard.length === 0 ? (
          <p className="mt-2.5 py-2 text-xs text-[var(--text-secondary)]">
            No predictions scored yet. Lock your pick above to join the board.
          </p>
        ) : (
          <ol
            data-testid="leaderboard-list"
            className="mt-2.5 divide-y divide-[var(--border-subtle)]/60"
          >
            {leaderboard.map((entry, idx) => {
              const isMe =
                highlightName !== null && entry.name === highlightName;
              return (
                <li
                  key={`${idx}-${entry.name}`}
                  className={`flex items-center justify-between px-1.5 py-2 text-xs ${
                    isMe ? 'rounded bg-[#0B2531]/80' : ''
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2 font-medium text-[var(--text-primary)]">
                    <span className="font-mono-code w-5 shrink-0 text-[var(--text-secondary)]">
                      #{idx + 1}
                    </span>
                    <span className="truncate">{entry.name}</span>
                    {isMe && (
                      <span className="rounded bg-[#133A4B] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)]">
                        You
                      </span>
                    )}
                  </span>
                  <span className="font-mono-code tabular-score shrink-0 font-bold text-[var(--text-primary)]">
                    {entry.points}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
