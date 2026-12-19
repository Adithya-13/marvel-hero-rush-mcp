import { describe, expect, it } from "vitest";
import catalog from "../data/cards.json" with { type: "json" };
import type { Card as CatalogCard } from "../src/cards/schema.js";
import { toCards } from "../src/sim/cards.js";
import { level, power, range, settle } from "../src/sim/engine.js";
import { type Card, type Decision, type LogEntry, type Option, type Place, type Player, type Side, type State, type Unit } from "../src/sim/model.js";
import { DECKS, deckById, deckProblems, expand } from "../src/sim/decks.js";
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
    flags: [],
    autoFlags: [],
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

const scene = (mine: SideSpec, foe: SideSpec, extra: Partial<State> = {}, log: (e: LogEntry) => void = () => undefined): Session => {
  const turn = extra.turn ?? 3;
  const state: State = {
    ...newState({ seed: 1, decks: [BU, DOOM], names: ["P0", "P1"], first: 0 }),
    turn,
    phase: "action",
    players: [buildPlayer(mine, 0, turn), buildPlayer(foe, 1, turn)],
    ...extra,
  };
  settle({ state, cards, log: () => undefined });
  return begin(state, cards, log);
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

describe("effects a human plays", () => {
  const falcon = (foe: SideSpec): { session: Session; missed: string[] } => {
    const missed: string[] = [];
    const session = scene({ hand: ["SD03-002"] }, foe, { freeHand: 0 }, (e) => e.miss && missed.push(e.text));
    take(session, "panggil", "SD03-002");
    take(session, "FRONT");
    return { session, missed };
  };

  it("lets the player pick the target even when only one is legal", () => {
    const { session, missed } = falcon({ field: [{ no: "SD06-004", place: "WING_L" }] });
    expect([decision(session)?.kind, decision(session)?.source, options(session).length]).toEqual(["target", "SD03-002", 1]);
    take(session, "u", "SD06-004");
    expect([unitOf(session, 1, "SD06-004").place, missed]).toEqual(["BASE", []]);
  });

  it("tells the player that a full BASE sends the target to RETREAT", () => {
    const { session, missed } = falcon({ field: [{ no: "SD06-004", place: "WING_L" }, ...covered(6)] });
    expect(decision(session)?.prompt).toMatch(/masuk RETREAT/);
    take(session, "u", "SD06-004");
    expect([numbers(side(session, 1).retreat), side(session, 1).units.length, missed]).toEqual([["SD06-004"], 6, []]);
  });

  it("says why the effect does nothing when no WING is of Lv4 or below", () => {
    const { session, missed } = falcon({ field: [{ no: "SD03-012", place: "FRONT" }] });
    expect(missed).toHaveLength(1);
    expect(missed[0]).toMatch(/nggak ada WING lawan Lv4 ke bawah/);
    expect(decision(session)?.kind).toBe("action");
  });
});

describe("turn structure", () => {
  const opening = (first: Side = 0): Session => begin(newState({ seed: 7, decks: [BU, DOOM], names: ["P0", "P1"], first }), cards);

  it("uses two legal decks", () => {
    expect(DECKS.map((d) => deckProblems(cards, expand(d.cards)))).toEqual([[], []]);
  });

  it("deals 6, replaces the returned cards and lets the first player decide first", () => {
    const s = opening(1);
    expect([decision(s)?.kind, decision(s)?.side, side(s, 1).hand.length]).toEqual(["mulligan", 1, 6]);
    take(s, "balik");
    take(s, "cukup");
    expect([decision(s)?.side, side(s, 1).hand.length, side(s, 1).deck.length]).toEqual([0, 6, 44]);
  });

  it("draws 2 each turn, the first turn included", () => {
    const s = opening();
    take(s, "cukup");
    take(s, "cukup");
    expect([decision(s)?.kind, side(s, 0).hand.length]).toEqual(["action", 8]);
  });

  it("limits the first player's first turn to 1 call and no Battle Phase", () => {
    const s = scene({ hand: ["SD03-012", "SD03-013", "SD06-016"] }, {}, { turn: 1 });
    take(s, "panggil", "SD03-013");
    take(s, "FRONT");
    expect(offered(s, "panggil")).toBeUndefined();
    take(s, "selesai");
    expect([s.game.state.turn, s.game.state.active, side(s, 0).points]).toEqual([2, 1, 0]);
  });

  it("gives the second player a Battle Phase on turn 2", () => {
    const s = scene({}, { field: [{ no: "SD03-012", place: "FRONT" }] }, { turn: 2, active: 1 });
    take(s, "selesai");
    take(s, "tetap");
    take(s, "serang", "SD03-012", "FRONT");
    expect(side(s, 1).points).toBe(1);
  });

  it("allows 3 calls per turn", () => {
    const s = scene({ hand: ["SD03-013", "SD06-016", "PB02-015", "SD06-014"] }, {});
    for (const [no, place] of [["SD03-013", "FRONT"], ["SD06-016", "WING_L"], ["PB02-015", "BACK"]] as const) {
      take(s, "panggil", no);
      take(s, place);
    }
    expect(offered(s, "panggil")).toBeUndefined();
  });

  it("deploys 1 card face-down to BASE and draws 1, once per turn", () => {
    const s = scene({ hand: ["SD03-013", "SD06-016"] }, {});
    take(s, "tutup", "SD03-013");
    expect(unitOf(s, 0, "SD03-013")).toMatchObject({ place: "BASE", faceDown: true });
    expect([side(s, 0).hand.length, side(s, 0).deck.length]).toEqual([2, 19]);
    expect(offered(s, "tutup")).toBeUndefined();
  });

  it("refuses base deployment into a full BASE", () => {
    expect(offered(scene({ hand: ["SD03-013"], field: covered(6) }, {}), "tutup")).toBeUndefined();
  });

  it("allows one BATTLE-BASE move per character that was not placed this turn", () => {
    const s = scene({ field: [{ no: "SD03-013", place: "FRONT" }, { no: "SD06-016", place: "BASE", placedTurn: 3 }, ...covered(1)] }, {});
    expect(offered(s, "pindah", "SD06-016")).toBeUndefined();
    expect(offered(s, "pindah", FILLER)).toBeUndefined();
    take(s, "pindah", "SD03-013", "BASE");
    expect(offered(s, "pindah", "SD03-013")).toBeUndefined();
  });

  it("discards down to 9 at the end of the turn, only for the turn player", () => {
    const s = scene({ hand: repeat("SD03-012", 11) }, { hand: repeat("SD03-012", 12) });
    passTurn(s);
    expect([side(s, 0).hand.length, side(s, 0).retreat.length, side(s, 1).hand.length]).toEqual([9, 2, 14]);
  });

  it("ends this-turn modifiers at the end of the turn", () => {
    const s = scene({ hand: ["BP02-036"] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "panggil", "BP02-036");
    take(s, "FRONT");
    take(s, "pakai");
    passTurn(s);
    expect(pow(s, 1, "SD03-012")).toBe(5500);
  });
});

describe("calling Lv4 or higher", () => {
  const payable = (no: string, field: Placed[]): boolean => offered(scene({ hand: [no], field }, {}), "panggil", no) !== undefined;

  it("needs the exact Lv sum, counting face-down cards as 1", () => {
    expect(payable("SD03-012", [{ no: "SD03-013", place: "FRONT" }, ...covered(1)])).toBe(true);
    expect(payable("SD03-012", covered(4))).toBe(true);
    expect(payable("SD03-012", [{ no: "SD03-008", place: "FRONT" }])).toBe(false);
    expect(payable("SD03-012", [{ no: "SD03-013", place: "FRONT" }, { no: "SD06-016", place: "BACK" }])).toBe(false);
    expect(payable("SD03-012", covered(3))).toBe(false);
  });

  it("uses the current Lv of a character", () => {
    expect(payable("BP02-091", [{ no: "BP02-032", place: "BASE" }])).toBe(true);
    expect(payable("BP02-091", [{ no: "BP02-032", place: "FRONT" }])).toBe(false);
  });

  it("retreats the payment with its attached cards and reuses the freed slot", () => {
    const full: Placed[] = [{ no: "BP02-071", place: "FRONT", attached: ["BP02-092"] }, { no: "SD03-013", place: "WING_L" }, { no: "SD06-016", place: "WING_R" }, { no: "PB02-015", place: "BACK" }, ...covered(6, "SD06-014")];
    const s = scene({ hand: ["SD03-012"], field: full }, {});
    take(s, "panggil", "SD03-012");
    take(s, "s", "BP02-071");
    expect(unitOf(s, 0, "SD03-012")).toMatchObject({ place: "FRONT" });
    expect(numbers(side(s, 0).retreat)).toEqual(["BP02-071", "BP02-092"]);
  });

  it("lets the player choose which face-down card to retreat", () => {
    const s = scene({ hand: ["SD03-012"], field: [{ no: "SD03-013", place: "FRONT" }, ...covered(1, "SD06-014"), ...covered(1, "SD03-014")] }, {});
    take(s, "panggil", "SD03-012");
    expect([offered(s, "c", "SD06-014"), offered(s, "c", "SD03-014")]).not.toContain(undefined);
    take(s, "c", "SD03-014");
    expect(numbers(side(s, 0).retreat)).toEqual(["SD03-013", "SD03-014"]);
    expect(unitOf(s, 0, "SD06-014").faceDown).toBe(true);
  });
});

describe("battle", () => {
  it.each([
    ["FRONT", 1, ["FRONT"]],
    ["FRONT", 2, ["FRONT", "WING_L", "WING_R"]],
    ["FRONT", 3, ["BACK", "FRONT", "WING_L", "WING_R"]],
    ["WING_L", 1, []],
    ["WING_L", 2, ["FRONT"]],
    ["WING_L", 3, ["FRONT", "WING_L", "WING_R"]],
    ["BACK", 2, []],
    ["BACK", 3, ["FRONT"]],
  ] as [Place, 1 | 2 | 3, string[]][])("from %s with R%i reaches %j", (place, r, expected) => {
    const no = { 1: "SD06-016", 2: "SD03-013", 3: "SD06-014" }[r];
    const s = attacking({ field: [{ no, place }] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
    expect(options(s).filter((o) => o.id.startsWith("serang")).map((o) => o.slot).sort()).toEqual(expected);
  });

  it("attacks in the order FRONT, WING, BACK with one attack each", () => {
    const s = attacking({ field: [{ no: "SD03-013", place: "FRONT" }, { no: "SD06-008", place: "WING_L" }, { no: "SD06-014", place: "BACK" }] }, {});
    const ready = (): string[] => ["SD03-013", "SD06-008", "SD06-014"].filter((no) => offered(s, "serang", no));
    expect(ready()).toEqual(["SD03-013"]);
    take(s, "serang", "SD03-013", "FRONT");
    expect(ready()).toEqual(["SD06-008"]);
    take(s, "tahan");
    expect(ready()).toEqual(["SD06-014"]);
    take(s, "serang", "SD06-014", "FRONT");
    expect(side(s, 0).points).toBe(2);
  });

  it("lets the player order the two WING attackers", () => {
    const s = attacking({ field: [{ no: "SD03-013", place: "WING_L" }, { no: "SD06-014", place: "WING_R" }] }, {});
    expect([offered(s, "serang", "SD03-013"), offered(s, "serang", "SD06-014")]).not.toContain(undefined);
  });

  it.each([
    ["wins with more Power", "SD03-012", "SD03-013", [true, false]],
    ["loses with less Power", "SD06-014", "SD03-013", [false, true]],
    ["both lose on a tie", "SD06-016", "SD03-013", [false, false]],
  ] as [string, string, string, boolean[]][])("%s", (_label, attacker, target, expected) => {
    const s = attacking({ field: [{ no: attacker, place: "FRONT" }] }, { field: [{ no: target, place: "FRONT" }] });
    take(s, "serang", attacker, "FRONT");
    expect([onField(s, 0, attacker), onField(s, 1, target)]).toEqual(expected);
    expect(side(s, 0).points).toBe(0);
  });

  it("scores 1 for a weakness", () => {
    const s = attacking({ field: [{ no: "SD06-014", place: "FRONT" }] }, { field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "serang", "SD06-014", "BACK");
    expect(side(s, 0).points).toBe(1);
  });

  it("ends the battle when the attacker leaves the field, even if its card comes back", () => {
    const s = attacking(
      { hand: ["BP01-066"], field: [{ no: "SD03-013", place: "FRONT" }, { no: "SD06-016", place: "WING_L" }] },
      { hand: ["SD03-015"], field: [{ no: "PB02-015", place: "FRONT" }] },
    );
    const before = allCards(s).length;
    take(s, "serang", "SD03-013", "FRONT");
    take(s, "pakai");
    expect(prompts(s, "BP01-066")).toBe(true);
    take(s, "pakai");
    take(s, "FRONT");
    expect(numbers(side(s, 0).retreat)).toEqual([]);
    expect(onField(s, 0, "SD03-013")).toBe(true);
    expect(allCards(s)).toHaveLength(before);
  });

  it("treats a target that left and came back as a new card, so a target is selected again", () => {
    const s = attacking(
      { hand: ["BP02-036"], field: [{ no: "BP02-071", place: "FRONT", attached: ["BP02-092"] }] },
      { hand: ["BP01-066"], field: [{ no: "SD03-014", place: "FRONT" }] },
    );
    take(s, "serang", "BP02-071", "FRONT");
    take(s, "efek", "BP02-071");
    take(s, "pakai");
    expect(prompts(s, "BP01-066")).toBe(true);
    take(s, "pakai");
    take(s, "WING_L");
    expect([decision(s)?.kind, decision(s)?.side]).toEqual(["target", 0]);
  });

  it("BLOCK redirects an attack once per turn", () => {
    const s = attacking({ field: [{ no: "SD03-013", place: "FRONT" }, { no: "SD06-008", place: "WING_L" }] }, { hand: repeat("SD03-012", 4), field: [{ no: "BP02-095", place: "WING_L" }] });
    take(s, "serang", "SD03-013", "FRONT");
    take(s, "block", "BP02-095");
    expect([onField(s, 0, "SD03-013"), onField(s, 1, "BP02-095"), side(s, 0).points]).toEqual([false, true, 0]);
    take(s, "serang", "SD06-008", "FRONT");
    expect(side(s, 0).points).toBe(1);
  });

  it("BLOCK needs the blocker within the attacker's R", () => {
    const s = attacking({ field: [{ no: "SD06-016", place: "FRONT" }] }, { hand: repeat("SD03-012", 4), field: [{ no: "BP02-095", place: "WING_L" }] });
    take(s, "serang", "SD06-016", "FRONT");
    expect(side(s, 0).points).toBe(1);
  });

  it("allows one COUNTER call in the Battle Phase and another in the Counter Phase", () => {
    const s = attacking({ field: [{ no: "SD03-013", place: "FRONT" }, { no: "SD06-008", place: "WING_L" }] }, { hand: repeat("SD03-014", 3) });
    take(s, "serang", "SD03-013", "FRONT");
    take(s, "counter", "SD03-014");
    take(s, "BACK");
    expect(side(s, 0).points).toBe(1);
    take(s, "serang", "SD06-008", "FRONT");
    expect(side(s, 0).points).toBe(2);
    expect(decision(s)?.prompt).toContain("Counter Phase");
    take(s, "counter", "SD03-014");
    take(s, "FRONT");
    expect(side(s, 1).units).toHaveLength(2);
    expect(offered(s, "counter")).toBeUndefined();
  });

  const strike = (foe: SideSpec, extra: Partial<State> = {}): Session => {
    const s = attacking({ hand: ["SD03-014"], field: [{ no: "SD03-013", place: "FRONT" }] }, foe, extra);
    take(s, "serang", "SD03-013", "FRONT");
    return s;
  };

  it("does not ask a human attacker for a COUNTER when nobody answered and the attack already lands", () => {
    const s = strike({}, { freeHand: 0 });
    expect([side(s, 0).points, decision(s)?.prompt]).toEqual([1, "Counter Phase: mau pakai COUNTER?"]);
  });

  it("still lets a human attacker use COUNTER when the attack is losing", () => {
    const s = strike({ field: [{ no: "SD03-008", place: "FRONT" }] }, { freeHand: 0 });
    expect([decision(s)?.kind, decision(s)?.side]).toEqual(["counter", 0]);
    expect(decision(s)?.prompt).toMatch(/^Lawan nggak bales\. Mau bantu/);
  });

  it("still lets a human attacker use COUNTER after the opponent answered", () => {
    const s = strike({ hand: ["SD03-014"] }, { freeHand: 0 });
    expect([decision(s)?.side, decision(s)?.prompt.endsWith("Balas?")]).toEqual([1, true]);
    take(s, "counter", "SD03-014");
    take(s, "BACK");
    expect(decision(s)?.side).toBe(0);
    expect(decision(s)?.prompt).toMatch(/^Lawan udah bales\. Mau bantu/);
  });

  it("keeps asking a bot attacker in every Counter Step", () => {
    const s = strike({});
    expect([side(s, 0).points, decision(s)?.kind, decision(s)?.side]).toEqual([0, "counter", 0]);
  });

  it("reselects a target when a COUNTER call fills the attacked weakness", () => {
    const s = attacking({ field: [{ no: "SD03-013", place: "FRONT" }] }, { hand: ["SD03-014"] });
    take(s, "serang", "SD03-013", "FRONT");
    take(s, "counter", "SD03-014");
    take(s, "FRONT");
    expect([decision(s)?.kind, decision(s)?.side]).toEqual(["target", 0]);
    take(s, "target:WING_L");
    expect(side(s, 0).points).toBe(1);
  });

  it("restarts the Counter Step with the opponent after a new target is selected", () => {
    const s = attacking({ hand: ["SD03-014"], field: [{ no: "SD03-013", place: "FRONT" }] }, { hand: ["SD03-014", "BP02-092"], field: [{ no: "BP02-032", place: "BASE" }] });
    take(s, "serang", "SD03-013", "FRONT");
    take(s, "counter", "SD03-014");
    take(s, "FRONT");
    take(s, "target:WING_L");
    expect([decision(s)?.kind, decision(s)?.side]).toEqual(["counter", 1]);
  });
});

describe("field rules", () => {
  it("retreats a character whose Power reaches 0", () => {
    const s = scene({ hand: ["BP02-036"] }, { field: [{ no: "SD03-014", place: "FRONT" }] });
    take(s, "panggil", "BP02-036");
    take(s, "FRONT");
    take(s, "pakai");
    expect(numbers(side(s, 1).retreat)).toEqual(["SD03-014"]);
  });

  it("sends attached cards to their owner's RETREAT with the character", () => {
    const s = attacking({ field: [{ no: "SD03-013", place: "FRONT" }] }, { hand: ["SD03-016"], field: [{ no: "SD03-012", place: "FRONT" }] });
    take(s, "serang", "SD03-013", "FRONT");
    take(s, "pakai");
    expect(numbers(side(s, 0).retreat)).toEqual(["SD03-013"]);
    expect(numbers(side(s, 1).retreat)).toEqual(["SD03-016"]);
  });

  it("does not count attached cards toward the BASE limit", () => {
    const s = scene({ hand: ["SD03-013"], field: [{ no: "BP02-071", place: "BASE", attached: ["BP02-092", "BP02-093"] }, ...covered(4)] }, {});
    expect(offered(s, "tutup", "SD03-013")).toBeDefined();
  });

  it("drops attached cards when their character is turned face-down", () => {
    const s = scene({ hand: ["SD03-002"] }, { field: [{ no: "BP02-071", place: "WING_L", attached: ["BP02-092"] }, ...covered(3)] });
    take(s, "panggil", "SD03-002");
    take(s, "FRONT");
    expect(unitOf(s, 1, "BP02-071")).toMatchObject({ place: "BASE", faceDown: true, attached: [] });
    expect(numbers(side(s, 1).retreat)).toEqual(["BP02-092"]);
  });

  it("UNIQUE forbids a second copy, attached copies included, but not a face-down one", () => {
    expect(offered(scene({ hand: ["BP02-071"], field: [{ no: "BP02-071", place: "BASE" }] }, {}), "panggil")).toBeUndefined();
    expect(offered(scene({ hand: ["BP02-081"], field: [{ no: "BP02-071", place: "BASE", attached: ["BP02-081", "BP02-092"] }, ...covered(4)] }, {}), "panggil")).toBeUndefined();
    expect(offered(scene({ hand: ["BP02-071"], field: covered(1, "BP02-071") }, {}), "panggil")).toBeDefined();
  });

  it("UNIQUE allows replacing the copy that pays for the call", () => {
    expect(offered(scene({ hand: ["SD03-006"], field: [{ no: "SD03-006", place: "FRONT" }] }, {}), "panggil", "SD03-006")).toBeDefined();
  });
});

describe("ending the game", () => {
  it("is won with 9 Rush Points", () => {
    const s = attacking({ points: 8, field: [{ no: "SD03-012", place: "FRONT" }] }, {});
    take(s, "serang", "SD03-012", "FRONT");
    expect([decision(s), s.game.state.winner, side(s, 0).points]).toEqual([null, 0, 9]);
  });

  it("is lost as soon as the deck is empty", () => {
    const s = scene({ hand: ["SD03-013"], deck: ["SD03-012"] }, {});
    take(s, "tutup", "SD03-013");
    expect([decision(s), s.game.state.winner]).toEqual([null, 1]);
  });

  it("goes on with 1 card left in the deck", () => {
    const s = scene({ hand: ["SD03-013"], deck: ["SD03-012", "SD03-012"] }, {});
    take(s, "tutup", "SD03-013");
    expect(s.game.state.winner).toBeNull();
  });
});

describe("random play", () => {
  const SLOTS: readonly Place[] = ["FRONT", "WING_L", "WING_R", "BACK"];
  const nextRandom = (seed: number): number => (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const broken = (s: Session): string[] => {
    const uids = allCards(s).map((c) => c.uid);
    return [
      ...(uids.length === 100 && new Set(uids).size === 100 ? [] : [`${uids.length} cards, ${new Set(uids).size} distinct`]),
      ...s.game.state.players.flatMap((p) => [
        ...(p.units.filter((u) => u.place === "BASE").length <= 6 ? [] : [`${p.name} BASE over 6`]),
        ...SLOTS.filter((slot) => p.units.filter((u) => u.place === slot).length > 1).map((slot) => `${p.name} ${slot} has more than 1 unit`),
        ...(p.units.some((u) => u.faceDown && u.place !== "BASE") ? [`${p.name} face-down card in BATTLE`] : []),
        ...(p.points >= 0 && p.points <= 9 ? [] : [`${p.name} has ${p.points} points`]),
      ]),
    ];
  };
  const playRandom = (seed: number, decks: [string, string]): string | null => {
    const s = begin(newState({ seed, decks, names: ["P0", "P1"], first: seed % 2 === 0 ? 0 : 1 }), cards);
    const trail: string[] = [];
    for (let random = nextRandom(seed); s.decision; random = nextRandom(random)) {
      const picked = options(s)[Math.floor((random / 4294967296) * options(s).length)];
      if (!picked) return `seed ${seed}: no option`;
      trail.push(picked.id);
      try {
        choose(s, picked.id);
      } catch (reason) {
        return `seed ${seed}: threw ${String(reason)} after ${trail.slice(-6).join(" > ")}`;
      }
      const problems = broken(s);
      if (problems.length > 0) return `seed ${seed} turn ${s.game.state.turn}: ${problems.join("; ")} after ${trail.slice(-6).join(" > ")}`;
      if (trail.length > 20_000) return `seed ${seed}: never ends`;
    }
    return s.game.state.endReason === null ? `seed ${seed}: ended without a reason` : null;
  };

  it.each([
    [BU, DOOM, 1],
    [DOOM, BU, 1],
    [BU, BU, 350],
    [DOOM, DOOM, 1],
  ] as [string, string, number][])("keeps every invariant in 50 games of %s against %s from seed %i", (mine, foe, start) => {
    const failures = Array.from({ length: 50 }, (_, index) => playRandom(start + index, [mine, foe])).filter((f) => f !== null);
    expect(failures).toEqual([]);
  }, 60_000);
});
