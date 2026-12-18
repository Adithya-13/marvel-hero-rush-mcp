import { describe, expect, it } from "vitest";
import { practiceHand } from "../src/deck/hand.js";

const deck = Array.from({ length: 50 }, (_, index) => index);

describe("practice hand", () => {
  it("never duplicates or loses cards through a full mulligan", () => {
    const result = practiceHand(deck, { seed: 5, handSize: 6, replacePositions: [1, 2, 3, 4, 5, 6], upcoming: 44 });
    expect(new Set([...result.hand, ...result.upcoming]).size).toBe(50);
    expect(result.hand.some((card) => result.replaced.includes(card))).toBe(false);
  });
});
