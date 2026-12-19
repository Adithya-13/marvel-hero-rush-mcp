import { describe, expect, it } from "vitest";
import catalog from "../data/cards.json" with { type: "json" };
import type { Card as CatalogCard } from "../src/cards/schema.js";
import { toCards } from "../src/sim/cards.js";
import { deckById } from "../src/sim/decks.js";
import { level, power, range, settle } from "../src/sim/engine.js";
import { type Card, type Decision, type Option, type Place, type Player, type Side, type State, type Unit } from "../src/sim/model.js";
import { begin, choose, newState, type Session } from "../src/sim/session.js";

type Placed = { no: string; place: Place; down?: boolean; attached?: string[]; placedTurn?: number };
type SideSpec = { hand?: string[]; field?: Placed[]; retreat?: string[]; void?: string[]; deck?: string[]; points?: number };

const cards = toCards(catalog as CatalogCard[]);
const BU = deckById("biru-ungu").cards;
const DOOM = deckById("doom").cards;
const FILLER = "SD03-012";
const repeat = (no: string, count: number): string[] => Array.from({ length: count }, () => no);
const covered = (count: number, no = FILLER): Placed[] => repeat(no, count).map((each) => ({ no: each, place: "BASE", down: true }));

const buildPlayer = (spec: SideSpec, side: Side, turn: number): Player => {
  const ids = { next: side * 1000 + 1 };
  const card = (no: string): Card => ({ uid: ids.next++, no, owner: side });
  const unit = (placed: Placed): Unit => ({
    card: card(placed.no),
    side,
    place: placed.place,
    faceDown: placed.down ?? false,
    attached: (placed.attached ?? []).map(card),
    placedTurn: placed.placedTurn ?? turn - 2,
    movedTurn: 0,
    attacks: 0,
    extraAttacks: 0,
    mods: [],
    autos: [],
  });
  return {
    name: `P${side}`,
    deck: (spec.deck ?? repeat(FILLER, 20)).map(card),
    hand: (spec.hand ?? []).map(card),
    retreat: (spec.retreat ?? []).map(card),
    void: (spec.void ?? []).map(card),
    units: (spec.field ?? []).map(unit),
    points: spec.points ?? 0,
  };
};

const scene = (mine: SideSpec, foe: SideSpec, extra: Partial<State> = {}): Session => {
  const turn = extra.turn ?? 3;
  const state: State = {
    ...newState({ seed: 1, decks: [BU, DOOM], names: ["P0", "P1"], first: 0 }),
    turn,
    phase: "action",
    players: [buildPlayer(mine, 0, turn), buildPlayer(foe, 1, turn)],
    ...extra,
  };
  settle({ state, cards, log: () => undefined });
  return begin(state, cards);
};
const attacking = (mine: SideSpec, foe: SideSpec, extra: Partial<State> = {}): Session => scene(mine, foe, { phase: "attack", ...extra });

const side = (session: Session, which: Side): Player => session.game.state.players[which];
const allCards = (session: Session): Card[] =>
  session.game.state.players.flatMap((p) => [...p.deck, ...p.hand, ...p.retreat, ...p.void, ...p.units.flatMap((u) => [u.card, ...u.attached])]);
const numbers = (list: Card[]): string[] => list.map((c) => c.no).sort();
const unitOf = (session: Session, which: Side, no: string): Unit => {
  const found = side(session, which).units.find((u) => u.card.no === no);
  if (!found) throw new Error(`${no} is not on the field of P${which}`);
  return found;
};
const onField = (session: Session, which: Side, no: string): boolean => side(session, which).units.some((u) => !u.faceDown && u.card.no === no);
const pow = (session: Session, which: Side, no: string): number => power(session.game, unitOf(session, which, no));
const reach = (session: Session, which: Side, no: string): number => range(session.game, unitOf(session, which, no));
const lv = (session: Session, which: Side, no: string): number => level(session.game, unitOf(session, which, no));

const decision = (session: Session): Decision | null => session.decision;
const options = (session: Session): Option[] => decision(session)?.options ?? [];
const offered = (session: Session, prefix: string, no?: string, suffix = ""): Option | undefined => {
  const known = new Map(allCards(session).map((c) => [c.uid, c.no]));
  return options(session).find((o) => o.id.startsWith(prefix) && o.id.endsWith(suffix) && (no === undefined || (o.uids ?? []).some((uid) => known.get(uid) === no)));
};
const take = (session: Session, prefix: string, no?: string, suffix = ""): void => {
  const found = offered(session, prefix, no, suffix);
  if (!found) throw new Error(`No option ${prefix} ${no ?? ""} ${suffix} in: ${decision(session)?.prompt} [${options(session).map((o) => o.id).join(", ")}]`);
  choose(session, found.id);
};
const prompts = (session: Session, no: string): boolean => decision(session)?.kind === "optional" && decision(session)?.source === no;
const PASSES: readonly string[] = ["selesai", "tetap", "tahan", "lewat"];
const passTurn = (session: Session): void => {
  const started = session.game.state.turn;
  while (session.decision && session.game.state.turn === started) {
    const pass = options(session).find((o) => PASSES.includes(o.id)) ?? options(session)[0];
    if (!pass) throw new Error("Nothing to pass with");
    choose(session, pass.id);
  }
};

describe("blue hand triggers", () => {
  it("BP01-063 prunes an enemy with Power 3500 or lower after its own side loses Power", () => {
    const s = scene({ hand: ["SD06-011"], field: [{ no: "SD06-016", place: "FRONT" }] }, { hand: ["BP01-063"], field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "panggil", "SD06-011");
    take(s, "WING_L");
    take(s, "pakai");
    expect(prompts(s, "BP01-063")).toBe(true);
    take(s, "pakai");
    take(s, "", "SD06-016");
    expect(numbers(side(s, 0).void)).toEqual(["SD06-016"]);
    expect(numbers(side(s, 1).void)).toEqual(["BP01-063"]);
  });

  it("BP01-063 stays quiet when every enemy has more than 3500", () => {
    const s = attacking({ field: [{ no: "PB02-012", place: "FRONT" }], retreat: ["SD03-013"] }, { hand: ["BP01-063"], field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "serang", "PB02-012", "FRONT");
    take(s, "pakai");
    expect(side(s, 1).void).toHaveLength(0);
    expect(numbers(side(s, 1).retreat)).toEqual(["SD03-012"]);
  });

  it("BP01-063 triggers when a continuous Power reduction grows", () => {
    const s = scene(
      { field: [{ no: "BP02-100", place: "BACK" }, { no: "SD03-006", place: "FRONT" }], retreat: ["SD03-013"] },
      { hand: ["BP01-063"], field: [{ no: "SD03-012", place: "BACK" }] },
    );
    expect(pow(s, 1, "SD03-012")).toBe(5000);
    take(s, "efek", "SD03-006");
    expect(pow(s, 1, "SD03-012")).toBe(4000);
    expect(prompts(s, "BP01-063")).toBe(true);
  });

  it("BP01-066 returns a Human of Lv4 or below that lost the fight", () => {
    const s = attacking({ field: [{ no: "SD03-012", place: "FRONT" }] }, { hand: ["BP01-066"], field: [{ no: "SD03-013", place: "FRONT" }] });
    take(s, "serang", "SD03-012", "FRONT");
    expect(prompts(s, "BP01-066")).toBe(true);
    take(s, "pakai");
    take(s, "WING_L");
    expect(unitOf(s, 1, "SD03-013").place).toBe("WING_L");
    expect(numbers(side(s, 1).void)).toEqual(["BP01-066"]);
  });

  it("BP01-066 ignores a loser without the Human trait", () => {
    const s = attacking({ field: [{ no: "SD03-012", place: "FRONT" }] }, { hand: ["BP01-066"], field: [{ no: "SD06-016", place: "FRONT" }] });
    take(s, "serang", "SD03-012", "FRONT");
    expect(side(s, 1).hand.some((c) => c.no === "BP01-066")).toBe(true);
    expect(numbers(side(s, 1).retreat)).toEqual(["SD06-016"]);
  });

  it("BP01-066 ignores a Human retreated to pay for a call", () => {
    const s = scene({ hand: ["BP01-066", "SD03-012"], field: [{ no: "SD03-013", place: "FRONT" }, ...covered(1)] }, {});
    take(s, "panggil", "SD03-012");
    take(s, "FRONT");
    expect(decision(s)?.kind).toBe("action");
  });

  it("SD03-015 retreats an attacking Lv3 while its side has less total Lv in BATTLE", () => {
    const s = attacking({ field: [{ no: "SD06-016", place: "FRONT" }] }, { hand: ["SD03-015"] });
    take(s, "serang", "SD06-016", "FRONT");
    expect(prompts(s, "SD03-015")).toBe(true);
    take(s, "pakai");
    expect(numbers(side(s, 0).retreat)).toEqual(["SD06-016"]);
    expect(side(s, 0).points).toBe(0);
  });

  it.each([
    ["equal total Lv", "SD06-016", [{ no: "SD06-016", place: "WING_L" }]],
    ["an attacker that is not Lv3", "SD03-012", []],
  ] as [string, string, Placed[]][])("SD03-015 stays quiet with %s", (_label, attacker, field) => {
    const s = attacking({ field: [{ no: attacker, place: "FRONT" }] }, { hand: ["SD03-015"], field });
    take(s, "serang", attacker, "FRONT");
    expect(side(s, 0).points).toBe(1);
    expect(side(s, 1).hand.some((c) => c.no === "SD03-015")).toBe(true);
  });

  it("a second SD03-015 cannot hit the attacker once it left and came back as a new card", () => {
    const s = attacking({ hand: ["BP01-066"], field: [{ no: "SD03-013", place: "FRONT" }] }, { hand: ["SD03-015", "SD03-015"] });
    take(s, "serang", "SD03-013", "FRONT");
    take(s, "pakai");
    expect(prompts(s, "BP01-066")).toBe(true);
    take(s, "pakai");
    take(s, "FRONT");
    expect(prompts(s, "SD03-015")).toBe(false);
  });

  it("SD03-016 attaches to the attacker of a blue character and changes its R to 1", () => {
    const s = attacking({ field: [{ no: "SD03-013", place: "WING_L" }] }, { hand: ["SD03-016"], field: [{ no: "SD03-014", place: "FRONT" }] });
    take(s, "serang", "SD03-013", "FRONT");
    expect(prompts(s, "SD03-016")).toBe(true);
    take(s, "pakai");
    expect(numbers(unitOf(s, 0, "SD03-013").attached)).toEqual(["SD03-016"]);
    expect(reach(s, 0, "SD03-013")).toBe(1);
    expect(onField(s, 1, "SD03-014")).toBe(true);
  });

  it("SD03-016 ignores an attack on a character that is not blue", () => {
    const s = attacking({ field: [{ no: "SD03-013", place: "WING_L" }] }, { hand: ["SD03-016"], field: [{ no: "SD06-014", place: "FRONT" }] });
    take(s, "serang", "SD03-013", "FRONT");
    expect(onField(s, 1, "SD06-014")).toBe(false);
  });
});

describe("blue field effects", () => {
  it("BP01-077 draws and sets the top card when called", () => {
    const s = scene({ hand: ["BP01-077"] }, {});
    take(s, "panggil", "BP01-077");
    take(s, "FRONT");
    expect(side(s, 0).hand).toHaveLength(1);
    expect(side(s, 0).deck).toHaveLength(18);
    expect(side(s, 0).units.filter((u) => u.faceDown && u.place === "BASE")).toHaveLength(1);
  });

  it("BP01-077 does nothing when it is placed without a call", () => {
    const s = attacking({ field: [{ no: "SD03-012", place: "FRONT" }, { no: "SD06-014", place: "BACK" }] }, { hand: ["BP01-066"], field: [{ no: "BP01-077", place: "FRONT" }] });
    take(s, "serang", "SD03-012", "FRONT");
    take(s, "pakai");
    take(s, "WING_L");
    expect(onField(s, 1, "BP01-077")).toBe(true);
    expect(side(s, 1).deck).toHaveLength(20);
  });

  it("BP01-082 cuts only an enemy Human on FRONT", () => {
    const field: Placed[] = [{ no: "SD03-012", place: "FRONT" }, { no: "SD03-013", place: "WING_L" }];
    const s = scene({ field: [{ no: "BP01-082", place: "WING_L" }] }, { field });
    expect([pow(s, 1, "SD03-012"), pow(s, 1, "SD03-013")]).toEqual([5000, 3500]);
    expect(pow(scene({ field: [{ no: "BP01-082", place: "FRONT" }] }, { field: [{ no: "SD06-016", place: "FRONT" }] }), 1, "SD06-016")).toBe(3500);
    expect(pow(scene({ field: [{ no: "BP01-082", place: "BASE" }] }, { field }), 1, "SD03-012")).toBe(5500);
  });

  it("BP01-088 gets R+3 only against Power 5000 or higher in BATTLE", () => {
    const against = (foe: Placed): number => reach(scene({ field: [{ no: "BP01-088", place: "FRONT" }] }, { field: [foe] }), 0, "BP01-088");
    expect(against({ no: "SD03-012", place: "BACK" })).toBe(4);
    expect(against({ no: "SD03-013", place: "BACK" })).toBe(1);
    expect(against({ no: "SD03-012", place: "BASE" })).toBe(1);
  });

  it("BP01-090 cuts by the total Power in BATTLE and skips the Battle Phase", () => {
    const s = scene({ hand: ["BP01-090"], field: [{ no: "SD06-014", place: "FRONT" }, { no: "SD03-013", place: "BASE" }] }, { field: [{ no: "SD03-012", place: "BACK" }] });
    take(s, "efek", "BP01-090");
    expect(pow(s, 1, "SD03-012")).toBe(3500);
    expect(numbers(side(s, 0).void)).toEqual(["BP01-090"]);
    take(s, "selesai");
    expect([s.game.state.active, decision(s)?.kind]).toEqual([1, "action"]);
  });

  it("SD03-001 gains the Power of an enemy anywhere on the field", () => {
    const s = scene({ hand: ["SD03-001"], field: [{ no: "SD03-013", place: "FRONT" }, { no: "SD03-014", place: "WING_L" }] }, { field: [{ no: "SD03-012", place: "BASE" }] });
    take(s, "panggil", "SD03-001");
    take(s, "FRONT");
    expect(pow(s, 0, "SD03-001")).toBe(6000);
    passTurn(s);
    expect(pow(s, 0, "SD03-001")).toBe(500);
  });

  it("SD03-001 stays at 500 without an enemy character", () => {
    const s = scene({ hand: ["SD03-001"], field: [{ no: "SD03-013", place: "FRONT" }, { no: "SD03-014", place: "WING_L" }] }, { field: covered(1) });
    take(s, "panggil", "SD03-001");
    take(s, "FRONT");
    expect(pow(s, 0, "SD03-001")).toBe(500);
  });

  it.each([[3, true], [2, false]])("SD03-002 moves a WING of Lv4 or below to a BASE of %i, covered: %s", (inBase, faceDown) => {
    const s = scene({ hand: ["SD03-002"] }, { field: [{ no: "SD06-004", place: "WING_L" }, ...covered(inBase)] });
    take(s, "panggil", "SD03-002");
    take(s, "FRONT");
    expect(unitOf(s, 1, "SD06-004")).toMatchObject({ place: "BASE", faceDown });
  });

  it.each([
    ["a FRONT character", { no: "SD03-012", place: "FRONT" }],
    ["a WING above Lv4", { no: "SD03-008", place: "WING_L" }],
  ] as [string, Placed][])("SD03-002 cannot move %s", (_label, foe) => {
    const s = scene({ hand: ["SD03-002"] }, { field: [foe] });
    take(s, "panggil", "SD03-002");
    take(s, "FRONT");
    expect(unitOf(s, 1, foe.no).place).toBe(foe.place);
  });

  it("SD03-006 mills 2 and draws 1, once per turn, only in BATTLE", () => {
    const s = scene({ field: [{ no: "SD03-006", place: "BACK" }] }, {});
    take(s, "efek", "SD03-006");
    expect([side(s, 0).deck.length, side(s, 0).retreat.length, side(s, 0).hand.length]).toEqual([17, 2, 1]);
    expect(offered(s, "efek", "SD03-006")).toBeUndefined();
    expect(offered(scene({ field: [{ no: "SD03-006", place: "BASE" }] }, {}), "efek", "SD03-006")).toBeUndefined();
  });

  it("SD03-008 retreats a set card for Power+500, twice per turn", () => {
    const s = scene({ field: [{ no: "SD03-008", place: "FRONT" }, ...covered(3)] }, {});
    take(s, "efek", "SD03-008");
    take(s, "efek", "SD03-008");
    expect(pow(s, 0, "SD03-008")).toBe(7000);
    expect(side(s, 0).retreat).toHaveLength(2);
    expect(offered(s, "efek", "SD03-008")).toBeUndefined();
  });

  it("SD03-008 needs a set card in BASE", () => {
    expect(offered(scene({ field: [{ no: "SD03-008", place: "FRONT" }, { no: "SD03-013", place: "BASE" }] }, {}), "efek", "SD03-008")).toBeUndefined();
  });

  it("SD03-008 lets the player pick which set card retreats", () => {
    const s = scene({ field: [{ no: "SD03-008", place: "FRONT" }, ...covered(1, "SD03-013"), ...covered(1, "SD06-014")] }, {});
    take(s, "efek", "SD03-008");
    expect([offered(s, "", "SD03-013"), offered(s, "", "SD06-014")]).not.toContain(undefined);
    take(s, "", "SD06-014");
    expect(numbers(side(s, 0).retreat)).toEqual(["SD06-014"]);
  });

  it("SD03-011 cuts both WING from FRONT and the FRONT from WING", () => {
    const field: Placed[] = [{ no: "SD03-012", place: "FRONT" }, { no: "SD03-013", place: "WING_L" }, { no: "SD06-016", place: "WING_R" }, { no: "PB02-015", place: "BACK" }];
    const powers = (place: Place): number[] => {
      const s = scene({ field: [{ no: "SD03-011", place }] }, { field });
      return field.map((f) => pow(s, 1, f.no));
    };
    expect(powers("FRONT")).toEqual([5500, 2500, 2500, 4000]);
    expect(powers("WING_R")).toEqual([5000, 3500, 3500, 4000]);
    expect(powers("BACK")).toEqual([5500, 3500, 3500, 4000]);
  });

  it("SD03-014 can be called in the Counter Step and a card without COUNTER cannot", () => {
    const s = attacking({ field: [{ no: "SD03-012", place: "FRONT" }] }, { hand: ["SD03-014", "SD03-013"] });
    take(s, "serang", "SD03-012", "FRONT");
    expect(offered(s, "counter", "SD03-013")).toBeUndefined();
    take(s, "counter", "SD03-014");
    expect(onField(s, 1, "SD03-014") || decision(s)?.kind === "place").toBe(true);
  });
});

describe("Doom deck effects", () => {
  it("BP02-032 is Lv5 in BASE and Lv3 in BATTLE", () => {
    expect(lv(scene({ field: [{ no: "BP02-032", place: "BASE" }] }, {}), 0, "BP02-032")).toBe(5);
    expect(lv(scene({ field: [{ no: "BP02-032", place: "FRONT" }] }, {}), 0, "BP02-032")).toBe(3);
  });

  it("BP02-032 attaches a Doombot from HAND and draws, once per turn", () => {
    const s = scene({ hand: ["BP02-092", "BP02-093"], field: [{ no: "BP02-032", place: "BASE" }] }, {});
    take(s, "efek", "BP02-032");
    take(s, "", "BP02-092");
    expect(numbers(unitOf(s, 0, "BP02-032").attached)).toEqual(["BP02-092"]);
    expect(side(s, 0).hand).toHaveLength(2);
    expect(offered(s, "efek", "BP02-032")).toBeUndefined();
  });

  it("BP02-032 needs a Doombot in HAND", () => {
    expect(offered(scene({ hand: ["BP02-071"], field: [{ no: "BP02-032", place: "BASE" }] }, {}), "efek", "BP02-032")).toBeUndefined();
  });

  it("BP02-032 and BP02-071 can be activated in the opponent's Counter Step", () => {
    const s = attacking({ field: [{ no: "SD03-012", place: "FRONT" }] }, { hand: ["BP02-092"], field: [{ no: "BP02-032", place: "BASE" }, { no: "BP02-071", place: "WING_L" }] });
    take(s, "serang", "SD03-012", "FRONT");
    expect([offered(s, "efek", "BP02-032"), offered(s, "efek", "BP02-071")]).not.toContain(undefined);
  });

  it("BP02-036 sets the top card and cuts 2000", () => {
    const s = scene({ hand: ["BP02-036"] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "panggil", "BP02-036");
    take(s, "FRONT");
    take(s, "pakai");
    expect(pow(s, 1, "SD03-012")).toBe(3500);
    expect(side(s, 0).units.filter((u) => u.faceDown)).toHaveLength(1);
  });

  it("BP02-036 cannot cut with a full BASE", () => {
    const s = scene({ hand: ["BP02-036"], field: covered(6) }, { field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "panggil", "BP02-036");
    take(s, "FRONT");
    expect(decision(s)?.kind).toBe("action");
    expect(pow(s, 1, "SD03-012")).toBe(5500);
  });

  it("BP02-071 gets Lv and R for each attached card", () => {
    const s = scene({ field: [{ no: "BP02-071", place: "BASE", attached: ["BP02-092", "BP02-036"] }] }, {});
    expect([lv(s, 0, "BP02-071"), reach(s, 0, "BP02-071")]).toEqual([5, 2]);
    const bare = scene({ field: [{ no: "BP02-071", place: "BASE" }] }, {});
    expect([lv(bare, 0, "BP02-071"), reach(bare, 0, "BP02-071")]).toEqual([3, 0]);
  });

  it("BP02-071 attaches from HAND in BATTLE once per turn and not in BASE", () => {
    const s = scene({ hand: ["BP02-092", "BP02-093"], field: [{ no: "BP02-071", place: "FRONT" }] }, {});
    take(s, "efek", "BP02-071");
    take(s, "", "BP02-092");
    expect([reach(s, 0, "BP02-071"), side(s, 0).hand.length]).toEqual([1, 1]);
    expect(offered(s, "efek", "BP02-071")).toBeUndefined();
    expect(offered(scene({ hand: ["BP02-092"], field: [{ no: "BP02-071", place: "BASE" }] }, {}), "efek", "BP02-071")).toBeUndefined();
  });

  it("BP02-076 swaps with another Doombot and retreats an enemy of Lv3 or below", () => {
    const s = scene({ hand: ["BP02-076"], field: [{ no: "BP02-092", place: "FRONT" }] }, { field: [{ no: "SD03-013", place: "BACK" }, { no: "SD03-012", place: "FRONT" }] });
    take(s, "efek", "BP02-076");
    expect(unitOf(s, 0, "BP02-076").place).toBe("FRONT");
    expect(numbers(side(s, 0).hand)).toEqual(["BP02-092"]);
    take(s, "pakai");
    expect(numbers(side(s, 1).retreat)).toEqual(["SD03-013"]);
    expect(side(s, 0).retreat).toHaveLength(1);
  });

  it.each(["BP02-076", "BP02-071"])("BP02-076 cannot swap with %s", (no) => {
    expect(offered(scene({ hand: ["BP02-076"], field: [{ no, place: "FRONT" }] }, {}), "efek", "BP02-076")).toBeUndefined();
  });

  it("BP02-076 can swap with an attached Doombot, which is a card on the field", () => {
    expect(offered(scene({ hand: ["BP02-076"], field: [{ no: "BP02-071", place: "FRONT", attached: ["BP02-092"] }] }, {}), "efek", "BP02-076")).toBeDefined();
  });

  const counterBarrier = (): Session => {
    const s = attacking({ field: [{ no: "SD03-012", place: "FRONT" }] }, { hand: ["BP02-077"], field: [{ no: "BP02-071", place: "BACK" }], retreat: ["BP02-092", "BP02-093", "BP02-036", "SD03-013"] });
    take(s, "serang", "SD03-012", "FRONT");
    take(s, "efek", "BP02-071");
    expect(prompts(s, "BP02-077")).toBe(true);
    take(s, "pakai");
    return s;
  };

  it("BP02-077 fills BATTLE from RETREAT on the opponent's turn", () => {
    const s = counterBarrier();
    take(s, "", "BP02-092");
    take(s, "FRONT");
    take(s, "", "BP02-093");
    if (decision(s)?.kind === "place") take(s, "WING_L");
    take(s, "", "BP02-036");
    expect(side(s, 1).units.filter((u) => u.place !== "BASE")).toHaveLength(4);
    expect(numbers(side(s, 1).retreat)).toEqual(["SD03-013"]);
  });

  it("BP02-077 places up to 3, so the player may stop after 1", () => {
    const s = counterBarrier();
    take(s, "", "BP02-092");
    take(s, "FRONT");
    expect(options(s).some((o) => !o.uids)).toBe(true);
  });

  it("BP02-077 does not fill BATTLE on its own turn", () => {
    const s = scene({ hand: ["BP02-077"], field: [{ no: "BP02-071", place: "FRONT" }], retreat: ["BP02-092"] }, {});
    take(s, "efek", "BP02-071");
    expect(decision(s)?.kind).toBe("action");
  });

  it("BP02-077 prunes everyone but Doctor Doom at turn end and recycles Doombots", () => {
    const s = scene({ field: [{ no: "BP02-077", place: "BASE" }, { no: "BP02-071", place: "FRONT" }, { no: "BP02-092", place: "WING_L" }, { no: "SD06-016", place: "WING_R" }], void: ["BP02-036"] }, {});
    passTurn(s);
    expect(side(s, 0).units.map((u) => u.card.no).sort()).toEqual(["BP02-071", "BP02-077"]);
    expect(numbers(side(s, 0).void)).toEqual(["SD06-016"]);
    expect(numbers(side(s, 0).deck.slice(-2))).toEqual(["BP02-036", "BP02-092"]);
  });

  it("BP02-077 recycles nothing when nobody was pruned", () => {
    const s = scene({ field: [{ no: "BP02-077", place: "BASE" }, { no: "BP02-071", place: "FRONT" }], void: ["BP02-036"] }, {});
    passTurn(s);
    expect(numbers(side(s, 0).void)).toEqual(["BP02-036"]);
  });

  it.each([[2, 1], [0, 0]])("BP02-081 sets a revealed Doom card, enemy hand %i leaves %i in HAND", (enemyHand, left) => {
    const s = scene({ hand: ["BP02-071"], field: [{ no: "BP02-081", place: "FRONT" }] }, { hand: repeat("SD03-013", enemyHand) });
    take(s, "efek", "BP02-081");
    expect(unitOf(s, 0, "BP02-071")).toMatchObject({ place: "BASE", faceDown: true });
    expect(side(s, 0).hand).toHaveLength(left);
    expect(offered(s, "efek", "BP02-081")).toBeUndefined();
  });

  it("BP02-081 needs a Doom card in HAND", () => {
    expect(offered(scene({ hand: ["SD06-016"], field: [{ no: "BP02-081", place: "FRONT" }] }, {}), "efek", "BP02-081")).toBeUndefined();
  });

  it("BP02-081 may still reveal with a full BASE", () => {
    expect(offered(scene({ hand: ["BP02-071"], field: [{ no: "BP02-081", place: "FRONT" }, ...covered(6)] }, { hand: repeat("SD03-013", 3) }), "efek", "BP02-081")).toBeDefined();
  });

  it("BP02-082 gives its host Power+2000 and moves the attacked character to BACK", () => {
    const s = attacking({ field: [{ no: "BP02-071", place: "FRONT", attached: ["BP02-082"] }] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
    expect(pow(s, 0, "BP02-071")).toBe(6500);
    take(s, "serang", "BP02-071", "FRONT");
    take(s, "pakai");
    expect(unitOf(s, 1, "SD03-012").place).toBe("BACK");
    expect([side(s, 0).points, side(s, 0).retreat.length]).toEqual([1, 1]);
  });

  it("BP02-082 does not trigger on a weakness or boost itself", () => {
    const s = attacking({ field: [{ no: "BP02-071", place: "FRONT", attached: ["BP02-082"] }] }, {});
    take(s, "serang", "BP02-071", "FRONT");
    expect([side(s, 0).points, side(s, 0).retreat.length]).toEqual([1, 0]);
    expect(pow(scene({ field: [{ no: "BP02-082", place: "FRONT" }] }, {}), 0, "BP02-082")).toBe(5500);
  });

  it("BP02-083 shields its host only from cards whose Lv equals the attached count", () => {
    const against = (attached: string[]): number => pow(scene({ field: [{ no: "BP01-082", place: "FRONT" }] }, { field: [{ no: "BP02-071", place: "FRONT", attached }] }), 1, "BP02-071");
    expect(against(["BP02-083", "BP02-092", "BP02-036"])).toBe(4500);
    expect(against(["BP02-083", "BP02-092"])).toBe(4000);
    expect(against(["BP02-092", "BP02-092", "BP02-036"])).toBe(4000);
  });

  it("BP02-083 gives one more attack after a won fight", () => {
    const s = attacking({ field: [{ no: "BP02-071", place: "FRONT", attached: ["BP02-083"] }], retreat: ["BP02-092"] }, { field: [{ no: "SD06-016", place: "FRONT" }] });
    take(s, "serang", "BP02-071", "FRONT");
    take(s, "pakai");
    expect(numbers(side(s, 0).void)).toEqual(["BP02-092"]);
    take(s, "serang", "BP02-071", "FRONT");
    expect(side(s, 0).points).toBe(1);
    expect(offered(s, "serang", "BP02-071")).toBeUndefined();
  });

  it("BP02-083 does not trigger on a weakness", () => {
    const s = attacking({ field: [{ no: "BP02-071", place: "FRONT", attached: ["BP02-083"] }], retreat: ["BP02-092"] }, {});
    take(s, "serang", "BP02-071", "FRONT");
    expect(side(s, 0).void).toHaveLength(0);
    expect(offered(s, "serang", "BP02-071")).toBeUndefined();
  });

  it("BP02-083 may also prune after its host wins while defending", () => {
    const s = attacking({ field: [{ no: "SD06-016", place: "FRONT" }] }, { field: [{ no: "BP02-071", place: "FRONT", attached: ["BP02-083"] }], retreat: ["SD06-016"] });
    take(s, "serang", "SD06-016", "FRONT");
    expect(numbers(side(s, 0).retreat)).toEqual(["SD06-016"]);
    expect(prompts(s, "BP02-083")).toBe(true);
  });

  it("BP02-090 counts face-up Doom cards on the field, attached ones included", () => {
    const s = scene({ field: [{ no: "BP02-090", place: "FRONT" }, { no: "BP02-071", place: "BASE", attached: ["BP02-092"] }, { no: "SD06-016", place: "WING_L" }, ...covered(1, "BP02-036")] }, {});
    expect([reach(s, 0, "BP02-090"), pow(s, 0, "BP02-090")]).toEqual([3, 4000]);
  });

  it.each([
    ["BASE", [{ no: "BP02-090", place: "BASE" }]],
    ["under a host", [{ no: "BP02-071", place: "WING_L", attached: ["BP02-090"] }]],
  ] as [string, Placed[]][])("BP02-090 moves from %s to BATTLE and prunes from RETREAT", (_label, field) => {
    const s = scene({ field, retreat: ["SD03-013"] }, {});
    take(s, "efek", "BP02-090");
    take(s, "FRONT");
    expect(unitOf(s, 0, "BP02-090")).toMatchObject({ place: "FRONT", attached: [] });
    expect(numbers(side(s, 0).void)).toEqual(["SD03-013"]);
    expect(offered(s, "efek", "BP02-090")).toBeUndefined();
    expect(allCards(s)).toHaveLength(21 + field.flatMap((f) => [f.no, ...(f.attached ?? [])]).length + 20);
  });

  const callAbsorption = (place: Place): Session => {
    const s = scene({ hand: ["BP02-091"], field: [{ no: "SD03-012", place: "FRONT" }, ...covered(1)], retreat: ["BP02-092", "BP02-093", "BP02-036"] }, {});
    take(s, "panggil", "BP02-091");
    take(s, place);
    return s;
  };

  it("BP02-091 sets 3 Doombots from RETREAT into BASE when it enters BATTLE", () => {
    const s = callAbsorption("FRONT");
    take(s, "pakai");
    take(s, "", "BP02-092");
    take(s, "", "BP02-093");
    expect(side(s, 0).units.filter((u) => u.faceDown).map((u) => u.card.no).sort()).toEqual(["BP02-036", "BP02-092", "BP02-093"]);
  });

  it("BP02-091 does nothing when it enters BASE", () => {
    expect(decision(callAbsorption("BASE"))?.kind).toBe("action");
  });

  it("BP02-092 discards itself to return another Doom card", () => {
    const s = scene({ hand: ["BP02-092"], retreat: ["BP02-092", "BP02-071", "SD06-016"] }, {});
    take(s, "efek", "BP02-092");
    if (decision(s)?.kind !== "action") take(s, "", "BP02-071");
    expect(numbers(side(s, 0).hand)).toEqual(["BP02-071"]);
    expect(numbers(side(s, 0).retreat)).toEqual(["BP02-092", "BP02-092", "SD06-016"]);
  });

  it("BP02-093 changes the R of Doom characters on BATTLE to the number of original R0 characters", () => {
    const field = (place: Place): Placed[] => [{ no: "BP02-093", place }, { no: "BP02-071", place: "WING_L" }, { no: "SD03-012", place: "WING_R" }, { no: "BP02-092", place: "BASE" }];
    const s = scene({ field: field("FRONT") }, {});
    expect(["BP02-093", "BP02-071", "SD03-012", "BP02-092"].map((no) => reach(s, 0, no))).toEqual([2, 2, 1, 0]);
    expect(reach(scene({ field: field("BASE") }, {}), 0, "BP02-071")).toBe(0);
  });
});

describe("purple effects", () => {
  it("BP02-086 stops the opponent from retreating a Lv6 to call", () => {
    const mine: SideSpec = { hand: ["SD03-001"], field: [{ no: "SD03-008", place: "FRONT" }] };
    expect(offered(scene(mine, {}), "panggil", "SD03-001")).toBeDefined();
    expect(offered(scene(mine, { field: [{ no: "BP02-086", place: "BASE" }] }), "panggil", "SD03-001")).toBeUndefined();
    expect(offered(scene({ ...mine, field: [...(mine.field ?? []), { no: "BP02-086", place: "BASE" }] }, {}), "panggil", "SD03-001")).toBeDefined();
  });

  it("BP02-086 returns a Mutant to the top of the deck at the start of its turn, only from BASE", () => {
    const start = (place: Place): Session => scene({ field: [{ no: "BP02-086", place }], retreat: ["BP02-098", "SD03-013"] }, {}, { phase: "start" });
    const s = start("BASE");
    take(s, "pakai");
    expect(side(s, 0).hand.map((c) => c.no)).toEqual(["BP02-098", FILLER]);
    expect(decision(start("FRONT"))?.kind).toBe("action");
  });

  it("BP02-095 turns a small hand into R on its turn and Power on the other turn", () => {
    const gambit = (count: number): SideSpec => ({ hand: repeat("SD03-013", count), field: [{ no: "BP02-095", place: "FRONT" }] });
    const stats = (s: Session, which: Side): number[] => [reach(s, which, "BP02-095"), pow(s, which, "BP02-095")];
    expect(stats(scene(gambit(5), {}), 0)).toEqual([5, 2000]);
    expect(stats(scene({}, gambit(3)), 1)).toEqual([0, 5000]);
    expect(stats(scene(gambit(6), {}), 0)).toEqual([0, 2000]);
  });

  it("BP02-096 prunes a small card from HAND and cuts 1000 per its R", () => {
    const s = scene({ hand: ["BP02-096", "SD06-014"], field: [{ no: "SD03-013", place: "FRONT" }, ...covered(1)] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "panggil", "BP02-096");
    take(s, "FRONT");
    take(s, "pakai");
    expect(pow(s, 1, "SD03-012")).toBe(2500);
    expect(numbers(side(s, 0).void)).toEqual(["SD06-014"]);
    expect(side(s, 0).deck).toHaveLength(20);
  });

  it("BP02-096 needs a card of Lv2 or below in HAND", () => {
    const s = scene({ hand: ["BP02-096", "SD03-014"], field: [{ no: "SD03-013", place: "FRONT" }, ...covered(1)] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "panggil", "BP02-096");
    take(s, "FRONT");
    expect(decision(s)?.kind).toBe("action");
  });

  it("BP02-098 works only on BACK", () => {
    const stats = (place: Place): number[] => {
      const s = scene({ field: [{ no: "BP02-098", place }] }, { field: [{ no: "SD03-013", place: "FRONT" }, { no: "SD06-014", place: "WING_L" }] });
      return [pow(s, 0, "BP02-098"), reach(s, 1, "SD03-013"), reach(s, 1, "SD06-014")];
    };
    expect(stats("BACK")).toEqual([1000, 0, 3]);
    expect(stats("WING_L")).toEqual([2500, 2, 3]);
  });

  it("BP02-100 cuts the enemy BACK by 500 per Human in its own RETREAT", () => {
    const cut = (place: Place): number[] => {
      const s = scene({ field: [{ no: "BP02-100", place }], retreat: ["SD03-013", "SD03-014", "SD06-016"] }, { field: [{ no: "SD03-012", place: "BACK" }, { no: "SD03-008", place: "FRONT" }], retreat: ["SD03-013"] });
      return [pow(s, 1, "SD03-012"), pow(s, 1, "SD03-008")];
    };
    expect(cut("BACK")).toEqual([4500, 6000]);
    expect(cut("FRONT")).toEqual([5500, 6000]);
  });

  it("PB02-012 prunes from RETREAT to cut its target by 2000", () => {
    const s = attacking({ field: [{ no: "PB02-012", place: "FRONT" }], retreat: ["SD03-013"] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "serang", "PB02-012", "FRONT");
    take(s, "pakai");
    expect(onField(s, 0, "PB02-012")).toBe(true);
    expect(numbers(side(s, 1).retreat)).toEqual(["SD03-012"]);
  });

  it("PB02-012 loses the same fight with an empty RETREAT", () => {
    const s = attacking({ field: [{ no: "PB02-012", place: "FRONT" }] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "serang", "PB02-012", "FRONT");
    expect(numbers(side(s, 0).retreat)).toEqual(["PB02-012"]);
  });

  it("PB02-015 prunes to give any character Lv-1, once per turn", () => {
    const s = scene({ field: [{ no: "PB02-015", place: "BASE" }], retreat: ["SD03-013", "SD03-013"] }, { field: [{ no: "SD03-012", place: "BASE" }] });
    take(s, "efek", "PB02-015");
    take(s, "", "SD03-012");
    expect(lv(s, 1, "SD03-012")).toBe(3);
    expect(offered(s, "efek", "PB02-015")).toBeUndefined();
    expect(offered(scene({ field: [{ no: "PB02-015", place: "BASE" }] }, {}), "efek", "PB02-015")).toBeUndefined();
  });

  const callBig = (no: string, retreat: string[], place: Place, foe: Placed[]): Session => {
    const s = scene({ hand: [no], field: [{ no: "SD03-013", place: "BACK" }, ...covered(cards.get(no)?.level === 6 ? 3 : 1)], retreat }, { field: foe });
    take(s, "panggil", no);
    take(s, place);
    return s;
  };

  it("SD06-001 prunes a purple card to retreat an enemy of Lv4 or below", () => {
    const s = callBig("SD06-001", ["BP02-098"], "FRONT", [{ no: "SD03-012", place: "FRONT" }, { no: "SD03-008", place: "BACK" }]);
    take(s, "pakai");
    expect(numbers(side(s, 1).retreat)).toEqual(["SD03-012"]);
    expect(numbers(side(s, 0).void)).toEqual(["BP02-098"]);
  });

  it("SD06-001 needs a purple card in RETREAT and must enter BATTLE", () => {
    const foe: Placed[] = [{ no: "SD03-012", place: "FRONT" }];
    expect(decision(callBig("SD06-001", [], "FRONT", foe))?.kind).toBe("action");
    expect(decision(callBig("SD06-001", ["BP02-098"], "BASE", foe))?.kind).toBe("action");
  });

  it("SD06-001 places 2 Rush Points for a weakness", () => {
    const s = attacking({ field: [{ no: "SD06-001", place: "FRONT" }] }, {});
    take(s, "serang", "SD06-001", "FRONT");
    expect(side(s, 0).points).toBe(2);
  });

  it.each([["FRONT", 3500], ["WING_L", 4500]] as [Place, number][])("SD06-004 called on %s leaves the enemy at %i", (place, left) => {
    const s = callBig("SD06-004", ["BP02-098"], place, [{ no: "SD03-012", place: "FRONT" }]);
    take(s, "pakai");
    expect(pow(s, 1, "SD03-012")).toBe(left);
  });

  it("SD06-004 needs a purple card in RETREAT", () => {
    expect(decision(callBig("SD06-004", ["SD03-013"], "FRONT", [{ no: "SD03-012", place: "FRONT" }]))?.kind).toBe("action");
  });

  it("SD06-008 prunes a The Cabal card to cut 500, once per turn", () => {
    const s = scene({ field: [{ no: "SD06-008", place: "BACK" }], retreat: ["SD06-011", "SD06-011"] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "efek", "SD06-008");
    expect(pow(s, 1, "SD03-012")).toBe(5000);
    expect(offered(s, "efek", "SD06-008")).toBeUndefined();
    expect(offered(scene({ field: [{ no: "SD06-008", place: "BACK" }], retreat: ["SD06-004"] }, { field: [{ no: "SD03-012", place: "FRONT" }] }), "efek", "SD06-008")).toBeUndefined();
  });

  it("SD06-011 mills 1 to cut 1000 when it enters BATTLE, not BASE", () => {
    const enter = (place: Place): Session => {
      const s = scene({ hand: ["SD06-011"] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
      take(s, "panggil", "SD06-011");
      take(s, place);
      return s;
    };
    const s = enter("BACK");
    take(s, "pakai");
    expect([pow(s, 1, "SD03-012"), side(s, 0).retreat.length]).toEqual([4500, 1]);
    expect(decision(enter("BASE"))?.kind).toBe("action");
  });

  it.each([
    [5, "BASE"],
    [6, "RETREAT"],
  ])("SD06-012 against a BASE of %i sends the target to %s", (inBase, landed) => {
    const s = scene({ hand: ["SD06-012"] }, { field: [{ no: "SD03-013", place: "FRONT" }, ...covered(inBase)] });
    take(s, "panggil", "SD06-012");
    take(s, "FRONT");
    take(s, "pakai");
    const kicked = side(s, 1).units.find((u) => u.card.no === "SD03-013");
    expect([side(s, 1).units.length, kicked?.place ?? "RETREAT", side(s, 1).retreat.map((c) => c.no)]).toEqual([6, landed, landed === "RETREAT" ? ["SD03-013"] : []]);
  });

  it("SD06-012 mills 1 to move an enemy of Lv3 or below to BASE", () => {
    const s = scene({ hand: ["SD06-012"] }, { field: [{ no: "SD03-012", place: "FRONT" }, { no: "SD03-013", place: "BACK" }] });
    take(s, "panggil", "SD06-012");
    take(s, "FRONT");
    take(s, "pakai");
    expect(unitOf(s, 1, "SD03-013")).toMatchObject({ place: "BASE", faceDown: false });
    expect(unitOf(s, 1, "SD03-012").place).toBe("FRONT");
  });

  it("SD06-014 draws 1 and discards 1 when its owner prunes it from RETREAT", () => {
    const s = scene({ hand: ["SD03-014"], field: [{ no: "SD06-008", place: "BACK" }], retreat: ["SD06-014"] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "efek", "SD06-008");
    take(s, "", "SD03-014");
    expect(numbers(side(s, 0).hand)).toEqual([FILLER]);
    expect(numbers(side(s, 0).retreat)).toEqual(["SD03-014"]);
  });

  it("SD06-016 places a small The Cabal card from VOID onto BATTLE", () => {
    const prune = (inVoid: string): Session => {
      const s = scene({ field: [{ no: "SD06-008", place: "BACK" }], retreat: ["SD06-016"], void: [inVoid] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
      take(s, "efek", "SD06-008");
      return s;
    };
    const s = prune("SD06-014");
    take(s, "pakai");
    take(s, "FRONT");
    expect(unitOf(s, 0, "SD06-014").place).toBe("FRONT");
    expect(decision(prune("SD03-016"))?.kind).toBe("action");
  });

  const callWarlock = (retreat: string[]): Session => {
    const s = scene({ hand: ["SD06-017"], retreat }, {});
    take(s, "panggil", "SD06-017");
    take(s, "BASE");
    take(s, "pakai");
    return s;
  };

  it("SD06-017 mills 1 and returns a The Cabal card", () => {
    const s = callWarlock(["SD06-016", "SD06-014", "SD03-013"]);
    expect(offered(s, "", "SD03-013")).toBeUndefined();
    take(s, "", "SD06-016");
    expect(numbers(side(s, 0).hand)).toEqual(["SD06-016"]);
    expect(side(s, 0).deck).toHaveLength(19);
  });

  it("SD06-017 returns nothing without a The Cabal card", () => {
    expect(side(callWarlock(["SD03-013"]), 0).hand).toHaveLength(0);
  });

  it("SD06-017 may leave the The Cabal cards in RETREAT", () => {
    expect(options(callWarlock(["SD06-016", "SD06-014"])).some((o) => !o.uids)).toBe(true);
  });

  it("BP02-092 may leave the Doom cards in RETREAT", () => {
    const s = scene({ hand: ["BP02-092"], retreat: ["BP02-071", "BP02-036"] }, {});
    take(s, "efek", "BP02-092");
    expect(options(s).some((o) => !o.uids)).toBe(true);
  });
});

describe("the first half of an effect is legal without a target for the second half", () => {
  it("SD06-008 may prune with no enemy in BATTLE", () => {
    expect(offered(scene({ field: [{ no: "SD06-008", place: "BACK" }], retreat: ["SD06-014"] }, {}), "efek", "SD06-008")).toBeDefined();
  });

  it("BP02-092 may discard itself with no Doom card in RETREAT", () => {
    expect(offered(scene({ hand: ["BP02-092"] }, {}), "efek", "BP02-092")).toBeDefined();
  });

  it.each(["SD06-011", "SD06-012"])("%s may mill with no enemy in BATTLE", (no) => {
    const s = scene({ hand: [no] }, {});
    take(s, "panggil", no);
    take(s, "FRONT");
    expect(prompts(s, no)).toBe(true);
  });

  it("BP02-076 may mill with no enemy of Lv3 or below", () => {
    const s = scene({ hand: ["BP02-076"], field: [{ no: "BP02-092", place: "FRONT" }] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "efek", "BP02-076");
    expect(prompts(s, "BP02-076")).toBe(true);
  });

  it.each([["SD06-001", 3], ["SD06-004", 1], ["BP02-096", 1]] as [string, number][])("%s may prune with no enemy in BATTLE", (no, hidden) => {
    const s = scene({ hand: [no, "SD06-014"], field: [{ no: "SD03-013", place: "BACK" }, ...covered(hidden)], retreat: ["SD06-014"] }, {});
    take(s, "panggil", no);
    take(s, "FRONT");
    expect(prompts(s, no)).toBe(true);
  });

  it("PB02-012 may prune while attacking a weakness", () => {
    const s = attacking({ field: [{ no: "PB02-012", place: "FRONT" }], retreat: ["SD06-014"] }, {});
    take(s, "serang", "PB02-012", "FRONT");
    expect(prompts(s, "PB02-012")).toBe(true);
  });

  it("BP02-082 may mill when the enemy BACK is taken", () => {
    const s = attacking({ field: [{ no: "BP02-071", place: "FRONT", attached: ["BP02-082"] }] }, { field: [{ no: "SD03-012", place: "FRONT" }, { no: "SD03-013", place: "BACK" }] });
    take(s, "serang", "BP02-071", "FRONT");
    expect(prompts(s, "BP02-082")).toBe(true);
  });
});
