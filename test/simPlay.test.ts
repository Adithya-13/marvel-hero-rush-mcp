import { describe, expect, it } from "vitest";
import { decide } from "../src/sim/bot.js";
import catalog from "../data/cards.json" with { type: "json" };
import type { Card as CatalogCard } from "../src/cards/schema.js";
import { toCards } from "../src/sim/cards.js";
import { deckById } from "../src/sim/decks.js";
import { SLOTS, type Side } from "../src/sim/model.js";
import { begin, choose, newState, type Session } from "../src/sim/session.js";
import { NO_PLAN, autoAnswer, modeOf, openingDraft, optionsAt, press, tableOf, tapGoal, tapSpot, type Draft, type Outcome, type Plan } from "../web/src/play/play.js";
import { spotsOf } from "../web/src/play/spots.js";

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
