'use client';

import { useEffect, useId, useRef, type FormEvent } from 'react';
import {
  ASK_MAX_CHARS,
  formatClockTime,
  type AskQaEntry,
} from '@/lib/chatStore';
import type { ConnectionStatus, PublicUser } from '@/lib/types';
import { AlertCircleIcon, RefreshIcon, SendIcon } from './Icons';

interface AskPanelProps {
  connectionStatus?: ConnectionStatus;
  user: PublicUser | null;
  draft: string;
  onDraftChange: (next: string) => void;
  isAsking: boolean;
  noticeMessage: string | null;
  errorMessage: string | null;
  entries: readonly AskQaEntry[];
  onAskQuestion: (overrideQuestion?: string) => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

const SUGGESTED_QUESTIONS: readonly { label: string; question: string }[] = [
  { label: 'Score', question: "What's the score?" },
  { label: 'Run rate', question: "What's the current run rate?" },
  { label: 'Top scorer', question: 'Who is the top scorer?' },
  { label: 'Last wicket', question: 'What was the last wicket?' },
];

export function AskPanel({
  connectionStatus,
  user,
  draft,
  onDraftChange,
  isAsking,
  noticeMessage,
  errorMessage,
  entries,
  onAskQuestion,
  onOpenAuth,
  onLogout,
}: AskPanelProps) {
  const inputId = useId();
  const answerListRef = useRef<HTMLDivElement | null>(null);
  const latestEntryId = entries[0]?.id ?? '';

  useEffect(() => {
    const el = answerListRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [entries.length, latestEntryId]);

  const handleSubmit = (e: FormEvent): void => {
    e.preventDefault();
    if (isAsking) return;
    onAskQuestion();
  };

  const trimmedLength = draft.trim().length;
  const overLimit = trimmedLength > ASK_MAX_CHARS;
  const orderedEntries = entries.slice().reverse();

  return (
    <section
      aria-label="Ask the match"
      className="min-w-0 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)] lg:flex lg:h-full lg:min-h-0 lg:flex-col"
    >
      <div className="mb-3 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-default)] pb-2.5 lg:mb-4 lg:pb-3">
        {user ? (
          <>
            <p className="min-w-0 truncate text-sm text-[var(--text-secondary)]">
              Asking as{' '}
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
              Sign in to ask live match questions.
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
            className="mb-4 flex shrink-0 items-center gap-2 rounded-[12px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2.5 text-xs font-semibold text-[var(--status-warn-text)]"
          >
            {connectionStatus === 'offline' ? (
              <AlertCircleIcon className="h-4 w-4 shrink-0" />
            ) : (
              <RefreshIcon className="h-4 w-4 shrink-0" />
            )}
            <span>
              {connectionStatus === 'offline'
                ? 'Browser offline — questions require connection to match stats.'
                : 'Reconnecting to live stream — recent ball stats may update shortly.'}
            </span>
          </p>
        )}

      <div className="shrink-0">
        <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
          Ask the Match
        </h2>
        <p className="mt-0.5 text-xs font-medium text-[var(--text-secondary)]">
          Grounded strictly in recorded deliveries — no invented stats.
        </p>
      </div>

      {/* Grounded responses sit above the suggested pills and text bar */}
      <div
        ref={answerListRef}
        aria-live="polite"
        data-testid="ask-answer-list"
        data-scroll-pane="true"
        className="mt-3 h-[168px] space-y-2 overflow-y-auto pr-1 outline-none lg:h-auto lg:min-h-0 lg:flex-1"
      >
        {orderedEntries.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-muted)] px-4 py-5 text-center text-[15px] text-[var(--text-secondary)]">
            Pick a suggested question below or ask anything about recorded match stats.
          </div>
        ) : (
          orderedEntries.map((entry, idx) => {
            const timeLabel = formatClockTime(entry.askedAt);
            const isLatest = idx === orderedEntries.length - 1;
            return (
              <article
                key={entry.id}
                className={`rounded-[12px] border p-3.5 ${isLatest
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                  : 'border-[var(--border-default)] bg-[var(--bg-muted)]'
                  }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">
                    Q: {entry.question}
                  </p>
                  {timeLabel && (
                    <span className="tabular-score shrink-0 text-xs font-medium text-[var(--text-secondary)]">
                      {timeLabel}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--text-primary)]">
                  {entry.answer}
                </p>
              </article>
            );
          })
        )}
      </div>

      {noticeMessage && (
        <p
          role="status"
          className="mt-3 shrink-0 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-muted)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
        >
          {noticeMessage}
        </p>
      )}

      {errorMessage && (
        <p
          role="alert"
          className="mt-3 flex shrink-0 items-start gap-2 rounded-[12px] border border-[var(--wicket)] bg-[var(--bg-card)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
        >
          <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--wicket)]" />
          <span>{errorMessage}</span>
        </p>
      )}

      {/* Suggested questions & Ask input bar pinned below responses */}
      <div className="mt-3 shrink-0 border-t border-[var(--border-default)] pt-3">
        <p className="sr-only">Suggested questions</p>
        <div className="flex min-w-0 gap-1.5 overflow-x-auto pb-1 lg:flex-wrap lg:gap-2 lg:overflow-visible lg:pb-0">
          {SUGGESTED_QUESTIONS.map((item) => (
            <button
              key={item.question}
              type="button"
              aria-label={item.question}
              disabled={isAsking}
              onClick={() => {
                onDraftChange(item.question);
                onAskQuestion(item.question);
              }}
              className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-full border border-[var(--border-default)] bg-[var(--bg-muted)] px-3 py-2 text-left text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-60 lg:px-3.5"
            >
              <span className="lg:hidden">{item.label}</span>
              <span className="hidden lg:inline">{item.question}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-3 space-y-2">
          <div className="flex gap-2">
            <label htmlFor={inputId} className="sr-only">
              Ask a match question
            </label>
            <input
              id={inputId}
              type="text"
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              readOnly={isAsking}
              placeholder="Ask about score, batters, overs, wickets…"
              aria-describedby={overLimit ? `${inputId}-limit` : undefined}
              className="min-h-[44px] min-w-0 flex-1 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] px-3.5 py-2 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
            />
            <button
              type="submit"
              disabled={isAsking || overLimit}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--primary-ink)] transition hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <SendIcon className="h-4 w-4" />
              <span>
                {isAsking ? 'Asking…' : user ? 'Ask' : 'Sign in & Ask'}
              </span>
            </button>
          </div>
          {draft.length > 220 && (
            <p
              id={`${inputId}-limit`}
              className={`tabular-score text-right text-xs font-semibold ${overLimit
                ? 'text-[var(--wicket)]'
                : 'text-[var(--text-secondary)]'
                }`}
            >
              {trimmedLength}/{ASK_MAX_CHARS}
            </p>
          )}
        </form>
      </div>
    </section>
  );
}
