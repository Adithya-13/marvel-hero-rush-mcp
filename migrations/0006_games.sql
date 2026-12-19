CREATE TABLE games (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  played_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  my_deck TEXT NOT NULL,
  foe_deck TEXT NOT NULL,
  outcome TEXT NOT NULL,
  my_points INTEGER NOT NULL,
  foe_points INTEGER NOT NULL,
  turns INTEGER NOT NULL,
  went_first INTEGER NOT NULL,
  record TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);

CREATE INDEX games_recent ON games (user_id, played_at DESC);
