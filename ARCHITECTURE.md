# ARCHITECTURE.md: Krikbuzz Live backend

## 1. Shape
One Node process: Express (REST) and ws (WebSocket) on one port, a ball simulator, and Postgres.

    simulator or /simulate -> ball service -> Postgres (commit) -> hub -> fans
                                                   |
                                                   +-> commentary queue -> LLM -> hub

## 2. Folders
    api/src/
      config/      env validation
      db/          pool, migration runner
      http/        app, middleware (auth, role, validate, rate limit, errors)
      modules/     auth, matches, balls, predictions, chat, ai
                   (each: routes, service, repository, schema)
      realtime/    hub, connection, replay
      simulator/   engine, loop
      llm/         adapter, providers, fallbacks
    api/migrations/
    api/tests/     unit, contract

## 3. Data model
| Table | Columns | Constraints |
|---|---|---|
| users | id, email, password_hash, name, role, created_at | unique lower(email); role in (fan, admin) |
| matches | id (text), title, team_a, team_b, status, last_seq | |
| balls | match_id, seq, innings, over_no, ball_no, batter, non_striker, bowler, runs_bat, extras, extra_type, is_wicket, wicket_type, innings_runs, innings_wickets, innings_legal_balls, commentary, created_at | PK (match_id, seq) |
| predictions | user_id, match_id, innings, over_no, bucket, points, created_at | unique (user_id, match_id, innings, over_no) |
| over_results | match_id, innings, over_no, runs, scored_at | PK (match_id, innings, over_no) |
| chat_messages | id, match_id, user_id, text, created_at | index (match_id, id) |

Scores, leaderboard and statistics are derived from these tables, so there is one source of truth.

## 4. Ball pipeline
Each match has one serial queue, shared by the simulator and /simulate, so balls commit and broadcast in seq order.
1. Begin. Increment matches.last_seq and use it as seq.
2. Insert the ball.
3. If the over ended or the innings ended mid-over (10th wicket), insert over_results and score its predictions in the same transaction.
4. Commit, then broadcast.
5. Queue commentary. Never await it.

## 5. Cricket rules
- Overs and innings are numbered from 1. An innings ends at 20 overs or 10 wickets.
- Wides and no-balls add runs and do not count as legal balls.
- Run rate = runs * 6 / legal balls (0 when there are none).
- Innings numbers keep increasing as the demo loops.

## 6. Realtime
Message types: ball, commentary, chat, leaderboard. Only ball messages use "type":"ball".

    {"type":"ball","seq":42,"innings":1,"over":7,"ball":3,"batter":"","bowler":"",
     "runs":4,"extras":0,"extraType":null,"wicket":false,"commentary":null,"createdAt":"2026-12-25T00:00:00.000Z",
     "score":{"runs":61,"wickets":2,"overs":"6.3","runRate":9.38}}

Replay on connect:
1. Add the socket to the room in buffering mode.
2. Read balls with seq > since and send them in order.
3. Send buffered messages, skipping balls already sent.
4. Switch to live.

Serialise each message once per broadcast. Ping every 30 s. Close sockets whose send buffer exceeds 1 MB; they reconnect and replay.

## 7. API
| Endpoint | Access | Errors |
|---|---|---|
| GET /api/live | public | (no DB query; for health checks & pingers) |
| GET /api/health | public | 503 |
| POST /api/auth/signup, login | public | 400, 401, 409 |
| GET /api/matches | public | |
| GET /api/matches/:id/balls?since= | public | 400, 404 (retained balls after seq) |
| POST /api/matches/:id/predictions | token | 400, 401, 404, 409 |
| GET /api/matches/:id/leaderboard | public | 404 |
| POST /api/matches/:id/chat | token | 400, 401, 422, 429 |
| POST /api/matches/:id/ask | token | 400, 401 |
| POST /api/matches/:id/simulate | admin | 401, 403 |

Extra, for the web app: GET /api/matches/:id (current score and open over) and GET /api/matches/:id/chat (recent messages).
Error shape: {"error":{"code","message"}}.

## 8. Predictions
- Only the next over that has not started is open. Anything else gets 409.
- The prediction insert and the ball transaction both lock the match row, so a late prediction cannot slip in.
- After an innings ends (over 20 or 10 wickets), the open over is over 1 of the next innings.
- If the innings ends early, the final partial over is scored on the runs made in it; predictions for overs never bowled stay unscored.
- 10 points exact, 3 for a neighbouring bucket.

## 9. AI
- One adapter with a 3 s timeout. Any failure uses a fallback.
- Commentary: limited concurrency; template line when the queue is full or the call fails.
- Ask: the LLM returns JSON naming one intent: score, run_rate, top_scorer, top_wicket_taker, batter_runs, over_runs, last_wicket, unsupported. zod validates it. SQL fetches the facts and a server template writes the answer. Default scope is the current innings.
- Moderation: word list first, then the LLM. If the LLM is down, the word list decides.

## 10. Operations
- JWT with expiry; bcrypt or argon2 for passwords. CORS limited to the web origin.
- Rate limit: in-memory sliding window per user.
- The simulator resumes from the last stored ball, runs in one instance only, and pauses when idle (`SIMULATOR_IDLE_MINUTES`, no active WS clients and no recent `/api/matches` request). Health checks (`/api/live`, `/api/health`) do not count as activity, idle timers stop cleanly, and Postgres pool closes idle connections (`min: 0`, `idleTimeoutMillis: 10s`).
- Demo ball storage is bounded asynchronously in batches by `BALL_RETENTION` (default `20000`) while keeping the entire current innings and never resetting `last_seq` or deleting predictions/leaderboard points. `/api/matches/:id/balls?since=` and `/ws` replay return retained balls after `since`.
- Env: DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, LLM_PROVIDER, LLM_MODEL, LLM_API_KEY, LLM_RPM_LIMIT, LLM_DAILY_LIMIT, LLM_COMMENTARY_RPM_LIMIT, LLM_DAILY_COMMENTARY_LIMIT, WEB_ORIGIN, SIMULATOR_ENABLED, SIMULATOR_IDLE_MINUTES, BALL_RETENTION.

## 11. At 100,000 fans
The single process fails first: open sockets and fan-out bandwidth. Then reconnect storms hit the database. Fix with several hub instances behind a load balancer, Redis pub/sub, one dedicated simulator, a cache of recent balls, shared rate limits and batched chat.

## 12. Clarifications
- Types: user, prediction and chat ids are identity integers; matches.id is text; timestamps are timestamptz; columns are NOT NULL unless optional; foreign keys on user_id and match_id.
- Values: status is live or finished; bucket is 0-5, 6-10 or 11+; extra_type is null, wide or noball; wicket_type is null, bowled, caught, lbw, runout or stumped. On a wide, only runout or stumped wickets are allowed; on a noball, only runout.
- Ball snapshots: each ball row also stores non_striker, innings_runs, innings_wickets and innings_legal_balls written in the ball transaction so ?since= replays and simulator restarts stay exact without rescanning earlier balls.
- Ball numbers: ball = legal balls already bowled in the over + 1, so a wide or no-ball shares its number with the re-bowled delivery. After the 6th legal ball of over 7, overs is "7.0".
- In messages, runs is the total from the delivery and extras is the extra part of it. Prediction buckets use total runs in the over.
- Teams alternate batting each innings, for as long as the demo loops.
- WebSocket needs no auth; the match comes from the query. An unknown match closes with code 1008. Slow clients close with code 1013; failed replay queries close that socket with code 1011.
- Replay is sent in batches of 200, waiting for each to flush. The 1 MB limit applies to live sending.
- Other messages: {"type":"commentary","ballSeq","text"}, {"type":"chat","message":{id,name,text,createdAt}}, {"type":"leaderboard","entries":[{name,points}]}.
- Each module adds its own migrations. Module 1 adds only the runner.

## 13. Trade-offs
- **Single Node process vs multi-instance Redis hub:** Running Express, `ws`, `MatchQueue`, sliding-window rate limits, and the `'demo'` simulator in one process eliminates extra infrastructure for single-instance deployment; scaling beyond one replica requires Redis pub/sub, shared rate limits, and isolating the simulator (`SIMULATOR_ENABLED=false` on web pods).
- **Per-ball innings snapshots vs re-aggregating history:** Storing `non_striker`, `innings_runs`, `innings_wickets`, and `innings_legal_balls` on every row in `balls` adds a few bytes per delivery in exchange for exact, `O(1)` mid-innings `?since=` replays and seamless server restart resume.
- **Intent-only `/ask` & line validation vs free-form LLM answers:** Constraining `/ask` to a Zod-validated intent union (`ai.schema.ts`) and rejecting commentary lines with ungrounded numbers, `> 160` chars, multi-line output, or swapped/foreign players trades stylistic flexibility for zero invented statistics and deterministic offline fallbacks.
- **Batched `BALL_RETENTION` pruning + idle pause vs unbounded streaming:** Pruning older completed innings above `BALL_RETENTION` (`20000`) and pausing the simulator (`SIMULATOR_IDLE_MINUTES`) + idle PG pool connections (`10 s`) keeps storage and free-tier compute/egress bounded while preserving current-innings integrity, `last_seq`, predictions, and leaderboard points; the trade-off is that `?since=0` returns only retained balls and idle resume includes cold-DB wake latency.
- **`localStorage` JWT session vs HTTP-only cookies:** Persisting `{ token, user }` in `localStorage` keeps Bearer API contracts straightforward across separate Vercel/Render origins; any XSS flaw could read the token, so user-supplied chat and display names render strictly as plain text.