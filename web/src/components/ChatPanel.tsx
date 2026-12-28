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
  embedded?: boolean;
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
  embedded = false,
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
      className={
        embedded
          ? 'flex h-full min-h-0 flex-col text-[var(--white)]'
          : 'flex h-full min-h-0 flex-col rounded-[28px] bg-[var(--panel)] p-4 text-[var(--white)] lg:rounded-[32px] lg:p-6'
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
              ? 'Browser offline — new messages will sync when reconnected.'
              : 'Reconnecting — missed chat messages will refresh on reconnect.'}
          </span>
        </p>
      )}

      <div className="flex shrink-0 items-center justify-between gap-2">
        <h3 className="text-xs font-bold tracking-wider text-[var(--muted)] uppercase">
          Fan Chat
        </h3>
        <span className="text-xs font-medium text-[var(--muted)]">
          Moderated · 5 / 10s
        </span>
      </div>

      <div className="relative mt-2.5 flex min-h-0 flex-1 flex-col">
        {loading ? (
          <div
            aria-busy="true"
            aria-label="Loading chat messages"
            className="flex-1 space-y-2 overflow-y-auto py-1"
          >
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-14 animate-pulse rounded-[16px] bg-[var(--raised)] motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : loadError && messages.length === 0 ? (
          <div
            data-surface="light"
            className="flex flex-1 flex-col items-center justify-center rounded-[16px] bg-[var(--white)] p-4 text-center text-[var(--night)]"
          >
            <p className="text-[14px] font-bold text-[var(--night)]">
              {loadError}
            </p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--night)] px-5 py-2 text-xs font-bold text-[var(--white)] transition"
            >
              <RefreshIcon className="h-4 w-4" />
              <span>Try again</span>
            </button>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-[16px] bg-[var(--raised)] px-4 py-6 text-center text-[15px] text-[var(--muted)]">
            No messages yet. Join the conversation when you are ready.
          </div>
        ) : (
          <ul
            ref={listRef}
            onScroll={handleListScroll}
            data-testid="chat-message-list"
            data-scroll-pane="true"
            className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pt-1 pr-1 outline-none"
          >
            {messages.map((msg, idx) => {
              const isMine = user !== null && msg.name === user.name;
              const timeLabel = formatClockTime(msg.createdAt);
              const nameColorClass =
                idx % 2 === 0 ? 'text-[var(--lime)]' : 'text-[var(--sky)]';
              return (
                <li
                  key={msg.id}
                  className="rounded-[16px] bg-[var(--raised)] px-[14px] py-[12px] text-[14px] text-[var(--white)]"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <strong
                        data-chat-author-tone={idx % 2 === 0 ? 'lime' : 'sky'}
                        className={`truncate text-xs font-bold ${nameColorClass}`}
                      >
                        {msg.name}
                      </strong>
                      {isMine && (
                        <span className="rounded-full bg-[var(--night)] px-2 py-0.5 text-[10px] font-bold text-[var(--lime)]">
                          You
                        </span>
                      )}
                    </span>
                    {timeLabel && (
                      <span className="tabular-score shrink-0 text-[11px] font-medium text-[var(--muted)]">
                        {timeLabel}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 break-words text-[14px] leading-snug text-[var(--white)]">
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
              className="pointer-events-auto inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--lime)] px-4 py-2 text-xs font-bold text-[var(--night)] transition"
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
          data-testid="chat-notice"
          className="mt-2.5 shrink-0 rounded-[16px] bg-[var(--raised)] px-3.5 py-2 text-xs font-semibold text-[var(--white)]"
        >
          {noticeMessage}
        </p>
      )}

      {errorMessage && (
        <p
          role="alert"
          data-testid="chat-error"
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
          Your message
        </label>
        <div className="flex items-center gap-2">
          <input
            id={inputId}
            type="text"
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            readOnly={isSending}
            placeholder="Cheer for your team"
            aria-describedby={overLimit ? `${inputId}-limit` : undefined}
            className="h-[48px] min-w-0 flex-1 rounded-full border border-[var(--input-line)] bg-[var(--night)] px-[18px] text-[15px] text-[var(--white)] placeholder:text-[var(--muted)]"
          />
          <button
            type="submit"
            disabled={isSending || overLimit}
            className="inline-flex h-[48px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--lime)] px-4 text-xs font-bold text-[var(--night)] transition disabled:cursor-not-allowed disabled:bg-[var(--raised)] disabled:text-[var(--muted)]"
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
            className={`tabular-score text-right text-xs font-semibold ${
              overLimit ? 'text-[var(--amber)]' : 'text-[var(--muted)]'
            }`}
          >
            {trimmedLength}/{CHAT_MAX_CHARS}
          </p>
        )}
      </form>
    </section>
  );
}
