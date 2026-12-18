import type { Card, Color } from "../cards/schema.js";

export type CardFilter = {
  query?: string | undefined;
  color?: Color | undefined;
  level?: number | undefined;
  series?: string | undefined;
};

const searchableText = (card: Card): string =>
  [card.cardNo, ...Object.values(card.name), ...card.traits, ...Object.values(card.effect)].join(" ");

const normalize = (text: string): string => text.toLowerCase().replace(/\s*&\s*/g, "&");

export const matchesFilter = (card: Card, { query, color, level, series }: CardFilter): boolean => {
  const haystack = normalize(searchableText(card));
  const terms = normalize(query ?? "").split(/\s+/).filter(Boolean);
  return (
    terms.every((term) => haystack.includes(term)) &&
    (color === undefined || card.color === color) &&
    (level === undefined || card.level === level) &&
    (series === undefined || card.series.toUpperCase() === series.toUpperCase())
  );
};

export const searchCards = (catalog: Card[], filter: CardFilter): Card[] =>
  catalog.filter((card) => matchesFilter(card, filter));

export const unknownCardNumbers = (catalog: Card[], cardNumbers: string[]): string[] => {
  const known = new Set(catalog.map((card) => card.cardNo));
  return cardNumbers.filter((cardNo) => !known.has(cardNo));
};
