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

- **One source of truth:** `matches`, `balls` (with `non_striker` and running innings snapshots), `predictions`, `over_results`, `chat_messages`, and `users` live in Postgres (`api/migrations/001`–`004`).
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
| `LLM_PROVIDER` | No | `'gemini'` (default) or `'groq'` |
| `LLM_MODEL` | No | Defaults to `gemini-3.5-flash-lite` (Gemini) or `openai/gpt-oss-20b` (Groq) |
| `LLM_API_KEY` | No | Optional; empty runs deterministic word-list, template, and `/ask` fallbacks |
| `LLM_DAILY_COMMENTARY_LIMIT` | No | Max UTC-daily LLM commentary calls (default `350`); reserves quota for Moderation & Ask |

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
npm run loadtest -- http://localhost:3001 --duration 10
```

---

## Live Deployment & Verification Status

- **Live link:** *Pending deployment (Render Web Service + Neon Postgres).*
- **Verification status (honest snapshot):**
  1. **Live Groq API verified:** Real Groq (`openai/gpt-oss-20b`) batch commentary, moderation, and `/ask` were verified locally against live Postgres and WS (`4` API batch calls during a 1-minute window producing `llm` lines without hitting `429`; note Groq free tier imposes tight `10 RPM` / `100 RPD` caps per model).
  2. **Gemini key & live cloud deployment pending:** Default Gemini (`gemini-3.5-flash-lite`, checked on `ai.google.dev/gemini-api/docs/models`) has been tested via mocks; verifying live Gemini API calls with a real key and deploying to Render + Neon / Vercel remain pending.

---

## Test Accounts

- **Admin account:** Seeded idempotently on server startup from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `api/.env`. Never hardcode production passwords in source control.
- **Fan accounts:** Created via `POST /api/auth/signup` (`{ email, password, name }`). Any `role` field sent by the client is ignored; the server always assigns `role: "fan"`. Passwords use `bcryptjs` (6 chars min, 72 UTF-8 bytes max) and tokens use `HS256` JWTs.

---

## API Overview

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /api/health` | Public | `200 {"status":"ok"}` or `503` if Postgres is down |
| `POST /api/auth/signup` | Public | Returns `{ token, user }` (`role: "fan"`) |
| `POST /api/auth/login` | Public | Returns `{ token, user }` (`401` on bad credentials) |
| `GET /api/matches` | Public | Match list with current innings & score |
| `GET /api/matches/:id` | Public | Match scorecard + current `openOver` |
| `GET /api/matches/:id/balls?since=` | Public | Serialized `"type":"ball"` records (`seq > since`, includes stored `commentary`) |
| `POST /api/matches/:id/simulate` | Admin | Bowls one delivery immediately (empty body; unknown fields ignored) |
| `POST /api/matches/:id/predictions` | Token | Locks `matches` row `FOR UPDATE`; accepts only the next unstarted over |
| `GET /api/matches/:id/leaderboard` | Public | `{ entries: [{ name, points }] }` (no email or password fields) |
| `POST /api/matches/:id/chat` | Token | `5 / 10s` sliding-window rate limit (`429`), word-list + LLM moderation (`422`) |
| `GET /api/matches/:id/chat` | Public | Recent 50 messages (`{ id, name, text, createdAt }`) |
| `POST /api/matches/:id/ask` | Token | Fixed zod intent classifier + parameterised SQL + template answers |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls in 200-row batches then streams live (`1008`/`1011`/`1013`) |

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
