import type { Card, Color } from "../../src/cards/schema.js";
import { deckIssues, deckRules, totalCount, type DeckCard, type DeckIssue } from "../../src/deck/analyze.js";
import type { CardList } from "../../src/deck/schema.js";
import type { Catalog, Quantities } from "./data.js";
import { cardName, colorLabel } from "./text.js";

export type Counts = ReadonlyMap<string, number>;

export const countsOf = (deck: CardList): Counts => new Map(deck.entries.map(({ cardNo, count }) => [cardNo, count]));

export const entriesOf = (counts: Counts): CardList["entries"] => [...counts].map(([cardNo, count]) => ({ cardNo, count }));

export const cardsIn = (counts: Counts, catalog: Catalog): DeckCard[] =>
  [...counts]
    .flatMap(([cardNo, count]) => {
      const card = catalog.byNumber.get(cardNo);
      return card ? [{ ...card, count }] : [];
    })
    .sort((left, right) => (left.level ?? 0) - (right.level ?? 0) || left.cardNo.localeCompare(right.cardNo));

export const pileOf = (cards: DeckCard[]): Card[] => cards.flatMap((card) => Array<Card>(card.count).fill(card));

export const missingOf = (cards: DeckCard[], owned: Quantities): DeckCard[] =>
  cards.flatMap((card) => {
    const short = card.count - (owned.get(card.cardNo) ?? 0);
    return short > 0 ? [{ ...card, count: short }] : [];
  });

export const missingAsText = (missing: DeckCard[]): string => missing.map((card) => `${card.count}x ${cardName(card)} (${card.cardNo})`).join("\n");

const describe = (issue: DeckIssue): string => {
  if (issue.kind === "size") {
    return issue.size < deckRules.size
      ? `Kurang ${deckRules.size - issue.size} kartu, harus pas ${deckRules.size}`
      : `Kelebihan ${issue.size - deckRules.size} kartu, harus pas ${deckRules.size}`;
  }
  if (issue.kind === "colors") return `Kebanyakan warna (${issue.colors.map(colorLabel).join(", ")}), maksimal ${deckRules.maxColors}`;
  return `${issue.name} ada ${issue.count} lembar, maksimal ${deckRules.maxPerName}`;
};

export const problemsOf = (cards: DeckCard[]): string[] => deckIssues(cards).map(describe);

export const sizeOf = totalCount;

export const colorsOf = (deck: CardList, catalog: Catalog): Color[] => [...new Set(cardsIn(countsOf(deck), catalog).flatMap((card) => card.color ?? []))];

export const averageLevel = (cards: DeckCard[]): number => (cards.length === 0 ? 0 : cards.reduce((sum, card) => sum + (card.level ?? 0) * card.count, 0) / totalCount(cards));

export const deckLink = (name: string): string => `#/deck/${encodeURIComponent(name)}`;

const lastDeckKey = "mhr-deck-terakhir";
export const lastDeck = (): string | null => {
  try {
    return localStorage.getItem(lastDeckKey);
  } catch {
    return null;
  }
};
export const rememberDeck = (name: string): void => {
  try {
    localStorage.setItem(lastDeckKey, name);
  } catch {
    return;
  }
};
