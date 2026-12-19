import type { Card } from "../../src/cards/schema.js";
import type { CardList } from "../../src/deck/schema.js";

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

export const loadDecks = async (): Promise<CardList[]> => ((await (await get("/api/decks")).json()) as { decks: CardList[] }).decks;

export const saveDeck = async (previousName: string | null, deck: CardList): Promise<"saved" | "taken"> => {
  const response = await fetch("/api/decks", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ previousName, deck }),
  });
  if (response.status === 409) return "taken";
  if (!response.ok) throw new Error(`decks: ${response.status}`);
  return "saved";
};

export const removeDeck = async (name: string): Promise<void> => {
  const response = await fetch(`/api/decks/${encodeURIComponent(name)}`, { method: "DELETE" });
  if (!response.ok) throw new Error(`decks: ${response.status}`);
};

export const logout = async (): Promise<void> => {
  await fetch("/logout", { method: "POST" });
};
