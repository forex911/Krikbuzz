'use client';

import { useId, type FormEvent } from 'react';
import {
  ASK_MAX_CHARS,
  formatClockTime,
  type AskQaEntry,
} from '@/lib/chatStore';
import type { ConnectionStatus, PublicUser } from '@/lib/types';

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

  const handleSubmit = (e: FormEvent): void => {
    e.preventDefault();
    if (isAsking) return;
    onAskQuestion();
  };

  const trimmedLength = draft.trim().length;
  const overLimit = trimmedLength > ASK_MAX_CHARS;

  return (
    <section
      aria-label="Ask the match"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-3.5"
    >
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)]/70 pb-2.5">
        {user ? (
          <>
            <p className="min-w-0 truncate text-xs text-[var(--text-secondary)]">
              Asking as{' '}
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
              Sign in to ask live match questions.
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
            ? 'Browser offline — questions require connection to match stats.'
            : 'Reconnecting to live stream — recent ball stats may update shortly.'}
        </p>
      )}

      <div>
        <h2 className="text-sm font-bold text-[var(--text-primary)]">
          Ask the Match
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Grounded strictly in recorded deliveries — no invented stats.
        </p>
      </div>

      {/* Suggested questions */}
      <div className="mt-3">
        <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
          Suggested questions
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {SUGGESTED_QUESTIONS.map((item) => (
            <button
              key={item.question}
              type="button"
              disabled={isAsking}
              onClick={() => {
                onDraftChange(item.question);
                onAskQuestion(item.question);
              }}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-left text-[11px] font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)]/70 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {item.question}
            </button>
          ))}
        </div>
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
            className="mt-2.5 rounded-lg border border-[#64748B] bg-[#182235] px-3 py-2 text-xs text-[#F1F5F9]"
          >
            {errorMessage}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-3 space-y-1.5">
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
              className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
            />
            <button
              type="submit"
              disabled={isAsking || overLimit}
              className="shrink-0 rounded-lg bg-[var(--accent)] px-2.5 py-2 text-xs font-bold text-[var(--accent-ink)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 sm:px-3.5"
            >
              {isAsking ? 'Asking…' : user ? 'Ask' : 'Sign in & Ask'}
            </button>
          </div>
          {draft.length > 220 && (
            <p
              id={`${inputId}-limit`}
              className={`text-right font-mono-code text-[10px] ${
                overLimit ? 'text-[#FBBF24]' : 'text-[var(--text-secondary)]'
              }`}
            >
              {trimmedLength}/{ASK_MAX_CHARS}
            </p>
          )}
        </form>

        {/* Grounded answers (including out-of-scope refusals as normal answers) */}
        <div
          aria-live="polite"
          className="mt-3 space-y-2"
          data-testid="ask-answer-list"
        >
          {entries.length === 0 ? (
            <p className="rounded-lg border border-[var(--border-subtle)]/70 bg-[var(--bg-elevated)] px-3 py-4 text-center text-xs text-[var(--text-secondary)]">
              Pick a suggested question above or ask anything about recorded match stats.
            </p>
          ) : (
            entries.map((entry, idx) => {
              const timeLabel = formatClockTime(entry.askedAt);
              return (
                <article
                  key={entry.id}
                  className={`rounded-lg border px-3 py-2.5 ${
                    idx === 0
                      ? 'border-[var(--accent)]/40 bg-[#0B2531]/55'
                      : 'border-[var(--border-subtle)]/70 bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Q: {entry.question}
                    </p>
                    {timeLabel && (
                      <span className="font-mono-code shrink-0 text-[10px] text-[var(--text-secondary)]">
                        {timeLabel}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-primary)]">
                    {entry.answer}
                  </p>
                </article>
              );
            })
          )}
        </div>
      </section>
  );
}
