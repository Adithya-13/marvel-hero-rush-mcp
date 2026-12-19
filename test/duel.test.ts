import { describe, expect, it } from "vitest";
import catalog from "../data/cards.json" with { type: "json" };
import type { Card } from "../src/cards/schema.js";
import { toCards } from "../src/sim/cards.js";
import { DECKS } from "../src/sim/decks.js";
import { duelsFor, likelyRange, percent, playDuel, tallyOf, type Duel, type DuelResult, type Entrant } from "../src/sim/duel.js";
import { replay } from "../src/sim/session.js";

const cards = toCards(catalog as Card[]);
const [mine, foe] = DECKS.map(({ id, name, cards: text }): Entrant => ({ key: id, name, text })) as [Entrant, Entrant];
const result = (winner: 0 | 1 | null, first: 0 | 1): DuelResult => ({ foe: "x", winner, points: [0, 0], turns: 1, first, record: { setup: {} as Duel["setup"], choices: [] } });

describe("duel plan", () => {
  it("gives every opponent the same number of games and turns to go first", () => {
    const duels = duelsFor(mine, [foe, mine], 4, 10);
    expect(duels.map((duel) => [duel.foe, duel.setup.first])).toEqual([
      [foe.key, 0],
      [mine.key, 0],
      [foe.key, 1],
      [mine.key, 1],
      [foe.key, 0],
      [mine.key, 0],
      [foe.key, 1],
      [mine.key, 1],
    ]);
  });

  it("tells both sides apart when a deck meets itself", () => {
    const names = duelsFor(mine, [mine], 1, 1)[0]?.setup.names;
    expect(names?.[0]).not.toBe(names?.[1]);
  });
});

describe("duel", () => {
  it("plays to the end and replays to the same result", () => {
    const duel = duelsFor(mine, [foe], 1, 7)[0] as Duel;
    const played = playDuel(duel, cards);
    const { state } = replay(played.record, cards).game;
    expect(state.endReason).not.toBeNull();
    expect([state.winner, state.players[0].points, state.players[1].points, state.turn]).toEqual([played.winner, ...played.points, played.turns]);
    expect(playDuel(duel, cards)).toEqual(played);
  }, 60_000);
});

describe("duel numbers", () => {
  it("counts wins by who went first", () => {
    expect(tallyOf([result(0, 0), result(1, 0), result(0, 1), result(null, 1)])).toEqual({ played: 4, wins: 2, losses: 1, draws: 1, firstPlayed: 2, firstWins: 1, secondPlayed: 2, secondWins: 1 });
  });

  it("narrows the likely range with more games and never claims certainty early", () => {
    expect([likelyRange(0, 0), likelyRange(10, 20), likelyRange(50, 100), likelyRange(20, 20)]).toEqual([[0, 100], [30, 70], [40, 60], [84, 100]]);
    expect([percent(0, 0), percent(1, 3)]).toEqual([0, 33]);
  });
});
