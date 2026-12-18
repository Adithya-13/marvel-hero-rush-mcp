CREATE TABLE collection_by_user (
  user_id TEXT NOT NULL,
  card_no TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity >= 0),
  PRIMARY KEY (user_id, card_no)
);

INSERT INTO collection_by_user (user_id, card_no, quantity) SELECT 'unclaimed', card_no, quantity FROM collection;

DROP TABLE collection;

ALTER TABLE collection_by_user RENAME TO collection;

CREATE TABLE decks_by_user (
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  entries TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, name)
);

INSERT INTO decks_by_user (user_id, name, entries, updated_at) SELECT 'unclaimed', name, entries, updated_at FROM decks;

DROP TABLE decks;

ALTER TABLE decks_by_user RENAME TO decks;

ALTER TABLE matches ADD COLUMN user_id TEXT NOT NULL DEFAULT 'unclaimed';

CREATE INDEX matches_by_user ON matches (user_id, played_on);
