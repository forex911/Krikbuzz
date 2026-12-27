# PROGRESS.md: Krikbuzz Live (Backend)

## Current Status
- **Active Module:** Free-tier limits hardening (`Render`, `Neon`, `Vercel`, `Gemini/Groq`) complete on branch `ui-bright`; live deploy verification pending
- **Scope:** Full-stack (`api/` untouched across `ui-bright`, `web/` redesigned visually only). `design-taste-frontend` (`taste-skill`) installed in `.agents/skills/taste-skill` (untracked).

## Completed Modules
### Module 1: `01-setup`
- **What was built:**
  - Root repo tidy (`AGENTS.md`, `docs/`, `ARCHITECTURE.md` with Section 12), Git initialization, `.gitignore`, and `docker-compose.yml` (`postgres:16-alpine` on host port `5433`).
  - `api/` TypeScript (strict), ESLint, Vitest, zod env validation (`PORT`, `DATABASE_URL`, `WEB_ORIGIN`), `pg.Pool` health check, transactional SQL migration runner (`schema_migrations`), unified `{"error":{"code","message"}}` error/validation middleware, strict `WEB_ORIGIN` CORS, `GET /api/health`, and `/ws`.
- **Local verification:**
  - `docker --context default compose up -d --wait`, `npm run migrate`, `npm run lint`, `npm test` (`24 passed`), `npm run build`, live `/api/health` (`200`) & `/ws`.

### Module 2: `02-auth`
- **What was built:**
  - `api/migrations/001_create_users.sql`, `api/src/modules/auth/` (`POST /api/auth/signup`, `POST /api/auth/login`), `createRequireAuth`, `requireRole`, `JWT_SECRET`/`ADMIN_EMAIL`/`ADMIN_PASSWORD` env validation, idempotent startup admin seed.
- **Local verification:**
  - `npm run migrate`, `npm run lint`, `npm test` (`32 passed`), `npm run build`, live `/api/auth/signup` (`201`, client `role` ignored) and `/api/auth/login` (`200` fan/admin, `401` invalid).

### Module 3: `03-match-data`
- **What was built:**
  - `api/migrations/002_create_matches_and_balls.sql` (`matches`, `balls` with `non_striker` and running innings snapshots, wide/no-ball wicket checks, `'demo'` seed), `api/src/simulator/engine.ts` & `loop.ts`, `api/src/modules/balls/`, `api/src/modules/matches/`, `SIMULATOR_ENABLED` env flag.
- **Local verification:**
  - `npm run migrate`, `npm run lint`, `npm test` (`45 passed`), `npm run build`, live `/api/matches`, `/api/matches/demo`, `/api/matches/demo/simulate`, `/api/matches/demo/balls?since=`.

### Module 4: `04-realtime`
- **What was built:**
  - `api/src/realtime/connection.ts`, `replay.ts`, `hub.ts` (`/ws?matchId=<id>&since=<seq>`, `1008`/`1011`/`1013` close codes, 200-row keyset replay, ball-only `seq` dedup, 1 MB live cap, 500-item replay cap, 30 s heartbeat, serialize-once broadcast), synchronous `onBallCommitted` hook, `api/scripts/loadtest.ts`.
- **Local verification:**
  - `npm run lint`, `npm test` (`54 passed`), `npm run build`, live 50-client loadtest (`50/50` connected, `0` missing, `0` duplicate, `min=42ms p95=53ms max=53ms`).

### Module 5: `05-predictions`
- **What was built:**
  - `api/migrations/003_create_predictions_and_over_results.sql`, `api/src/modules/predictions/`, `FOR UPDATE` match row lock, transactional over scoring (`10`/`3`/`0` pts) on over end or mid-over 10th wicket, non-blocking leaderboard WS publisher returning only `{ name, points }`.
- **Local verification:**
  - `npm run migrate`, `npm run lint`, `npm test` (`62 passed`), `npm run build`, live `/api/matches/demo/predictions` (`201`, `409`) & `/api/matches/demo/leaderboard` (`200`).

### Module 6: `06-chat`
- **What was built:**
  - `api/migrations/004_create_chat_messages.sql`, `api/src/llm/` (`fallbacks.ts`, `providers.ts`, `adapter.ts`) with Gemini/Groq defaults (`gemini-3.5-flash-lite` / `openai/gpt-oss-20b`), whole-word English/Hindi/Tamil moderation (permitting cricket slang), `rateLimit.ts` (`5 / 10s`), `api/src/modules/chat/` (`POST`/`GET /api/matches/:id/chat` + WS `"type":"chat"`).
- **Local verification:**
  - `npm run migrate`, `npm run lint`, `npm test` (`68 passed`), `npm run build`, live `/api/matches/demo/chat` (`201`, `422`, `429`, WS `"type":"chat"`).

### Module 7: `07-ai`
- **What was built:**
  - Grounded async commentary (`formatCricketBallNotation` `(completedOvers).(ball)` e.g. `0.5`/`0.6`, rejects ungrounded numbers / multi-line / `> 160` chars), HTTP `429` commentary cooldown with priority for Moderation & Ask, stored `commentary` included in `/balls` and WS replay, bounded commentary queue (`2` concurrent / `20` pending), and `POST /api/matches/:id/ask` with fixed zod intent schema, parameterised SQL, ambiguity handling, and offline fallback classifier.
- **Local verification:**
  - `npm run lint`, `npm test` (`77 passed` including cricket-notation fix), `npm run build`, live `/api/matches/demo/simulate` + WS `"type":"commentary"` + `/balls` + `/ask`.

### Module 9 (Backend parts): `09-proof`
- **What was built:**
  - `api/tests/contract/smoke.test.ts` covering end-to-end backend contracts across all endpoints and all 4 WS message types.
  - `README.md` (fresh-clone setup, architecture diagram, test accounts, trade-offs/assumptions, honest unverified items: real LLM calls, live deployment, web app).
  - `WALKTHROUGH.md` (concise revision guide covering replay, grounded stats/anti-hallucination, and estimated 100,000-fan bottlenecks + follow-up Q&As).
- **Local verification:**
  - `npm run lint`, `npm test` (`78 passed` across 17 test files), `npm run build`, full git-history secret scan (`0` tracked secret files, `0` real secret pattern matches), and fresh-clone `npm ci && npm run migrate && npm run lint && npm test && npm run build`.

### Module 8 (`08-ui`) — Step 1: Scaffold, Design Tokens & Static Screen
- **What was built:**
  - Replaced `docs/modules/08-ui.md` with the 5-step "Night match broadcast" spec.
  - Scaffolded `web/` (Next.js 16, React 19, strict TypeScript, Tailwind CSS v4, Vitest, ESLint 9 flat config, `.env.example`, self-hosted `next/font/google` for `Barlow_Condensed`, `Plus_Jakarta_Sans`, and `JetBrains_Mono`).
  - Implemented design tokens in `web/src/app/globals.css` (deep dark canvas, electric cyan `--accent` reserved for live status/focus/primary actions, distinct emerald `4` and gold `6` treatments, crimson `--wicket-*` reserved strictly for wickets, reduced-motion-safe animations).
  - Built `web/src/lib/types.ts`, `format.ts`, `sampleData.ts` (using `"demo"` match `MUM` vs `DEL` teams and simulator player names, explicitly marked as sample data) and components `BallChip`, `Scoreboard` (compact 186 px sticky header on 360x640), `BallFeed`, `PanelPreviews`, `MatchCentre`, and `web/tests/format.test.ts`.
- **Local verification:**
  - `npm run lint`, `npm test` (`3 passed`), `npx tsc --noEmit`, `npm run build` (clean).
  - Headless Chrome verification at `360x640` (`scrollWidth: 360`, sticky top height `186 px` leaving `455 px` for content, `0` external font links, `0` console errors, keyboard `ArrowRight` tab + focus transition verified) and `1280x800` desktop (`scrollWidth: 1265`, 2-column layout), with local API healthy on `:3001`.

### Module 8 (`08-ui`) — Step 2: Live Scoreboard, Feed & Reconnect
- **What was built:**
  - `web/src/lib/env.ts`, `api.ts` (`fetchDemoMatch` + `ApiError`), `ballStore.ts` (`since = max(0, lastSeq - 60)`, `seq` deduplication, 200-ball memory cap, commentary merge, short single-line screen-reader announcer), `ws.ts` (exponential backoff + jitter reconnect using highest `seq` received, replay-settle gating so replay history never triggers `aria-live`, online/offline handling).
  - Updated `Scoreboard.tsx` (removed sample badges, live connection status pill, live `This Over` handling >6 chips cleanly with auto-scroll and count pill), `BallFeed.tsx` (loading/empty/error+retry states, scroll-preserved `"N new balls ↑"` button, `aria-live="polite"` for new live balls only), `PanelPreviews.tsx` (kept `Predict`, `Chat`, and `Ask` explicitly marked `"Not live yet"`), and `MatchCentre.tsx` (over/innings state refresh on live updates).
  - Added dev-only Node TCP proxy `web/scripts/ws-proxy.mjs` for disconnect/replay testing (`NEXT_PUBLIC_WS_URL` restored to `ws://localhost:3001/ws` afterwards) and `web/tests/ballStore.test.ts`.
- **Local verification:**
  - `npm run lint`, `npm test` (`8 passed` across 2 test files), `npx tsc --noEmit`, `npm run build` (clean).
  - `360 x 640` Chrome verification: `scrollWidth: 360`, `stickyHeight: 186 px`, live `aria-live` announcement verified, `"1 new ball ↑"` scroll preservation verified (`topVisible` stayed `79`), `This Over` handled 7–8 chips (`nb`/`nb+4`) without overflow.
  - **20-second TCP proxy cut test:** `highestSeqBeforeCut = 81`, UI showed `RECONNECTING` during 20 s cut while `api/` simulator continued bowling; proxy restart logged `GET /ws?matchId=demo&since=81`, replayed `9` missed balls (`seq 82..90`) with `0` gaps and `0` duplicates, and recovered to `LIVE`.
  - **Separate API restart test:** stopped `api/` at `seq = 90` (`RECONNECTING`), restarted `api/`, browser auto-reconnected with `?since=90` and received `seq = 91` (`LIVE`).

### Module 8 (`08-ui`) — Step 3: Auth, Predictions & Leaderboard
- **What was built:**
  - Extended `web/src/lib/api.ts` (`signup`, `login`, `fetchLeaderboard`, `submitPrediction`) and added `web/src/lib/storage.ts` (`localStorage` auth session persistence across reloads + per-user prediction records, cleared automatically on `401`).
  - Added monotonic `openOver` derivation and stale-update guards in `web/src/lib/ballStore.ts` (`deriveOpenOverFromBall`, `advanceOpenOverFromBall`, `advanceOpenOverFromMatch`) so `openOver` locks immediately on WS ball 1 and never moves backwards on replayed balls or older `GET /api/matches/demo` responses, plus `getPredictionLifecycleStatus` (`Submitted`, `Locked · In play`, `Scored`, and `Not played` when an innings ends early) and `findHighlightableLeaderboardName` (highlights own row only when the name is unique).
  - Built `web/src/components/AuthModal.tsx` (modal `Sign in` / `Sign up` dialog opened on demand when trying to predict, returning to the same Predict context) and `web/src/components/PredictPanel.tsx` (in-flight submit lock, `409 PREDICTION_EXISTS` handling, preserved bucket across login without auto-submitting if the over locked meanwhile, live leaderboard updates via `GET` + WS `"type":"leaderboard"`), wired into `web/src/components/MatchCentre.tsx` while keeping `Chat` and `Ask` preview panels marked `"Not live yet"`.
  - Added `web/tests/predictions.test.ts` testing `openOver` derivation/monotonicity, early innings end (`'not_played'`), unique leaderboard highlight, and `localStorage` session/per-user persistence.
- **Local verification:**
  - `npm run lint`, `npm test` (`14 passed` across 3 test files), `npx tsc --noEmit`, `npm run build` (clean).
  - Live `360 x 640` Chrome verification against local `api/` (`SIMULATOR_ENABLED=true`): public initial load without login (`scrollWidth: 360`), clicked `6-10 runs` and `Sign in to Lock` -> `AuthModal` opened -> signed up new fan (`Fan_pcqyt`) -> returned to `Predict` and locked Over 1 (Innings 2) (`SUBMITTED`) -> reloaded page and confirmed session + submission persisted -> WS ball `0.1` immediately locked Over 1 (`LOCKED · IN PLAY`) and advanced UI to Over 2 (`OPEN`) without refresh -> waited for Over 1 completion (`1.0 ov`, `15/0`) and verified live WS leaderboard entry `#1 Fan_pcqyt You 3` (`SCORED`, `0` console/runtime errors).

### Module 8 (`08-ui`) — Step 4: Chat & Ask
- **What was built:**
  - Extended `web/src/lib/api.ts` (`fetchChatMessages`, `sendChatMessage`, `askMatchQuestion`) and added `web/src/lib/chatStore.ts` (`mergeChatMessages` deduplicating by `id` across `GET`, `POST`, and WS `"type":"chat"` while capping to 100 messages, plus `isNearChatBottom` for bottom-only auto-scroll).
  - Built `web/src/components/ChatPanel.tsx` (publicly readable plain-text fan chat, `"Latest messages ↓"` pill when scrolled up, `AuthModal` prompt only on send when signed out, draft kept untouched on `422`/`429`/`401`/network errors, cleared only on `201`) and `web/src/components/AskPanel.tsx` (suggested question chips for score, run rate, top scorer, and last wicket; HTTP `200` refusals rendered as normal grounded answers rather than alerts).
  - Wired `ChatPanel` and `AskPanel` into `web/src/components/MatchCentre.tsx` (removing unused `PanelPreviews.tsx`), re-fetching both `GET /chat` and `GET /leaderboard` on every WebSocket reconnect, and preserving typed drafts across `401` expiry -> re-login without auto-sending on return.
  - Added `web/tests/chatAndAsk.test.ts` covering `id` deduplication, 100-message cap, bottom scroll detection, `401`/`422`/`429` API error mapping, and `200` refusal handling.
- **Local verification:**
  - `npm run lint`, `npm test` (`18 passed` across 4 test files), `npx tsc --noEmit`, `npm run build` (clean).
  - Live `360 x 640` Chrome verification against local `api/`: public signed-out chat -> signup (`ChatFan_powun`) -> clean slang posted once (`POST` + WS deduped, `matchingCount: 1`) -> `422` moderation block kept draft -> `429` rate limit (5/10s) kept draft -> Ask suggested score chip (`Innings 2 score: 55/3 in 5.1 overs`) & out-of-scope question rendered grounded refusal normally (`hasErrorAlert: false`) -> tampered-token `401` cleared session, re-login preserved draft without auto-sending (`postChatRequestsAfterRelogin: 0`) -> offline/online reconnect triggered both `GET /chat` and `GET /leaderboard` (`scrollWidth: 360`, `0` console/runtime errors).

### Module 8 (`08-ui`) — Step 5: States, Accessibility & Night Broadcast Polish
- **What was built:**
  - Installed `design-taste-frontend` (`taste-skill` v2.6) into `.agents/skills/taste-skill`.
  - Added original geometric vector favicon [web/src/app/icon.svg](file:///d:/projects/Krikbuzz%20Live/web/src/app/icon.svg) (`#070B12` + `#22D3EE`, zero team logos), semantic `<h1>` in `Scoreboard.tsx`, page title & meta description in `layout.tsx`, and `"Skip to match content"` landmark skip link in `MatchCentre.tsx`.
  - Refined UI art direction without changing API paths or contracts: stadium-floodlight top accent + `min-h-8` `This Over` container in `Scoreboard.tsx` (eliminating initial header CLS shift), unified editorial broadcast timeline in `BallFeed.tsx` with semantic `4`/`6`/`W` left borders, integrated compact session strips inside `PredictPanel.tsx`, `ChatPanel.tsx`, and `AskPanel.tsx` (eliminating stacked box clutter and extra pill badges), and propagated `connectionStatus` offline/reconnecting notices across all interactive tabs.
  - Added `Tab` / `Shift+Tab` keyboard focus trapping and automatic trigger focus return in `AuthModal.tsx`, hardened `@media (prefers-reduced-motion: reduce)` and `motion-reduce:animate-none` across animations/skeletons, and darkened `--wicket-bg` (`#be123c`) + `Not played` text (`#cbd5e1`) so every UI pair clears WCAG AA `4.5:1`.
  - Added `web/tests/polish.test.ts` testing WCAG AA token contrast ratios, `globals.css` reduced-motion guards, metadata/`icon.svg`, loading/empty/error/offline/reconnecting component renders, and Ask refusal card visibility.
- **Local verification:**
  - `npm run lint`, `npm test` (`23 passed` across 5 test files), `npx tsc --noEmit`, `npm run build` (clean, static `/`, `/_not-found`, `/icon.svg`).
  - Forced state verification in headless Chrome: loading skeletons (`aria-busy="true"`), API error + Retry recovery, empty `Chat` / `Leaderboard` / `Ask`, `OFFLINE` banner/badge + recovery, and `RECONNECTING` banner/badge (via API stop & restart recovery).
  - Keyboard-only walkthrough (`Tab`, `Shift+Tab`, `ArrowRight`, `Enter`, `Escape`) verified dialog focus trapping (`10` forward Tabs + `3` Shift+Tabs strictly inside `[role="dialog"]`), focus return to trigger button on `Escape`, keyboard signup, predict, chat, and Ask.
  - Verified `prefers-reduced-motion: reduce` (`animDur: 1e-06s`), `/icon.svg` (`200`), zero horizontal overflow across `320`, `360`, `768`, and `1280` px (`overflowPx: 0`), and Lighthouse mobile audit (`performance: 90`, `accessibility: 100`, `best-practices: 100`, `seo: 100`, `CLS: 0.089`, `LCP: 3.1 s`, `TBT: 150 ms`).

### Module 8 (`08-ui`) — Bright Sports Redesign (`ui-bright` branch)
- **What was built (visuals & spec only; zero API/auth/WebSocket/data-flow changes):**
  - Replaced `## Design direction` in `docs/modules/08-ui.md` with the bright daylight sports spec (`#F6F8FC` page, `#FFFFFF` cards, `#E2E8F0` borders, `#0F172A` / `#475569` text, `#1D4ED8` primary, `#047857` Four, `#6D28D9` Six, `#DC2626` Wicket with white ink, `#FDE68A`/`#78350F` wide/no-ball chips).
  - Updated `web/src/app/globals.css`, `layout.tsx` (`Inter` weights `400/600/700` + `Barlow_Condensed` `700/800` tabular score, `>= 15px` body, `>= 12px` labels), bright geometric `web/src/app/icon.svg`, and added unified inline SVG icon set `web/src/components/Icons.tsx` (zero emoji, zero hard-coded hex values across components).
  - Redesigned `Scoreboard.tsx` (`50px` / `48px`-tall Barlow Condensed score first, compact `32px` `This Over` chips second, `179px` sticky header on `360px` wide), `BallChip.tsx`, `BallFeed.tsx` (added `formatFeedCommentary` in `lib/format.ts` so batter/bowler appear once per row even before commentary arrives, plus crisp `4px` boundary/wicket scan stripes on white cards), `MatchCentre.tsx` (layout/classes only), `PredictPanel.tsx`, `ChatPanel.tsx` (fixed invisible `#E2E8F0` message text to `#0F172A` on `#F1F5F9`/`#EFF6FF`), `AskPanel.tsx`, and `AuthModal.tsx` (`>= 44px` interactive tap targets, `12px` card radius, `8px` spacing grid, no gradients/blur/glow).
  - Updated `web/tests/format.test.ts` and `web/tests/polish.test.ts` to assert bright tokens, AA contrast (`>= 4.5:1`), zero component hard-coded hex values, reduced motion, metadata, and Ask refusal visibility.
- **Local verification (`ui-bright`):**
  - `npm run lint`, `npm test` (`25 passed` across 5 test files), `npx tsc --noEmit`, `npm run build` (clean, routes: `/`, `/_not-found`, `/icon.svg`).
  - Live Chrome checks against `next start` (`:3000`) & local `api/` (`:3001`): `stickyHeaderHeightPx: 179`, `scoreFontSize: 50px` (`48px` height), `thisOverChipHeightPx: 32`, `CHAT_TEXT_CHECK` (`rgb(15, 23, 42)` at `15px` on `rgb(241, 245, 249)`), all interactive buttons/inputs `>= 44px` across Feed/Predict/Chat/Ask/AuthModal, `0 px` horizontal overflow at `320`, `360`, `768`, and `1280` px, `/icon.svg` `200`, `prefers-reduced-motion: reduce` verified, `0` runtime exceptions.
  - Lighthouse mobile audit: **`performance: 93`, `accessibility: 100`, `best-practices: 100`, `seo: 100`** (`CLS: 0.002`, `LCP: 3.0 s`, `TBT: 160 ms`).
  - Added independent desktop (`lg+`) vertical scroll containers in `MatchCentre.tsx`, `BallFeed.tsx`, and `ChatPanel.tsx` so Ball Feed (`feedPaneRef`) and Chat/Predict/Ask scroll separately while preserving `"N new balls"` feed freeze (`feedScrollTop: 340`, `chatScrollTop: 10`, `winY: 0`, `AFTER_JUMP_TO_LATEST: feedScrollTop=0`).
  - Fixed 5 UI polish issues (`api/` untouched): scoped prediction lock notices (`resolvePredictNoticeText` in `ballStore.ts`) so `"Locked ... for Over N"` auto-clears as soon as Over `N` ceases to be open; added `formatFeedChipLabel` in `format.ts` / `BallChip.tsx` (`"1 RUN"` instead of `"1 1 RUN"`); stripped trailing duplicate score suffix from `formatFeedCommentary` (`(runs/wickets, overs ov)`); scoped `@layer base` `:focus-visible` to interactive controls while suppressing container scroll/focus outlines (`main`, `[role="tabpanel"]`, `[data-scroll-pane]`) so no vertical blue container lines appear while preserving `2px solid #1D4ED8` keyboard focus rings; moved `Leaderboard` above `Your Recent Picks` in `PredictPanel.tsx` so rankings stay immediately visible without scrolling past picks. Verified with `npm run lint` (0 errors, 0 warnings), `npm test` (`27 passed` across 5 files), `npx tsc --noEmit`, `npm run build`, and live Chromium (`360px` & `1280px`).
  - Reordered [AskPanel.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/AskPanel.tsx) and `#side-panel-ask` in [MatchCentre.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/MatchCentre.tsx) so grounded Q&A responses render chronologically in a scrollable pane directly **above** the suggested chips and pinned Ask text bar on both desktop (`lg+`) and `360px` mobile. Verified with `npm run lint`, `npm test` (`27 passed`), `npx tsc --noEmit`, `npm run build`, and live Chrome screenshots (`360x640` and `1280x800`).
  - Moved the global Sign in / Sign out button into the top-right corner of [Scoreboard.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/Scoreboard.tsx) (`44px` minimum tap target, showing signed-in name on `sm+` screens) and removed the redundant session strips from [PredictPanel.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/PredictPanel.tsx), [ChatPanel.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/ChatPanel.tsx), and [AskPanel.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/AskPanel.tsx) while keeping contextual action prompts (`Sign in to Lock ...`, `Sign in & Send`, `Sign in & Ask`). Verified with `npm run lint`, `npm test` (`27 passed`), `npx tsc --noEmit`, `npm run build`, and live checks across `320px`, `360px`, and `1280px` (`0` overflow).
  - Updated mobile `Chat` and `Ask` viewport flex sizing in [MatchCentre.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/MatchCentre.tsx), [ChatPanel.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/ChatPanel.tsx), [AskPanel.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/AskPanel.tsx), and `.no-scrollbar` in [globals.css](file:///d:/projects/Krikbuzz%20Live/web/src/app/globals.css) so both tabs fill `100dvh` below the sticky header with `flex-1 min-h-0` internal scroll and pin the input bar to the bottom (`distFromViewportBottom: 27-29px`, `0` overflow across `320x568`, `360x640`, `390x844`, `412x915`, and `768x1024`). Verified with `npm run lint`, `npm test` (`27 passed`), `npx tsc --noEmit`, and `npm run build`.
  - Converted uploaded Krikbuzz PNG brand assets to WebP (`web/public/brand/krikbuzz-icon.webp` `411x404`, `web/public/brand/krikbuzz-wordmark.webp` `720x136`) and wired them into [Scoreboard.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/Scoreboard.tsx), [AuthModal.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/AuthModal.tsx), and [layout.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/app/layout.tsx) (`--text-primary` badge behind white+orange wordmark for high contrast). Verified with `npm run lint`, `npm test` (`27 passed`), `npx tsc --noEmit`, `npm run build`, HTTP `200 image/webp`, and live `320px`/`360px`/`1280px` Chrome checks (`0` overflow).
  - **Pending backend decision (`api/` untouched across `ui-bright`):** Showing per-pick over runs and points earned in `Your Recent Picks` requires a new authenticated `GET /api/matches/:id/predictions/me` endpoint (joining `predictions` with `over_results` on `match_id`, `innings`, `over_no`), because neither `POST /:id/predictions` nor `GET /:id/leaderboard` returns a user's historical picks/points and client ball memory holds only `lastSeq - 60` on load (capped at `200`).
  - **Batch Commentary, Quotas & Live Groq Verification (`api/`):**
    - Added migration [005_add_ball_commentary_source.sql](file:///d:/projects/Krikbuzz%20Live/api/migrations/005_add_ball_commentary_source.sql) (`balls.commentary_source IN ('llm', 'template')`) and updated [balls.repository.ts](file:///d:/projects/Krikbuzz%20Live/api/src/modules/balls/balls.repository.ts) / [ball.serializer.ts](file:///d:/projects/Krikbuzz%20Live/api/src/modules/balls/ball.serializer.ts).
    - Added `LLM_DAILY_COMMENTARY_LIMIT` (default `350`/UTC day) in [env.ts](file:///d:/projects/Krikbuzz%20Live/api/src/config/env.ts) and [api/.env.example](file:///d:/projects/Krikbuzz%20Live/api/.env.example); verified default Gemini Flash-Lite ID `gemini-3.5-flash-lite` against official `https://ai.google.dev/gemini-api/docs/models` docs.
    - Updated [adapter.ts](file:///d:/projects/Krikbuzz%20Live/api/src/llm/adapter.ts), [ai.service.ts](file:///d:/projects/Krikbuzz%20Live/api/src/modules/ai/ai.service.ts), and [server.ts](file:///d:/projects/Krikbuzz%20Live/api/src/server.ts) to batch commentary up to `6` balls / `15 s` in 1 LLM call, check grounding per `seq` line (falling back individually on failure), call LLM commentary only when at least 1 WS client is connected (`hub.getClientCount(matchId) > 0`), enforce `LLM_DAILY_COMMENTARY_LIMIT` (`350`), and cool down `max(Retry-After, 60 s)` on `429` without retry loops or ball feed delay.
    - Verified `npm run migrate`, `npm run lint`, `npm test` (`85 passed` across `17` files), `npm run build`, and a 1-minute live Groq (`openai/gpt-oss-20b`) run (`2` idle pre-WS template balls with `0` LLM calls, followed by consecutive 6-ball batches with `llm=6 template=0` and `0` `429` errors). Documented design & limits in [README.md](file:///d:/projects/Krikbuzz%20Live/README.md) and [WALKTHROUGH.md](file:///d:/projects/Krikbuzz%20Live/WALKTHROUGH.md).
    - **Commentary player grounding & pending feed polish:** Enforced explicit `bowler` / `batter` fields and `"bowler to batter"` validation in [adapter.ts](file:///d:/projects/Krikbuzz%20Live/api/src/llm/adapter.ts) & [fallbacks.ts](file:///d:/projects/Krikbuzz%20Live/api/src/llm/fallbacks.ts) (`hasUnexpectedOrReversedPlayerNames`, rejecting reversed `batter to bowler` lines and players not on that ball via `KNOWN_MATCH_PLAYERS` from [engine.ts](file:///d:/projects/Krikbuzz%20Live/api/src/simulator/engine.ts)); updated [format.ts](file:///d:/projects/Krikbuzz%20Live/web/src/lib/format.ts) & [BallFeed.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/BallFeed.tsx) to show `"<bowler> to <batter> · <outcome>"` (`1 run`, `wide`, `no-ball`, `wicket`, `four`, `six`) while pending and swap in the AI line inside one fixed-`min-h-[2.75rem]` slot without repeating names or re-announcing to screen readers. Verified all `87` `api/` tests and `27` `web/` tests + `lint` + `build` clean, then stopped local servers.

### Free-Tier Deployment Limits Hardening (Render, Neon, Vercel, Gemini/Groq)
- **What was built (`api/` + `web/`):**
  - **Idle pause & zero-DB `/api/live`:** Added `SIMULATOR_IDLE_MINUTES` (default `10`; `0` = never pause) in [env.ts](file:///d:/projects/Krikbuzz%20Live/api/src/config/env.ts) / [loop.ts](file:///d:/projects/Krikbuzz%20Live/api/src/simulator/loop.ts), DB-free `GET /api/live` in [app.ts](file:///d:/projects/Krikbuzz%20Live/api/src/http/app.ts) (health checks never extend idle), idle-gated WebSocket `heartbeat` timers in [hub.ts](file:///d:/projects/Krikbuzz%20Live/api/src/realtime/hub.ts) (`rooms.size === 0` clears interval), and `min: 0` / `idleTimeoutMillis: 10_000` / `connectionTimeoutMillis: 10_000` in [pool.ts](file:///d:/projects/Krikbuzz%20Live/api/src/db/pool.ts).
  - **Batched storage pruning & index:** Added migration [006_add_balls_innings_idx.sql](file:///d:/projects/Krikbuzz%20Live/api/migrations/006_add_balls_innings_idx.sql) (`balls_match_innings_seq_idx`), `BALL_RETENTION` (default `20000`), and async batch pruning (`pruneOldBallsInBatches` in [balls.repository.ts](file:///d:/projects/Krikbuzz%20Live/api/src/modules/balls/balls.repository.ts) / [balls.service.ts](file:///d:/projects/Krikbuzz%20Live/api/src/modules/balls/balls.service.ts)) that preserves current innings, `matches.last_seq`, predictions, and leaderboard points, logs failures without blocking bowling, and keeps `/balls?since=` scoped to retained balls.
  - **AI RPM & daily quota reserve:** Added `LLM_RPM_LIMIT`, `LLM_DAILY_LIMIT`, `LLM_COMMENTARY_RPM_LIMIT`, and reserve logic in [adapter.ts](file:///d:/projects/Krikbuzz%20Live/api/src/llm/adapter.ts) so commentary falls back to templates once commentary budget or reserved headroom for Moderation & Ask is reached.
  - **Bandwidth & client tab idle:** Skipped DB `balls` queries in [balls.service.ts](file:///d:/projects/Krikbuzz%20Live/api/src/modules/balls/balls.service.ts) and [hub.ts](file:///d:/projects/Krikbuzz%20Live/api/src/realtime/hub.ts) when `since >= matches.last_seq`, deduplicated over-end `/api/matches/demo` polling in [MatchCentre.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/MatchCentre.tsx), and closed WebSockets after 2 minutes hidden in [ws.ts](file:///d:/projects/Krikbuzz%20Live/web/src/lib/ws.ts) with `computeResumeReplayPlan` ([ballStore.ts](file:///d:/projects/Krikbuzz%20Live/web/src/lib/ballStore.ts)) using `max(highestSeq, max(0, lastSeq - 60))` + refetches on return.
- **Local verification:**
  - `api/`: `npm run migrate` (`006_add_balls_innings_idx.sql`), `npm run lint`, `npm test` (`101 passed` across 18 test files), `npm run build` (clean).
  - `web/`: `npm run lint`, `npm test` (`29 passed` across 5 test files), `npx tsc --noEmit`, `npm run build` (clean).
  - Live `SIMULATOR_IDLE_MINUTES=1` proof against local Postgres: bowled at boot (`seq 17925 -> 17948`), paused cleanly at ~60 s, closed idle PG pool connections (`otherConnections: 0`), served 5x `/api/live` (`200`) + `/api/health` (`200`) with `deltaLastSeq = 0` & `deltaInserts = 0`, and resumed in **`31 ms`** on WS connect with `seq = 17949` (`0` gaps). Note: hosted Neon cold-start wake delay (`<= 3 s` budget) depends on Neon region wake latency and remains to be timed after deploy.

### Static Hackathon `/about` Page (`web/`)
- **What was built (`web/` only; `api/` untouched):**
  - Added static `/about` route ([about/page.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/app/about/page.tsx)) and [AboutView.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/AboutView.tsx) with Hero (`"Live demo uses a simulated match."` + `Watch the live demo`), Problem, Features (`10`/`3` scoring, live feed, reconnect, moderated chat, AI commentary, Ask), `320 px`-safe HTML/CSS pipeline diagram, Engineering (including plain reconnect & long-absence 60-ball resync), Tech Stack from `package.json`/config, How to Try It, Built by Sivasubramaniyan Csubramaniyan C + GitHub link (`https://github.com/forex911/Krikbuzz`), and footer disclaimer (`"Demo project with a simulated match. Not affiliated with Cricbuzz or any cricket board."`).
  - Added `About` link to [Scoreboard.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/Scoreboard.tsx) (`44 px` height, non-crowding at `320 px`) and `ArrowLeftIcon` / `ArrowRightIcon` to [Icons.tsx](file:///d:/projects/Krikbuzz%20Live/web/src/components/Icons.tsx).
- **Local verification:**
  - `web/`: `npm run lint`, `npm test` (`30 passed` across 5 files), `npx tsc --noEmit`, `npm run build` (static `/about`).
  - Headless Chrome check on `next start`: `0` API calls & `0` WS connections on `/about`, `0 px` overflow at `320` & `1280 px`, non-overlapping `320 px` Row 1 header (`Sign in` & `Sign out`), and signed-in session preserved across `/` → `/about` → `/`.

## Verify after deploy
- **Module 1 (`01-setup`):**
  - Confirmed `https://krikbuzz-7yes.onrender.com/api/health` (`200 {"status":"ok"}`), `/api/live` (`200 {"status":"ok"}`), `/api/matches/demo` (`200`), and `https://krikbuzz-nine-ashy.vercel.app/` (`/` + `/about` in Chrome `--incognito` receiving live WS ball frames with `0` errors).
  - Time the first ball specifically after Render + Neon wake from idle/suspend (`<= 3 s` budget against a sleeping Neon compute).
- **Module 2 (`02-auth`):**
  - Verified live `POST https://krikbuzz-7yes.onrender.com/api/auth/signup` (`201`) and `POST /api/auth/login` (`200`) with non-admin fan `demo.fan@krikbuzz.app`.
  - Confirm seeded admin account login succeeds against Render env when running `/simulate`.
- **Module 3 (`03-match-data`):**
  - Confirm `GET https://<render-service>.onrender.com/api/matches` returns `"demo"` advancing over time (`SIMULATOR_ENABLED=true`).
  - Confirm `GET /api/matches/demo/balls?since=0` returns serialized `"type":"ball"` events and `POST /api/matches/demo/simulate` allows admin (`201`) and rejects fan (`403`).
- **Module 4 (`04-realtime`):**
  - Run `npm run loadtest -- https://<render-service>.onrender.com` from `api/` and confirm 50 clients receive every ball within 1 s with `0` missing and `0` duplicate deliveries.
  - Verify live reconnect with `?since=<lastSeq>` produces no gap or duplicate.
- **Module 5 (`05-predictions`):**
  - Confirm `POST https://<render-service>.onrender.com/api/matches/demo/predictions` accepts only the current open over (`201`), rejects duplicates/late overs (`409`), and updates `GET /api/matches/demo/leaderboard` + WS `"type":"leaderboard"` once the over completes.
- **Module 6 (`06-chat`):**
  - **Verify with a Gemini key / production env:** Live Groq moderation was verified locally; once production `LLM_API_KEY` (`gemini` or `groq`) is configured on Render, verify `POST /api/matches/demo/chat` allows clean cricket chat (`201`), blocks subtle abuse (`422`), enforces `429` after 5 requests in 10 s, and broadcasts `"type":"chat"` live.
- **Module 7 (`07-ai`):**
  - **Verify with a Gemini key / production env:** Live Groq batch commentary (`6` balls / `15 s`) and `/ask` were verified locally; once production `LLM_API_KEY` is configured on Render, confirm WS delivers `"type":"commentary"` lines (`commentary_source = 'llm'`), and `POST /api/matches/demo/ask` handles live natural questions while enforcing `LLM_DAILY_COMMENTARY_LIMIT`.

## Decisions & Notes
- **Compose port `5433`:** Local Windows `postgresql-x64-18` occupies port `5432`, so `docker-compose.yml` defaults to `${POSTGRES_PORT:-5433}:5432` and `api/.env.example` uses `localhost:5433`.
- **Docker CLI context:** On this host, Docker Engine runs under `--context default` (`29.6.2`).
- **Module 2 password & JWT rules:** Password hashing uses `bcryptjs` (`BCRYPT_ROUNDS = 10`). Signup passwords (and `ADMIN_PASSWORD`) require minimum 6 characters and maximum 72 UTF-8 bytes (bcrypt's 72-byte limit). JWT uses `jsonwebtoken` pinned to `HS256` on both `sign` and `verify`.
- **Module 3 ball snapshots & serializer:** Each `balls` row persists `non_striker`, `innings_runs`, `innings_wickets`, and `innings_legal_balls` in the commit transaction, allowing exact `?since=` mid-innings scores and exact strike/bowler resume on restart.
- **Module 4 close codes & replay buffer:** Invalid WS query/unknown match closes with `1008`; failed replay DB query closes that socket with `1011`; slow live clients (`> 1 MB` `bufferedAmount`) or replay buffer overflow (`> 500` queued items) close with `1013`.
- **Module 5 predictions & scoring:** Only the next unstarted over accepts predictions (`FOR UPDATE` match lock prevents late inserts racing the first delivery). Over scoring (`10` exact, `3` neighbouring, `0` opposite) runs inside the ball commit transaction both when an over completes (6 legal balls) and when an innings ends mid-over (10th wicket); unbowled overs remain unscored. Leaderboard entries expose only `{ name, points }` and broadcast asynchronously on a separate queue after ball broadcast.
- **Module 6 & 7 LLM:** Built with offline fallbacks (`LLM_API_KEY` empty by default, `vitest.config.ts` pins `LLM_API_KEY=""`, zero real LLM calls in tests). `LLM_MODEL` defaults to `gemini-3.5-flash-lite` (Gemini, verified on `ai.google.dev/gemini-api/docs/models`) or `openai/gpt-oss-20b` (Groq). Live commentary batches up to `6` balls / `15 s` in 1 LLM call only while >= 1 WS client is connected, tracks `balls.commentary_source` (`'llm' | 'template'`), caps UTC-daily commentary calls with `LLM_DAILY_COMMENTARY_LIMIT` (default `350`), and enforces `max(Retry-After, 60 s)` cooldown on `429` without delaying `"type":"ball"` or retrying in a loop. Verified live against Groq; verify Gemini live once a Gemini key is added.
- **Module 7 commentary notation & grounding:** Commentary uses cricket `(completedOvers).(ball)` notation (e.g. `0.5`, `0.6`, `0.1` wide); `isCommentaryGrounded` rejects ungrounded numbers (including 1-based over notation), multi-line responses, or `> 160` characters. HTTP `429` puts commentary into cooldown without blocking Moderation or Ask; `BallMessage` includes stored `commentary` on `/balls` and WS replay; ambiguous batter matches list candidates instead of guessing.
- **Test data safety:** Contract tests use unique UUID-based emails/matches and clean up only rows they insert; existing dev data is untouched.
- **Web auth token storage (`localStorage`):** `web/src/lib/storage.ts` stores `{ token, user }` in `localStorage` so sessions persist across reloads without modifying `api/` Bearer auth. Trade-off: if the web app ever had an XSS bug, `localStorage` is readable by injected JavaScript; user-generated content (chat, names) must always render as plain text without raw HTML injection.
