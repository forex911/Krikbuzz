'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  CHAT_MAX_CHARS,
  formatClockTime,
  isNearChatBottom,
} from '@/lib/chatStore';
import type {
  ConnectionStatus,
  PublicChatMessage,
  PublicUser,
} from '@/lib/types';
import {
  AlertCircleIcon,
  ArrowDownIcon,
  RefreshIcon,
  SendIcon,
} from './Icons';

interface ChatPanelProps {
  messages: readonly PublicChatMessage[];
  loading: boolean;
  loadError: string | null;
  onRetryLoad: () => void;
  connectionStatus?: ConnectionStatus;
  user: PublicUser | null;
  draft: string;
  onDraftChange: (next: string) => void;
  isSending: boolean;
  noticeMessage: string | null;
  errorMessage: string | null;
  onSendMessage: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function ChatPanel({
  messages,
  loading,
  loadError,
  onRetryLoad,
  connectionStatus,
  user,
  draft,
  onDraftChange,
  isSending,
  noticeMessage,
  errorMessage,
  onSendMessage,
  onOpenAuth,
  onLogout,
}: ChatPanelProps) {
  const inputId = useId();
  const listRef = useRef<HTMLUListElement | null>(null);
  const wasAtBottomRef = useRef(true);
  const [isScrolledUp, setIsScrolledUp] = useState(false);

  const lastMessageId = messages[messages.length - 1]?.id ?? 0;

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (wasAtBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, lastMessageId]);

  const handleListScroll = (): void => {
    const el = listRef.current;
    if (!el) return;
    const atBottom = isNearChatBottom(
      el.scrollHeight,
      el.scrollTop,
      el.clientHeight,
    );
    wasAtBottomRef.current = atBottom;
    setIsScrolledUp(!atBottom);
  };

  const handleJumpToBottom = (): void => {
    const el = listRef.current;
    if (!el) return;
    wasAtBottomRef.current = true;
    setIsScrolledUp(false);
    el.scrollTop = el.scrollHeight;
  };

  const handleSubmit = (e: FormEvent): void => {
    e.preventDefault();
    if (isSending) return;
    onSendMessage();
  };

  const trimmedLength = draft.trim().length;
  const overLimit = trimmedLength > CHAT_MAX_CHARS;

  return (
    <section
      aria-label="Live fan chat"
      className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)] lg:flex lg:h-full lg:min-h-0 lg:flex-col"
    >
      <div className="mb-4 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-default)] pb-3">
        {user ? (
          <>
            <p className="min-w-0 truncate text-sm text-[var(--text-secondary)]">
              Chatting as{' '}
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
              Public chat · Sign in to post.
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
                ? 'Browser offline — new messages will sync when reconnected.'
                : 'Reconnecting — missed chat messages will refresh on reconnect.'}
            </span>
          </p>
        )}

      <div className="flex shrink-0 items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold text-[var(--text-primary)]">
          Fan Chat
        </h2>
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          Moderated · 5 / 10s
        </span>
      </div>

      <div className="relative mt-3 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
        {loading ? (
          <div
            aria-busy="true"
            aria-label="Loading chat messages"
            className="space-y-2 py-2"
          >
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-14 animate-pulse rounded-[12px] bg-[var(--bg-muted)] motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : loadError && messages.length === 0 ? (
          <div className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-muted)] p-4 text-center">
            <p className="text-[15px] font-semibold text-[var(--text-primary)]">
              {loadError}
            </p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-[12px] bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--primary-ink)] transition hover:bg-[var(--primary-hover)]"
            >
              <RefreshIcon className="h-4 w-4" />
              <span>Retry</span>
            </button>
          </div>
        ) : messages.length === 0 ? (
          <div className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-muted)] px-4 py-6 text-center text-[15px] text-[var(--text-secondary)]">
            No messages yet. Join the conversation when you are ready.
          </div>
        ) : (
          <ul
            ref={listRef}
            onScroll={handleListScroll}
            data-testid="chat-message-list"
            data-scroll-pane="true"
            className="h-[240px] space-y-2 overflow-y-auto pt-1 pr-1 outline-none lg:h-auto lg:min-h-0 lg:flex-1"
          >
            {messages.map((msg) => {
              const isMine = user !== null && msg.name === user.name;
              const timeLabel = formatClockTime(msg.createdAt);
              return (
                <li
                  key={msg.id}
                  className={`rounded-[12px] border px-3 py-2.5 ${isMine
                    ? 'border-[var(--primary)] bg-[var(--primary-soft)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-muted)]'
                    }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-xs font-bold text-[var(--text-primary)]">
                      {msg.name}
                    </span>
                    {timeLabel && (
                      <span className="tabular-score shrink-0 text-xs font-medium text-[var(--text-secondary)]">
                        {timeLabel}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 break-words text-[15px] leading-snug text-[var(--text-primary)]">
                    {msg.text}
                  </p>
                </li>
              );
            })}
          </ul>
        )}

        {isScrolledUp && messages.length > 0 && (
          <div className="pointer-events-none sticky bottom-1 mt-2 flex justify-center">
            <button
              type="button"
              onClick={handleJumpToBottom}
              className="pointer-events-auto inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--primary-ink)] shadow-[var(--shadow-sticky)] transition hover:bg-[var(--primary-hover)]"
            >
              <span>Latest messages</span>
              <ArrowDownIcon className="h-4 w-4" />
            </button>
          </div>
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

      <form onSubmit={handleSubmit} className="mt-4 shrink-0 space-y-2">
        <div className="flex gap-2">
          <label htmlFor={inputId} className="sr-only">
            Chat message
          </label>
          <input
            id={inputId}
            type="text"
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            readOnly={isSending}
            placeholder={
              user ? 'Comment on the match…' : 'Write a message to post…'
            }
            aria-describedby={overLimit ? `${inputId}-limit` : undefined}
            className="min-h-[44px] min-w-0 flex-1 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] px-3.5 py-2 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
          <button
            type="submit"
            disabled={isSending || overLimit}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--primary-ink)] transition hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <SendIcon className="h-4 w-4" />
            <span>
              {isSending
                ? 'Sending…'
                : user
                  ? 'Send'
                  : 'Sign in & Send'}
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
            {trimmedLength}/{CHAT_MAX_CHARS}
          </p>
        )}
      </form>
    </section>
  );
}
