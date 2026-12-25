# PROGRESS.md: Krikbuzz Live (Backend)

## Current Status
- **Active Module:** `02-auth` complete locally; awaiting Module 3 (`03-match-data`) approval (`go`)
- **Scope:** Backend only (`api/`, `api/migrations/`, `docker-compose.yml`, `PROGRESS.md`). `web/` is untouched.

## Completed Modules
### Module 1: `01-setup`
- **What was built:**
  - Root repo tidy (`AGENTS.md`, `docs/`, `ARCHITECTURE.md` with Section 12), Git initialization, `.gitignore`, and `docker-compose.yml` (`postgres:16-alpine` on host port `5433`).
  - `api/` TypeScript (strict), ESLint, Vitest, zod env validation (`PORT`, `DATABASE_URL`, `WEB_ORIGIN`), `pg.Pool` health check, transactional SQL migration runner (`schema_migrations`), unified `{"error":{"code","message"}}` error/validation middleware, strict `WEB_ORIGIN` CORS, `GET /api/health`, and `/ws` test WebSocket.
- **Local verification:**
  - `docker --context default compose up -d --wait` (`krikbuzz-postgres` healthy on `localhost:5433`)
  - `npm run migrate`, `npm run lint`, `npm test` (`24 passed`), `npm run build`, live `/api/health` (`200`) & `/ws` (`{"type":"connected"}`).

### Module 2: `02-auth`
- **What was built:**
  - `api/migrations/001_create_users.sql` (`users` identity PK, `LOWER(email)` unique index, `role IN ('fan','admin')`).
  - `api/src/modules/auth/` (`auth.schema.ts`, `auth.repository.ts`, `auth.service.ts`, `auth.routes.ts`) for `POST /api/auth/signup` and `POST /api/auth/login`.
  - `api/src/http/middleware/auth.ts` (`createRequireAuth`) and `role.ts` (`requireRole`).
  - Env validation extended with `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`; server startup seeds admin idempotently from env.
- **Local verification:**
  - `npm run migrate` (`Applied 1 migration(s): 001_create_users.sql`)
  - `npm run lint` (clean), `npm test` (`32 passed` across 6 test files), `npm run build` (clean).
  - Live `node dist/server.js`: `POST /api/auth/signup` (`201`, client `role:"admin"` ignored -> `"fan"`), `POST /api/auth/login` (fan `200`, seeded admin `200`, bad password `401`).

## Verify after deploy
- **Module 1 (`01-setup`):**
  - Confirm hosted API health URL (`GET https://<render-service>.onrender.com/api/health`) returns `200 {"status":"ok"}` against Neon Postgres.
  - Confirm live WebSocket (`wss://<render-service>.onrender.com/ws`) connects and receives `{"type":"connected"}`.
- **Module 2 (`02-auth`):**
  - Confirm `POST https://<render-service>.onrender.com/api/auth/signup` creates a `fan` user and returns a valid token.
  - Confirm `POST https://<render-service>.onrender.com/api/auth/login` succeeds for both the new fan user and the seeded admin account from Render env.

## Decisions & Notes
- **Compose port `5433`:** Local Windows `postgresql-x64-18` occupies port `5432`, so `docker-compose.yml` defaults to `${POSTGRES_PORT:-5433}:5432` and `api/.env.example` uses `localhost:5433`.
- **Docker CLI context:** On this host, Docker Engine runs under `--context default` (`29.6.2`).
- **Module 1 `/ws` scope:** Accepts connections without `?match=` validation until Module 4 creates the `matches` table and realtime hub.
- **Module 2 password & JWT rules:** Password hashing uses `bcryptjs` (`BCRYPT_ROUNDS = 10`). Signup passwords (and `ADMIN_PASSWORD`) require minimum 6 characters and maximum 72 UTF-8 bytes (bcrypt's 72-byte limit). JWT uses `jsonwebtoken` pinned to `HS256` on both `sign` and `verify`.
- **Test data safety:** Contract tests use unique UUID-based emails and clean up only rows they insert; existing dev data is untouched.
