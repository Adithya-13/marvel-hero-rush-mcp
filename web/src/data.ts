import type { Card } from "../../src/cards/schema.js";
import type { CardList } from "../../src/deck/schema.js";
import type { GameSummary, SavedGame } from "../../src/game/schema.js";
import type { LoggedMatch } from "../../src/match/schema.js";
import type { DeckPick } from "../../src/room/schema.js";
import type { NewMatch } from "../../src/web/matches.js";

export type Catalog = { cards: Card[]; byNumber: Map<string, Card>; series: string[] };
export type Account = { user: { name: string } | null; providers: string[] };

const get = async (path: string): Promise<Response> => {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response;
};

export const loadCatalog = async (): Promise<Catalog> => {
  const cards = (await (await get("/data/cards.json")).json()) as Card[];
  return {
    cards,
    byNumber: new Map(cards.map((card) => [card.cardNo, card])),
    series: [...new Set(cards.map((card) => card.series))].sort(),
  };
};

export const loadRules = async (): Promise<string> => (await get("/data/rules.txt")).text();

export const loadAccount = async (): Promise<Account> => (await (await get("/api/me")).json()) as Account;

export type Quantities = ReadonlyMap<string, number>;

export const loadCollection = async (): Promise<Quantities> => {
  const { cards } = (await (await get("/api/collection")).json()) as { cards: { cardNo: string; quantity: number }[] };
  return new Map(cards.map(({ cardNo, quantity }) => [cardNo, quantity]));
};

export const saveQuantities = async (items: { cardNo: string; quantity: number }[]): Promise<void> => {
  const response = await fetch("/api/collection", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  if (!response.ok) throw new Error(`collection: ${response.status}`);
};

let lastDeckSave: Promise<unknown> = Promise.resolve();

export const loadDecks = async (): Promise<CardList[]> => {
  await lastDeckSave;
  return ((await (await get("/api/decks")).json()) as { decks: CardList[] }).decks;
};

const putDeck = async (previousName: string | null, deck: CardList): Promise<"saved" | "taken"> => {
  const response = await fetch("/api/decks", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ previousName, deck }),
  });
  if (response.status === 409) return "taken";
  if (!response.ok) throw new Error(`decks: ${response.status}`);
  return "saved";
};

export const saveDeck = (previousName: string | null, deck: CardList): Promise<"saved" | "taken"> => {
  const saving = lastDeckSave.then(() => putDeck(previousName, deck));
  lastDeckSave = saving.catch(() => undefined);
  return saving;
};

export const removeDeck = async (name: string): Promise<void> => {
  const response = await fetch(`/api/decks/${encodeURIComponent(name)}`, { method: "DELETE" });
  if (!response.ok) throw new Error(`decks: ${response.status}`);
};

export const loadGames = async (): Promise<GameSummary[]> => ((await (await get("/api/games")).json()) as { games: GameSummary[] }).games;

export const loadGame = async (id: string): Promise<SavedGame | null> => {
  const response = await fetch(`/api/games/${encodeURIComponent(id)}`);
  if (response.status === 404 || response.status === 401) return null;
  if (!response.ok) throw new Error(`games: ${response.status}`);
  return ((await response.json()) as { game: SavedGame }).game;
};

export const saveGame = async (game: SavedGame): Promise<void> => {
  const response = await fetch("/api/games", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(game) });
  if (!response.ok) throw new Error(`games: ${response.status}`);
};

export const removeGame = async (id: string): Promise<void> => {
  const response = await fetch(`/api/games/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok) throw new Error(`games: ${response.status}`);
};

export const loadMatches = async (): Promise<LoggedMatch[]> => ((await (await get("/api/matches")).json()) as { matches: LoggedMatch[] }).matches;

export const saveMatch = async (match: NewMatch): Promise<void> => {
  const response = await fetch("/api/matches", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(match) });
  if (!response.ok) throw new Error(`matches: ${response.status}`);
};

export const removeMatch = async (id: number): Promise<void> => {
  const response = await fetch(`/api/matches/${id}`, { method: "DELETE" });
  if (!response.ok) throw new Error(`matches: ${response.status}`);
};

export const createRoom = async (pick: DeckPick): Promise<string> => {
  const response = await fetch("/api/rooms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pick) });
  if (response.status === 429) throw new Error("Kebanyakan bikin ruang. Tunggu semenit, terus coba lagi.");
  const answer = (await response.json()) as { code?: string; error?: string };
  if (!response.ok || !answer.code) throw new Error(answer.error ?? "Ruangnya gagal dibikin. Coba lagi.");
  return answer.code;
};

export const logout = async (): Promise<void> => {
  await fetch("/logout", { method: "POST" });
};
