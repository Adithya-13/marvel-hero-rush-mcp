import type { Card, Color } from "../src/cards/schema.js";
import type { CardList } from "../src/deck/schema.js";

const card = (index: number, color: Color, level: number, effect: string): Card => ({
  cardNo: `TS01-${String(index).padStart(3, "0")}`,
  series: "TS01",
  color,
  level,
  power: level * 1000,
  range: 1,
  traits: ["Sample"],
  rarities: ["C"],
  name: { en: `[Sample ${index}] Hero`, id: `[Contoh ${index}] Hero` },
  effect: { en: effect, id: effect },
  image: null,
});

export const catalog: Card[] = Array.from({ length: 20 }, (_, index) =>
  card(index + 1, index < 10 ? "blue" : "green", (index % 5) + 1, index < 2 ? "[COUNTER] Draw 1 card." : "[HIT&RUN]"),
);

export const legalDeck: CardList = {
  name: "Sample deck",
  entries: catalog.slice(0, 17).map(({ cardNo }, index) => ({ cardNo, count: index === 16 ? 2 : 3 })),
};

export const rules = "101. Deck construction\n303.1. Each player draws 6 cards\n";
