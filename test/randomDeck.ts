import catalog from "../data/cards.json" with { type: "json" };
import type { Card as CatalogCard } from "../src/cards/schema.js";
import { toCards } from "../src/sim/cards.js";

const cards = toCards(catalog as CatalogCard[]);
const pool = [...cards.keys()].sort();

const noise = (seed: number): (() => number) => {
  let value = seed | 0;
  return () => {
    value = (Math.imul(value, 1103515245) + 12345) | 0;
    return ((value >>> 16) & 0x7fff) / 0x8000;
  };
};
export const randomDeck = (seed: number): string => {
  const rnd = noise(seed);
  const low = pool.filter((no) => (cards.get(no)?.level ?? 9) <= 3);
  const high = pool.filter((no) => (cards.get(no)?.level ?? 0) > 3);
  const picks = Array.from({ length: 25 }, (_, i) => {
    const from = i % 5 < 3 ? low : high;
    return from[Math.floor(rnd() * from.length)] ?? pool[0];
  });
  return [...new Set(picks)].map((no) => `${no}x2`).join(" ");
};
