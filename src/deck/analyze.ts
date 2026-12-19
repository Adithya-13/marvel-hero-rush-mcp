import type { Card } from "../cards/schema.js";
import type { CardList } from "./schema.js";

export const deckRules = { size: 50, maxColors: 2, maxPerName: 3, openingHand: 6 } as const;

export type DeckCard = Card & { count: number };

export const displayName = (card: Card): string => card.name.en ?? card.name.id ?? card.cardNo;

export const resolveDeck = (list: CardList, catalog: Card[]): DeckCard[] => {
  const byNumber = new Map(catalog.map((card) => [card.cardNo, card]));
  return list.entries.map(({ cardNo, count }) => {
    const card = byNumber.get(cardNo);
    if (!card) throw new Error(`Unknown card: ${cardNo}`);
    return { ...card, count };
  });
};

export const totalCount = (cards: DeckCard[]): number => cards.reduce((sum, card) => sum + card.count, 0);

const countBy = (cards: DeckCard[], keyOf: (card: DeckCard) => string): Record<string, number> =>
  cards.reduce<Record<string, number>>((totals, card) => {
    const key = keyOf(card);
    return { ...totals, [key]: (totals[key] ?? 0) + card.count };
  }, {});

export type DeckIssue =
  | { kind: "size"; size: number }
  | { kind: "colors"; colors: string[] }
  | { kind: "copies"; name: string; count: number };

export const deckIssues = (cards: DeckCard[]): DeckIssue[] => {
  const size = totalCount(cards);
  const colors = Object.keys(countBy(cards, (card) => card.color ?? "unknown"));
  const overLimit = Object.entries(countBy(cards, displayName)).filter(([, count]) => count > deckRules.maxPerName);
  return [
    ...(size === deckRules.size ? [] : [{ kind: "size" as const, size }]),
    ...(colors.length <= deckRules.maxColors ? [] : [{ kind: "colors" as const, colors }]),
    ...overLimit.map(([name, count]) => ({ kind: "copies" as const, name, count })),
  ];
};

const describeIssue = (issue: DeckIssue): string => {
  if (issue.kind === "size") return `size ${issue.size}, expected ${deckRules.size}`;
  if (issue.kind === "colors") return `too many colors: ${issue.colors.join(", ")}`;
  return `${issue.name}: ${issue.count} copies`;
};

export const validateDeck = (cards: DeckCard[]): string[] => deckIssues(cards).map(describeIssue);

export const hasCounterCall = (card: Card): boolean =>
  /^(\[COUNTER\]|COUNTER(?![-·]))/.test(card.effect.en ?? card.effect.id ?? "");

export const deckStats = (cards: DeckCard[]) => ({
  colors: countBy(cards, (card) => card.color ?? "unknown"),
  levels: countBy(cards, (card) => `Lv${card.level}`),
  ranges: countBy(cards, (card) => `R${card.range}`),
  counterCallers: totalCount(cards.filter(hasCounterCall)),
  strongLowLevel: totalCount(cards.filter((card) => (card.level ?? 0) <= 3 && (card.power ?? 0) >= 3000)),
});
