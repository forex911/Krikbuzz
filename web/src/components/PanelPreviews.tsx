import type {
  LeaderboardEntry,
  OpenOver,
  PublicChatMessage,
} from '@/lib/types';

export function PredictPreviewPanel({
  openOver,
  leaderboard,
}: {
  openOver: OpenOver;
  leaderboard: readonly LeaderboardEntry[];
}) {
  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Over {openOver.overNo} Prediction
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Innings {openOver.innings} · Next unstarted over
            </p>
          </div>
          <span className="rounded-full border border-[var(--accent)]/60 bg-[#0B2531] px-2 py-0.5 text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase">
            Open
          </span>
        </div>

        <fieldset className="mt-3" disabled>
          <legend className="sr-only">
            Select predicted runs bucket for over {openOver.overNo}
          </legend>
          <div className="grid grid-cols-3 gap-2">
            {(['0-5', '6-10', '11+'] as const).map((bucket, idx) => (
              <button
                key={bucket}
                type="button"
                className={`rounded-lg border px-2 py-2.5 text-center text-xs font-bold transition ${
                  idx === 1
                    ? 'border-[var(--accent)] bg-[#0D2C3A] text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {bucket} runs
              </button>
            ))}
          </div>
        </fieldset>

        <button
          type="button"
          disabled
          className="mt-3 w-full cursor-not-allowed rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-bold text-[var(--accent-ink)] opacity-90"
        >
          Lock Prediction (Sample Preview · Step 3)
        </button>
        <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
          10 pts exact bucket · 3 pts neighbouring bucket.
        </p>
      </section>

      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold tracking-wider text-[var(--text-secondary)] uppercase">
            Leaderboard (Sample)
          </h3>
          <span className="text-[11px] text-[var(--text-secondary)]">Pts</span>
        </div>

        <ol className="mt-2.5 divide-y divide-[var(--border-subtle)]/60">
          {leaderboard.map((entry, idx) => (
            <li
              key={entry.name}
              className="flex items-center justify-between py-2 text-xs"
            >
              <span className="flex items-center gap-2 font-medium text-[var(--text-primary)]">
                <span className="font-mono-code w-4 text-[var(--text-secondary)]">
                  #{idx + 1}
                </span>
                <span>{entry.name}</span>
              </span>
              <span className="font-mono-code tabular-score font-bold text-[var(--text-primary)]">
                {entry.points}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export function ChatPreviewPanel({
  messages,
}: {
  messages: readonly PublicChatMessage[];
}) {
  return (
    <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">
          Fan Chat (Sample)
        </h2>
        <span className="text-[11px] text-[var(--text-secondary)]">
          Moderated · 5 / 10s
        </span>
      </div>

      <ul className="mt-3 space-y-2">
        {messages.map((msg) => (
          <li
            key={msg.id}
            className="rounded-lg border border-[var(--border-subtle)]/70 bg-[var(--bg-elevated)] px-3 py-2"
          >
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              {msg.name}
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {msg.text}
            </p>
          </li>
        ))}
      </ul>

      <form className="mt-3 flex gap-2">
        <label htmlFor="sample-chat-input" className="sr-only">
          Chat message
        </label>
        <input
          id="sample-chat-input"
          type="text"
          readOnly
          value=""
          placeholder="Sign in to chat (wired in Step 4)…"
          className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
        />
        <button
          type="button"
          disabled
          className="shrink-0 cursor-not-allowed rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-bold text-[var(--accent-ink)] opacity-90"
        >
          Send
        </button>
      </form>
    </section>
  );
}

export function AskPreviewPanel() {
  return (
    <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
      <h2 className="text-sm font-bold text-[var(--text-primary)]">
        Ask the Match (Sample)
      </h2>
      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
        Grounded in recorded deliveries — no invented stats.
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {["What's the score?", 'Who is the top scorer?', 'Last wicket?'].map(
          (q) => (
            <span
              key={q}
              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]"
            >
              {q}
            </span>
          ),
        )}
      </div>

      <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
        <p className="font-semibold text-[var(--text-primary)]">
          Q: Who is the top scorer?
        </p>
        <p className="mt-1 text-[var(--text-secondary)]">
          Top scorer in innings 1: S. Yadav with 28 runs (14 balls). (Sample preview · wired in Step 4)
        </p>
      </div>

      <form className="mt-3 flex gap-2">
        <label htmlFor="sample-ask-input" className="sr-only">
          Ask a match question
        </label>
        <input
          id="sample-ask-input"
          type="text"
          readOnly
          value=""
          placeholder="Ask about score, run rate, batters…"
          className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
        />
        <button
          type="button"
          disabled
          className="shrink-0 cursor-not-allowed rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-bold text-[var(--accent-ink)] opacity-90"
        >
          Ask
        </button>
      </form>
    </section>
  );
}
