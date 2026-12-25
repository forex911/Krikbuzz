# PROGRESS.md: Krikbuzz Live (Backend)

## Current Status
- **Active Module:** `06-chat` complete locally; awaiting Module 7 (`07-ai`) approval (`go`)
- **Scope:** Backend only (`api/`, `api/migrations/`, `docker-compose.yml`, `PROGRESS.md`). `web/` is untouched.

## Completed Modules
### Module 1: `01-setup`
- **What was built:**
  - Root repo tidy (`AGENTS.md`, `docs/`, `ARCHITECTURE.md` with Section 12), Git initialization, `.gitignore`, and `docker-compose.yml` (`postgres:16-alpine` on host port `5433`).
  - `api/` TypeScript (strict), ESLint, Vitest, zod env validation (`PORT`, `DATABASE_URL`, `WEB_ORIGIN`), `pg.Pool` health check, transactional SQL migration runner (`schema_migrations`), unified `{"error":{"code","message"}}` error/validation middleware, strict `WEB_ORIGIN` CORS, `GET /api/health`, and `/ws` test WebSocket.
- **Local verification:**
  - `docker --context default compose up -d --wait` (`krikbuzz-postgres` healthy on `localhost:5433`)
  - `npm run migrate`, `npm run lint`, `npm test` (`24 passed`), `npm run build`, live `/api/health` (`200`) & `/ws`.

### Module 2: `02-auth`
- **What was built:**
  - `api/migrations/001_create_users.sql` (`users` identity PK, `LOWER(email)` unique index, `role IN ('fan','admin')`).
  - `api/src/modules/auth/` (`auth.schema.ts`, `auth.repository.ts`, `auth.service.ts`, `auth.routes.ts`) for `POST /api/auth/signup` and `POST /api/auth/login`.
  - `api/src/http/middleware/auth.ts` (`createRequireAuth`) and `role.ts` (`requireRole`).
  - Env validation extended with `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`; server startup seeds admin idempotently from env.
- **Local verification:**
  - `npm run migrate` (`Applied 1 migration(s): 001_create_users.sql`)
  - `npm run lint`, `npm test` (`32 passed`), `npm run build`, live `/api/auth/signup` (`201`, client `role` ignored) and `/api/auth/login` (`200` fan/admin, `401` invalid).

### Module 3: `03-match-data`
- **What was built:**
  - `api/migrations/002_create_matches_and_balls.sql` (`matches`, `balls` with `non_striker`, `innings_runs`, `innings_wickets`, `innings_legal_balls`, wide/no-ball wicket checks, and idempotent `'demo'` match seed).
  - Updated `ARCHITECTURE.md` (§3 and §12) to document `non_striker` and running innings snapshot columns on `balls`.
  - `api/src/simulator/engine.ts` and `loop.ts`, `api/src/modules/balls/` (`ball.queue.ts`, `ball.serializer.ts`, `balls.schema.ts`, `balls.repository.ts`, `balls.service.ts`, `balls.routes.ts`), `api/src/modules/matches/`, and `SIMULATOR_ENABLED` env flag.
- **Local verification:**
  - `npm run migrate` (`Applied 1 migration(s): 002_create_matches_and_balls.sql`)
  - `npm run lint`, `npm test` (`45 passed`), `npm run build`, live `/api/matches`, `/api/matches/demo`, `/api/matches/demo/simulate`, `/api/matches/demo/balls?since=`.

### Module 4: `04-realtime`
- **What was built:**
  - `api/src/realtime/connection.ts`, `replay.ts`, `hub.ts` implementing `/ws?matchId=<id>&since=<seq>` (no Origin restriction, `1008` on invalid query/unknown match, `1011` on failed replay query, `1013` on slow live clients > 1 MB or replay buffer overflow > 500 items, 30 s ping/pong heartbeat, serialize-once room broadcast).
  - Updated `BallMessage` / `ARCHITECTURE.md` (§6 and §12) with `createdAt` and WebSocket close codes `1011`/`1013`; switched `ballsService.onBallCommitted` to invoke hooks synchronously inside the per-match queue; deduplicated buffered replay overlaps strictly on `type === 'ball'` by `seq` while preserving `commentary`, `chat`, and `leaderboard`.
  - Added `api/scripts/loadtest.ts` (`npm run loadtest -- <baseUrl>`).
- **Local verification:**
  - `npm run lint`, `npm test` (`54 passed`), `npm run build`, live 50-client loadtest (`50/50` connected, `0` missing, `0` duplicate, `min=42ms p95=53ms max=53ms`).

### Module 5: `05-predictions`
- **What was built:**
  - `api/migrations/003_create_predictions_and_over_results.sql` (`predictions` with `UNIQUE (user_id, match_id, innings, over_no)`, `over_results` with `PRIMARY KEY (match_id, innings, over_no)`).
  - Updated `ARCHITECTURE.md` (§4 and §8) so mid-over 10th-wicket innings ends also score that partial over on the runs made while unbowled overs remain unscored.
  - `api/src/modules/predictions/` (`predictions.schema.ts`, `predictions.repository.ts`, `predictions.service.ts`, `predictions.routes.ts`) for `POST /api/matches/:id/predictions` (locks `matches` row `FOR UPDATE`, accepts only the next unstarted over) and `GET /api/matches/:id/leaderboard` (public, returns only `{ name, points }`).
  - Integrated exact-once over scoring (`10` exact, `3` neighbouring, `0` opposite) into `balls.service.ts` inside the ball transaction (so scoring failures roll back the ball cleanly with no `seq` gap), and wired `createLeaderboardPublisher` in `server.ts` on an independent fire-and-forget queue after ball broadcast.
- **Local verification:**
  - `npm run migrate` (`Applied 1 migration(s): 003_create_predictions_and_over_results.sql`)
  - `npm run lint`, `npm test` (`62 passed`), `npm run build`, live `/api/matches/demo/predictions` (`201`, `409` duplicate/wrong over), `/api/matches/demo/leaderboard` (`200`).

### Module 6: `06-chat`
- **What was built:**
  - `api/migrations/004_create_chat_messages.sql` (`chat_messages` with `(match_id, id)` index).
  - `api/src/llm/` (`fallbacks.ts`, `providers.ts`, `adapter.ts`): single Gemini/Groq adapter with configurable `LLM_MODEL` (defaulting to `gemini-3.5-flash-lite` or `openai/gpt-oss-20b`), 3 s timeout, JSON-data-only user prompt, strict `{ allowed: boolean }` reply schema, and graceful fallback when `LLM_API_KEY` is missing or the LLM is down.
  - Whole-word moderation word list covering English, Hindi, and Tamil (romanised + native scripts) plus explicit threat phrases, while allowing cricket slang (`"he's killing it"`, `"what a killer yorker"`).
  - `api/src/http/middleware/rateLimit.ts` (in-memory sliding window: 5 requests / 10 s per user) and `api/src/modules/chat/` (`POST /api/matches/:id/chat`, `GET /api/matches/:id/chat`, and live WS `"type":"chat"` broadcast).
- **Local verification:**
  - `npm run migrate` (`Applied 1 migration(s): 004_create_chat_messages.sql`)
  - `npm run lint` (clean), `npm test` (`68 passed` across 14 test files; zero real LLM calls), `npm run build` (clean).
  - Live `node dist/server.js` (with fallback word-list moderation): `POST /api/matches/demo/chat` (`201` cricket slang, `422` blocked abuse, `429` 6th request in 10s), WS `"type":"chat"` delivered, `GET /api/matches/demo/chat` (`200`).

## Verify after deploy
- **Module 1 (`01-setup`):**
  - Confirm hosted API health URL (`GET https://<render-service>.onrender.com/api/health`) returns `200 {"status":"ok"}` against Neon Postgres.
- **Module 2 (`02-auth`):**
  - Confirm `POST https://<render-service>.onrender.com/api/auth/signup` creates a `fan` user and returns a valid token.
  - Confirm `POST https://<render-service>.onrender.com/api/auth/login` succeeds for both the new fan user and the seeded admin account from Render env.
- **Module 3 (`03-match-data`):**
  - Confirm `GET https://<render-service>.onrender.com/api/matches` returns `"demo"` advancing over time (`SIMULATOR_ENABLED=true`).
  - Confirm `GET /api/matches/demo/balls?since=0` returns serialized `"type":"ball"` events and `POST /api/matches/demo/simulate` allows admin (`201`) and rejects fan (`403`).
- **Module 4 (`04-realtime`):**
  - Run `npm run loadtest -- https://<render-service>.onrender.com` from `api/` and confirm 50 clients receive every ball within 1 s with `0` missing and `0` duplicate deliveries.
  - Verify live reconnect with `?since=<lastSeq>` produces no gap or duplicate.
- **Module 5 (`05-predictions`):**
  - Confirm `POST https://<render-service>.onrender.com/api/matches/demo/predictions` accepts only the current open over (`201`), rejects duplicates/late overs (`409`), and updates `GET /api/matches/demo/leaderboard` + WS `"type":"leaderboard"` once the over completes.
- **Module 6 (`06-chat`):**
  - **Verify with a real key:** once `LLM_API_KEY` is configured on Render (with `LLM_PROVIDER` and `LLM_MODEL`), verify `POST /api/matches/demo/chat` allows clean cricket chat (`201`), blocks subtle abuse flagged by the live LLM (`422`), enforces `429` after 5 requests in 10 s, and broadcasts `"type":"chat"` live.

## Decisions & Notes
- **Compose port `5433`:** Local Windows `postgresql-x64-18` occupies port `5432`, so `docker-compose.yml` defaults to `${POSTGRES_PORT:-5433}:5432` and `api/.env.example` uses `localhost:5433`.
- **Docker CLI context:** On this host, Docker Engine runs under `--context default` (`29.6.2`).
- **Module 2 password & JWT rules:** Password hashing uses `bcryptjs` (`BCRYPT_ROUNDS = 10`). Signup passwords (and `ADMIN_PASSWORD`) require minimum 6 characters and maximum 72 UTF-8 bytes (bcrypt's 72-byte limit). JWT uses `jsonwebtoken` pinned to `HS256` on both `sign` and `verify`.
- **Module 3 ball snapshots & serializer:** Each `balls` row persists `non_striker`, `innings_runs`, `innings_wickets`, and `innings_legal_balls` in the commit transaction, allowing exact `?since=` mid-innings scores and exact strike/bowler resume on restart.
- **Module 4 close codes & replay buffer:** Invalid WS query/unknown match closes with `1008`; failed replay DB query closes that socket with `1011`; slow live clients (`> 1 MB` `bufferedAmount`) or replay buffer overflow (`> 500` queued items) close with `1013`.
- **Module 5 predictions & scoring:** Only the next unstarted over accepts predictions (`FOR UPDATE` match lock prevents late inserts racing the first delivery). Over scoring (`10` exact, `3` neighbouring, `0` opposite) runs inside the ball commit transaction both when an over completes (6 legal balls) and when an innings ends mid-over (10th wicket); unbowled overs remain unscored. Leaderboard entries expose only `{ name, points }` and broadcast asynchronously on a separate queue after ball broadcast.
- **Module 6 LLM & moderation:** Built with offline fallbacks (`LLM_API_KEY` empty by default, `vitest.config.ts` pins `LLM_API_KEY=""`, zero real LLM calls in tests). `LLM_MODEL` defaults to `gemini-3.5-flash-lite` (Gemini) or `openai/gpt-oss-20b` (Groq, updated per Groq deprecations docs). Verify with a real key once `LLM_API_KEY` is available.
- **Test data safety:** Contract tests use unique UUID-based emails/matches and clean up only rows they insert; existing dev data is untouched.
