import type { Card } from "../cards/schema.js";
import { deckIssues } from "../deck/analyze.js";
import { expand } from "../sim/decks.js";
import type { Cards } from "../sim/model.js";
import { isPlayable } from "../sim/session.js";

export const deckRefusal = (text: string, catalog: ReadonlyMap<string, Card>, cards: Cards): string | null => {
  const numbers = expand(text);
  const found = numbers.flatMap((no) => catalog.get(no) ?? []);
  if (found.length < numbers.length) return "Ada nomor kartu yang nggak dikenal.";
  if (deckIssues(found.map((card) => ({ ...card, count: 1 }))).length > 0) return "Deck ini belum sah. Cek dulu di halaman Deck.";
  return numbers.every((no) => isPlayable(cards, no)) ? null : "Deck ini punya kartu yang efeknya belum didukung.";
};
