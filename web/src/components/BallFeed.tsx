import { formatCricketBallNotation, formatFeedCommentary } from '@/lib/format';
import type { BallMessage, ConnectionStatus } from '@/lib/types';
import { BallChip } from './BallChip';
import {
  AlertCircleIcon,
  ArrowUpIcon,
  AudioWaveIcon,
  RefreshIcon,
} from './Icons';

interface BallFeedProps {
  balls: readonly BallMessage[];
  totalInMemory: number;
  isLoading: boolean;
  errorMessage: string | null;
  connectionStatus: ConnectionStatus;
  pendingNewCount: number;
  onJumpToLatest: () => void;
  onRetry: () => void;
  liveAnnouncement: string;
}

export function BallFeed({
  balls,
  totalInMemory,
  isLoading,
  errorMessage,
  connectionStatus,
  pendingNewCount,
  onJumpToLatest,
  onRetry,
  liveAnnouncement,
}: BallFeedProps) {
  return (
    <section aria-label="Ball by ball commentary" className="space-y-4">
      {/* Screen reader announces only newly arriving live deliveries, never replay history */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="ball-aria-live"
        className="sr-only"
      >
        {liveAnnouncement}
      </div>

      {connectionStatus === 'reconnecting' && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[12px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-4 py-3 text-xs font-semibold text-[var(--status-warn-text)]"
        >
          <RefreshIcon className="h-4 w-4 shrink-0" />
          <span>
            Reconnecting to live stream — missed deliveries will replay automatically.
          </span>
        </div>
      )}

      {connectionStatus === 'offline' && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] px-4 py-3 text-xs font-semibold text-[var(--text-secondary)] shadow-[var(--shadow-card)]"
        >
          <AlertCircleIcon className="h-4 w-4 shrink-0" />
          <span>
            Browser is offline. Live updates will resume once connection returns.
          </span>
        </div>
      )}

      {pendingNewCount > 0 && (
        <div className="sticky top-16 z-20 flex justify-center lg:top-2">
          <button
            type="button"
            onClick={onJumpToLatest}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--primary-ink)] shadow-[var(--shadow-sticky)] transition hover:bg-[var(--primary-hover)]"
          >
            <ArrowUpIcon className="h-4 w-4" />
            <span>
              {pendingNewCount} new ball{pendingNewCount === 1 ? '' : 's'}
            </span>
          </button>
        </div>
      )}

      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading match deliveries"
          className="space-y-2"
        >
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-24 animate-pulse rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)] motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-6 text-center shadow-[var(--shadow-card)]"
        >
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-muted)] text-[var(--wicket)]">
            <AlertCircleIcon className="h-5 w-5" />
          </div>
          <p className="mt-2 text-[15px] font-bold text-[var(--text-primary)]">
            Unable to load match feed
          </p>
          <p className="mt-1 text-[15px] text-[var(--text-secondary)]">
            {errorMessage}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-[var(--primary)] px-5 py-2.5 text-sm font-bold text-[var(--primary-ink)] transition hover:bg-[var(--primary-hover)]"
          >
            <RefreshIcon className="h-4 w-4" />
            <span>Retry</span>
          </button>
        </div>
      ) : balls.length === 0 ? (
        <div className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-6 text-center shadow-[var(--shadow-card)]">
          <p className="text-[15px] font-bold text-[var(--text-primary)]">
            Waiting for first delivery
          </p>
          <p className="mt-1 text-[15px] text-[var(--text-secondary)]">
            Ball-by-ball updates will appear here as soon as play begins.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[var(--primary-soft)] text-[var(--primary)]"
              >
                <AudioWaveIcon className="h-4 w-4" />
              </span>
              <div className="flex min-w-0 items-baseline gap-2">
                <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
                  AI commentary
                </h2>
                <span className="hidden text-xs font-medium text-[var(--text-secondary)] sm:inline">
                  Ball by ball
                </span>
              </div>
            </div>
            {totalInMemory > 0 && (
              <span className="tabular-score rounded-full bg-[var(--bg-muted)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                {totalInMemory} recent
              </span>
            )}
          </div>

          <ol
            data-testid="ball-feed-list"
            className="divide-y divide-[var(--border-default)]"
          >
            {balls.map((ball, index) => {
              const notation = formatCricketBallNotation(ball.over, ball.ball);
              const isSix = ball.runs === 6 && ball.extraType === null;
              const isFour = ball.runs === 4 && ball.extraType === null;
              const rowMarker = ball.wicket
                ? 'border-l-4 border-l-[var(--wicket)]'
                : isSix
                  ? 'border-l-4 border-l-[var(--six)]'
                  : isFour
                    ? 'border-l-4 border-l-[var(--four)]'
                    : 'border-l-4 border-l-transparent';

              return (
                <li
                  key={ball.seq}
                  data-seq={ball.seq}
                  className={`bg-[var(--bg-card)] px-4 py-3.5 ${rowMarker}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="tabular-score shrink-0 text-xs font-bold text-[var(--text-secondary)]">
                        {notation}
                      </span>
                      <BallChip ball={ball} size="feed" animate={index === 0} />
                      <span className="tabular-score text-xs font-medium text-[var(--text-secondary)]">
                        #{ball.seq}
                      </span>
                    </div>
                    <span className="tabular-score shrink-0 text-xs font-bold text-[var(--text-primary)]">
                      {ball.score.runs}/{ball.score.wickets} ({ball.score.overs})
                    </span>
                  </div>

                  <p className="mt-2 min-h-[2.75rem] text-[15px] leading-snug text-[var(--text-primary)]">
                    {formatFeedCommentary(ball)}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
