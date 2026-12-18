CREATE TABLE collection (
  card_no TEXT PRIMARY KEY,
  quantity INTEGER NOT NULL CHECK (quantity >= 0)
);

CREATE TABLE decks (
  name TEXT PRIMARY KEY,
  entries TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  played_on TEXT NOT NULL,
  deck_name TEXT NOT NULL,
  opponent_deck TEXT NOT NULL,
  went_first INTEGER NOT NULL CHECK (went_first IN (0, 1)),
  result TEXT NOT NULL CHECK (result IN ('win', 'loss')),
  notes TEXT NOT NULL DEFAULT ''
);
