import type { PublicChatMessage } from '@/lib/types';

export function ChatPreviewPanel({
  messages,
}: {
  messages: readonly PublicChatMessage[];
}) {
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-[#33486B] bg-[#111A29] px-3 py-1.5 text-[11px] font-medium text-[#CBD5E1]">
        Not live yet — fan chat connects in Step 4.
      </div>

      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            Fan Chat (Preview)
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
            placeholder="Not live yet (Step 4)…"
            className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
          <button
            type="button"
            disabled
            className="shrink-0 cursor-not-allowed rounded-lg bg-[var(--bg-elevated)] px-3 py-2 text-xs font-bold text-[var(--text-secondary)]"
          >
            Send
          </button>
        </form>
      </section>
    </div>
  );
}

export function AskPreviewPanel() {
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-[#33486B] bg-[#111A29] px-3 py-1.5 text-[11px] font-medium text-[#CBD5E1]">
        Not live yet — Ask the Match connects in Step 4.
      </div>

      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">
          Ask the Match (Preview)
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

        <form className="mt-3 flex gap-2">
          <label htmlFor="sample-ask-input" className="sr-only">
            Ask a match question
          </label>
          <input
            id="sample-ask-input"
            type="text"
            readOnly
            value=""
            placeholder="Not live yet (Step 4)…"
            className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
          />
          <button
            type="button"
            disabled
            className="shrink-0 cursor-not-allowed rounded-lg bg-[var(--bg-elevated)] px-3 py-2 text-xs font-bold text-[var(--text-secondary)]"
          >
            Ask
          </button>
        </form>
      </section>
    </div>
  );
}
