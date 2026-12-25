CREATE TABLE IF NOT EXISTS predictions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings INTEGER NOT NULL CHECK (innings >= 1),
  over_no INTEGER NOT NULL CHECK (over_no BETWEEN 1 AND 20),
  bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  points INTEGER CHECK (points IN (0, 3, 10)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, match_id, innings, over_no)
);

CREATE INDEX IF NOT EXISTS predictions_match_over_idx
  ON predictions (match_id, innings, over_no);

CREATE TABLE IF NOT EXISTS over_results (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings INTEGER NOT NULL CHECK (innings >= 1),
  over_no INTEGER NOT NULL CHECK (over_no BETWEEN 1 AND 20),
  runs INTEGER NOT NULL CHECK (runs >= 0),
  scored_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, innings, over_no)
);
