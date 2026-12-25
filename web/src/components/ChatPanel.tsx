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
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-3.5"
    >
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)]/70 pb-2.5">
        {user ? (
          <>
            <p className="min-w-0 truncate text-xs text-[var(--text-secondary)]">
              Chatting as{' '}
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
              Public chat · Sign in to post.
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
            ? 'Browser offline — new messages will sync when reconnected.'
            : 'Reconnecting — missed chat messages will refresh on reconnect.'}
        </p>
      )}

      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">
          Fan Chat
        </h2>
        <span className="text-[11px] text-[var(--text-secondary)]">
          Moderated · 5 / 10s
        </span>
      </div>

      <div className="relative mt-3">
        {loading ? (
          <div
            aria-busy="true"
            aria-label="Loading chat messages"
            className="space-y-2 py-2"
          >
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-11 animate-pulse rounded-lg bg-[var(--bg-elevated)] motion-reduce:animate-none"
              />
            ))}
          </div>
          ) : loadError && messages.length === 0 ? (
            <div className="rounded-lg border border-[#475569] bg-[#131C2B] p-4 text-center text-xs">
              <p className="text-[var(--text-primary)]">{loadError}</p>
              <button
                type="button"
                onClick={onRetryLoad}
                className="mt-2 rounded bg-[var(--accent)] px-3 py-1.5 text-[11px] font-bold text-[var(--accent-ink)]"
              >
                Retry
              </button>
            </div>
          ) : messages.length === 0 ? (
            <div className="rounded-lg border border-[var(--border-subtle)]/70 bg-[var(--bg-elevated)] px-3 py-6 text-center text-xs text-[var(--text-secondary)]">
              No messages yet. Join the conversation when you are ready.
            </div>
          ) : (
            <ul
              ref={listRef}
              onScroll={handleListScroll}
              data-testid="chat-message-list"
              className="h-[220px] space-y-2 overflow-y-auto pr-1 lg:h-[320px]"
            >
              {messages.map((msg) => {
                const isMine = user !== null && msg.name === user.name;
                const timeLabel = formatClockTime(msg.createdAt);
                return (
                  <li
                    key={msg.id}
                    className={`rounded-lg border px-3 py-2 ${
                      isMine
                        ? 'border-[var(--accent)]/40 bg-[#0B2531]/65'
                        : 'border-[var(--border-subtle)]/70 bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {msg.name}
                      </span>
                      {timeLabel && (
                        <span className="font-mono-code shrink-0 text-[10px] text-[var(--text-secondary)]">
                          {timeLabel}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 break-words text-xs text-[#E2E8F0]">
                      {msg.text}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}

          {isScrolledUp && messages.length > 0 && (
            <div className="pointer-events-none sticky bottom-1 mt-1.5 flex justify-center">
              <button
                type="button"
                onClick={handleJumpToBottom}
                className="pointer-events-auto rounded-full border border-[var(--accent)] bg-[#0B2531] px-3 py-1 text-[11px] font-bold text-[var(--accent)] shadow-lg"
              >
                Latest messages ↓
              </button>
            </div>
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
            className="mt-2.5 rounded-lg border border-[#64748B] bg-[#182235] px-3 py-2 text-xs text-[#F1F5F9]"
          >
            {errorMessage}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-3 space-y-1.5">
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
              className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
            />
            <button
              type="submit"
              disabled={isSending || overLimit}
              className="shrink-0 rounded-lg bg-[var(--accent)] px-2.5 py-2 text-xs font-bold text-[var(--accent-ink)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 sm:px-3.5"
            >
              {isSending
                ? 'Sending…'
                : user
                  ? 'Send'
                  : 'Sign in & Send'}
            </button>
          </div>
          {draft.length > 220 && (
            <p
              id={`${inputId}-limit`}
              className={`text-right font-mono-code text-[10px] ${
                overLimit ? 'text-[#FBBF24]' : 'text-[var(--text-secondary)]'
              }`}
            >
              {trimmedLength}/{CHAT_MAX_CHARS}
            </p>
          )}
        </form>
      </section>
  );
}
