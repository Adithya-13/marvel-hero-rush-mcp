import type { Card } from "../../src/cards/schema.js";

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

export const logout = async (): Promise<void> => {
  await fetch("/logout", { method: "POST" });
};
