# Module 1: backend setup and deploy
## Build
api/ with TypeScript, lint, Vitest, env validation, Postgres pool, SQL migration runner, error middleware, .env.example, .gitignore, Docker Compose for local Postgres, and a test WebSocket at /ws. Deploy the API with a hosted Postgres.
## Contract
GET /api/health -> 200 {"status":"ok"} (public); 503 with the standard error shape if the database is down.
## Env
Require only what this module uses (PORT, DATABASE_URL, WEB_ORIGIN). Later modules add their own.
## Done when
Tests pass, the live health URL answers and a live WebSocket connects.
