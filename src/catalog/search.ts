import type { Card, Color } from "../cards/schema.js";

const mechanics = {
  counter: /COUNTER/,
  block: /BLOCK/,
  unique: /UNIQUE/,
  extra: /DOUBLE ATTACK|ASSAULT|AIR[ -]STRIKE|AIR-ATTACK|ONSLAUGHT/,
  attach: /\battach|pasang/i,
  draw: /\bdraws?\b/i,
  retreat: /\bretreat (?:up to )?\d* ?(?:of )?your opponent/i,
  prune: /\bprune/i,
  none: /^$/,
} as const;
export type Mechanic = keyof typeof mechanics;

export type CardFilter = {
  query?: string | undefined;
  color?: Color | undefined;
  level?: number | undefined;
  series?: string | undefined;
  mechanic?: Mechanic | undefined;
};

const searchableText = (card: Card): string =>
  [card.cardNo, ...Object.values(card.name), ...card.traits, ...Object.values(card.effect)].join(" ");

const rulesText = (card: Card): string => (card.effect.en || card.effect.id || "").replace(/^(?:-|\[AUTO\])$/, "").trim();

const normalize = (text: string): string => text.toLowerCase().replace(/\s*&\s*/g, "&");

export const matchesFilter = (card: Card, { query, color, level, series, mechanic }: CardFilter): boolean => {
  const haystack = normalize(searchableText(card));
  const terms = normalize(query ?? "").split(/\s+/).filter(Boolean);
  return (
    terms.every((term) => haystack.includes(term)) &&
    (color === undefined || card.color === color) &&
    (level === undefined || card.level === level) &&
    (mechanic === undefined || mechanics[mechanic].test(rulesText(card))) &&
    (series === undefined || card.series.toUpperCase() === series.toUpperCase())
  );
};

export const searchCards = (catalog: Card[], filter: CardFilter): Card[] =>
  catalog.filter((card) => matchesFilter(card, filter));

const characterName = (card: Card): string => (card.name.en ?? card.name.id ?? card.cardNo).replace(/[[(].*?[\])]/g, "").trim().toLowerCase();

export const otherVersions = (catalog: Card[], card: Card): Card[] =>
  catalog.filter((other) => other.cardNo !== card.cardNo && characterName(other) === characterName(card));

export const unknownCardNumbers = (catalog: Card[], cardNumbers: string[]): string[] => {
  const known = new Set(catalog.map((card) => card.cardNo));
  return cardNumbers.filter((cardNo) => !known.has(cardNo));
};
