# AGENTS.md: Krikbuzz Live

## 1. Project
A mobile-first, real-time cricket match centre with AI-assisted commentary, Q&A and moderation.

## 2. Goals (in priority order)
1. Correct: scores, overs and statistics are right to the ball.
2. Real time: every ball reaches every connected fan within 1 second, with no gaps after a reconnect.
3. Secure: auth and roles are enforced on the server.
4. Grounded AI: no invented numbers, and the live feed never waits for the LLM.
5. Explainable: simple code that I can defend in a walkthrough.

## 3. Tech stack
| Layer | Choice |
|---|---|
| Web | Next.js, TypeScript, Tailwind |
| API | Node, Express, ws, TypeScript, zod |
| Database | Postgres with SQL migrations |
| AI | Gemini or Groq behind one adapter |
| Tests | Vitest |
| Hosting | Long-running API process (Render, Railway or Fly) |

Ask before adding a dependency or changing the stack.

## 4. Structure
    web/            Next.js app
    api/            REST, WebSocket hub, simulator
    api/migrations/ database migrations
    docs/modules/   one spec per module
    PROGRESS.md     status and decisions

## 5. Commands
Module 1 creates these in both web/ and api/. Keep them working.
    npm run dev | build | test | lint

## 6. Code conventions
- TypeScript strict mode. No `any` without a comment saying why.
- Keep routes thin; put business logic in services and SQL in repositories.
- Validate every input with zod. Use parameterised SQL only.
- One error shape: {"error": {"code", "message"}}.
- Small focused files, clear names, comments only for the reason behind code.

## 7. Workflow
1. Read this file, ARCHITECTURE.md, PROGRESS.md and only the module spec I name.
2. Post a short plan and wait for "go".
3. Build that module only, with tests.
4. Run lint, tests and build. Show the real output.
5. Commit (feat:, fix:, test:, docs:) and update PROGRESS.md.
6. Explain how it works in 5 lines and wait for "next".

## 8. Definition of done
The module's "Done when" passes, lint, tests and build are clean, and earlier modules still work.

## 9. Boundaries
- Never change an API path or shape given in a module spec.
- Never commit secrets; keep .env.example current.
- Never delete or weaken a test to make it pass.
- Never claim something works without running it.
- If the spec is unclear, say so and record the assumption in PROGRESS.md.
