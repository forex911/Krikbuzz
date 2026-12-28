import type { RefObject } from 'react';
import { formatCricketBallNotation, formatFeedCommentary } from '@/lib/format';
import { getOverRingWord } from '@/lib/overRing';
import type { BallMessage, ConnectionStatus } from '@/lib/types';
import { BallChip } from './BallChip';
import { AlertCircleIcon, ArrowUpIcon, RefreshIcon } from './Icons';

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
  scrollContainerRef?: RefObject<HTMLDivElement | null>;
  onFeedScroll?: () => void;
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
  scrollContainerRef,
  onFeedScroll,
}: BallFeedProps) {
  return (
    <section
      aria-label="Ball by ball commentary"
      data-total-in-memory={totalInMemory}
      className="space-y-3"
    >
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
          className="inline-flex items-center gap-2 rounded-full bg-[var(--amber)] px-4 py-2 text-xs font-bold text-[var(--night)]"
        >
          <RefreshIcon className="h-4 w-4 shrink-0" />
          <span>
            Reconnecting... missed deliveries will replay automatically.
          </span>
        </div>
      )}

      {connectionStatus === 'offline' && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[18px] bg-[var(--raised)] px-4 py-3 text-xs font-semibold text-[var(--white)]"
        >
          <AlertCircleIcon className="h-4 w-4 shrink-0 text-[var(--amber)]" />
          <span>
            Browser is offline. Live updates will resume once connection returns.
          </span>
        </div>
      )}

      {isLoading ? (
        <div
          aria-busy="true"
          aria-label="Loading match deliveries"
          className="space-y-2.5 rounded-[28px] bg-[var(--panel)] p-4 md:rounded-[32px] md:p-6"
        >
          <div className="h-6 w-32 animate-pulse rounded bg-[var(--raised)] motion-reduce:animate-none" />
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-20 animate-pulse rounded-[16px] bg-[var(--raised)] motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          data-surface="light"
          className="rounded-[28px] bg-[var(--white)] p-6 text-center text-[var(--night)] md:rounded-[32px]"
        >
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[var(--red)] text-[var(--white)]">
            <AlertCircleIcon className="h-5 w-5" />
          </div>
          <p className="font-display mt-3 text-[20px] font-bold text-[var(--night)]">
            Unable to load match feed
          </p>
          <p className="mt-1 text-[14px] text-[var(--muted-ink)]">
            {errorMessage}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--night)] px-6 py-2.5 text-sm font-bold text-[var(--white)] transition"
          >
            <RefreshIcon className="h-4 w-4" />
            <span>Try again</span>
          </button>
        </div>
      ) : balls.length === 0 ? (
        <div className="rounded-[28px] bg-[var(--panel)] p-6 text-center text-[var(--white)] md:rounded-[32px]">
          <p className="font-display text-[20px] font-bold text-[var(--white)]">
            Waiting for first delivery
          </p>
          <p className="mt-1 text-[14px] text-[var(--muted)]">
            Ball-by-ball updates will appear here as soon as play begins.
          </p>
        </div>
      ) : (
        <div className="rounded-[28px] bg-[var(--panel)] p-4 text-[var(--white)] md:rounded-[32px] md:p-6">
          <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 pb-3">
            <h2 className="font-display text-[22px] leading-tight font-bold text-[var(--white)]">
              Ball by ball
            </h2>
            {pendingNewCount > 0 && (
              <button
                type="button"
                data-testid="new-balls-button"
                onClick={onJumpToLatest}
                className="sticky top-2 z-20 inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--lime)] px-4 py-2 text-xs font-bold text-[var(--night)] transition"
              >
                <ArrowUpIcon className="h-4 w-4" />
                <span>
                  {pendingNewCount} new ball{pendingNewCount === 1 ? '' : 's'}
                </span>
              </button>
            )}
          </div>

          <div
            ref={scrollContainerRef}
            data-scroll-pane="true"
            tabIndex={0}
            aria-label="Ball by ball list"
            onScroll={onFeedScroll}
            className="outline-none md:max-h-[560px] md:overflow-y-auto md:pr-2"
          >
            <ol
              data-testid="ball-feed-list"
              className="divide-y divide-[var(--raised)]"
            >
              {balls.map((ball, index) => {
                const notation = formatCricketBallNotation(ball.over, ball.ball);
                const visualWord = getOverRingWord(ball);

                return (
                  <li
                    key={ball.seq}
                    data-seq={ball.seq}
                    className="flex items-start gap-3 py-[14px]"
                  >
                    <span className="font-display tabular-score w-[44px] shrink-0 pt-1 text-[20px] leading-none font-bold text-[var(--white)]">
                      {notation}
                    </span>
                    <BallChip ball={ball} size="feed" animate={index === 0} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[15px] leading-snug font-bold text-[var(--white)]">
                          {visualWord}
                        </span>
                        <span className="tabular-score shrink-0 text-[14px] font-bold text-[var(--white)]">
                          {ball.score.runs}/{ball.score.wickets} (
                          {ball.score.overs})
                        </span>
                      </div>
                      <p className="mt-1 min-h-[2.75rem] text-[13px] leading-snug text-[var(--muted)] md:text-[14px]">
                        {formatFeedCommentary(ball)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
