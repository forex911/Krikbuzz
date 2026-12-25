# PROGRESS.md: Krikbuzz Live (Backend)

## Current Status
- **Active Module:** `01-setup` complete locally; awaiting Module 2 (`02-auth`) approval (`go`)
- **Scope:** Backend only (`api/`, `api/migrations/`, `docker-compose.yml`, `PROGRESS.md`). `web/` is untouched.

## Completed Modules
### Module 1: `01-setup`
- **What was built:**
  - Root repo tidy (`AGENTS.md`, `docs/`, `ARCHITECTURE.md` with Section 12), Git initialization, `.gitignore`, and `docker-compose.yml` (`postgres:16-alpine` on host port `5433`).
  - `api/` TypeScript (strict), ESLint, Vitest, zod env validation (`PORT`, `DATABASE_URL`, `WEB_ORIGIN`), `pg.Pool` health check, transactional SQL migration runner (`schema_migrations`), unified `{"error":{"code","message"}}` error/validation middleware, strict `WEB_ORIGIN` CORS, `GET /api/health`, and `/ws` test WebSocket.
- **Local verification:**
  - `docker --context default compose up -d --wait` (`krikbuzz-postgres` healthy on `localhost:5433`)
  - `npm run migrate` (`Migrations up to date.`)
  - `npm run lint` (clean)
  - `npm test` (`24 passed` across 4 test files)
  - `npm run build` (clean)
  - Live `node dist/server.js`: `GET http://localhost:3001/api/health -> 200 {"status":"ok"}`, `GET http://localhost:3001/api/nonexistent -> 404 {"error":{"code":"NOT_FOUND","message":"Route not found"}}`, `WS ws://localhost:3001/ws -> {"type":"connected"}`.

## Verify after deploy
- **Module 1 (`01-setup`):**
  - Confirm hosted API health URL (`GET https://<render-service>.onrender.com/api/health`) returns `200 {"status":"ok"}` against Neon Postgres.
  - Confirm live WebSocket (`wss://<render-service>.onrender.com/ws`) connects and receives `{"type":"connected"}`.

## Decisions & Notes
- **Compose port `5433`:** Local Windows `postgresql-x64-18` occupies port `5432`, so `docker-compose.yml` defaults to `${POSTGRES_PORT:-5433}:5432` and `api/.env.example` uses `localhost:5433`.
- **Docker CLI context:** On this host, Docker Engine runs under `--context default` (`29.6.2`).
- **Module 1 `/ws` scope:** Accepts connections without `?match=` validation until Module 4 creates the `matches` table and realtime hub.
- **Password hashing choice (for Module 2+):** Approved `bcryptjs` to avoid native build issues on Node v26/Windows.
