CREATE TABLE IF NOT EXISTS battles (
  id TEXT PRIMARY KEY,
  format TEXT NOT NULL,
  player_a_id TEXT NOT NULL,
  player_b_id TEXT NOT NULL,
  score_a INTEGER NOT NULL,
  score_b INTEGER NOT NULL,
  winner_slot TEXT,
  is_draw INTEGER NOT NULL DEFAULT 0,
  rated INTEGER NOT NULL DEFAULT 1,
  reason TEXT NOT NULL,
  rating_a_before REAL NOT NULL,
  rating_a_after REAL NOT NULL,
  rating_a_delta INTEGER NOT NULL,
  rating_a_provisional_before INTEGER NOT NULL,
  rating_a_provisional_after INTEGER NOT NULL,
  rating_a_rated_games INTEGER NOT NULL,
  rating_b_before REAL NOT NULL,
  rating_b_after REAL NOT NULL,
  rating_b_delta INTEGER NOT NULL,
  rating_b_provisional_before INTEGER NOT NULL,
  rating_b_provisional_after INTEGER NOT NULL,
  rating_b_rated_games INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL,
  review_json TEXT NOT NULL DEFAULT '[]',
  FOREIGN KEY (player_a_id) REFERENCES users (id) ON DELETE CASCADE,
  FOREIGN KEY (player_b_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_battles_player_a_ended ON battles (player_a_id, ended_at DESC);
CREATE INDEX IF NOT EXISTS idx_battles_player_b_ended ON battles (player_b_id, ended_at DESC);
