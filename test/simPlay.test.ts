import { describe, expect, it } from "vitest";
import { decide, quick } from "../src/sim/bot.js";
import catalog from "../data/cards.json" with { type: "json" };
import type { Card as CatalogCard } from "../src/cards/schema.js";
import { toCards } from "../src/sim/cards.js";
import { deckById } from "../src/sim/decks.js";
import { SLOTS, type Side } from "../src/sim/model.js";
import { begin, choose, newState, type Session } from "../src/sim/session.js";
import { NO_PLAN, aimsOf, autoAnswer, modeOf, openingDraft, optionsAt, press, tableOf, tapGoal, tapSpot, type Draft, type Outcome, type Plan } from "../web/src/play/play.js";
import { spotsOf } from "../web/src/play/spots.js";
import { randomDeck } from "./randomDeck.js";
import { covered, onField, numbers, pow, reach, repeat, scene, side, unitOf, type SideSpec } from "./scene.js";

const cards = toCards(catalog as CatalogCard[]);
const BU = deckById("biru-ungu").cards;
const DOOM = deckById("doom").cards;
const ME: Side = 0;
const dice = (seed: number): (() => number) => {
  let value = seed;
  return () => ((value = (value * 48271) % 2147483647) - 1) / 2147483646;
};
const fresh = (seed: number): Session =>
  begin(newState({ seed, decks: seed % 2 ? [BU, DOOM] : [DOOM, BU], names: ["Lu", "Bot"], first: (seed % 4 < 2 ? 0 : 1) as Side, freeHand: ME }), cards);

const gestures = (s: Session, draft: Draft, plan: Plan): (() => Outcome | null)[] => {
  const { game, decision } = s;
  if (!decision) return [];
  const table = tableOf(game, decision, draft, ME);
  return [
    ...table.goals.map((goal) => () => tapGoal(game, decision, draft, ME, goal)),
    ...[...table.strong, ...table.soft, ...table.marked].map((spot) => () => tapSpot(game, decision, draft, ME, spot)),
    ...[...table.buttons, ...table.bubble, ...(table.tray?.options ?? []).map((o) => ({ act: `choose:${o.id}` }))].map((b) => () => press(game, decision, draft, plan, ME, b.act)),
  ];
};
const unreachable = (s: Session): string[] => {
  const { game, decision } = s;
  if (!decision || ["mulligan", "sacrifice", "arrange"].includes(decision.kind)) return [];
  const draft = openingDraft(game, decision, NO_PLAN, ME);
  const table = tableOf(game, decision, draft, ME);
  const pressed = new Set([...table.buttons.map((b) => b.act.slice(b.act.indexOf(":") + 1)), ...(table.tray?.options ?? []).map((o) => o.id)]);
  const spots = [...new Set(spotsOf(game.state).values())].filter((spot) => [...table.strong, ...table.soft].includes(spot));
  spots.forEach((spot) => optionsAt(game, decision, ME, spot).forEach((o) => pressed.add(o.id)));
  if (["place", "aim"].includes(modeOf(game, decision))) decision.options.filter((o) => table.goals.some((x) => x.place === o.slot)).forEach((o) => pressed.add(o.id));
  return decision.options.map((o) => o.id).filter((id) => !pressed.has(id));
};

const reachedByTaps = (s: Session): Set<string> => {
  const { game, decision } = s;
  const reached = new Set<string>();
  if (!decision) return reached;
  const seen = new Set<string>();
  const queue = [openingDraft(game, decision, NO_PLAN, ME)];
  for (let draft = queue.shift(); draft; draft = queue.shift()) {
    const key = JSON.stringify(draft);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const gesture of gestures(s, draft, NO_PLAN)) {
      const outcome = gesture();
      if (outcome && "move" in outcome) outcome.move.ids.forEach((id) => reached.add(id));
      else if (outcome) queue.push(outcome.draft);
    }
  }
  return reached;
};
const sameMeaning = (s: Session, id: string): string => {
  const option = s.decision?.options.find((o) => o.id === id);
  return option ? `${option.label}|${option.slot ?? ""}` : id;
};

describe("deck acak dari semua kartu", () => {
  it.each(Array.from({ length: Number(process.env["TAP_GAMES"] ?? 12) }, (_, i) => i + 1))("game %i: semua pilihan bisa dicapai lewat papan", { timeout: 120000 }, (seed) => {
    const s = begin(newState({ seed, decks: [randomDeck(seed * 2), randomDeck(seed * 2 + 1)], names: ["Lu", "Bot"], first: (seed % 2) as Side, freeHand: ME }), cards);
    const roll = dice(seed * 977);
    const missed: string[] = [];
    for (let guard = 0; s.decision && guard < 4000; guard++) {
      const { decision } = s;
      if (decision.side === ME && !["mulligan", "sacrifice", "arrange"].includes(decision.kind)) {
        const reached = new Set([...reachedByTaps(s)].map((id) => sameMeaning(s, id)));
        missed.push(...decision.options.filter((o) => !reached.has(sameMeaning(s, o.id))).map((o) => `${decision.kind}: ${decision.prompt} -> ${o.id} ${o.label}`));
      }
      const picked = roll() < 0.7 ? quick(s, guard) : decision.options[Math.floor(roll() * decision.options.length)]?.id;
      choose(s, picked ?? quick(s, guard));
    }
    expect([...new Set(missed)].slice(0, 8)).toEqual([]);
  });
});

describe("main langsung lewat kartu", () => {
  it.each(Array.from({ length: 24 }, (_, i) => i + 1))("game %i tamat cuma dengan klik kartu, slot dan tombol", { timeout: 60000 }, (seed) => {
    const s = fresh(seed);
    const roll = dice(seed * 977);
    let draft: Draft | null = null;
    let plan = NO_PLAN;
    for (let guard = 0; s.decision; guard++) {
      expect(guard).toBeLessThan(20000);
      const { decision, game } = s;
      if (decision.side !== ME) {
        choose(s, decide(s, { rollouts: 1, horizon: 1, width: 3, seed: guard }));
        draft = null;
        continue;
      }
      if (!draft) {
        const auto = autoAnswer(game, decision, plan, ME);
        if (auto) {
          plan = auto.plan;
          choose(s, auto.id);
          continue;
        }
        expect(unreachable(s)).toEqual([]);
        draft = openingDraft(game, decision, plan, ME);
      }
      const choices = gestures(s, draft, plan);
      expect(choices.length).toBeGreaterThan(0);
      const outcome = choices[Math.floor(roll() * choices.length)]?.();
      expect(outcome).not.toBeNull();
      if (outcome && "draft" in outcome) draft = outcome.draft;
      else if (outcome) {
        plan = outcome.move.plan;
        outcome.move.ids.forEach((id) => choose(s, id));
        draft = null;
      }
    }
    expect(s.game.state.endReason).not.toBeNull();
  });

  it("kartu yang ditaruh di WING kanan beneran jatuh di WING kanan", () => {
    const landed = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const s = fresh(seed);
      for (let guard = 0; s.decision && guard < 300 && s.game.state.turn < 4; guard++) {
        const { decision, game } = s;
        if (decision.side !== ME || decision.kind !== "action") {
          choose(s, decide(s, { rollouts: 1, horizon: 1, width: 2, seed: guard }));
          continue;
        }
        const spot = tableOf(game, decision, openingDraft(game, decision, NO_PLAN, ME), ME).strong.find((x) => x.startsWith("hand-"));
        const picked = spot && tapSpot(game, decision, openingDraft(game, decision, NO_PLAN, ME), ME, spot);
        const dropped = picked && "draft" in picked ? tapGoal(game, decision, picked.draft, ME, { mine: true, place: "WING_R" }) : null;
        if (!dropped || !("move" in dropped)) {
          choose(s, "selesai");
          continue;
        }
        const before = game.state.players[ME].units.some((u) => u.place === "WING_R");
        dropped.move.ids.forEach((id) => choose(s, id));
        const next = s.decision;
        const auto = next && autoAnswer(game, next, dropped.move.plan, ME);
        if (before || !auto) break;
        choose(s, auto.id);
        landed.add(SLOTS.find((slot) => slot === "WING_R" && game.state.players[ME].units.some((u) => u.place === slot)) ?? "hilang");
      }
    }
    expect([...landed]).toEqual(["WING_R"]);
  });
});

describe("geser kartu efek langsung ke targetnya", () => {
  const LOKI = "SD04-001";
  const held = (s: Session): string => `hand-${side(s, 0).hand.find((c) => c.no === LOKI)?.uid}`;
  const foe: SideSpec = { field: [{ no: "SD03-013", place: "FRONT" }, { no: "BP02-093", place: "WING_L" }, { no: "SD03-012", place: "BACK" }] };

  it("Loki bisa dipasang ke Human lawan, bukan ke Doombot", () => {
    const s = scene({ hand: [LOKI] }, foe);
    const aims = aimsOf(s, ME, held(s));
    const spot = (no: string): string => `unit-${unitOf(s, 1, no).card.uid}`;
    expect(aims.map((a) => a.spot).sort()).toEqual([spot("SD03-012"), spot("SD03-013")].sort());
    aims.find((a) => a.spot === spot("SD03-013"))?.ids.forEach((id) => choose(s, id));
    expect([reach(s, 1, "SD03-013"), pow(s, 1, "SD03-013"), numbers(unitOf(s, 1, "SD03-013").attached)]).toEqual([0, 4500, [LOKI]]);
  });

  it("nggak nawarin target kalau lawannya nggak ada yang Human", () => {
    const s = scene({ hand: [LOKI] }, { field: [{ no: "BP02-093", place: "FRONT" }] });
    expect(aimsOf(s, ME, held(s))).toEqual([]);
  });

  it("ngintip target nggak ngubah game aslinya", () => {
    const s = scene({ hand: [LOKI] }, foe);
    const before = JSON.stringify(s.game.state);
    aimsOf(s, ME, held(s));
    expect(JSON.stringify(s.game.state)).toBe(before);
    expect(s.decision?.kind).toBe("action");
  });
});

describe("bot nebak kartu tersembunyi", () => {
  it("nggak ngocok kartu lu yang lagi ditutup di sisi lawan ke deck lawan", () => {
    const s = scene({ hand: ["SD03-013", "SD03-014"], field: covered(2) }, { hand: ["SD03-013"], field: covered(3), deck: repeat("SD03-006", 3) });
    const stolen = side(s, 1).units[0];
    if (!stolen) throw new Error("Nggak ada kartu tertutup");
    const { state } = s.game;
    stolen.card = { uid: 5000, no: "SD03-011", owner: 0 };
    const again = begin(state, cards);
    Array.from({ length: 60 }, (_, seed) => decide(again, { rollouts: 4, horizon: 3, width: 6, seed }));
    expect(onField(again, 1, "SD03-011")).toBe(false);
  });
});
