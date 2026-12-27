CREATE INDEX IF NOT EXISTS balls_match_innings_seq_idx
  ON balls (match_id, innings, seq);
