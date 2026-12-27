import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CricketSignalIcon,
} from './Icons';

const FEATURES = [
  {
    title: 'Live ball-by-ball scoreboard',
    detail:
      'Updates runs, wickets, legal overs, current run rate, a This Over chip strip including wides and no-balls, and a 200-ball feed.',
  },
  {
    title: 'Reconnect without missing balls',
    detail:
      'Every delivery carries an increasing sequence number so returning connections replay missed deliveries in order without duplicates.',
  },
  {
    title: 'Over predictions & leaderboard',
    detail:
      'Predict 0-5, 6-10, or 11+ runs before the next unstarted over locks: 10 points for an exact match, 3 points one bucket off.',
  },
  {
    title: 'Moderated fan chat',
    detail:
      'Public chat with a server-enforced 5 messages per 10s rate limit and two-layer moderation that allows cricket slang while blocking abuse.',
  },
  {
    title: 'AI commentary',
    detail:
      'Batched commentary delivered asynchronously behind the ball stream, checked against ball data with automatic template fallbacks.',
  },
  {
    title: 'Ask the match',
    detail:
      'Answers match stats questions strictly from committed ball records and refuses anything the match data cannot answer.',
  },
] as const;

const PIPELINE_STEPS = [
  { label: 'Simulator', note: '2.5s T20 engine' },
  { label: 'API', note: 'Express & Zod' },
  { label: 'Postgres', note: 'Committed state' },
  { label: 'WebSocket', note: 'Broadcast & replay' },
  { label: 'Browser', note: 'Next.js match centre' },
] as const;

const ENGINEERING_POINTS = [
  {
    title: 'Gap-free reconnect replay',
    detail:
      'A returning browser asks for every ball after the last one it saw, and after a long absence jumps to the most recent 60. On the server, new WebSocket clients buffer live broadcasts while Postgres replays missed balls in batches of 200, skipping duplicate sequence numbers before switching to live.',
  },
  {
    title: 'Stopping AI from inventing stats',
    detail:
      'For Q&A, the LLM receives only the fan question in JSON and returns a strict Zod-validated intent schema. Parameterised SQL fetches committed numbers, lists candidates when batter names match more than one player, and uses server templates. Commentary lines reject ungrounded numbers, extra lines, text over 160 characters, and reversed or foreign players.',
  },
  {
    title: 'Staying within free-tier limits',
    detail:
      'The demo simulator pauses when idle and closes idle Postgres pool connections in 10s, a database-free /api/live endpoint handles health probes without waking storage, old completed innings prune in batches while keeping current innings and sequence numbers, hidden browser tabs close WebSockets after 2 minutes, and daily LLM limits reserve quota for Chat and Ask.',
  },
] as const;

const STACK_ITEMS = [
  {
    layer: 'Frontend',
    items: 'Next.js 16, React 19, TypeScript (strict), Tailwind CSS 4, next/font (Inter & Barlow Condensed)',
  },
  {
    layer: 'Backend',
    items: 'Node.js, TypeScript (strict), Express 5, ws WebSockets, Zod, bcryptjs, jsonwebtoken (HS256)',
  },
  {
    layer: 'Database',
    items: 'PostgreSQL with transactional SQL migrations (001–006)',
  },
  {
    layer: 'AI',
    items: 'Single adapter supporting Gemini (gemini-3.5-flash-lite) or Groq (openai/gpt-oss-20b) with offline fallbacks',
  },
  {
    layer: 'Testing',
    items: 'Vitest & Supertest',
  },
] as const;

const TRY_IT_STEPS = [
  {
    title: 'Watch the live feed',
    detail:
      'Open the match page to follow live deliveries, This Over chips, and commentary without signing in.',
  },
  {
    title: 'Sign up & predict an over',
    detail:
      'Choose 0-5, 6-10, or 11+, create a fan account when prompted, lock your pick before the over begins, and see points update on completion.',
  },
  {
    title: 'Chat with moderation',
    detail:
      'Post a cricket line like "what a killer yorker", or test blocked abuse and the 5 messages per 10s limit.',
  },
  {
    title: 'Ask the match',
    detail:
      'Try a suggested stats question or ask something outside the match to verify grounded answers and refusals.',
  },
] as const;

export function AboutView() {
  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <a
        href="#about-main"
        className="sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-[12px] focus:bg-[var(--primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[var(--primary-ink)] focus:not-sr-only"
      >
        Skip to about content
      </a>

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-default)] bg-[var(--bg-card)] shadow-[var(--shadow-sticky)]">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3 py-2 sm:px-6">
          <Link
            href="/"
            aria-label="Krikbuzz Live Home"
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] pr-2"
          >
            <Image
              src="/brand/krikbuzz-icon.webp"
              alt=""
              width={411}
              height={404}
              priority
              unoptimized
              className="h-7 w-7 shrink-0 object-contain sm:h-8 sm:w-8"
            />
            <span className="inline-flex shrink-0 items-center rounded-md bg-[var(--text-primary)] px-1.5 py-1 sm:px-2">
              <Image
                src="/brand/krikbuzz-wordmark.webp"
                alt="Krikbuzz Live"
                width={720}
                height={136}
                priority
                unoptimized
                className="h-3.5 w-auto object-contain sm:h-4"
              />
            </span>
          </Link>

          <Link
            href="/"
            data-testid="about-back-top"
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-xs font-semibold whitespace-nowrap text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)] sm:text-sm"
          >
            <ArrowLeftIcon className="h-4 w-4 shrink-0" />
            Back to match
          </Link>
        </div>
      </header>

      <main
        id="about-main"
        className="mx-auto max-w-4xl space-y-6 px-3 py-6 sm:space-y-8 sm:px-6 sm:py-8"
      >
        {/* 1. Hero */}
        <section
          aria-labelledby="about-hero-heading"
          className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-5 shadow-[var(--shadow-card)] sm:p-8"
        >
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-live-border)] bg-[var(--status-live-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--status-live-text)]">
            <CricketSignalIcon className="h-3.5 w-3.5 shrink-0" />
            Simulated T20 Architecture
          </div>
          <h1
            id="about-hero-heading"
            className="font-display mt-3 text-[40px] leading-none font-extrabold tracking-tight text-[var(--text-primary)] sm:text-[52px]"
          >
            Krikbuzz Live
          </h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--text-secondary)] sm:text-base">
            A mobile-first real-time cricket match centre pairing ball-by-ball
            updates with over predictions, moderated fan chat, and grounded
            match Q&amp;A.
          </p>
          <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
            Live demo uses a simulated match.
          </p>
          <div className="mt-5">
            <Link
              href="/"
              data-testid="about-hero-cta"
              className="inline-flex min-h-[44px] items-center justify-center rounded-[12px] bg-[var(--primary)] px-5 py-2.5 text-sm font-bold text-[var(--primary-ink)] transition hover:bg-[var(--primary-hover)]"
            >
              Watch the live demo
            </Link>
          </div>
        </section>

        {/* 2. The problem */}
        <section
          aria-labelledby="about-problem-heading"
          className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-5 shadow-[var(--shadow-card)] sm:p-6"
        >
          <h2
            id="about-problem-heading"
            className="text-lg font-bold tracking-tight text-[var(--text-primary)]"
          >
            The problem
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[var(--text-secondary)]">
            Cricket fans constantly switch between apps for live scores,
            prediction polls, chat threads, and match stats—and lose track of
            deliveries whenever mobile networks drop or tabs sleep. Krikbuzz
            Live brings the scoreboard, over predictions, fan chat, and match
            answers into one screen built to reconnect without missing a ball.
          </p>
        </section>

        {/* 3. Features */}
        <section aria-labelledby="about-features-heading" className="space-y-3">
          <h2
            id="about-features-heading"
            className="text-lg font-bold tracking-tight text-[var(--text-primary)]"
          >
            Features
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FEATURES.map((item) => (
              <div
                key={item.title}
                className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)]"
              >
                <h3 className="text-[15px] font-bold text-[var(--text-primary)]">
                  {item.title}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 4. How it works (320px-safe HTML/CSS diagram) */}
        <section
          aria-labelledby="about-diagram-heading"
          className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-5 shadow-[var(--shadow-card)] sm:p-6"
        >
          <h2
            id="about-diagram-heading"
            className="text-lg font-bold tracking-tight text-[var(--text-primary)]"
          >
            How it works
          </h2>
          <div
            aria-label="Data flow from Simulator to Browser"
            className="mt-4 flex flex-col items-stretch gap-2 md:flex-row md:items-center md:gap-1.5"
          >
            {PIPELINE_STEPS.map((step, index) => (
              <div
                key={step.label}
                className="flex flex-col items-center gap-2 md:min-w-0 md:flex-1 md:flex-row md:gap-1.5"
              >
                <div className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-muted)] px-3 py-2.5 text-center">
                  <p className="text-sm font-bold text-[var(--text-primary)]">
                    {step.label}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    {step.note}
                  </p>
                </div>
                {index < PIPELINE_STEPS.length - 1 && (
                  <>
                    <ArrowDownIcon className="h-4 w-4 shrink-0 text-[var(--primary)] md:hidden" />
                    <ArrowRightIcon className="hidden h-4 w-4 shrink-0 text-[var(--primary)] md:block" />
                  </>
                )}
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
            Every delivery commits inside Postgres before WebSockets broadcast
            to fans, while batched AI commentary runs separately so live scores
            never wait.
          </p>
        </section>

        {/* 5. Engineering */}
        <section aria-labelledby="about-engineering-heading" className="space-y-3">
          <h2
            id="about-engineering-heading"
            className="text-lg font-bold tracking-tight text-[var(--text-primary)]"
          >
            Engineering
          </h2>
          <div className="space-y-3">
            {ENGINEERING_POINTS.map((point, index) => (
              <article
                key={point.title}
                className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-4 shadow-[var(--shadow-card)] sm:p-5"
              >
                <h3 className="text-[15px] font-bold text-[var(--text-primary)]">
                  {index + 1}. {point.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {point.detail}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* 6. Tech stack */}
        <section
          aria-labelledby="about-stack-heading"
          className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-5 shadow-[var(--shadow-card)] sm:p-6"
        >
          <h2
            id="about-stack-heading"
            className="text-lg font-bold tracking-tight text-[var(--text-primary)]"
          >
            Tech stack
          </h2>
          <dl className="mt-3 divide-y divide-[var(--border-default)]">
            {STACK_ITEMS.map((row) => (
              <div
                key={row.layer}
                className="flex flex-col gap-1 py-2.5 sm:flex-row sm:gap-4"
              >
                <dt className="w-28 shrink-0 text-xs font-bold tracking-wide text-[var(--text-secondary)] uppercase">
                  {row.layer}
                </dt>
                <dd className="text-sm text-[var(--text-primary)]">
                  {row.items}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* 7. How to try it */}
        <section
          aria-labelledby="about-try-heading"
          className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-5 shadow-[var(--shadow-card)] sm:p-6"
        >
          <h2
            id="about-try-heading"
            className="text-lg font-bold tracking-tight text-[var(--text-primary)]"
          >
            How to try it
          </h2>
          <ol className="mt-3 space-y-3">
            {TRY_IT_STEPS.map((step, index) => (
              <li key={step.title} className="flex items-start gap-3">
                <span className="tabular-score inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-xs font-bold text-[var(--primary)]">
                  {index + 1}
                </span>
                <div>
                  <p className="text-sm font-bold text-[var(--text-primary)]">
                    {step.title}
                  </p>
                  <p className="mt-0.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {step.detail}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* 8. Built by */}
        <section
          aria-labelledby="about-built-by-heading"
          className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] p-5 shadow-[var(--shadow-card)] sm:p-6"
        >
          <h2
            id="about-built-by-heading"
            className="text-lg font-bold tracking-tight text-[var(--text-primary)]"
          >
            Built by
          </h2>
          <p className="mt-2 text-[15px] font-semibold text-[var(--text-primary)]">
            Sivasubramaniyan C
          </p>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            B.Tech AI &amp; Data Science, Dr. NGP Institute of Technology,
            Coimbatore
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a
              href="https://github.com/forex911/Krikbuzz"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-card)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-muted)]"
            >
              View source on GitHub
            </a>
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center rounded-[12px] bg-[var(--primary)] px-4 py-2 text-sm font-bold text-[var(--primary-ink)] transition hover:bg-[var(--primary-hover)]"
            >
              Back to match
            </Link>
          </div>
        </section>

        {/* 9. Footer */}
        <footer className="flex flex-col items-start justify-between gap-2 border-t border-[var(--border-default)] pt-4 pb-6 text-xs text-[var(--text-secondary)] sm:flex-row sm:items-center">
          <p>
            Demo project with a simulated match. Not affiliated with Cricbuzz or
            any cricket board.
          </p>
          <Link
            href="/"
            className="inline-flex min-h-[44px] shrink-0 items-center font-semibold text-[var(--primary)] hover:underline"
          >
            Back to match
          </Link>
        </footer>
      </main>
    </div>
  );
}
