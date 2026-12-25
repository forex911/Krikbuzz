CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  team_a TEXT NOT NULL,
  team_b TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'finished')),
  last_seq INTEGER NOT NULL DEFAULT 0 CHECK (last_seq >= 0)
);

CREATE TABLE IF NOT EXISTS balls (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq > 0),
  innings INTEGER NOT NULL CHECK (innings >= 1),
  over_no INTEGER NOT NULL CHECK (over_no BETWEEN 1 AND 20),
  ball_no INTEGER NOT NULL CHECK (ball_no BETWEEN 1 AND 6),
  batter TEXT NOT NULL,
  non_striker TEXT NOT NULL,
  bowler TEXT NOT NULL,
  runs_bat INTEGER NOT NULL CHECK (runs_bat >= 0),
  extras INTEGER NOT NULL CHECK (extras >= 0),
  extra_type TEXT CHECK (extra_type IN ('wide', 'noball')),
  is_wicket BOOLEAN NOT NULL,
  wicket_type TEXT CHECK (wicket_type IN ('bowled', 'caught', 'lbw', 'runout', 'stumped')),
  innings_runs INTEGER NOT NULL CHECK (innings_runs >= 0),
  innings_wickets INTEGER NOT NULL CHECK (innings_wickets BETWEEN 0 AND 10),
  innings_legal_balls INTEGER NOT NULL CHECK (innings_legal_balls BETWEEN 0 AND 120),
  commentary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq),
  CHECK (
    (is_wicket = false AND wicket_type IS NULL) OR
    (is_wicket = true AND wicket_type IS NOT NULL)
  ),
  CHECK (
    extra_type IS NULL OR
    is_wicket = false OR
    (extra_type = 'wide' AND wicket_type IN ('runout', 'stumped')) OR
    (extra_type = 'noball' AND wicket_type = 'runout')
  )
);

INSERT INTO matches (id, title, team_a, team_b, status, last_seq)
VALUES ('demo', 'Mumbai Mavericks vs Delhi Capitals — Live Demo', 'MUM', 'DEL', 'live', 0)
ON CONFLICT (id) DO NOTHING;
