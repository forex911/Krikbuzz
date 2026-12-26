'use client';

import Image from 'next/image';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, login, signup, type AuthResponse } from '@/lib/api';
import { AlertCircleIcon, CloseIcon } from './Icons';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'signup';
  reasonMessage?: string | null;
  onClose: () => void;
  onAuthenticated: (auth: AuthResponse) => void;
}

function getUtf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function AuthModal({ open, ...props }: AuthModalProps) {
  if (!open) {
    return null;
  }
  return <AuthModalDialog {...props} />;
}

function AuthModalDialog({
  initialMode = 'login',
  reasonMessage = null,
  onClose,
  onAuthenticated,
}: Omit<AuthModalProps, 'open'>) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previouslyFocusedRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    return () => {
      const previous = previouslyFocusedRef.current;
      queueMicrotask(() => {
        if (previous && previous.isConnected) {
          previous.focus();
        }
      });
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (mode === 'signup') {
        nameInputRef.current?.focus();
      } else {
        emailInputRef.current?.focus();
      }
    }, 20);
    return () => clearTimeout(timer);
  }, [mode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab') {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [href], select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter(
          (el) => el.offsetParent !== null || el === document.activeElement,
        );
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) return;
        const active =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;

        if (e.shiftKey) {
          if (!active || active === first || !container.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !container.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [submitting, onClose]);

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (submitting) return;

    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if (mode === 'signup') {
      if (!trimmedName) {
        setErrorMsg('Please enter your display name.');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters.');
        return;
      }
      if (getUtf8ByteLength(password) > 72) {
        setErrorMsg('Password must be at most 72 bytes.');
        return;
      }
    } else if (!password) {
      setErrorMsg('Password is required.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const result =
        mode === 'signup'
          ? await signup({
            email: trimmedEmail,
            password,
            name: trimmedName,
          })
          : await login({
            email: trimmedEmail,
            password,
          });
      setPassword('');
      onAuthenticated(result);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Network error. Please check your connection and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim-modal)] p-4 sm:items-center"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="w-full max-w-sm rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-sticky)]"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Image
              src="/brand/krikbuzz-icon.webp"
              alt=""
              width={411}
              height={404}
              unoptimized
              className="h-7 w-7 shrink-0 object-contain"
            />
            <h2
              id="auth-modal-title"
              className="truncate text-lg font-bold tracking-tight text-[var(--text-primary)]"
            >
              {mode === 'login' ? 'Sign in to play' : 'Create fan account'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close sign in dialog"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
          >
            <CloseIcon className="h-4 w-4" />
            <span>Close</span>
          </button>
        </div>

        {reasonMessage && (
          <p
            role="status"
            className="mt-3 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-muted)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            {reasonMessage}
          </p>
        )}

        <div
          role="tablist"
          aria-label="Authentication mode"
          className="mt-3 grid grid-cols-2 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-muted)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
            }}
            className={`min-h-[44px] rounded-lg px-2 py-2 text-sm font-semibold transition ${mode === 'login'
              ? 'bg-[var(--bg-card)] text-[var(--primary)] shadow-[var(--shadow-card)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => {
              setMode('signup');
              setErrorMsg(null);
            }}
            className={`min-h-[44px] rounded-lg px-2 py-2 text-sm font-semibold transition ${mode === 'signup'
              ? 'bg-[var(--bg-card)] text-[var(--primary)] shadow-[var(--shadow-card)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          {mode === 'signup' && (
            <div>
              <label
                htmlFor="auth-name"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Display name
              </label>
              <input
                ref={nameInputRef}
                id="auth-name"
                name="name"
                type="text"
                autoComplete="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Asha"
                className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] px-3.5 py-2 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Email
            </label>
            <input
              ref={emailInputRef}
              id="auth-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@example.com"
              className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] px-3.5 py-2 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Password
            </label>
            <input
              id="auth-password"
              name="password"
              type="password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
              className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] px-3.5 py-2 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
            />
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-[var(--wicket)] bg-[var(--bg-card)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
            >
              <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--wicket)]" />
              <span>{errorMsg}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] w-full rounded-[12px] bg-[var(--primary)] px-4 py-2.5 text-sm font-bold text-[var(--primary-ink)] transition hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting
              ? mode === 'signup'
                ? 'Creating account…'
                : 'Signing in…'
              : mode === 'signup'
                ? 'Create Account & Continue'
                : 'Sign In & Continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
