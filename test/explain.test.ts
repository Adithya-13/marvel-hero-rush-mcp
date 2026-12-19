import { expect, it } from "vitest";
import catalog from "../data/cards.json" with { type: "json" };
import type { Card } from "../src/cards/schema.js";
import { simpleOf } from "../src/cards/explain.js";
import { toCards } from "../src/sim/cards.js";

const cards = toCards(catalog as Card[]);

it("explains every card that has an effect", () => {
  expect([...cards.values()].filter(({ no, text }) => text !== "" && simpleOf(no).length === 0).map(({ no }) => no)).toEqual([]);
});
