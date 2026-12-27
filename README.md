# Krikbuzz Live

A mobile-first, real-time cricket match centre featuring live ball-by-ball score updates over WebSockets, gap-free reconnect replay, row-locked over predictions with a live leaderboard, rate-limited & AI-moderated fan chat, grounded AI commentary, and SQL-backed Q&A ("Ask the match").

- **Live Match Centre (Vercel):** https://krikbuzz-nine-ashy.vercel.app/
- **Project Overview Page:** https://krikbuzz-nine-ashy.vercel.app/about
- **Live API & WebSocket Hub (Render):** `https://krikbuzz-7yes.onrender.com`
- **Core Design Docs:** [`ARCHITECTURE.md`](ARCHITECTURE.md) · [`WALKTHROUGH.md`](WALKTHROUGH.md) · [`PROGRESS.md`](PROGRESS.md)

---

## Table of Contents

1. [System Architecture](#system-architecture)
2. [Zero-Gap WebSocket Reconnect Flow](#zero-gap-websocket-reconnect-flow)
3. [Live Deployment & Test Logins](#live-deployment--test-logins)
4. [Feature Status](#feature-status)
5. [Engineering Highlights](#engineering-highlights)
6. [Free-Tier Operational Hardening](#free-tier-operational-hardening)
7. [Tech Stack & Project Layout](#tech-stack--project-layout)
8. [API & WebSocket Reference](#api--websocket-reference)
9. [Quick Start (Fresh Clone)](#quick-start-fresh-clone)
10. [Environment Variables](#environment-variables)
11. [Trade-offs & Assumptions](#trade-offs--assumptions)
12. [AI Usage Log](#ai-usage-log)

---

## System Architecture

Express REST endpoints, the `ws` WebSocket hub, and the deterministic `"demo"` cricket simulator run in one Node.js process backed by PostgreSQL as the single source of truth. Every delivery commits atomically before fan-out, while AI commentary and leaderboard broadcasts run off the critical ball path so live score delivery never blocks.

```mermaid
flowchart LR
  subgraph Client["Browser Client (web/ - Next.js 16 on Vercel)"]
    UI["Scoreboard, Feed, Predict, Chat, Ask, /about"]
    TabGuard["2-min Hidden Tab Close + 60-Ball Jump Cap"]
  end

  subgraph Api["Single Node.js Process (api/ - Express 5 + ws on Render)"]
    Live["GET /api/live (DB-free Probe)"]
    Rest["REST Router (JWT Auth + Zod + Rate Limiter)"]
    Sim["Simulator Loop (2.5s tick, idle-paused)"]
    Queue["MatchQueue (Serial Per-Match Lock)"]
    Hub["WebSocket Hub (/ws by matchId, since)"]
    BoardPub["Async Leaderboard Publisher"]
    AIBatch["6-Ball / 15s Commentary Batcher"]
    LLM["Unified LLM Adapter (Gemini / Groq + Fallbacks)"]
  end

  subgraph Store["PostgreSQL (Neon)"]
    DB[("users, matches, balls, predictions, over_results, chat_messages")]
  end

  UI -- "REST + Bearer JWT" --> Rest
  UI -- "WS Connect (?since=)" --> Hub
  Hub -- "Live + Replay Frames" --> UI
  TabGuard -. "Closes idle WS when hidden" .-> Hub
  Live -- "200 ok (Zero DB queries)" --> Client

  Sim -- "Next delivery" --> Queue
  Rest -- "POST /simulate (Admin)" --> Queue
  Rest -- "Predictions / Chat / Ask" --> DB
  Rest -- "Moderation + Intent classify" --> LLM

  Queue -- "Atomic Tx + FOR UPDATE" --> DB
  Queue -- "Sync after commit" --> Hub
  Queue -- "Async when over ends" --> BoardPub
  BoardPub -- "Leaderboard WS" --> Hub
  Queue -- "Async if viewers active" --> AIBatch
  AIBatch -- "Strict JSON + Grounding check" --> LLM
  AIBatch -- "Persist commentary & source" --> DB
  AIBatch -- "Commentary WS" --> Hub
  Hub -- "200-row keyset replay" --> DB
```

---

## Zero-Gap WebSocket Reconnect Flow

Clients connect with `?matchId=demo&since=<seq>`. Initially and after long absences, `web/` caps replay to `max(0, lastSeq - 60)` instead of requesting unbounded history; during short drops, it asks for every ball after the highest `seq` received.

```mermaid
sequenceDiagram
  participant B as Browser (/ws)
  participant H as Realtime Hub
  participant PG as Postgres

  B->>H: Connect /ws?matchId=demo&since=40
  H->>H: Wrap socket in buffering mode (lastSentSeq=40)
  H->>PG: SELECT id, last_seq FROM matches WHERE id='demo'
  alt since >= last_seq
    H->>H: Skip balls table query cleanly
  else since < last_seq
    loop Keyset batches of 200 (seq > cursor)
      H->>PG: SELECT ... FROM balls ORDER BY seq ASC LIMIT 200
      PG-->>H: Retained ball rows (41..42)
      H-->>B: Send replay balls and await flush
    end
  end
  Note over H,PG: Any live ball/chat/leaderboard broadcast during replay enters socket buffer
  H->>H: Drain buffer, skip buffered balls with seq <= lastSentSeq
  H-->>B: Send newer buffered balls + all chat/commentary/leaderboard
  H->>B: Switch connection to live mode
```

---

## Live Deployment & Test Logins

- **Web App (Vercel):** https://krikbuzz-nine-ashy.vercel.app/ (static project overview at [`/about`](https://krikbuzz-nine-ashy.vercel.app/about))
- **API & WebSocket Hub (Render + Neon):** `https://krikbuzz-7yes.onrender.com` (`GET /api/health`, `GET /api/live`, `WS /ws`)

### Ready-to-Use Test Credentials
- **Demo Fan Account (non-admin, verified live on Render):**
  - **Email:** `demo.fan@krikbuzz.app`
  - **Password:** `DemoFan2026!`
  - **Role:** `fan` (sign in via top-right **Sign in** button or `POST /api/auth/login`)
- **Public Self-Signup:** Click **Sign in → Create account** in the UI or call `POST /api/auth/signup` (`{ email, password, name }`). Any client-supplied `role` field is ignored; the server always assigns `role: "fan"`.
- **Admin Role:** Seeded idempotently at server boot from private environment variables (`ADMIN_EMAIL`, `ADMIN_PASSWORD`) to guard `POST /api/matches/:id/simulate`. No real admin credentials are stored in git.

### Honest Verification Snapshot
1. **Live Incognito End-to-End Verified:** Checked `https://krikbuzz-nine-ashy.vercel.app/` and `/about` in Chrome `--incognito` (`390 px` mobile), observing `Status: Live`, contiguous live WebSocket ball frames (`seq 887..894`), `0` API failures, `0` console errors, and `0 px` horizontal overflow. Verified `https://krikbuzz-7yes.onrender.com/api/health`, `/api/live`, `/api/matches/demo`, and `demo.fan@krikbuzz.app` login (`200`).
2. **Automated Test Suites Verified:** `101` backend Vitest/Supertest tests (`18` files) and `30` frontend Vitest tests (`5` files) pass cleanly alongside strict TypeScript builds and ESLint.
3. **AI Provider Checks:** Live **Groq** (`openai/gpt-oss-20b`) batch commentary, moderation, and `/ask` were verified locally against live Postgres + WS (`4` API batch calls in 1 minute, zero `429` errors). Default **Gemini** (`gemini-3.5-flash-lite`) paths are tested with mocks; live Gemini API calls require setting a real Gemini key on Render.
4. **Neon Cold-Start Resume Note:** Local Docker idle-resume latency was measured at **`31 ms`** (`SIMULATOR_IDLE_MINUTES=1`). Hosted Neon wake latency (`~0.5–2 s` typical, up to `10 s` pool connect timeout) depends on sleeping Neon compute wake timing and remains to be timed after idle sleep on Render.

---

## Feature Status

| Area | Scope | Status | Implementation Summary |
|---|---|---|---|
| **M1** | Auth & server roles | **Complete** | `bcryptjs` (6 chars–72 bytes), pinned `HS256` JWTs, `fan`/`admin` middleware guards |
| **M2** | Live scoreboard & feed | **Complete** | `2.5 s` deterministic T20 `"demo"` simulator, cricket overs, per-ball snapshots |
| **M3** | Realtime WebSocket & replay | **Complete** | Buffering-mode join, `200`-row keyset replay, ball-only `seq` dedup, slow-client `1013` close |
| **M4** | Predictions & leaderboard | **Complete** | `0-5`, `6-10`, `11+`, row-locked (`FOR UPDATE`) insert & scoring (`10`/`3`/`0` pts) |
| **M5** | Moderated fan chat | **Complete** | `5 / 10 s` sliding-window limiter (`429`), English/Hindi/Tamil word list + LLM (`422`) |
| **M6** | Grounded AI features | **Complete** | `6`-ball/`15 s` async commentary with player/number checks + intent-only SQL `/ask` |
| **M7** | Mobile UI, UX & `/about` | **Complete** | Bright sports design (`320 px`–`1280 px`), ARIA live updates, focus traps, static `/about` |
| **Ops** | Free-tier protection | **Complete** | Idle pause, DB-free `/api/live`, batched `BALL_RETENTION`, 2-min hidden-tab WS close |
| **G1–G2 / Bonus** | Optional extras | **Not implemented** | Multi-instance Redis pub/sub, AI innings summary, push notifications, offline PWA, voice Ask |

---

## Engineering Highlights

1. **Snapshot-Consistent Scoring (`non_striker` + innings totals):**
   Each row in `balls` stores `non_striker`, `innings_runs`, `innings_wickets`, and `innings_legal_balls` written atomically inside the `MatchQueue` transaction. Reconnecting `?since=` requests and simulator restarts resume exact strike, bowler rotation, and scoreboard totals in `O(1)` without scanning history.
2. **Race-Free Over Locking & Mid-Over Scoring:**
   Both `POST /api/matches/:id/predictions` and `bowlNextBall` execute `SELECT ... FROM matches WHERE id = $1 FOR UPDATE`. A prediction can never slip in after the first ball of an over commits, and both over completion (6th legal ball) and mid-over 10th wickets score predictions once in the same transaction (`over_results`).
3. **Zero-Hallucination AI Guardrails (`api/src/llm/`):**
   - **Q&A (`/ask`):** Untrusted fan questions are sent as JSON data (`{"question": ...}`); the LLM returns only a Zod-validated `askIntentSchema` discriminant (`score`, `run_rate`, `top_scorer`, `top_wicket_taker`, `batter_runs`, `over_runs`, `last_wicket`, `unsupported`). All metrics are queried with parameterised SQL and formatted server-side. Ambiguous batter matches (e.g. `"Yadav"`) list matching players instead of guessing.
   - **Commentary (`isCommentaryGrounded`):** Every line in a `6`-ball batch is checked individually for single-line formatting, `<= 160` characters, exact `completedOvers.ball` notation (e.g., `0.5`, `0.6`), valid ball numbers, and strict `"<bowler> to <batter>"` player identity (rejecting swapped pairs or non-participating squad names). Failures fall back per line to deterministic templates and log `commentary_source = 'template'`.
   - **Moderation:** Whole-word multilingual abuse filtering runs first (permitting cricket slang like `"what a killer yorker"` or `"he's killing it"`), followed by strict JSON `{ "allowed": boolean }` LLM classification, degrading safely to the word list if offline.

---

## Free-Tier Operational Hardening

Configured defaults keep the app comfortably inside **Render** (`750` instance hrs, `5 GB` bandwidth, `15 min` sleep), **Neon** (`100` CU-hrs, `5 min` auto-suspend, `1 GB` storage, `5 GB` egress), **Vercel** (`100 GB` transfer), and **Gemini/Groq** free caps:

- **Idle Pause (`SIMULATOR_IDLE_MINUTES=10`):** Bowls during one idle window at boot, then bowls `'demo'` only while WebSocket clients are connected or an `/api/matches` request arrived within `SIMULATOR_IDLE_MINUTES`. Pausing cancels simulator and empty-room WS heartbeat timers cleanly (`0` repeating background timers).
- **DB-Free Liveness (`GET /api/live`):** Returns `200 {"status":"ok"}` without querying Postgres or extending simulator idle timers—ideal for Render Health Check Path and uptime pingers.
- **Idle Pool Draining (`pool.ts`):** Uses `min: 0` and `idleTimeoutMillis: 10_000` so Postgres connections close promptly before Neon's `5-minute` scale-to-zero window (`connectionTimeoutMillis: 10_000`).
- **Batched Retention Pruning (`BALL_RETENTION=20000`):** Asynchronously deletes completed earlier innings older than the latest `BALL_RETENTION` deliveries in `500`-row batches outside the ball commit transaction (and never prunes the current innings, resets `last_seq`, or deletes predictions/leaderboard points). Pruning failures are logged and never block bowling. **`GET /api/matches/:id/balls?since=` and `/ws` replay return only retained balls** after `since`.
- **Tab-Idle & Jump Cap (`web/`):** Browser sessions close WebSockets after `2 minutes` hidden and reconnect on return (or long absence) with `since = max(highestSeq, max(0, lastSeq - 60))` while refetching match, chat, and leaderboard.
- **AI Budget Split:** `LLM_RPM_LIMIT`, `LLM_DAILY_LIMIT`, `LLM_COMMENTARY_RPM_LIMIT`, and `LLM_DAILY_COMMENTARY_LIMIT` + `>= 60 s` HTTP `429` cooldown stop commentary batch calls before reserved quota is touched, preserving capacity for Chat moderation and `/ask`.

---

## Tech Stack & Project Layout

| Layer | Technologies |
|---|---|
| **Frontend (`web/`)** | Next.js `16`, React `19`, TypeScript (strict), Tailwind CSS `4`, `next/font` (`Inter`, `Barlow Condensed`) |
| **Backend (`api/`)** | Node.js `22+`, TypeScript (strict), Express `5`, `ws`, Zod, `bcryptjs`, `jsonwebtoken` (`HS256`) |
| **Database** | PostgreSQL `16` (`pg`, SQL migrations `001`–`006`) |
| **AI** | Gemini (`gemini-3.5-flash-lite`) or Groq (`openai/gpt-oss-20b`) + local fallbacks |
| **Verification** | Vitest, Supertest, ESLint `9`, headless Chrome CDP checks |

```text
.
├── api/
│   ├── migrations/              # SQL schema migrations (001–006)
│   ├── scripts/loadtest.ts      # 50-client WebSocket fan-out benchmark
│   ├── src/
│   │   ├── config/env.ts        # Zod-validated environment schema & defaults
│   │   ├── db/                  # pg Pool (min:0, 10s idle drain) & migration runner
│   │   ├── http/                # Express app, /api/live, /api/health, auth/role/rate-limit middleware
│   │   ├── llm/                 # Gemini/Groq JSON adapter, fallbacks, player/number grounding
│   │   ├── modules/             # auth, matches, balls, predictions, chat, ai (routes/service/repo/schema)
│   │   ├── realtime/            # WebSocket hub, buffering connection, keyset batch replay
│   │   └── simulator/           # T20 cricket rules engine & idle-aware simulator loop
│   └── tests/                   # 101 Vitest unit & contract tests (18 files)
├── web/
│   ├── public/brand/            # Optimised WebP wordmark & icon assets
│   ├── src/
│   │   ├── app/                 # Next.js routes (/ match centre, /about static overview, icon.svg)
│   │   ├── components/          # Scoreboard, BallFeed, PredictPanel, ChatPanel, AskPanel, AuthModal, AboutView
│   │   └── lib/                 # API client, WS backoff/tab-idle controller, ballStore, chatStore, storage
│   └── tests/                   # 30 Vitest unit & component tests (5 files)
├── docs/modules/                # Per-module build specs (01-setup through 10-extras)
├── ARCHITECTURE.md              # Backend blueprint, schema, rules, 100k scaling analysis, trade-offs
├── WALKTHROUGH.md               # Concise revision guide for replay, AI safety, and scale bottlenecks
└── PROGRESS.md                  # Chronological engineering log & live verification checks
```

---

## API & WebSocket Reference

| Endpoint | Access | Request / Behavior | Response |
|---|---|---|---|
| `GET /api/live` | Public | Zero-DB probe; does not extend idle window | `200 {"status":"ok"}` |
| `GET /api/health` | Public | Runs `SELECT 1`; does not extend idle window | `200 {"status":"ok"}` or `503` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` (always assigns `fan`) | `201 { token, user }` |
| `POST /api/auth/login` | Public | `{ email, password }` | `200 { token, user }` |
| `GET /api/matches` | Public | Match list with innings, teams & live score | `200 { matches }` |
| `GET /api/matches/:id` | Public | Current score + active `openOver` | `200 { match }` |
| `GET /api/matches/:id/balls?since=` | Public | Retained `"type":"ball"` items with `seq > since` | `200 { balls }` |
| `POST /api/matches/:id/simulate` | Admin | Bowls one delivery immediately (empty body accepted) | `201 { ball }` |
| `POST /api/matches/:id/predictions` | Token | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`) | `201 { prediction }` / `409` |
| `GET /api/matches/:id/leaderboard` | Public | Top 50 rankings (no emails or password data) | `200 { entries: [{name, points}] }` |
| `POST /api/matches/:id/chat` | Token | `{ text }` (`5 / 10 s` limit, moderated) | `201 { message }` / `422` / `429` |
| `GET /api/matches/:id/chat` | Public | Latest 50 match chat messages | `200 { messages }` |
| `POST /api/matches/:id/ask` | Token | `{ question }` → intent SQL query + template | `200 { answer }` |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Streams `ball`, `commentary`, `chat`, `leaderboard` | Close codes `1008` / `1011` / `1013` |

---

## Quick Start (Fresh Clone)

### Prerequisites
- **Node.js 22+** (verified on Node v26.13.1) and npm
- **Docker** (Compose v2) for local PostgreSQL

### 1. Start Local Postgres
```bash
docker compose up -d --wait
```
*(Exposes Postgres on host port **`5433`** by default so it avoids conflicts with a host Postgres instance on `5432`.)*

### 2. Run API & Migrations (`api/`)
```bash
cp api/.env.example api/.env
cd api
npm ci
npm run migrate
npm run lint
npm test
npm run build
npm run dev
```

### 3. Run Web App (`web/`)
```bash
cp web/.env.example web/.env.local
cd web
npm ci
npm run lint
npm test
npm run build
npm run dev   # serves on http://localhost:3000
```

### 4. Run 50-Client Realtime Load Test
With `api/` running (`SIMULATOR_ENABLED=true`):
```bash
cd api
npm run loadtest -- http://localhost:3001 --duration 8
```
*(Local benchmark result from `PROGRESS.md`: `50/50` clients connected, `0` missing, `0` duplicate, `min=42 ms`, `p95=53 ms`, `max=53 ms`. The script defaults to `12 s`; pass `--duration` to shorten hosted test runs.)*

---

## Environment Variables

### Backend ([`api/.env.example`](api/.env.example))

| Variable | Required | Default / Example | Description |
|---|---|---|---|
| `PORT` | Yes | `3001` | HTTP & WebSocket server port |
| `DATABASE_URL` | Yes | `postgres://krikbuzz:krikbuzz@localhost:5433/krikbuzz` | PostgreSQL connection string |
| `WEB_ORIGIN` | Yes | `http://localhost:3000` | Allowed browser CORS origin |
| `JWT_SECRET` | Yes | `...` (min 16 chars) | Secret for signing/verifying HS256 JWTs |
| `ADMIN_EMAIL` | Yes | `admin@krikbuzz.local` | Idempotent startup admin email |
| `ADMIN_PASSWORD` | Yes | `...` (6 chars–72 UTF-8 bytes) | Startup admin password |
| `SIMULATOR_ENABLED` | No | `true` (`false` in Vitest) | Enables background `"demo"` simulator loop |
| `SIMULATOR_IDLE_MINUTES` | No | `10` (`0` = never pause) | Idle minutes before pausing `'demo'` simulator |
| `BALL_RETENTION` | No | `20000` (`0` = disabled) | Max retained `'demo'` balls (protects current innings) |
| `LLM_PROVIDER` | No | `gemini` | `'gemini'` or `'groq'` |
| `LLM_MODEL` | No | `gemini-3.5-flash-lite` | Override model ID (`openai/gpt-oss-20b` for Groq) |
| `LLM_API_KEY` | No | *(empty)* | Optional; empty runs deterministic local fallbacks |
| `LLM_RPM_LIMIT` | No | `10` (`0` = uncapped) | Total per-minute requests across all AI features |
| `LLM_DAILY_LIMIT` | No | `400` (`0` = uncapped) | Total UTC-daily requests across all AI features |
| `LLM_COMMENTARY_RPM_LIMIT` | No | `4` (`0` = templates only) | Commentary per-minute cap (reserves RPM for Chat/Ask) |
| `LLM_DAILY_COMMENTARY_LIMIT` | No | `350` (`0` = templates only) | Commentary UTC-daily cap (reserves quota for Chat/Ask) |

### Frontend ([`web/.env.example`](web/.env.example))

| Variable | Required | Default / Example | Description |
|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | Yes | `http://localhost:3001` | Base HTTP URL for REST API calls |
| `NEXT_PUBLIC_WS_URL` | Yes | `ws://localhost:3001/ws` | WebSocket URL for real-time match stream |

---

## Trade-offs & Assumptions

- **Single Node process:** Express, `ws`, `MatchQueue`, and rate limits share one process memory space; simple to operate for one instance, while multi-instance horizontal scaling requires Redis pub/sub, shared rate limiting, and isolating the simulator worker (`SIMULATOR_ENABLED=false` on replicas).
- **Stored ball snapshots & cricket notation:** Persisting cumulative innings totals and `non_striker` per ball adds minor row overhead for `O(1)` `?since=` consistency; commentary uses cricket `completedOvers.ball` notation (`0.5`, `0.6`) to match `score.overs` transitions (`1.0`).
- **Mid-over 10th wicket scoring:** Ends the innings immediately and scores predictions for that partial over on actual runs scored; future unbowled overs remain unscored (`points = NULL`).
- **Bounded retention & localStorage auth:** Pruning older completed innings trades infinite `?since=0` replay for predictable Neon free-tier storage; storing `{ token, user }` in `localStorage` keeps Bearer auth clean across origins while requiring strict plain-text rendering of user inputs.

---

## AI Usage Log

### Development Tooling
- **Google Antigravity (AI Engineering Assistant):** Used iteratively across module scaffolding, TypeScript refactoring, Vitest/Supertest unit & contract test authoring, UI responsiveness/accessibility iterations, and documentation updates constrained by [`AGENTS.md`](AGENTS.md) (`git log` retains full commit history).
- **Verification Discipline:** All behavior was validated directly after edits via ESLint, `tsc`, Vitest suites (`101` backend + `30` frontend tests), production builds, headless Chrome mobile/desktop checks, and incognito checks against live Vercel + Render deployments.

### Runtime AI Models & Controls (`api/`)
- **Providers:** Single adapter (`api/src/llm/adapter.ts`) supporting **Google Gemini** (`gemini-3.5-flash-lite`) or **Groq** (`openai/gpt-oss-20b`).
- **Endpoints & Workers Using LLMs:**
  1. **Chat Moderation (`POST /api/matches/:id/chat`):** Word list filters explicit abuse first; clean messages check JSON `{"allowed": boolean}` (`3 s` timeout) using strict data isolation (`{"message": ...}`), degrading to the word list if unreachable.
  2. **Async Batch Commentary (`ai.service.ts`):** Buffers up to `6` balls / `15 s` when `>= 1` WS client is connected; checks line length, single-line format, ball numbers, and bowler-to-batter names per `seq` before saving `commentary_source` (`'llm'` or `'template'`).
  3. **Ask the Match (`POST /api/matches/:id/ask`):** Maps questions into a Zod-strict intent (`askIntentSchema`); SQL fetches real stats and server templates write answers cleanly, with offline regex fallbacks blocking prompt injections.

---

*Demo project with a simulated match. Not affiliated with Cricbuzz or any cricket board.*
