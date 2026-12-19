import { describe, expect, it } from "vitest";
import catalog from "../data/cards.json" with { type: "json" };
import type { Card as CatalogCard } from "../src/cards/schema.js";
import { quick } from "../src/sim/bot.js";
import { toCards } from "../src/sim/cards.js";
import { BASE_LIMIT, SLOTS, type Side, type State } from "../src/sim/model.js";
import { begin, choose, cloneState, newState, replay, type GameRecord } from "../src/sim/session.js";
import { randomDeck } from "./randomDeck.js";

const cards = toCards(catalog as CatalogCard[]);
const GAMES = Number(process.env["SOAK_GAMES"] ?? 40);
const FIRST = Number(process.env["SOAK_FIRST"] ?? 1);

const everyUid = (state: State): number[] =>
  state.players.flatMap((p) => [...p.deck, ...p.hand, ...p.retreat, ...p.void, ...p.units.flatMap((u) => [u.card, ...u.attached])].map((c) => c.uid)).sort((a, b) => a - b);
const broken = (state: State, start: number[]): string | null => {
  if (everyUid(state).join() !== start.join()) return "kartu hilang atau dobel";
  for (const [side, p] of state.players.entries()) {
    if (p.units.some((u) => u.side !== side)) return "karakter di sisi yang salah";
    if (p.units.filter((u) => u.place === "BASE").length > BASE_LIMIT) return "BASE lebih dari 6";
    if (SLOTS.some((slot) => p.units.filter((u) => u.place === slot).length > 1)) return "dua karakter di satu slot";
    if (p.units.some((u) => u.faceDown && (u.attached.length > 0 || u.place !== "BASE"))) return "kartu tertutup nggak wajar";
    const strays = ([...p.deck, ...p.hand, ...p.retreat, ...p.void] as { owner: Side }[]).some((c) => c.owner !== side);
    if (strays) return "kartu di tumpukan orang lain";
  }
  return null;
};

const playGame = (seed: number): { record: GameRecord; problem: string | null; final: State } => {
  const setup = { seed, decks: [randomDeck(seed * 2), randomDeck(seed * 2 + 1)] as [string, string], names: ["A", "B"] as [string, string], first: (seed % 2) as Side };
  const session = begin(newState(setup), cards);
  const start = everyUid(session.game.state);
  const record: GameRecord = { setup, choices: [] };
  let problem: string | null = null;
  for (let guard = 0; session.decision && guard < 6000 && !problem; guard++) {
    const id = quick(session, seed);
    record.choices.push({ id });
    try {
      choose(session, id);
    } catch (reason) {
      problem = `error: ${reason instanceof Error ? reason.message : String(reason)}`;
    }
    problem ??= broken(session.game.state, start);
  }
  if (session.decision && !problem) problem = "game nggak selesai-selesai";
  return { record, problem, final: cloneState(session.game.state) };
};

describe("bot games with random decks", () => {
  it(`keeps the table legal over ${GAMES} games`, { timeout: 600_000 }, () => {
    const failures = Array.from({ length: GAMES }, (_, i) => FIRST + i).flatMap((seed) => {
      const { problem, record } = playGame(seed);
      return problem ? [`seed ${seed} langkah ${record.choices.length}: ${problem}`] : [];
    });
    expect(failures).toEqual([]);
  });

  it("replays to exactly the same table", () => {
    const { record, final } = playGame(FIRST);
    expect(cloneState(replay(record, cards).game.state)).toEqual(final);
  });
});
