import { formatCricketBallNotation } from '@/lib/format';
import type { BallMessage, ConnectionStatus } from '@/lib/types';
import { BallChip } from './BallChip';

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
    <section aria-label="Ball by ball commentary" className="space-y-2.5">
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
          className="rounded-lg border border-[#475569] bg-[#131C2B] px-3 py-2 text-xs text-[#E2E8F0]"
        >
          Reconnecting to live stream — missed deliveries will replay automatically.
        </div>
      )}

      {connectionStatus === 'offline' && (
        <div
          role="status"
          className="rounded-lg border border-[#475569] bg-[#131C2B] px-3 py-2 text-xs text-[#CBD5E1]"
        >
          Browser is offline. Live updates will resume once connection returns.
        </div>
      )}

      {pendingNewCount > 0 && (
        <div className="sticky top-[188px] z-20 flex justify-center lg:top-[152px]">
          <button
            type="button"
            onClick={onJumpToLatest}
            className="rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-xs font-bold text-[var(--accent-ink)] shadow-lg transition hover:brightness-110"
          >
            {pendingNewCount} new ball{pendingNewCount === 1 ? '' : 's'} ↑
          </button>
        </div>
      )}

      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-xs font-bold tracking-wider text-[var(--text-secondary)] uppercase">
          Ball Feed
        </h2>
        <span className="font-mono-code text-[11px] text-[var(--text-secondary)]">
          {totalInMemory > 0 ? `${totalInMemory} recent` : ''}
        </span>
      </div>

      {isLoading ? (
        <div aria-busy="true" aria-label="Loading match deliveries" className="space-y-2">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-22 animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-[#475569] bg-[var(--bg-surface)] p-4 text-center"
        >
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Unable to load match feed
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {errorMessage}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 rounded-lg bg-[var(--accent)] px-4 py-1.5 text-xs font-bold text-[var(--accent-ink)]"
          >
            Retry
          </button>
        </div>
      ) : balls.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Waiting for first delivery
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Ball-by-ball updates will appear here as soon as play begins.
          </p>
        </div>
      ) : (
        <ol
          data-testid="ball-feed-list"
          className="divide-y divide-[var(--border-subtle)]/65 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        >
          {balls.map((ball, index) => {
            const notation = formatCricketBallNotation(ball.over, ball.ball);
            const rowAccent = ball.wicket
              ? 'border-l-[3px] border-l-[var(--wicket-bg)] bg-[#1A0E16]'
              : ball.runs === 6 && ball.extraType === null
                ? 'border-l-[3px] border-l-[var(--six-bg)] bg-[#161513]/70'
                : ball.runs === 4 && ball.extraType === null
                  ? 'border-l-[3px] border-l-[var(--four-border)] bg-[#0C1C1C]/70'
                  : 'border-l-[3px] border-l-transparent';

            return (
              <li
                key={ball.seq}
                data-seq={ball.seq}
                className={`px-3 py-2.5 sm:px-3.5 ${rowAccent}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="font-mono-code tabular-score text-xs font-bold text-[var(--text-primary)]">
                      {notation}
                    </span>
                    <BallChip ball={ball} size="feed" animate={index === 0} />
                  </div>
                  <span className="font-mono-code tabular-score shrink-0 text-[11px] font-medium text-[var(--text-secondary)]">
                    {ball.score.runs}/{ball.score.wickets} ({ball.score.overs})
                  </span>
                </div>

                <p className="mt-1.5 text-[13px] leading-snug text-[#F1F5F9]">
                  {ball.commentary ?? 'Commentary incoming…'}
                </p>

                <p className="mt-1 text-[11px] font-medium text-[var(--text-secondary)]">
                  {ball.bowler} to {ball.batter}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
