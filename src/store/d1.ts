import type { D1Database } from "@cloudflare/workers-types";
import type { CardList } from "../deck/schema.js";
import type { GameSummary, SavedGame } from "../game/schema.js";
import type { LoggedMatch, Match } from "../match/schema.js";

export type CollectionChange = { cardNo: string; delta: number };
export type Store = { db: D1Database; userId: string };
export type Owned = { cardNo: string; quantity: number };

export const rememberUser = async (db: D1Database, userId: string, displayName: string): Promise<void> => {
  await db
    .prepare(
      "INSERT INTO users (user_id, display_name) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET display_name = excluded.display_name",
    )
    .bind(userId, displayName)
    .run();
};

export const accountOf = async (db: D1Database, loginId: string): Promise<string> =>
  (await db.prepare("SELECT user_id FROM account_links WHERE login_id = ?").bind(loginId).first<string>("user_id")) ?? loginId;

export const listCollection = async ({ db, userId }: Store): Promise<Owned[]> => {
  const { results } = await db
    .prepare("SELECT card_no AS cardNo, quantity FROM collection WHERE user_id = ? ORDER BY card_no")
    .bind(userId)
    .all<Owned>();
  return results;
};

export const changeCollection = async ({ db, userId }: Store, changes: CollectionChange[]): Promise<void> => {
  const statements = changes.flatMap(({ cardNo, delta }) => [
    db.prepare("INSERT OR IGNORE INTO collection (user_id, card_no, quantity) VALUES (?, ?, 0)").bind(userId, cardNo),
    db.prepare("UPDATE collection SET quantity = quantity + ? WHERE user_id = ? AND card_no = ?").bind(delta, userId, cardNo),
  ]);
  await db.batch([...statements, db.prepare("DELETE FROM collection WHERE user_id = ? AND quantity = 0").bind(userId)]);
};

export const setCollection = async ({ db, userId }: Store, items: Owned[]): Promise<void> => {
  await db.batch(
    items.map(({ cardNo, quantity }) =>
      quantity === 0
        ? db.prepare("DELETE FROM collection WHERE user_id = ? AND card_no = ?").bind(userId, cardNo)
        : db
            .prepare(
              "INSERT INTO collection (user_id, card_no, quantity) VALUES (?, ?, ?) ON CONFLICT(user_id, card_no) DO UPDATE SET quantity = excluded.quantity",
            )
            .bind(userId, cardNo, quantity),
    ),
  );
};

export const saveDeck = async ({ db, userId }: Store, { name, entries }: CardList): Promise<void> => {
  await db
    .prepare(
      "INSERT INTO decks (user_id, name, entries) VALUES (?, ?, ?) ON CONFLICT(user_id, name) DO UPDATE SET entries = excluded.entries, updated_at = CURRENT_TIMESTAMP",
    )
    .bind(userId, name, JSON.stringify(entries))
    .run();
};

export const replaceDeck = async ({ db, userId }: Store, previousName: string | null, { name, entries }: CardList): Promise<void> => {
  const upsert = db
    .prepare(
      "INSERT INTO decks (user_id, name, entries) VALUES (?, ?, ?) ON CONFLICT(user_id, name) DO UPDATE SET entries = excluded.entries, updated_at = CURRENT_TIMESTAMP",
    )
    .bind(userId, name, JSON.stringify(entries));
  const removal = db.prepare("DELETE FROM decks WHERE user_id = ? AND name = ?").bind(userId, previousName);
  await db.batch(previousName !== null && previousName !== name ? [removal, upsert] : [upsert]);
};

export const deleteDeck = async ({ db, userId }: Store, name: string): Promise<void> => {
  await db.prepare("DELETE FROM decks WHERE user_id = ? AND name = ?").bind(userId, name).run();
};

export const listDecks = async ({ db, userId }: Store): Promise<CardList[]> => {
  const { results } = await db
    .prepare("SELECT name, entries FROM decks WHERE user_id = ? ORDER BY name")
    .bind(userId)
    .all<{ name: string; entries: string }>();
  return results.map(({ name, entries }) => ({ name, entries: JSON.parse(entries) as CardList["entries"] }));
};

export const addMatch = async ({ db, userId }: Store, match: Match): Promise<void> => {
  await db
    .prepare(
      "INSERT INTO matches (user_id, played_on, deck_name, opponent_deck, went_first, result, outcome, key_mistake, stuck_cards, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      userId,
      match.playedOn,
      match.deckName,
      match.opponentDeck,
      match.wentFirst ? 1 : 0,
      match.result === "draw" ? "loss" : match.result,
      match.result,
      match.keyMistake,
      JSON.stringify(match.stuckCards),
      match.notes,
    )
    .run();
};

export const listMatches = async ({ db, userId }: Store): Promise<LoggedMatch[]> => {
  const { results } = await db
    .prepare(
      "SELECT id, played_on AS playedOn, deck_name AS deckName, opponent_deck AS opponentDeck, went_first AS wentFirst, COALESCE(outcome, result) AS result, key_mistake AS keyMistake, stuck_cards AS stuckCards, notes FROM matches WHERE user_id = ? ORDER BY played_on DESC, id DESC",
    )
    .bind(userId)
    .all<Omit<LoggedMatch, "wentFirst" | "stuckCards"> & { wentFirst: number; stuckCards: string }>();
  return results.map((row) => ({
    ...row,
    wentFirst: row.wentFirst === 1,
    stuckCards: JSON.parse(row.stuckCards) as string[],
  }));
};

export const deleteMatch = async ({ db, userId }: Store, id: number): Promise<void> => {
  await db.prepare("DELETE FROM matches WHERE user_id = ? AND id = ?").bind(userId, id).run();
};

export const keptGames = 100;

export const saveGame = async ({ db, userId }: Store, game: SavedGame): Promise<void> => {
  await db.batch([
    db
      .prepare(
        "INSERT INTO games (user_id, id, my_deck, foe_deck, outcome, my_points, foe_points, turns, went_first, record) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, id) DO UPDATE SET outcome = excluded.outcome, my_points = excluded.my_points, foe_points = excluded.foe_points, turns = excluded.turns, record = excluded.record",
      )
      .bind(userId, game.id, game.myDeck, game.foeDeck, game.outcome, game.myPoints, game.foePoints, game.turns, game.wentFirst ? 1 : 0, JSON.stringify(game.record)),
    db
      .prepare("DELETE FROM games WHERE user_id = ? AND id NOT IN (SELECT id FROM games WHERE user_id = ? ORDER BY played_at DESC, id LIMIT ?)")
      .bind(userId, userId, keptGames),
  ]);
};

const summaryColumns =
  "id, played_at AS playedAt, my_deck AS myDeck, foe_deck AS foeDeck, outcome, my_points AS myPoints, foe_points AS foePoints, turns, went_first AS wentFirst, json_extract(record, '$.seat') IS NOT NULL AS online";
type SummaryRow = Omit<GameSummary, "wentFirst" | "online"> & { wentFirst: number; online: number };
const toSummary = (row: SummaryRow): GameSummary => ({ ...row, wentFirst: row.wentFirst === 1, online: row.online === 1 });

export const listGames = async ({ db, userId }: Store): Promise<GameSummary[]> => {
  const { results } = await db
    .prepare(`SELECT ${summaryColumns} FROM games WHERE user_id = ? ORDER BY played_at DESC, id`)
    .bind(userId)
    .all<SummaryRow>();
  return results.map(toSummary);
};

export const findGame = async ({ db, userId }: Store, id: string): Promise<(GameSummary & Pick<SavedGame, "record">) | null> => {
  const row = await db
    .prepare(`SELECT ${summaryColumns}, record FROM games WHERE user_id = ? AND id = ?`)
    .bind(userId, id)
    .first<SummaryRow & { record: string }>();
  return row ? { ...toSummary(row), record: JSON.parse(row.record) as SavedGame["record"] } : null;
};

export const deleteGame = async ({ db, userId }: Store, id: string): Promise<void> => {
  await db.prepare("DELETE FROM games WHERE user_id = ? AND id = ?").bind(userId, id).run();
};
