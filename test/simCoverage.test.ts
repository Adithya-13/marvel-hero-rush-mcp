import { expect, it } from "vitest";
import catalog from "../data/cards.json" with { type: "json" };
import type { Card as CatalogCard } from "../src/cards/schema.js";
import { toCards } from "../src/sim/cards.js";
import { isPlayable } from "../src/sim/session.js";

it("knows the effect of every card in the catalog", () => {
  const cards = toCards(catalog as CatalogCard[]);
  expect([...cards.keys()].filter((no) => !isPlayable(cards, no))).toEqual([]);
});
