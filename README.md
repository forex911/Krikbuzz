# Krikbuzz Live

Mobile-first real-time cricket match centre: Next.js + Tailwind web client (`web/`) paired with a Node.js, TypeScript, Express, `ws` WebSocket, and Postgres backend (`api/`) with ball simulator, over predictions, fan chat moderation, and grounded AI commentary/Q&A.

---

## Architecture

```text
                       REST (JWT + Zod + Sliding Window)
                     +------------------------------------+
                     v                                    |
  [ Simulator 2.5s ] +-> [ MatchQueue + PG Tx (FOR UPDATE) ] -> [ Postgres ]
  [ POST /simulate ]        |                                    ^
                            | after commit                       | keyset replay (200/batch)
                            +---> [ Realtime Hub (/ws) ] --------+
                            |         |        ^
                            |         |        | async (non-blocking)
                            |         +-> [ Leaderboard Publisher ]
                            +---> [ 6-Ball / 15s Commentary Batcher ] -> Gemini / Groq (or Template)
```

- **One source of truth:** `matches`, `balls` (with `non_striker` and running innings snapshots), `predictions`, `over_results`, `chat_messages`, and `users` live in Postgres (`api/migrations/001`–`006`).
- **Serial ball pipeline:** Both the 2.5 s `"demo"` simulator and `POST /api/matches/:id/simulate` serialize per match through `MatchQueue` and lock the `matches` row `FOR UPDATE`, ensuring gap-free `seq` ordering and exact-once over scoring (`10` / `3` / `0` points) in the same transaction.

---

## Quick Start (Fresh Clone)

### Prerequisites
- Node.js 22+ (tested on Node v26.13.1) and npm
- Docker (with Compose v2) for local Postgres

### 1. Start Local Postgres
```bash
docker compose up -d --wait
```
*(Note: `docker-compose.yml` exposes Postgres on host port **`5433`** by default so it does not collide with an existing local Postgres on `5432`.)*

### 2. Configure Environment
```bash
cp api/.env.example api/.env
```
Review `api/.env` and replace placeholder credentials for production use. Defaults in `api/.env.example` work immediately with Docker Compose Postgres and offline AI fallbacks (`LLM_API_KEY` empty).

| Variable | Required | Notes |
|---|---|---|
| `PORT` | Yes | HTTP & WS port (default `3001`) |
| `DATABASE_URL` | Yes | Postgres URL (`postgres://krikbuzz:krikbuzz@localhost:5433/krikbuzz`) |
| `WEB_ORIGIN` | Yes | Allowed CORS origin (`http://localhost:3000`) |
| `JWT_SECRET` | Yes | HS256 signing secret (min 16 chars) |
| `ADMIN_EMAIL` | Yes | Seeded admin email (normalized lowercase) |
| `ADMIN_PASSWORD` | Yes | Seeded admin password (6 chars to 72 UTF-8 bytes) |
| `SIMULATOR_ENABLED` | No | `'true'` (default) or `'false'` (`vitest.config.ts` sets `'false'`) |
| `SIMULATOR_IDLE_MINUTES` | No | Idle minutes before pausing `'demo'` simulator (`10` default; `0` = never pause) |
| `BALL_RETENTION` | No | Latest `'demo'` balls retained (`20000` default; `0` = disabled); never prunes current innings |
| `LLM_PROVIDER` | No | `'gemini'` (default) or `'groq'` |
| `LLM_MODEL` | No | Defaults to `gemini-3.5-flash-lite` (Gemini) or `openai/gpt-oss-20b` (Groq) |
| `LLM_API_KEY` | No | Optional; empty runs deterministic word-list, template, and `/ask` fallbacks |
| `LLM_RPM_LIMIT` | No | Total per-minute LLM call limit across all features (`10` default; `0` = uncapped) |
| `LLM_DAILY_LIMIT` | No | Total UTC-daily LLM call limit (`400` default; `0` = uncapped) |
| `LLM_COMMENTARY_RPM_LIMIT` | No | Per-minute commentary cap (`4` default; `0` = templates only) |
| `LLM_DAILY_COMMENTARY_LIMIT` | No | Max UTC-daily LLM commentary calls (`350` default; reserves quota for Moderation & Ask) |

### 3. Install, Migrate, Test, Build, Run
```bash
cd api
npm ci
npm run migrate
npm run lint
npm test
npm run build
npm run dev
```

### 4. Configure and Run the Web App (`web/`)
```bash
cp web/.env.example web/.env.local
```

| Variable | Required | Default / Example | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | Yes | `http://localhost:3001` | Base HTTP URL for the API server |
| `NEXT_PUBLIC_WS_URL` | Yes | `ws://localhost:3001/ws` | WebSocket hub endpoint for live deliveries |

```bash
cd web
npm ci
npm run lint
npm test
npm run build
npm run dev   # or npm run start (port 3000)
```

### 5. Load Test (50 Concurrent WebSocket Clients)
With the server running (`SIMULATOR_ENABLED=true`):
```bash
cd api
npm run loadtest -- http://localhost:3001 --duration 8
```
*(The script defaults to `12` seconds / `50` clients; pass a shorter `--duration` when testing against free-tier hosted instances to save outbound bandwidth.)*

---

## Live Deployment & Verification Status

- **Live Web App (Vercel):** https://krikbuzz-nine-ashy.vercel.app/ ([`/about`](https://krikbuzz-nine-ashy.vercel.app/about))
- **Live API & WebSocket (Render + Neon Postgres):** `https://krikbuzz-7yes.onrender.com` (`/api/health`, `/api/live`, `/ws`)
- **Verification status (honest snapshot):**
  1. **Live deployment & incognito verified:** Verified `https://krikbuzz-nine-ashy.vercel.app/` and `/about` in headless Chrome (`--incognito`), confirming `Live` status, continuous WebSocket ball frames (`seq 887..894`), `0` API failures, `0` console errors, and `0 px` horizontal overflow at `390 px`. Also verified Render `GET /api/health`, `GET /api/live`, `GET /api/matches/demo`, and `demo.fan@krikbuzz.app` login (`200`).
  2. **Live Groq API verified:** Real Groq (`openai/gpt-oss-20b`) batch commentary, moderation, and `/ask` were verified locally against live Postgres and WS (`4` API batch calls during a 1-minute window producing `llm` lines without hitting `429`; note Groq free tier imposes tight `10 RPM` / `100 RPD` caps per model).
  3. **Gemini key verification optional:** Default Gemini (`gemini-3.5-flash-lite`, checked on `ai.google.dev/gemini-api/docs/models`) has been tested via mocks; live Gemini API verification with a real key remains pending if Gemini is chosen over Groq.

---

## Test Logins & Accounts

- **Live demo fan login (safe non-admin account, verified on the live API):**
  - Email: `demo.fan@krikbuzz.app`
  - Password: `DemoFan2026!`
  - Role: `fan` (works directly on `https://krikbuzz-nine-ashy.vercel.app/` via `Sign in` or `POST /api/auth/login`)
- **Sign up your own fan account:** Use **Sign in → Create account** in the UI or `POST /api/auth/signup` (`{ email, password, name }`). Any `role` field sent by the client is ignored; the server always assigns `role: "fan"`. Passwords use `bcryptjs` (`6` chars min, `72` UTF-8 bytes max) and tokens use `HS256` JWTs.
- **Admin account:** Seeded idempotently at server startup from private `ADMIN_EMAIL` and `ADMIN_PASSWORD` env vars (`POST /api/matches/:id/simulate` is admin-only). Never commit real admin credentials to source control.

---

## Feature Status

| Area | Feature | Status | Notes |
|---|---|---|---|
| **M1** | Auth & server-enforced roles (`fan`, `admin`) | Complete | `bcryptjs` + `HS256` JWT |
| **M2** | Live scoreboard & ball-by-ball feed | Complete | Continuous `2.5 s` `"demo"` simulator, cricket overs, snapshots |
| **M3** | Realtime `/ws` fan-out & `?since=` replay | Complete | Buffering-before-replay, `200`-row batches, client 60-ball jump cap |
| **M4** | Over predictions & live leaderboard | Complete | `0-5`, `6-10`, `11+`, `FOR UPDATE` locks, `10` / `3` / `0` scoring |
| **M5** | Moderated fan chat | Complete | `5 / 10 s` per-user rate limit, English/Hindi/Tamil word list + LLM |
| **M6** | Grounded AI commentary & "Ask the match" | Complete | `6`-ball / `15 s` batches, player/number grounding, SQL-backed `/ask` |
| **M7** | Mobile-first UI, states, accessibility & `/about` | Complete | Bright sports UI, `320 px`+, keyboard/focus trap, static `/about` |
| **Ops** | Free-tier hardening (Render, Neon, Vercel, AI quotas) | Complete | Idle pause, `/api/live`, `BALL_RETENTION`, 2-min hidden-tab WS close |
| **G1–G2 / Bonus** | Redis pub/sub scaling, AI innings summary, push notifications, offline PWA, voice Ask | Not implemented | Out of current single-instance scope (see scaling design in `ARCHITECTURE.md` & `WALKTHROUGH.md`) |

---

## API Overview

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /api/live` | Public | DB-free `200 {"status":"ok"}` for Render health checks and keep-warm pingers (never wakes DB or simulator) |
| `GET /api/health` | Public | `200 {"status":"ok"}` or `503` if Postgres is down (does not extend simulator idle window) |
| `POST /api/auth/signup` | Public | Returns `{ token, user }` (`role: "fan"`) |
| `POST /api/auth/login` | Public | Returns `{ token, user }` (`401` on bad credentials) |
| `GET /api/matches` | Public | Match list with current innings & score |
| `GET /api/matches/:id` | Public | Match scorecard + current `openOver` |
| `GET /api/matches/:id/balls?since=` | Public | Serialized `"type":"ball"` records (`seq > since`) from retained balls (`commentary` included) |
| `POST /api/matches/:id/simulate` | Admin | Bowls one delivery immediately (empty body; unknown fields ignored) |
| `POST /api/matches/:id/predictions` | Token | Locks `matches` row `FOR UPDATE`; accepts only the next unstarted over |
| `GET /api/matches/:id/leaderboard` | Public | `{ entries: [{ name, points }] }` (no email or password fields) |
| `POST /api/matches/:id/chat` | Token | `5 / 10s` sliding-window rate limit (`429`), word-list + LLM moderation (`422`) |
| `GET /api/matches/:id/chat` | Public | Recent 50 messages (`{ id, name, text, createdAt }`) |
| `POST /api/matches/:id/ask` | Token | Fixed zod intent classifier + parameterised SQL + template answers |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls in 200-row batches then streams live (`1008`/`1011`/`1013`) |

---

## Free-Tier Deployment Limits & Trade-offs

Configured defaults keep Krikbuzz Live within **Render** (`750` instance hrs, `5 GB` bandwidth, `15 min` sleep), **Neon Postgres** (`100` CU-hrs, `5 min` auto-suspend, `1 GB` storage, `5 GB` egress), **Vercel** (`100 GB` transfer, direct browser-to-Render WS/REST), and **Gemini / Groq** free tiers:

- **Idle pause (`SIMULATOR_IDLE_MINUTES=10`):** The `'demo'` simulator runs for one idle window at boot and thereafter bowls only while a WebSocket client is connected or an `/api/matches` request arrived within `SIMULATOR_IDLE_MINUTES`. While paused, all repeating simulator and empty-room WebSocket heartbeat timers stop, and idle Postgres pool connections close after `10 s` (`min: 0`), letting Neon auto-suspend after `5 min` instead of burning `100 CU-hours`.
- **Zero-DB liveness (`GET /api/live`):** Point Render's Health Check Path (and any keep-warm pinger) to `/api/live` so liveness checks return `200 {"status":"ok"}` without touching Postgres or resetting idle timers. Wait times on cold resume depend on Neon's wake latency (~`0.5–2 s` typically; `connectionTimeoutMillis: 10s`); `notifyActivity()` wakes the simulator in parallel at request/WS start (`31 ms` local resume latency measured).
- **Retained history & pruning (`BALL_RETENTION=20000`):** Completed earlier innings older than the latest `BALL_RETENTION` deliveries are pruned asynchronously in `500`-row batches outside the ball commit transaction (and pruning failures log without slowing bowling). Current innings balls, `matches.last_seq`, `predictions`, `over_results`, and leaderboard points are never deleted or reset. **`GET /api/matches/:id/balls?since=` and `/ws` replay return only retained balls** after `since`.
- **Web client bandwidth & tab idle (`web/`):** Browser sessions start with `since = max(0, lastSeq - 60)`, close the WebSocket if a tab stays hidden for `2 minutes`, and on return (or after a long absence jump `> 60` balls) refetch match/chat/leaderboard and resume from `max(highestSeq, max(0, lastSeq - 60))` instead of replaying thousands of missed balls.
- **AI per-minute & daily quota reserve:** `LLM_RPM_LIMIT`, `LLM_DAILY_LIMIT`, `LLM_COMMENTARY_RPM_LIMIT`, and `LLM_DAILY_COMMENTARY_LIMIT` track all calls across features and automatically stop LLM commentary (switching to grounded templates) whenever commentary limits or the reserved headroom for Moderation & Ask is reached. Set `LLM_DAILY_LIMIT=100` / `LLM_DAILY_COMMENTARY_LIMIT=60` when running on tighter quotas such as Groq free tier (`openai/gpt-oss-20b`).

---

## Trade-offs & Assumptions

- **Single Node process:** Express, `ws`, and the simulator share one process and in-memory `MatchQueue` / `createUserRateLimiter`. Simple to run and debug for one instance; horizontal scaling requires Redis pub/sub, shared rate limits, and isolating the simulator (`SIMULATOR_ENABLED=false` on web replicas).
- **Stored ball snapshots:** Storing `non_striker`, `innings_runs`, `innings_wickets`, and `innings_legal_balls` per ball row trades a few bytes per row for O(1) `?since=` replay accuracy and clean simulator resume after restarts.
- **Cricket notation:** Commentary uses `(completedOvers).(ball)` (e.g. `0.5` for the 5th ball of over 1, `0.6` for the 6th ball before `score.overs` flips to `1.0`).
- **Mid-over innings end:** A 10th wicket mid-over scores that partial over on the runs made in it (`applied.overEnded || applied.inningsEnded`); unbowled future overs stay unscored (`points = NULL`).
- **AI commentary batching & rate-limit budget:**
  - `ai.service.ts` buffers deliveries into batches of up to **`6` balls or `15 s`** (`1` LLM call returning one line per `seq`), runs `isCommentaryGrounded` per line, falls back individually to templates for invalid lines, and stores `commentary_source` (`'llm' | 'template'`, migration `005`) in Postgres.
  - LLM commentary only triggers while **at least one WebSocket client is connected** (`hub.getClientCount(matchId) > 0`); otherwise `'template'` commentary is written immediately.
  - `LLM_DAILY_COMMENTARY_LIMIT` (default `350`/UTC day) caps daily commentary LLM requests so Moderation (`POST /chat`) and `POST /ask` retain quota.
  - On HTTP `429`, commentary respects `Retry-After` with at least a **`60 s` cooldown** without retrying failed batches in a loop, and never delays live `"type":"ball"` delivery.
  - Default provider is `gemini` (`gemini-3.5-flash-lite`, verified against Google Gemini API docs).
- **Web auth session (`localStorage`):** `web/` persists `{ token, user }` in `localStorage` across reloads so Bearer auth stays untouched on `api/`. Any XSS vulnerability in `web/` could read `localStorage`, so all fan names and chat text are rendered strictly as plain text.

---

## AI Usage Log

### Development Tooling
- **Google Antigravity (AI Engineering Assistant):** Used iteratively across module scaffolding, TypeScript refactoring, Vitest/Supertest contract & unit test generation, UI layout/accessibility refinement, and documentation synchronization under [AGENTS.md](AGENTS.md) constraints (`git log` preserves every milestone commit).
- **Human & Automated Verification:** Every API endpoint, WebSocket replay/broadcast invariant, grounding rule, idle-pause behavior, UI responsiveness check (`320 px`–`1280 px`), and live deployment check (`https://krikbuzz-nine-ashy.vercel.app/`, `https://krikbuzz-7yes.onrender.com`) was verified directly via ESLint, TypeScript (`tsc`), Vitest suites (`101` backend + `30` web tests), production builds, and headless Chromium runs.

### Runtime AI Models & Guardrails (`api/`)
- **Providers & Models:** Single adapter in `api/src/llm/adapter.ts` supporting **Gemini** (`gemini-3.5-flash-lite`) or **Groq** (`openai/gpt-oss-20b`), configurable via `LLM_PROVIDER` and `LLM_MODEL`.
- **Where AI is used at runtime:**
  1. **Chat moderation (`POST /api/matches/:id/chat`):** Whole-word multilingual abuse list runs first; if clean and a key is present, untrusted fan text is sent inside JSON (`{"message": ...}`) for a strict `{"allowed": boolean}` reply (`3 s` timeout). Falls back safely to the word list on errors.
  2. **Async batch commentary (`ai.service.ts`):** Batches up to `6` balls / `15 s` into 1 JSON request only when `>= 1` WebSocket client is connected; validates each line (`<= 160` chars, single line, `completedOvers.ball` cricket notation, exact bowler/batter order, zero ungrounded numbers) before persisting `commentary_source` (`'llm'` vs `'template'`).
  3. **Grounded Q&A (`POST /api/matches/:id/ask`):** Classifies fan questions into a Zod-validated intent union (`score`, `run_rate`, `top_scorer`, `top_wicket_taker`, `batter_runs`, `over_runs`, `last_wicket`, `unsupported`); all statistics come from parameterised Postgres queries formatted by server templates, with regex fallback classification when no key is active.
- **Quota & Cost Controls:** Enforces `LLM_RPM_LIMIT`, `LLM_DAILY_LIMIT`, `LLM_COMMENTARY_RPM_LIMIT`, and `LLM_DAILY_COMMENTARY_LIMIT`, plus `>= 60 s` cooldown on HTTP `429`, prioritizing Moderation & Ask over commentary.
