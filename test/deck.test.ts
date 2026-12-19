import { describe, expect, it } from "vitest";
import { deckStats, resolveDeck, validateDeck } from "../src/deck/analyze.js";
import { chanceOfAtLeastOne, chanceWithFullMulligan, simulateChance } from "../src/deck/probability.js";
import { missingAsText, missingOf } from "../web/src/deck.js";
import { catalog, legalDeck } from "./fixtures.js";

const cards = resolveDeck(legalDeck, catalog);

describe("deck analysis", () => {
  it("accepts a legal deck", () => {
    expect(validateDeck(cards)).toEqual([]);
  });

  it("counts levels and counter callers", () => {
    expect(deckStats(cards)).toMatchObject({
      levels: { Lv1: 12, Lv2: 11, Lv3: 9, Lv4: 9, Lv5: 9 },
      counterCallers: 6,
    });
  });

  it("flags illegal decks", () => {
    expect(validateDeck(cards.map((card) => ({ ...card, count: 4 }))).length).toBeGreaterThan(0);
  });
});

describe("cards missing from the collection", () => {
  const [first, second, third] = cards;
  if (!first || !second || !third) throw new Error("fixture deck too small");
  const deck = [
    { ...first, count: 3 },
    { ...second, count: 2 },
    { ...third, count: 1 },
  ];
  const owned = new Map([
    [first.cardNo, 1],
    [second.cardNo, 5],
  ]);

  it("lists only what is short and by how many", () => {
    expect(missingOf(deck, owned).map(({ cardNo, count }) => [cardNo, count])).toEqual([
      [first.cardNo, 2],
      [third.cardNo, 1],
    ]);
  });

  it("writes one line per missing card", () => {
    const lines = missingAsText(missingOf(deck, owned)).split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(new RegExp(`^2x .+ \\(${first.cardNo}\\)$`));
  });
});

describe("probability", () => {
  it("matches the exact hypergeometric value", () => {
    expect(chanceOfAtLeastOne(50, 1, 10)).toBeCloseTo(0.2, 10);
    expect(chanceOfAtLeastOne(50, 3, 10)).toBeCloseTo(1 - 59280 / 117600, 10);
  });

  it("exact mulligan formula matches simulation", () => {
    const deck = Array.from({ length: 50 }, (_, index) => index < 3);
    const simulated = simulateChance(deck, { isWanted: Boolean, openingHand: 6, extraSeen: 9, mulligan: true }, 200_000, 3);
    expect(simulated).toBeCloseTo(chanceWithFullMulligan(50, 3, 6, 9), 2);
  });

  it("simulation converges to the exact value without mulligan", () => {
    const deck = Array.from({ length: 50 }, (_, index) => index < 3);
    const simulated = simulateChance(deck, { isWanted: Boolean, openingHand: 6, extraSeen: 9, mulligan: false }, 100_000, 7);
    expect(simulated).toBeCloseTo(chanceOfAtLeastOne(50, 3, 15), 2);
  });
});
