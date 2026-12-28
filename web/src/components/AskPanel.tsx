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
  embedded?: boolean;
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
  embedded = false,
}: AskPanelProps) {
  const inputId = useId();
  const scrollPaneRef = useRef<HTMLDivElement | null>(null);
  const latestEntryId = entries[0]?.id ?? '';

  useEffect(() => {
    const el = scrollPaneRef.current;
    if (!el || entries.length === 0) return;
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
      className={
        embedded
          ? 'flex h-full min-h-0 min-w-0 flex-col text-[var(--white)]'
          : 'flex h-full min-h-0 min-w-0 flex-col rounded-[28px] bg-[var(--panel)] p-4 text-[var(--white)] lg:rounded-[32px] lg:p-6'
      }
    >
      {(connectionStatus === 'offline' ||
        connectionStatus === 'reconnecting') && (
        <p
          role="status"
          className="mb-3 flex shrink-0 items-center gap-2 rounded-full bg-[var(--amber)] px-3.5 py-1.5 text-xs font-bold text-[var(--night)]"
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
        <h3 className="text-xs font-bold tracking-wider text-[var(--muted)] uppercase">
          Ask the Match
        </h3>
        <p className="mt-0.5 text-xs font-medium text-[var(--muted)]">
          Grounded strictly in recorded deliveries — no invented stats.
        </p>
      </div>

      {/* Scrollable suggested chips & answers pane so the bottom form never gets covered */}
      <div
        ref={scrollPaneRef}
        aria-live="polite"
        data-testid="ask-answer-list"
        data-scroll-pane="true"
        className="mt-2.5 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 outline-none"
      >
        <div className="space-y-2" aria-label="Suggested questions">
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
              className="flex min-h-[48px] w-full items-center rounded-[16px] bg-[var(--raised)] px-4 py-2.5 text-left text-[14px] font-semibold text-[var(--white)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {item.question}
            </button>
          ))}
        </div>

        {orderedEntries.length > 0 && (
          <div className="space-y-2 pt-1">
            {orderedEntries.map((entry) => {
              const timeLabel = formatClockTime(entry.askedAt);
              return (
                <article
                  key={entry.id}
                  data-testid="ask-answer-card"
                  className="rounded-[16px] bg-[var(--raised)] px-[14px] py-[12px] text-[var(--white)]"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xs font-bold text-[var(--lime)]">
                      Q: {entry.question}
                    </p>
                    {timeLabel && (
                      <span className="tabular-score shrink-0 text-[11px] font-medium text-[var(--muted)]">
                        {timeLabel}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--white)] md:text-[15px]">
                    {entry.answer}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {noticeMessage && (
        <p
          role="status"
          data-testid="ask-notice"
          className="mt-2.5 shrink-0 rounded-[16px] bg-[var(--raised)] px-3.5 py-2 text-xs font-semibold text-[var(--white)]"
        >
          {noticeMessage}
        </p>
      )}

      {errorMessage && (
        <p
          role="alert"
          data-testid="ask-error"
          data-surface="light"
          className="mt-2.5 flex shrink-0 items-start gap-2 rounded-[16px] bg-[var(--white)] px-3.5 py-2.5 text-xs font-bold text-[var(--night)]"
        >
          <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--red)]" />
          <span>{errorMessage}</span>
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-3 shrink-0 space-y-1.5 pt-1">
        <label
          htmlFor={inputId}
          className="block text-[13px] font-medium text-[var(--muted)]"
        >
          Or type your own
        </label>
        <div className="flex items-center gap-2">
          <input
            id={inputId}
            type="text"
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            readOnly={isAsking}
            placeholder="Ask about this match"
            aria-describedby={overLimit ? `${inputId}-limit` : undefined}
            className="h-[48px] min-w-0 flex-1 rounded-full border border-[var(--input-line)] bg-[var(--night)] px-[18px] text-[15px] text-[var(--white)] placeholder:text-[var(--muted)]"
          />
          <button
            type="submit"
            disabled={isAsking || overLimit}
            className="inline-flex h-[48px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--lime)] px-4 text-xs font-bold text-[var(--night)] transition disabled:cursor-not-allowed disabled:bg-[var(--raised)] disabled:text-[var(--muted)]"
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
            className={`tabular-score text-right text-xs font-semibold ${
              overLimit ? 'text-[var(--amber)]' : 'text-[var(--muted)]'
            }`}
          >
            {trimmedLength}/{ASK_MAX_CHARS}
          </p>
        )}
      </form>
    </section>
  );
}
