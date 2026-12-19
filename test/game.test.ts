import { afterEach, describe, expect, it, vi } from "vitest";
import catalog from "../data/cards.json" with { type: "json" };
import type { Card } from "../src/cards/schema.js";
import { cardNumbersIn, savedGameSchema } from "../src/game/schema.js";
import { quick } from "../src/sim/bot.js";
import { toCards } from "../src/sim/cards.js";
import { DECKS } from "../src/sim/decks.js";
import { begin, choose, isPlayable, newState, replay, type GameRecord } from "../src/sim/session.js";
import type { Catalog } from "../web/src/data.js";
import { sampleDecks, sortDecks } from "../web/src/play/decks.js";
import { botChoice, effort, levelOf, levels } from "../web/src/play/levels.js";
import { finishedGame, readGame, storeGame } from "../web/src/play/saved.js";

const all = catalog as Card[];
const cards = toCards(all);
const site: Catalog = { cards: all, byNumber: new Map(all.map((card) => [card.cardNo, card])), series: [] };
const [control, doom] = sampleDecks;
if (!control || !doom) throw new Error("sample decks missing");

const playOut = (seed: number): GameRecord => {
  const setup = { seed, decks: [control.text, doom.text] as [string, string], names: ["Lu", "Bot"] as [string, string], first: 0 as const };
  const session = begin(newState(setup), cards);
  const choices: { id: string }[] = [];
  while (session.decision) {
    const id = quick(session, seed + choices.length);
    choose(session, id);
    choices.push({ id });
  }
  return { setup, choices };
};

describe("saved games", () => {
  const record = playOut(11);
  const saved = finishedGame({ id: "tes-12345678", myDeck: control.name, foeDeck: doom.name, record }, cards);

  it("summarises a finished game from its record", () => {
    const { winner, players, turn } = replay(record, cards).game.state;
    expect(saved.outcome).toBe(winner === 0 ? "win" : winner === 1 ? "loss" : "draw");
    expect([saved.myPoints, saved.foePoints, saved.turns]).toEqual([players[0].points, players[1].points, turn]);
  });

  it("passes the server check and survives a round trip", () => {
    const parsed = savedGameSchema.parse(JSON.parse(JSON.stringify(saved)));
    expect(replay(parsed.record, cards).decision).toBeNull();
  });

  it("refuses deck text that is not a card list", () => {
    const broken = { ...saved, record: { ...record, setup: { ...record.setup, decks: ["<script>", doom.text] } } };
    expect(savedGameSchema.safeParse(broken).success).toBe(false);
  });

  it("reads card numbers out of deck text", () => {
    expect(cardNumbersIn("SD03-016x2 BP01-077x1")).toEqual(["SD03-016", "BP01-077"]);
  });
});

describe("bot levels", () => {
  const { setup } = playOut(3);
  const stubStorage = (stored: string | null) => {
    const values = new Map(stored === null ? [] : [["mhr-game", stored]]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    });
  };
  afterEach(() => void vi.unstubAllGlobals());

  it.each(levels.map(({ id }) => id))("picks a legal move on %s", (level) => {
    const session = begin(newState(setup), cards);
    for (let moves = 0; moves < 12 && session.decision; moves++) {
      const id = botChoice(session, level, moves);
      expect(session.decision.options.map((option) => option.id)).toContain(id);
      choose(session, id);
    }
  });

  it("thinks harder on every next level", () => {
    const work = levels.map(({ id }) => effort[id].rollouts * effort[id].horizon * effort[id].width);
    expect(work).toEqual([...work].sort((left, right) => left - right));
  });

  it("falls back to normal for games stored before levels existed", () => {
    expect([levelOf(undefined), levelOf("ngawur"), levelOf("serius")]).toEqual(["normal", "normal", "serius"]);
    stubStorage(JSON.stringify({ id: "tes-12345678", myDeck: "A", foeDeck: "B", record: { setup, choices: [] } }));
    expect(readGame()?.level).toBe("normal");
  });

  it("keeps the level with the stored game but out of the saved record", () => {
    stubStorage(null);
    const record = playOut(3);
    const game = { id: "tes-12345678", myDeck: "A", foeDeck: "B", level: "serius" as const, record };
    storeGame(game);
    expect(readGame()).toEqual(game);
    expect(finishedGame(game, cards)).not.toHaveProperty("level");
  });
});

describe("decks the bot can play", () => {
  it("knows every card in the sample decks", () => {
    const numbers = DECKS.flatMap((deck) => cardNumbersIn(deck.cards));
    expect(numbers.filter((cardNo) => !isPlayable(cards, cardNo))).toEqual([]);
  });

  it("counts cards without any effect text as known", () => {
    const plain = all.filter((card) => !card.effect.id && !card.effect.en).map((card) => card.cardNo);
    expect(plain.length).toBeGreaterThan(0);
    expect(plain.every((cardNo) => isPlayable(cards, cardNo))).toBe(true);
  });

  it("splits a player's decks into ready and blocked", () => {
    const entries = control.text.split(" ").map((entry) => ({ cardNo: entry.slice(0, -2), count: Number(entry.slice(-1)) }));
    const { ready, blocked } = sortDecks(
      [
        { name: "Siap", entries },
        { name: "Belum", entries: [{ cardNo: "ZZ99-001", count: 3 }] },
      ],
      site,
      cards,
    );
    expect(ready.map((deck) => [deck.name, deck.text])).toEqual([["Siap", control.text]]);
    expect(blocked.map((deck) => [deck.name, deck.unknown.length, deck.problems.length > 0])).toEqual([["Belum", 1, true]]);
  });
});
