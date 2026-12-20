import { beforeAll, describe, expect, it } from "vitest";
import { installScripts, type Script } from "../../src/sim/engine.js";
import type { Place, Side } from "../../src/sim/model.js";
import { SCRIPTS as CORE } from "../../src/sim/scripts.js";
import { choose, type Session } from "../../src/sim/session.js";
import { BP02B } from "../../src/sim/sets/bp02b.js";
import { FILLER, allCards, attacking, cards, covered, decision, lv, numbers, offered, onField, options, passTurn, pow, prompts, reach, repeat, scene, side, take, unitOf, type Placed } from "../scene.js";

beforeAll(() => {
  scene({}, {});
  installScripts(new Map([...[...cards.keys()].map((no): [string, Script] => [no, {}]), ...CORE, ...BP02B]));
});

const IRON_MAN = "SD01-012";
const HULK = "SD01-013";
const FALCON = "SD03-013";
const CAP4 = "SD03-012";
const CAP6 = "SD03-008";
const THOR = "SD02-012";
const ANT_MAN = "SD04-012";
const HAWKEYE = "SD04-013";
const FULL: Placed[] = [{ no: FALCON, place: "FRONT" }, { no: FALCON, place: "WING_L" }, { no: FALCON, place: "WING_R" }, { no: FALCON, place: "BACK" }];

const MORE: Placed = { no: THOR, place: "BACK" };

const callIn = (s: Session, no: string, place: Place, keep: string[] = []): void => {
  take(s, "panggil", no);
  if (decision(s)?.kind === "sacrifice") {
    const known = new Map(allCards(s).map((c) => [c.uid, c.no]));
    const paid = options(s).find((o) => !(o.uids ?? []).some((uid) => keep.includes(known.get(uid) ?? "")));
    if (!paid) throw new Error(`No way to pay for ${no}`);
    choose(s, paid.id);
  }
  if (decision(s)?.kind === "place") take(s, place);
};
const down = (s: Session, which: Side): number => side(s, which).units.filter((u) => u.faceDown).length;
const usable = (s: Session, no: string): boolean => offered(s, "efek", no) !== undefined;
const quiet = (s: Session): void => expect(decision(s)?.kind).toBe("action");

describe("BP02 orange", () => {
  it("BP02-053 prunes 1 from RETREAT, attaches and gives Lv+1, R+1, Power+1000", () => {
    const s = scene({ hand: ["BP02-053"], field: [{ no: FALCON, place: "FRONT" }], retreat: [FILLER] }, {});
    take(s, "efek", "BP02-053");
    expect(numbers(unitOf(s, 0, FALCON).attached)).toEqual(["BP02-053"]);
    expect([lv(s, 0, FALCON), reach(s, 0, FALCON), pow(s, 0, FALCON)]).toEqual([4, 3, 4500]);
    expect(numbers(side(s, 0).void)).toEqual([FILLER]);
  });
  it("BP02-053 needs a card in RETREAT and a face-up character, and does not buff itself", () => {
    expect(usable(scene({ hand: ["BP02-053"], field: [{ no: FALCON, place: "FRONT" }] }, {}), "BP02-053")).toBe(false);
    expect(usable(scene({ hand: ["BP02-053"], field: covered(2), retreat: [FILLER] }, {}), "BP02-053")).toBe(false);
    expect(pow(scene({ field: [{ no: "BP02-053", place: "FRONT" }] }, {}), 0, "BP02-053")).toBe(3000);
  });

  it("BP02-054 cuts R of the enemy FRONT by its side's Weaknesses, only from BATTLE", () => {
    const foe = { field: [{ no: HAWKEYE, place: "FRONT" }, { no: THOR, place: "WING_L" }] as Placed[] };
    const s = scene({ field: [{ no: "BP02-054", place: "BACK" }] }, foe);
    expect([reach(s, 1, HAWKEYE), reach(s, 1, THOR)]).toEqual([2, 4]);
    expect(reach(scene({ field: [{ no: "BP02-054", place: "BASE" }] }, foe), 1, HAWKEYE)).toBe(5);
  });
  it("BP02-054 comes back from VOID for a pruned Mutant", () => {
    const s = scene({ hand: ["BP02-053", "BP02-055"], field: [{ no: FALCON, place: "FRONT" }], retreat: ["BP02-054"] }, {});
    take(s, "efek", "BP02-053");
    expect(prompts(s, "BP02-054")).toBe(true);
    take(s, "pakai");
    take(s, "WING_L");
    expect(unitOf(s, 0, "BP02-054").place).toBe("WING_L");
    expect(numbers(side(s, 0).void)).toEqual(["BP02-055"]);
  });
  it("BP02-054 stays in VOID without a Mutant in HAND", () => {
    const s = scene({ hand: ["BP02-053", FALCON], field: [{ no: FALCON, place: "FRONT" }], retreat: ["BP02-054"] }, {});
    take(s, "efek", "BP02-053");
    quiet(s);
  });

  it("BP02-055 takes back only an orange Lv5+", () => {
    const s = scene({ hand: ["BP02-055"], retreat: ["BP02-057", IRON_MAN, "BP02-065"] }, {});
    callIn(s, "BP02-055", "FRONT");
    take(s, "pakai");
    expect(numbers(side(s, 0).hand)).toEqual(["BP02-057"]);
    const none = scene({ hand: ["BP02-055"], retreat: [IRON_MAN, "BP02-065"] }, {});
    callIn(none, "BP02-055", "FRONT");
    quiet(none);
  });

  it("BP02-056 is Lv0 on the field and has BLOCK", () => {
    const s = attacking({ field: [{ no: FALCON, place: "FRONT" }] }, { field: [{ no: "BP02-056", place: "WING_L" }] });
    expect(lv(s, 1, "BP02-056")).toBe(0);
    take(s, "serang", undefined, "FRONT");
    expect(offered(s, "block", "BP02-056")).toBeDefined();
  });
  it("BP02-056 replaces an attacked X-Men, who goes back to HAND", () => {
    const s = attacking({ field: [{ no: CAP4, place: "FRONT" }, MORE] }, { hand: ["BP02-056"], field: [{ no: "BP02-055", place: "FRONT" }] });
    take(s, "serang", CAP4, "FRONT");
    expect(prompts(s, "BP02-056")).toBe(true);
    take(s, "pakai");
    take(s, "WING_L");
    expect(unitOf(s, 1, "BP02-056").place).toBe("WING_L");
    expect(numbers(side(s, 1).hand)).toEqual(["BP02-055"]);
  });
  it.each([
    ["no X-Men trait", [{ no: FALCON, place: "FRONT" }]],
    ["a full BATTLE", [{ no: "BP02-055", place: "FRONT" }, ...FULL.slice(1)]],
  ] as [string, Placed[]][])("BP02-056 stays quiet with %s", (_label, field) => {
    const s = attacking({ field: [{ no: CAP4, place: "FRONT" }, MORE] }, { hand: ["BP02-056"], field });
    take(s, "serang", CAP4, "FRONT");
    expect(numbers(side(s, 1).hand)).toEqual(["BP02-056"]);
    expect(prompts(s, "BP02-056")).toBe(false);
  });

  it("BP02-057 gets R+1 only while outnumbered on BATTLE", () => {
    const r = (foes: number): number => reach(scene({ field: [{ no: "BP02-057", place: "FRONT" }] }, { field: FULL.slice(0, foes) }), 0, "BP02-057");
    expect([r(1), r(2)]).toEqual([1, 2]);
  });
  it("BP02-057 retreats an R4+ enemy with a Human in BASE, then loses R", () => {
    const s = scene({ hand: ["BP02-057"], field: [{ no: FALCON, place: "BASE" }, { no: HULK, place: "BACK" }, ...covered(3)] }, { field: [{ no: HAWKEYE, place: "BACK" }, { no: FALCON, place: "FRONT" }] });
    callIn(s, "BP02-057", "FRONT", [FALCON]);
    expect(numbers(side(s, 1).retreat)).toEqual([HAWKEYE]);
    expect(reach(s, 0, "BP02-057")).toBe(0);
  });
  it("BP02-057 does nothing without a face-up Human in BASE", () => {
    const s = scene({ hand: ["BP02-057"], field: covered(6, FALCON) }, { field: [{ no: HAWKEYE, place: "BACK" }] });
    callIn(s, "BP02-057", "FRONT");
    expect(side(s, 1).retreat).toHaveLength(0);
    expect(reach(s, 0, "BP02-057")).toBe(1);
  });

  it("BP02-058 is at distance 3 from the enemy FRONT in the enemy Battle Phase", () => {
    const hits = (no: string, from: Place, at: Place): boolean => offered(attacking({ field: [{ no, place: from }] }, { field: [{ no: "BP02-058", place: at }] }), "serang", no, at) !== undefined;
    expect(hits(IRON_MAN, "FRONT", "FRONT")).toBe(false);
    expect(hits("SD02-013", "FRONT", "FRONT")).toBe(true);
    expect(hits(IRON_MAN, "WING_L", "FRONT")).toBe(true);
  });
  it("BP02-058 keeps its normal distance on its own turn", () => {
    const s = attacking({ field: [{ no: "BP02-058", place: "FRONT" }] }, { field: [{ no: FALCON, place: "FRONT" }] });
    expect(offered(s, "serang", "BP02-058", "FRONT")).toBeDefined();
  });

  it("BP02-059 prunes 3 and sets the attacker's R to 1, once per turn", () => {
    const s = attacking({ field: [{ no: FALCON, place: "WING_L" }, { no: HAWKEYE, place: "WING_R" }, MORE] }, { field: [{ no: "BP02-059", place: "FRONT" }], retreat: repeat(FILLER, 6) });
    take(s, "serang", FALCON, "FRONT");
    expect(reach(s, 0, FALCON)).toBe(1);
    expect(side(s, 1).void).toHaveLength(3);
    expect(onField(s, 1, "BP02-059")).toBe(true);
    take(s, "serang", HAWKEYE, "FRONT");
    expect(reach(s, 0, HAWKEYE)).toBe(5);
    expect(side(s, 1).void).toHaveLength(3);
  });
  it("BP02-059 leaves R alone when fewer than 3 can be pruned", () => {
    const s = attacking({ field: [{ no: FALCON, place: "WING_L" }] }, { field: [{ no: "BP02-059", place: "FRONT" }], retreat: repeat(FILLER, 2) });
    take(s, "serang", FALCON, "FRONT");
    expect(reach(s, 0, FALCON)).toBe(2);
  });

  it.each([
    ["itself", [{ no: "BP02-060", place: "FRONT" }]],
    ["its host", [{ no: FALCON, place: "FRONT", attached: ["BP02-060"] }]],
  ] as [string, Placed[]][])("BP02-060 goes on top of the deck after %s falls", (_label, field) => {
    const s = attacking({ field: [{ no: CAP4, place: "FRONT" }, MORE] }, { field, deck: repeat(HULK, 5) });
    take(s, "serang", CAP4, "FRONT");
    expect(prompts(s, "BP02-060")).toBe(true);
    take(s, "pakai");
    expect(side(s, 1).deck.map((c) => c.no)).toEqual(["BP02-060", ...repeat(HULK, 4)]);
    expect(side(s, 1).retreat.some((c) => c.no === HULK)).toBe(true);
  });
  it("BP02-060 ignores a discard from the deck", () => {
    const s = scene({ hand: ["PB02-008"], deck: ["BP02-060", ...repeat(FILLER, 9)] }, {});
    callIn(s, "PB02-008", "FRONT");
    take(s, "pakai");
    quiet(s);
  });

  it("BP02-061 returns 6 from VOID and may retreat an enemy anywhere on the field", () => {
    const s = scene({ hand: ["BP02-061"], void: repeat(FILLER, 7) }, { field: [{ no: FALCON, place: "BASE" }] });
    callIn(s, "BP02-061", "FRONT");
    take(s, "pakai");
    take(s, "pakai");
    expect([side(s, 0).void.length, side(s, 0).deck.length]).toEqual([1, 26]);
    expect(numbers(side(s, 1).retreat)).toEqual([FALCON]);
  });
  it("BP02-061 may decline the retreat and needs 6 cards in VOID", () => {
    const s = scene({ hand: ["BP02-061"], void: repeat(FILLER, 6) }, { field: [{ no: FALCON, place: "BASE" }] });
    callIn(s, "BP02-061", "FRONT");
    take(s, "pakai");
    take(s, "lewat");
    expect(onField(s, 1, FALCON)).toBe(true);
    const few = scene({ hand: ["BP02-061"], void: repeat(FILLER, 5) }, { field: [{ no: FALCON, place: "BASE" }] });
    callIn(few, "BP02-061", "FRONT");
    quiet(few);
  });

  it("BP02-062 cuts 1000 after a discard from the deck", () => {
    const s = scene({ hand: ["PB02-008"], deck: ["BP02-062", ...repeat(FILLER, 9)] }, { field: [{ no: FALCON, place: "BASE" }] });
    callIn(s, "PB02-008", "FRONT");
    take(s, "pakai");
    expect(pow(s, 1, FALCON)).toBe(2500);
  });
  it("BP02-062 cuts 1000 after losing a fight and after paying for a call", () => {
    const lost = attacking({ field: [{ no: "BP02-062", place: "FRONT" }, MORE] }, { field: [{ no: FALCON, place: "FRONT" }] });
    take(lost, "serang", "BP02-062", "FRONT");
    expect(pow(lost, 1, FALCON)).toBe(2500);
    const paid = scene({ hand: [CAP4], field: [{ no: "BP02-062", place: "BACK" }, ...covered(1)] }, { field: [{ no: FALCON, place: "FRONT" }] });
    callIn(paid, CAP4, "FRONT");
    expect(pow(paid, 1, FALCON)).toBe(2500);
  });

  it("BP02-063 brings back an Asgard Lv6 that lost, then is pruned", () => {
    const s = attacking({ field: [{ no: IRON_MAN, place: "FRONT" }] }, { field: [{ no: "BP02-079", place: "FRONT" }, { no: "BP02-063", place: "BASE" }] });
    take(s, "serang", IRON_MAN, "FRONT");
    expect(prompts(s, "BP02-063")).toBe(true);
    take(s, "pakai");
    take(s, "WING_L");
    expect(unitOf(s, 1, "BP02-079").place).toBe("WING_L");
    expect(numbers(side(s, 1).void)).toEqual(["BP02-063"]);
  });
  it.each([
    ["an Asgard below Lv6", THOR, "BASE"],
    ["a Lv6 without Asgard", "BP02-085", "BASE"],
    ["Frigga on BATTLE", "BP02-079", "BACK"],
  ] as [string, string, Place][])("BP02-063 stays quiet with %s", (_label, no, place) => {
    const s = attacking({ field: [{ no: IRON_MAN, place: "FRONT" }] }, { field: [{ no, place: "FRONT" }, { no: "BP02-063", place }] });
    take(s, "serang", IRON_MAN, "FRONT");
    expect(prompts(s, "BP02-063")).toBe(false);
    expect(numbers(side(s, 1).retreat)).toEqual([no]);
  });
  it("BP02-063 ignores an Asgard paid for a call", () => {
    const s = scene({ hand: [IRON_MAN], field: [{ no: "BP02-079", place: "FRONT" }, { no: "BP02-063", place: "BASE" }] }, {});
    callIn(s, IRON_MAN, "FRONT", ["BP02-063"]);
    quiet(s);
  });

  it("BP02-064 prunes an enemy of Lv4 or below and goes under the deck", () => {
    const s = scene({ hand: ["BP02-064"], field: [{ no: "BP01-074", place: "FRONT" }, { no: "BP01-072", place: "WING_L" }, ...covered(4)] }, { field: [{ no: CAP4, place: "BASE" }, { no: IRON_MAN, place: "FRONT" }] });
    callIn(s, "BP02-064", "BACK", ["BP01-074", "BP01-072"]);
    take(s, "pakai");
    expect(numbers(side(s, 1).void)).toEqual([CAP4]);
    expect(side(s, 0).deck.at(-1)?.no).toBe("BP02-064");
  });
  it("BP02-064 needs both partners on BATTLE", () => {
    const s = scene({ hand: ["BP02-064"], field: [{ no: "BP01-074", place: "FRONT" }, { no: "BP01-072", place: "BASE" }, ...covered(4)] }, { field: [{ no: CAP4, place: "BASE" }] });
    callIn(s, "BP02-064", "BACK", ["BP01-074", "BP01-072"]);
    quiet(s);
  });

  it("BP02-065 discards the top card and retreats only an R0 enemy of Lv4 or below", () => {
    const s = scene({ hand: ["BP02-065"], field: covered(4) }, { field: [{ no: ANT_MAN, place: "FRONT" }, { no: HULK, place: "WING_L" }] });
    callIn(s, "BP02-065", "FRONT");
    take(s, "pakai");
    expect(numbers(side(s, 1).retreat)).toEqual([ANT_MAN]);
    expect(side(s, 0).retreat).toHaveLength(5);
  });

  it("BP02-066 sets 2 cards and returns to HAND, also while attached", () => {
    const s = scene({ field: [{ no: "BP02-066", place: "BACK" }] }, {});
    take(s, "efek", "BP02-066");
    expect([numbers(side(s, 0).hand), down(s, 0), side(s, 0).deck.length]).toEqual([["BP02-066"], 2, 18]);
    const under = scene({ field: [{ no: FALCON, place: "BACK", attached: ["BP02-066"] }] }, {});
    take(under, "efek", "BP02-066");
    expect(numbers(side(under, 0).hand)).toEqual(["BP02-066"]);
    expect(unitOf(under, 0, FALCON).attached).toHaveLength(0);
  });
  it("BP02-066 needs 2 free places in BASE", () => {
    expect(usable(scene({ field: [{ no: "BP02-066", place: "BACK" }, ...covered(5)] }, {}), "BP02-066")).toBe(false);
    expect(usable(scene({ field: [{ no: "BP02-066", place: "BACK" }, ...covered(4)] }, {}), "BP02-066")).toBe(true);
  });

  it("BP02-067 has Power+2000 against a Weakness and attacks twice", () => {
    expect(pow(scene({ field: [{ no: "BP02-067", place: "FRONT" }] }, { field: FULL }), 0, "BP02-067")).toBe(3500);
    const s = attacking({ field: [{ no: "BP02-067", place: "FRONT" }] }, {});
    expect(pow(s, 0, "BP02-067")).toBe(5500);
    take(s, "serang", "BP02-067", "FRONT");
    take(s, "serang", "BP02-067", "FRONT");
    expect(side(s, 0).points).toBe(2);
    expect(offered(s, "serang", "BP02-067")).toBeUndefined();
  });

  it("BP02-068 gains the Power of a discarded Lv3 or below", () => {
    const s = attacking({ hand: [HULK, CAP4], field: [{ no: "BP02-068", place: "FRONT" }, MORE] }, { field: [{ no: CAP4, place: "BACK" }] });
    take(s, "serang", "BP02-068", "FRONT");
    take(s, "pakai");
    expect(pow(s, 0, "BP02-068")).toBe(5500);
    expect(numbers(side(s, 0).retreat)).toEqual([HULK]);
  });
  it("BP02-068 cannot discard a Lv4", () => {
    const s = attacking({ hand: [CAP4], field: [{ no: "BP02-068", place: "FRONT" }] }, {});
    take(s, "serang", "BP02-068", "FRONT");
    expect(prompts(s, "BP02-068")).toBe(false);
  });

  it("BP02-069 prunes another BASE character, itself and an enemy of Lv4 or below", () => {
    const s = scene({ field: [{ no: "BP02-069", place: "BASE" }, { no: FALCON, place: "BASE" }] }, { field: [{ no: CAP4, place: "BASE" }, { no: IRON_MAN, place: "FRONT" }] });
    take(s, "efek", "BP02-069");
    expect(numbers(side(s, 0).void)).toEqual(["BP02-069", FALCON]);
    expect(numbers(side(s, 1).void)).toEqual([CAP4]);
  });
  it("BP02-069 cannot pay with itself or a set card, and works only in BASE", () => {
    expect(usable(scene({ field: [{ no: "BP02-069", place: "BASE" }, ...covered(1)] }, {}), "BP02-069")).toBe(false);
    expect(usable(scene({ field: [{ no: "BP02-069", place: "FRONT" }, { no: FALCON, place: "BASE" }] }, {}), "BP02-069")).toBe(false);
  });

  it("BP02-070 trades itself for a Lv6 Captain America when a character enters", () => {
    const s = scene({ hand: [FALCON], field: [{ no: "BP02-070", place: "BASE" }], retreat: [CAP6, CAP4] }, {});
    callIn(s, FALCON, "FRONT");
    expect(prompts(s, "BP02-070")).toBe(true);
    take(s, "pakai");
    expect(numbers(side(s, 0).hand)).toEqual([CAP6]);
    expect(numbers(side(s, 0).void)).toEqual(["BP02-070"]);
  });
  it("BP02-070 ignores an enemy entering and a Lv4 Captain America", () => {
    const foe = scene({ hand: [FALCON] }, { field: [{ no: "BP02-070", place: "BASE" }], retreat: [CAP6] });
    callIn(foe, FALCON, "FRONT");
    quiet(foe);
    const low = scene({ hand: [FALCON], field: [{ no: "BP02-070", place: "BASE" }], retreat: [CAP4] }, {});
    callIn(low, FALCON, "FRONT");
    quiet(low);
  });
});

describe("BP02 purple", () => {
  it("BP02-072 is Lv4 in BASE and Lv2 on BATTLE", () => {
    expect(lv(scene({ field: [{ no: "BP02-072", place: "BASE" }] }, {}), 0, "BP02-072")).toBe(4);
    expect(lv(scene({ field: [{ no: "BP02-072", place: "FRONT" }] }, {}), 0, "BP02-072")).toBe(2);
  });
  it("BP02-072 discards a Mutant and places it while behind on Lv", () => {
    const s = scene({ hand: ["BP02-085", FALCON], field: [{ no: "BP02-072", place: "BASE" }] }, { field: [{ no: FALCON, place: "FRONT" }] });
    take(s, "efek", "BP02-072");
    take(s, "pakai");
    take(s, "FRONT");
    expect(unitOf(s, 0, "BP02-085").place).toBe("FRONT");
    expect(usable(s, "BP02-072")).toBe(false);
  });
  it("BP02-072 leaves the Mutant in RETREAT at equal Lv, and needs BASE and a Mutant", () => {
    const s = scene({ hand: ["BP02-085"], field: [{ no: "BP02-072", place: "BASE" }, { no: FALCON, place: "FRONT" }] }, { field: [{ no: FALCON, place: "FRONT" }] });
    take(s, "efek", "BP02-072");
    quiet(s);
    expect(numbers(side(s, 0).retreat)).toEqual(["BP02-085"]);
    expect(usable(scene({ hand: ["BP02-085"], field: [{ no: "BP02-072", place: "FRONT" }] }, {}), "BP02-072")).toBe(false);
    expect(usable(scene({ hand: [FALCON], field: [{ no: "BP02-072", place: "BASE" }] }, {}), "BP02-072")).toBe(false);
  });

  it("BP02-073 is discarded to place a Captain Marvel from RETREAT", () => {
    const s = attacking({ field: [{ no: IRON_MAN, place: "FRONT" }] }, { hand: ["BP02-073"], field: [{ no: "BP02-088", place: "FRONT" }] });
    take(s, "serang", IRON_MAN, "FRONT");
    expect(prompts(s, "BP02-073")).toBe(true);
    take(s, "pakai");
    take(s, "c", "BP02-088");
    take(s, "WING_L");
    expect(unitOf(s, 1, "BP02-088").place).toBe("WING_L");
    expect(numbers(side(s, 1).retreat)).toEqual(["BP02-073"]);
  });
  it("BP02-073 ignores other names and a Captain Marvel paid for a call", () => {
    const s = attacking({ field: [{ no: IRON_MAN, place: "FRONT" }] }, { hand: ["BP02-073"], field: [{ no: FALCON, place: "FRONT" }] });
    take(s, "serang", IRON_MAN, "FRONT");
    expect(prompts(s, "BP02-073")).toBe(false);
    const paid = scene({ hand: ["BP02-073", CAP4], field: [{ no: "BP02-088", place: "FRONT" }] }, {});
    callIn(paid, CAP4, "FRONT");
    quiet(paid);
  });

  it.each(["SD06-012", "SD06-008"])("BP02-074 joins from HAND when %s enters, then draws 1", (no) => {
    const s = scene({ hand: [no, "BP02-074"] }, {});
    callIn(s, no, "BASE");
    expect(prompts(s, "BP02-074")).toBe(true);
    take(s, "pakai");
    take(s, "FRONT");
    expect(onField(s, 0, "BP02-074")).toBe(true);
    expect(numbers(side(s, 0).hand)).toEqual([FILLER]);
  });
  it("BP02-074 ignores other traits", () => {
    const s = scene({ hand: [FALCON, "BP02-074"] }, {});
    callIn(s, FALCON, "BASE");
    quiet(s);
  });
  it("BP02-074 places a The Cabal character that enters VOID, once per turn", () => {
    const s = scene({ hand: ["BP02-053", "BP02-053"], field: [{ no: "BP02-074", place: "BASE" }], retreat: ["PB02-014", "PB02-014"] }, {});
    take(s, "efek", "BP02-053");
    expect(prompts(s, "BP02-074")).toBe(true);
    take(s, "pakai");
    take(s, "BACK");
    expect(unitOf(s, 0, "PB02-014").place).toBe("BACK");
    take(s, "efek", "BP02-053");
    take(s, "u", "BP02-074");
    quiet(s);
    expect(numbers(side(s, 0).void)).toEqual(["PB02-014"]);
  });

  it("BP02-075 is placed from HAND with 5 in VOID, not with 4", () => {
    const s = scene({ hand: ["BP02-075"], void: repeat(FILLER, 5) }, {});
    take(s, "efek", "BP02-075");
    take(s, "FRONT");
    expect(onField(s, 0, "BP02-075")).toBe(true);
    expect(usable(scene({ hand: ["BP02-075"], void: repeat(FILLER, 4) }, {}), "BP02-075")).toBe(false);
  });
  it.each([[7, true], [6, false]])("BP02-075 with %i in VOID attacks twice: %s", (count, twice) => {
    const s = attacking({ field: [{ no: "BP02-075", place: "FRONT" }], void: repeat(FILLER, count) }, {});
    take(s, "serang", "BP02-075", "FRONT");
    expect(offered(s, "serang", "BP02-075") !== undefined).toBe(twice);
  });

  it("BP02-078 counts both players' Weaknesses and sets the top card at the end of its turn", () => {
    const s = scene({ field: [{ no: "BP02-078", place: "FRONT" }] }, { field: [{ no: FALCON, place: "FRONT" }] });
    expect([reach(s, 0, "BP02-078"), pow(s, 0, "BP02-078")]).toEqual([6, 7000]);
    passTurn(s);
    expect(down(s, 0)).toBe(1);
    passTurn(s);
    expect(down(s, 0)).toBe(1);
  });
  it("BP02-078 sets nothing when one player has no Weakness", () => {
    const s = scene({ field: [{ no: "BP02-078", place: "BASE" }] }, { field: FULL });
    expect(pow(s, 0, "BP02-078")).toBe(5000);
    passTurn(s);
    expect(down(s, 0)).toBe(0);
  });

  it.each([["FRONT", 5000], ["BASE", 4000]] as [Place, number][])("BP02-079 called to %s leaves the enemy at %i", (place, left) => {
    const s = scene({ hand: ["BP02-079"], field: [{ no: THOR, place: "BASE" }, { no: HULK, place: "BACK" }, ...covered(3)] }, { field: [{ no: IRON_MAN, place: "FRONT" }] });
    callIn(s, "BP02-079", place, [THOR]);
    expect(pow(s, 1, IRON_MAN)).toBe(left);
  });

  it("BP02-080 places another Asgard once Hela is in RETREAT, even from its own discard", () => {
    const s = scene({ hand: ["BP02-080"], field: covered(6), retreat: [THOR, "BP02-080"], deck: ["SD05-016", ...repeat(FILLER, 9)] }, {});
    callIn(s, "BP02-080", "FRONT");
    take(s, "pakai");
    take(s, "WING_L");
    expect(unitOf(s, 0, THOR).place).toBe("WING_L");
  });
  it("BP02-080 places nothing without Hela", () => {
    const s = scene({ hand: ["BP02-080"], field: covered(6), retreat: [THOR] }, {});
    callIn(s, "BP02-080", "FRONT");
    take(s, "pakai");
    quiet(s);
    expect(onField(s, 0, THOR)).toBe(false);
  });

  it("BP02-084 draws 1 and retreats one enemy set card", () => {
    const s = scene({ hand: ["BP02-084"] }, { field: [...covered(2), { no: FALCON, place: "BASE" }] });
    callIn(s, "BP02-084", "FRONT");
    expect(side(s, 0).hand).toHaveLength(1);
    expect([down(s, 1), numbers(side(s, 1).retreat)]).toEqual([1, [FILLER]]);
  });

  it("BP02-085 comes back with Power+3000 after losing on its own turn", () => {
    const s = attacking({ field: [{ no: "BP02-085", place: "FRONT" }, ...covered(1)] }, { field: [{ no: IRON_MAN, place: "FRONT" }] });
    take(s, "serang", "BP02-085", "FRONT");
    expect(prompts(s, "BP02-085")).toBe(true);
    take(s, "pakai");
    take(s, "FRONT");
    expect(pow(s, 0, "BP02-085")).toBe(7000);
    expect([down(s, 0), numbers(side(s, 0).retreat)]).toEqual([0, [FILLER]]);
  });
  it("BP02-085 needs a set card and its own turn", () => {
    const bare = attacking({ field: [{ no: "BP02-085", place: "FRONT" }, MORE] }, { field: [{ no: IRON_MAN, place: "FRONT" }] });
    take(bare, "serang", "BP02-085", "FRONT");
    expect(prompts(bare, "BP02-085")).toBe(false);
    const foe = attacking({ field: [{ no: IRON_MAN, place: "FRONT" }] }, { field: [{ no: "BP02-085", place: "FRONT" }, ...covered(1)] });
    take(foe, "serang", IRON_MAN, "FRONT");
    expect(prompts(foe, "BP02-085")).toBe(false);
  });

  it.each([["pakai", false], ["lewat", true]])("BP02-087 with %s leaves BLOCK usable: %s", (answer, blocks) => {
    const s = attacking({ field: [{ no: "BP02-087", place: "FRONT" }], retreat: [FILLER] }, { field: [{ no: "BP02-095", place: "WING_L" }, { no: "SD02-013", place: "FRONT" }] });
    take(s, "serang", "BP02-087", "FRONT");
    take(s, answer);
    if (answer === "pakai") take(s, "u", "BP02-095");
    expect(offered(s, "block", "BP02-095") !== undefined).toBe(blocks);
  });

  it("BP02-088 cuts an enemy on BATTLE by its own Power", () => {
    const s = attacking({ field: [{ no: "BP02-088", place: "FRONT" }, MORE], retreat: [FILLER] }, { field: [{ no: IRON_MAN, place: "BACK" }] });
    take(s, "serang", "BP02-088", "FRONT");
    take(s, "pakai");
    expect(pow(s, 1, IRON_MAN)).toBe(4000);
    expect(side(s, 0).void).toHaveLength(1);
  });
  it.each(["BP02-087", "BP02-088", "PB02-016"])("%s needs a card in RETREAT", (no) => {
    const s = attacking({ field: [{ no, place: "FRONT" }] }, { field: [{ no: IRON_MAN, place: "BACK" }] });
    take(s, "serang", no, "FRONT");
    expect(prompts(s, no)).toBe(false);
  });

  it("BP02-089 gives R+1 to its side's BATTLE characters of Power 3000 or higher", () => {
    const s = scene({ hand: ["PB02-020"], field: [{ no: "BP02-089", place: "FRONT" }, { no: CAP4, place: "WING_L" }, { no: "SD03-014", place: "WING_R" }, { no: FALCON, place: "BASE" }] }, {});
    callIn(s, "PB02-020", "BASE");
    take(s, "u", "BP02-089");
    expect([reach(s, 0, "BP02-089"), reach(s, 0, CAP4), reach(s, 0, "SD03-014"), reach(s, 0, FALCON)]).toEqual([3, 2, 2, 2]);
  });
  it("BP02-089 ignores an increase on another character", () => {
    const s = scene({ hand: ["PB02-020"], field: [{ no: "BP02-089", place: "FRONT" }, { no: CAP4, place: "WING_L" }] }, {});
    callIn(s, "PB02-020", "BASE");
    take(s, "u", CAP4);
    expect([reach(s, 0, "BP02-089"), reach(s, 0, CAP4)]).toEqual([1, 2]);
  });

  it("BP02-094 called to BASE takes an enemy Lv3 from RETREAT and is covered", () => {
    const s = scene({ hand: ["BP02-094"] }, { retreat: [FALCON, CAP4] });
    callIn(s, "BP02-094", "BASE");
    expect(unitOf(s, 0, FALCON)).toMatchObject({ place: "BASE", faceDown: false });
    expect(unitOf(s, 0, "BP02-094").faceDown).toBe(true);
    expect(numbers(side(s, 1).retreat)).toEqual([CAP4]);
  });
  it("BP02-094 does nothing on BATTLE, and stays face-up without a target or room", () => {
    const battle = scene({ hand: ["BP02-094"] }, { retreat: [FALCON] });
    callIn(battle, "BP02-094", "FRONT");
    expect(side(battle, 1).retreat).toHaveLength(1);
    const full = scene({ hand: ["BP02-094"], field: covered(5) }, { retreat: [FALCON] });
    callIn(full, "BP02-094", "BASE");
    expect(onField(full, 0, "BP02-094")).toBe(true);
  });

  it("BP02-097 sets the top card for Power-2000, once per turn", () => {
    const s = scene({ hand: ["BP02-097", FALCON] }, {});
    callIn(s, "BP02-097", "FRONT");
    take(s, "pakai");
    expect([pow(s, 0, "BP02-097"), down(s, 0)]).toEqual([2000, 1]);
    callIn(s, FALCON, "WING_L");
    quiet(s);
  });
  it("BP02-097 cannot pay with a full BASE", () => {
    const s = scene({ hand: ["BP02-097"], field: covered(6) }, {});
    callIn(s, "BP02-097", "FRONT");
    quiet(s);
    expect(pow(s, 0, "BP02-097")).toBe(4000);
  });

  it("BP02-099 goes to BASE and may fetch a Lv3 from VOID", () => {
    const s = scene({ hand: ["BP02-099"], void: [FALCON, CAP4] }, {});
    take(s, "efek", "BP02-099");
    expect(offered(s, "c", CAP4)).toBeUndefined();
    expect(offered(s, "cukup")).toBeDefined();
    take(s, "c", FALCON);
    expect(unitOf(s, 0, "BP02-099").place).toBe("BASE");
    expect(numbers(side(s, 0).hand)).toEqual([FALCON]);
    expect(usable(scene({ hand: ["BP02-099"], field: covered(6), void: [FALCON] }, {}), "BP02-099")).toBe(false);
  });
});

describe("PB02 orange", () => {
  it("PB02-001 attaches a GOTG from RETREAT and may release an attached card at 2 or more", () => {
    const s = scene({ hand: [FILLER], field: [{ no: "PB02-001", place: "FRONT", attached: ["PB02-006"] }], retreat: ["PB02-005", FALCON] }, {});
    take(s, "efek", "PB02-001");
    expect(prompts(s, "PB02-001")).toBe(true);
    take(s, "pakai");
    take(s, "c", "PB02-006");
    take(s, "WING_L");
    expect(unitOf(s, 0, "PB02-006").place).toBe("WING_L");
    expect(numbers(unitOf(s, 0, "PB02-001").attached)).toEqual(["PB02-005"]);
    expect(numbers(side(s, 0).retreat)).toEqual([FILLER, FALCON].sort());
    expect(usable(s, "PB02-001")).toBe(false);
  });
  it("PB02-001 does not trigger at 1 attached card and needs a GOTG in RETREAT", () => {
    const s = scene({ hand: [FILLER], field: [{ no: "PB02-001", place: "BASE" }], retreat: ["PB02-005"] }, {});
    take(s, "efek", "PB02-001");
    quiet(s);
    expect(usable(scene({ field: [{ no: "PB02-001", place: "BASE" }], retreat: [FALCON] }, {}), "PB02-001")).toBe(false);
  });
  it("PB02-001 works in the opponent's Counter Step", () => {
    const s = attacking({ field: [{ no: CAP4, place: "FRONT" }] }, { field: [{ no: "PB02-001", place: "BASE" }], retreat: ["PB02-005"] });
    take(s, "serang", CAP4, "FRONT");
    expect(usable(s, "PB02-001")).toBe(true);
  });

  it.each([["SD03-003", true], ["PB02-016", true], [FALCON, false]])("PB02-002 with %s in VOID has COUNTER: %s", (no, counter) => {
    const s = attacking({ field: [{ no: FALCON, place: "BACK" }, { no: CAP4, place: "FRONT" }] }, { hand: ["PB02-002", "SD03-014"], void: [no] });
    take(s, "serang", CAP4, "FRONT");
    expect(offered(s, "counter", "PB02-002") !== undefined).toBe(counter);
    expect(offered(s, "counter", "SD03-014")).toBeDefined();
  });
  it("PB02-002 attaches an enemy Lv3 or below from BATTLE while behind on Rush Points", () => {
    const s = scene({ hand: ["PB02-002"] }, { field: [{ no: FALCON, place: "BACK" }, { no: CAP4, place: "FRONT" }], points: 1 });
    callIn(s, "PB02-002", "FRONT");
    take(s, "pakai");
    expect(numbers(unitOf(s, 0, "PB02-002").attached)).toEqual([FALCON]);
    expect(onField(s, 1, FALCON)).toBe(false);
  });
  it.each([["equal points", "FRONT", 0], ["BASE", "BASE", 1]] as [string, Place, number][])("PB02-002 stays quiet with %s", (_label, place, points) => {
    const s = scene({ hand: ["PB02-002"] }, { field: [{ no: FALCON, place: "BACK" }], points });
    callIn(s, "PB02-002", place);
    quiet(s);
  });

  it("PB02-003 adds the Lv of its attached cards to R and Power on BATTLE", () => {
    const stats = (place: Place): number[] => {
      const s = scene({ field: [{ no: "PB02-003", place, attached: ["PB02-006", "PB02-009"] }] }, {});
      return [reach(s, 0, "PB02-003"), pow(s, 0, "PB02-003")];
    };
    expect([stats("FRONT"), stats("BASE")]).toEqual([[8, 8500], [0, 500]]);
  });
  it("PB02-003 rescues a GOTG that lost on BATTLE", () => {
    const s = attacking({ field: [{ no: IRON_MAN, place: "FRONT" }] }, { hand: ["PB02-003"], field: [{ no: "PB02-006", place: "FRONT" }] });
    take(s, "serang", IRON_MAN, "FRONT");
    expect(prompts(s, "PB02-003")).toBe(true);
    take(s, "pakai");
    take(s, "BACK");
    expect(numbers(unitOf(s, 1, "PB02-003").attached)).toEqual(["PB02-006"]);
    expect(pow(s, 1, "PB02-003")).toBe(2500);
  });
  it("PB02-003 ignores a loser without GOTG", () => {
    const s = attacking({ field: [{ no: IRON_MAN, place: "FRONT" }] }, { hand: ["PB02-003"], field: [{ no: FALCON, place: "FRONT" }] });
    take(s, "serang", IRON_MAN, "FRONT");
    expect(prompts(s, "PB02-003")).toBe(false);
  });

  it("PB02-004 cannot be called and is placed at exactly 6500 Power on BATTLE", () => {
    const field: Placed[] = [{ no: IRON_MAN, place: "FRONT" }, { no: "PB02-003", place: "BACK" }];
    const s = scene({ hand: ["PB02-004"], field: [...field, ...covered(6)] }, {});
    expect(offered(s, "panggil", "PB02-004")).toBeUndefined();
    take(s, "efek", "PB02-004");
    expect(unitOf(s, 0, "PB02-004").place).toBe("WING_L");
    expect(usable(scene({ hand: ["PB02-004"], field: field.slice(0, 1) }, {}), "PB02-004")).toBe(false);
    expect(usable(scene({ hand: ["PB02-004"], field: [{ no: IRON_MAN, place: "FRONT" }, { no: "PB02-003", place: "BASE" }] }, {}), "PB02-004")).toBe(false);
  });

  it.each([
    ["PB02-004", "BACK", true],
    ["PB02-004", "WING_L", false],
    [IRON_MAN, "BACK", false],
  ] as [string, Place, boolean][])("PB02-005 behind %s from %s gives AIR STRIKE: %s", (front, place, air) => {
    const s = attacking({ field: [{ no: front, place: "FRONT" }, { no: "PB02-005", place }] }, { field: [{ no: FALCON, place: "FRONT" }] });
    expect(offered(s, "serang", front, "FRONT:air") !== undefined).toBe(air);
  });

  it.each([
    ["PB02-005", ["PB02-005"], []],
    ["PB02-009", [], ["PB02-009"]],
    ["SD02-013", [], ["SD02-013"]],
  ])("PB02-006 revealing %s", (top, hand, retreat) => {
    const s = scene({ field: [{ no: "PB02-006", place: "BASE" }], deck: [top, ...repeat(FILLER, 9)] }, {});
    take(s, "efek", "PB02-006");
    expect([numbers(side(s, 0).hand), numbers(side(s, 0).retreat)]).toEqual([hand, retreat]);
    expect(usable(s, "PB02-006")).toBe(false);
  });
  it("PB02-006 works only in BASE", () => {
    expect(usable(scene({ field: [{ no: "PB02-006", place: "FRONT" }] }, {}), "PB02-006")).toBe(false);
  });

  it("PB02-007 cannot move from BATTLE but can from BASE", () => {
    expect(offered(scene({ field: [{ no: "PB02-007", place: "FRONT" }] }, {}), "pindah", "PB02-007")).toBeUndefined();
    expect(offered(scene({ field: [{ no: "PB02-007", place: "BASE" }] }, {}), "pindah", "PB02-007")).toBeDefined();
  });
  it.each([["PB02-005", false], [FALCON, true]])("PB02-007 next to %s lets the enemy BACK act: %s", (no, free) => {
    const foe = { field: [{ no: "PB02-007", place: "FRONT" }, { no, place: "WING_L" }] as Placed[] };
    const mine = { field: [{ no: HAWKEYE, place: "BACK" }] as Placed[] };
    expect(offered(attacking(mine, foe), "serang", HAWKEYE) !== undefined).toBe(free);
    expect(offered(scene(mine, foe), "pindah", HAWKEYE) !== undefined).toBe(free);
  });

  it("PB02-008 discards 3 and takes back a GOTG with a different name", () => {
    const s = scene({ hand: ["PB02-008"], retreat: ["PB02-005", "PB02-008", FALCON] }, {});
    callIn(s, "PB02-008", "FRONT");
    take(s, "pakai");
    expect(numbers(side(s, 0).hand)).toEqual(["PB02-005"]);
    expect([side(s, 0).deck.length, side(s, 0).retreat.length]).toEqual([17, 5]);
  });

  it("PB02-009 prunes from the enemy RETREAT and cuts by that Power", () => {
    const s = scene({ hand: ["PB02-009"], field: covered(6) }, { field: [{ no: IRON_MAN, place: "BACK" }], retreat: [HULK] });
    callIn(s, "PB02-009", "FRONT");
    take(s, "pakai");
    expect(pow(s, 1, IRON_MAN)).toBe(1500);
    expect(numbers(side(s, 1).void)).toEqual([HULK]);
  });
  it("PB02-009 does nothing in BASE or with an empty enemy RETREAT", () => {
    const inBase = scene({ hand: ["PB02-009"], field: covered(6) }, { field: [{ no: IRON_MAN, place: "BACK" }], retreat: [HULK] });
    callIn(inBase, "PB02-009", "BASE");
    quiet(inBase);
    const empty = scene({ hand: ["PB02-009"], field: covered(6) }, { field: [{ no: IRON_MAN, place: "BACK" }] });
    callIn(empty, "PB02-009", "FRONT");
    quiet(empty);
  });

  it("PB02-010 changes the enemy FRONT's R by Star-Lord's presence", () => {
    const foe = { field: [{ no: FALCON, place: "FRONT" }, { no: THOR, place: "BACK" }] as Placed[] };
    const alone = scene({ field: [{ no: "PB02-010", place: "WING_L" }] }, foe);
    expect([reach(alone, 1, FALCON), reach(alone, 1, THOR)]).toEqual([1, 4]);
    expect(reach(scene({ field: [{ no: "PB02-010", place: "WING_L" }, { no: "PB02-007", place: "BASE" }] }, foe), 1, FALCON)).toBe(3);
    expect(reach(scene({ field: [{ no: "PB02-010", place: "BASE" }] }, foe), 1, FALCON)).toBe(2);
  });
});

describe("PB02 purple", () => {
  const revived = (points: number, retreat: number): Session => {
    const s = attacking({ field: [{ no: "PB02-011", place: "FRONT" }], retreat: repeat(FILLER, retreat), points }, { hand: ["BP01-066"], field: [{ no: FALCON, place: "FRONT" }, { no: IRON_MAN, place: "BACK" }] });
    take(s, "serang", "PB02-011", "FRONT");
    take(s, "pakai");
    take(s, "FRONT");
    return s;
  };
  it("PB02-011 prunes 3 and an enemy when one enters on its own turn with 6 points", () => {
    const s = revived(6, 3);
    expect(prompts(s, "PB02-011")).toBe(true);
    take(s, "pakai");
    take(s, "u", IRON_MAN);
    expect(side(s, 0).void).toHaveLength(3);
    expect(numbers(side(s, 1).void)).toEqual(["BP01-066", IRON_MAN].sort());
  });
  it.each([[5, 3], [6, 2]])("PB02-011 stays quiet with %i points and %i cards in RETREAT", (points, retreat) => {
    expect(prompts(revived(points, retreat), "PB02-011")).toBe(false);
  });
  it("PB02-011 stays quiet on the opponent's turn", () => {
    const s = scene({ hand: [FALCON] }, { field: [{ no: "PB02-011", place: "FRONT" }], retreat: repeat(FILLER, 3), points: 6 });
    callIn(s, FALCON, "FRONT");
    quiet(s);
  });

  it("PB02-013 gets 1000 per Captain Marvel in RETREAT and borrows one's effects", () => {
    const s = scene({ field: [{ no: "PB02-013", place: "FRONT" }], retreat: ["PB02-016", "SD05-002", FALCON] }, {});
    expect(pow(s, 0, "PB02-013")).toBe(3500);
    take(s, "efek", "PB02-013");
    take(s, "c", "PB02-016");
    expect(usable(s, "PB02-013")).toBe(false);
    take(s, "selesai");
    take(s, "tetap");
    take(s, "serang", "PB02-013", "FRONT");
    expect(prompts(s, "PB02-013")).toBe(true);
    take(s, "pakai");
    take(s, "c", FALCON);
    expect(offered(s, "serang", "PB02-013")).toBeDefined();
  });
  it("PB02-013 borrows only on BATTLE and only from a Captain Marvel", () => {
    expect(usable(scene({ field: [{ no: "PB02-013", place: "BASE" }], retreat: ["PB02-016"] }, {}), "PB02-013")).toBe(false);
    expect(usable(scene({ field: [{ no: "PB02-013", place: "FRONT" }], retreat: [FALCON] }, {}), "PB02-013")).toBe(false);
  });

  it("PB02-014 turns BASE cards into R up to 2 and into Power from 3", () => {
    const stats = (count: number, place: Place = "FRONT"): number[] => {
      const s = scene({ field: [{ no: "PB02-014", place }, ...covered(count)] }, {});
      return [reach(s, 0, "PB02-014"), pow(s, 0, "PB02-014")];
    };
    expect([stats(0), stats(2), stats(3), stats(3, "BASE")]).toEqual([[1, 1000], [3, 1000], [1, 4000], [1, 1000]]);
  });

  it.each([["pakai", true], ["lewat", false]])("PB02-016 with %s attacks again: %s", (answer, again) => {
    const s = attacking({ field: [{ no: "PB02-016", place: "FRONT" }], retreat: [FILLER, FILLER] }, {});
    take(s, "serang", "PB02-016", "FRONT");
    take(s, answer);
    expect(offered(s, "serang", "PB02-016") !== undefined).toBe(again);
  });

  it("PB02-017 prunes a purple card to cut every enemy on BATTLE by 500", () => {
    const foe = { field: [{ no: FALCON, place: "FRONT" }, { no: HULK, place: "BACK" }, { no: IRON_MAN, place: "BASE" }] as Placed[] };
    const s = scene({ hand: ["PB02-017"], field: covered(5), retreat: ["SD06-001"] }, foe);
    callIn(s, "PB02-017", "FRONT");
    take(s, "pakai");
    expect([pow(s, 1, FALCON), pow(s, 1, HULK), pow(s, 1, IRON_MAN)]).toEqual([3000, 4000, 6000]);
    expect(numbers(side(s, 0).void)).toEqual(["SD06-001"]);
    const none = scene({ hand: ["PB02-017"], field: covered(5) }, foe);
    callIn(none, "PB02-017", "FRONT");
    quiet(none);
  });

  it.each([[CAP4, true], [FALCON, false]])("PB02-018 hitting a set %s may go again: %s", (hidden, again) => {
    const s = scene({ field: [{ no: "PB02-018", place: "BACK" }], retreat: repeat(CAP4, 3) }, { field: covered(3, hidden) });
    take(s, "efek", "PB02-018");
    expect([down(s, 1), numbers(side(s, 1).void)]).toEqual([2, [hidden]]);
    expect(usable(s, "PB02-018")).toBe(again);
  });
  it("PB02-018 needs BATTLE and a card in RETREAT", () => {
    expect(usable(scene({ field: [{ no: "PB02-018", place: "BASE" }], retreat: [FILLER] }, { field: covered(1) }), "PB02-018")).toBe(false);
    expect(usable(scene({ field: [{ no: "PB02-018", place: "BACK" }] }, { field: covered(1) }), "PB02-018")).toBe(false);
  });

  const lowFoes = { field: [{ no: "BP02-099", place: "BASE" }, { no: FALCON, place: "FRONT", attached: ["BP02-061"] }, ...covered(1)] as Placed[] };
  it("PB02-019 alone on BATTLE retreats every enemy Lv1 card, attached ones included, not set cards", () => {
    const s = scene({ hand: ["PB02-019"], retreat: [FILLER] }, lowFoes);
    callIn(s, "PB02-019", "FRONT");
    take(s, "pakai");
    expect(numbers(side(s, 1).retreat)).toEqual(["BP02-061", "BP02-099"]);
    expect([onField(s, 1, FALCON), down(s, 1)]).toEqual([true, 1]);
  });
  it("PB02-019 only pays when another character is on BATTLE", () => {
    const s = scene({ hand: ["PB02-019"], field: [{ no: FALCON, place: "BACK" }], retreat: [FILLER] }, lowFoes);
    callIn(s, "PB02-019", "FRONT");
    take(s, "pakai");
    expect([side(s, 0).void.length, side(s, 1).retreat.length]).toEqual([1, 0]);
  });

  it("PB02-020 gives R+1 and Power+1000 to a character on BATTLE, also from BASE", () => {
    const s = scene({ hand: ["PB02-020"], field: [{ no: FALCON, place: "FRONT" }] }, {});
    callIn(s, "PB02-020", "BASE");
    expect([reach(s, 0, FALCON), pow(s, 0, FALCON)]).toEqual([3, 4500]);
    passTurn(s);
    expect([reach(s, 0, FALCON), pow(s, 0, FALCON)]).toEqual([2, 3500]);
  });
});

describe("attached cards", () => {
  it("a card attached from RETREAT is not a character entering the field", () => {
    const s = scene({ field: [{ no: "PB02-001", place: "FRONT" }, { no: "BP02-070", place: "BASE" }, { no: "BP02-097", place: "BACK" }], retreat: ["PB02-005", CAP6] }, {});
    take(s, "efek", "PB02-001");
    expect(numbers(unitOf(s, 0, "PB02-001").attached)).toEqual(["PB02-005"]);
    quiet(s);
  });
  it.each(["BP02-056", "BP02-057", "BP02-067", "BP02-075", "BP02-078", "PB02-003", "PB02-013", "PB02-014"])("%s does not give its own bonus to its host", (no) => {
    const s = scene({ field: [{ no: FALCON, place: "FRONT", attached: [no] }, ...covered(3)], void: repeat(FILLER, 7), retreat: ["BP02-088"] }, { field: FULL.slice(0, 3) });
    expect([lv(s, 0, FALCON), reach(s, 0, FALCON), pow(s, 0, FALCON)]).toEqual([3, 2, 3500]);
    expect(usable(s, no)).toBe(false);
  });
  it("PB02-007 attached does not lock its host", () => {
    expect(offered(scene({ field: [{ no: FALCON, place: "FRONT", attached: ["PB02-007"] }] }, {}), "pindah", FALCON)).toBeDefined();
  });
});

describe("edges of the printed text", () => {
  const sneak = (hand: string[], field: Placed[]): Session => {
    const s = scene({ hand: ["BP02-061"], void: repeat(FILLER, 6) }, { hand, field });
    callIn(s, "BP02-061", "FRONT");
    take(s, "pakai");
    take(s, "pakai");
    return s;
  };
  it("BP02-053 can go onto a character in BASE", () => {
    const s = scene({ hand: ["BP02-053"], field: [{ no: FALCON, place: "BASE" }], retreat: [FILLER] }, {});
    take(s, "efek", "BP02-053");
    expect([lv(s, 0, FALCON), pow(s, 0, FALCON)]).toEqual([4, 4500]);
  });
  it.each(["BP02-055", "BP02-084"])("%s does nothing when placed by an effect instead of called", (no) => {
    const s = scene({ hand: [no], field: [{ no: "BP02-072", place: "BASE" }], retreat: ["BP02-057"] }, { field: [{ no: IRON_MAN, place: "FRONT" }, ...covered(1)] });
    take(s, "efek", "BP02-072");
    take(s, "pakai");
    take(s, "FRONT");
    expect(onField(s, 0, no)).toBe(true);
    quiet(s);
    expect([side(s, 0).hand.length, down(s, 1)]).toEqual([0, 1]);
  });
  it.each([["BP02-058", false], [THOR, true]])("%s in WING can be hit by an R2 enemy on FRONT: %s", (no, hit) => {
    const s = attacking({ field: [{ no: FALCON, place: "FRONT" }] }, { field: [{ no, place: "WING_L" }] });
    expect(reach(s, 0, FALCON)).toBe(2);
    expect(offered(s, "serang", FALCON, "WING_L") !== undefined).toBe(hit);
  });
  it("BP02-059 also answers an attack on a Weakness", () => {
    const s = attacking({ field: [{ no: HAWKEYE, place: "FRONT" }, MORE] }, { field: [{ no: "BP02-059", place: "BACK" }], retreat: repeat(FILLER, 3) });
    take(s, "serang", HAWKEYE, "WING_L");
    expect([reach(s, 0, HAWKEYE), side(s, 1).void.length]).toEqual([1, 3]);
  });
  it.each([
    ["BP02-063", [], [{ no: "BP02-079", place: "FRONT" }, { no: "BP02-063", place: "BASE" }], "BP02-079"],
    ["BP02-073", ["BP02-073"], [{ no: "BP02-088", place: "FRONT" }], "BP02-088"],
    ["PB02-003", ["PB02-003"], [{ no: "PB02-006", place: "FRONT" }], "PB02-006"],
  ] as [string, string[], Placed[], string][])("%s answers a retreat by the opponent's effect", (no, hand, field, fallen) => {
    const s = sneak(hand, field);
    if (decision(s)?.kind === "target") take(s, "u", fallen);
    expect(prompts(s, no)).toBe(true);
    expect(decision(s)?.side).toBe(1);
  });
  it.each([["BP02-073", "BP02-088"], ["PB02-003", "PB02-006"]])("%s ignores a fall from BASE", (no, fallen) => {
    quiet(sneak([no], [{ no: fallen, place: "BASE" }]));
  });
  it("BP02-064 counts a partner attached on BATTLE and never offers a set card or Lv5+", () => {
    const s = scene({ hand: ["BP02-064"], field: [{ no: "BP01-074", place: "FRONT", attached: ["BP01-072"] }, ...covered(4)] }, { field: [{ no: CAP4, place: "BASE" }, { no: FALCON, place: "BACK" }, { no: IRON_MAN, place: "FRONT" }, ...covered(1)] });
    callIn(s, "BP02-064", "BACK", ["BP01-074"]);
    take(s, "pakai");
    expect(options(s)).toHaveLength(2);
    take(s, "u", FALCON);
    expect(numbers(side(s, 1).void)).toEqual([FALCON]);
  });
  it("BP02-070 answers its own entry", () => {
    const s = scene({ hand: ["BP02-070"], retreat: [CAP6] }, {});
    callIn(s, "BP02-070", "FRONT");
    expect(prompts(s, "BP02-070")).toBe(true);
  });
  it("BP02-074 ignores an enemy The Cabal character that enters VOID", () => {
    const s = scene({ hand: ["PB02-009"], field: [{ no: "BP02-074", place: "WING_L" }, ...covered(6)] }, { field: [{ no: IRON_MAN, place: "FRONT" }], retreat: ["PB02-014"] });
    callIn(s, "PB02-009", "FRONT", ["BP02-074"]);
    take(s, "pakai");
    expect(numbers(side(s, 1).void)).toEqual(["PB02-014"]);
    quiet(s);
  });
  it("BP02-085 also comes back after both characters lose", () => {
    const s = attacking({ field: [{ no: "BP02-085", place: "FRONT" }, ...covered(1)] }, { field: [{ no: "BP02-075", place: "FRONT" }] });
    take(s, "serang", "BP02-085", "FRONT");
    expect(prompts(s, "BP02-085")).toBe(true);
  });
  it("BP02-088 works once per turn and may be declined", () => {
    const s = attacking({ field: [{ no: "BP02-088", place: "FRONT" }, MORE], retreat: repeat(FILLER, 3) }, { field: [{ no: IRON_MAN, place: "BACK" }] });
    unitOf(s, 0, "BP02-088").extraAttacks = 1;
    take(s, "serang", "BP02-088", "FRONT");
    take(s, "pakai");
    take(s, "serang", "BP02-088", "FRONT");
    expect(prompts(s, "BP02-088")).toBe(false);
    expect(side(s, 0).void).toHaveLength(1);
  });
  it("BP02-099 may leave the Lv3 in VOID", () => {
    const s = scene({ hand: ["BP02-099"], void: [FALCON] }, {});
    take(s, "efek", "BP02-099");
    take(s, "cukup");
    expect([side(s, 0).hand.length, side(s, 0).void.length]).toEqual([0, 1]);
  });
  it("PB02-002 takes the character only, its attached card goes to RETREAT", () => {
    const s = scene({ hand: ["PB02-002"] }, { field: [{ no: FALCON, place: "BACK", attached: ["PB02-006"] }], points: 1 });
    callIn(s, "PB02-002", "FRONT");
    take(s, "pakai");
    expect(numbers(unitOf(s, 0, "PB02-002").attached)).toEqual([FALCON]);
    expect(numbers(side(s, 1).retreat)).toEqual(["PB02-006"]);
  });
  it("PB02-013 loses the borrowed effect after the turn", () => {
    const s = scene({ field: [{ no: "PB02-013", place: "FRONT" }], retreat: ["PB02-016"] }, {});
    take(s, "efek", "PB02-013");
    expect(unitOf(s, 0, "PB02-013").flags.map((f) => f.name)).toContain("as:PB02-016");
    passTurn(s);
    expect(unitOf(s, 0, "PB02-013").flags).toEqual([]);
  });
  it("PB02-020 offers only its own side's BATTLE, itself included", () => {
    const s = scene({ hand: ["PB02-020"], field: [{ no: FALCON, place: "BACK" }, { no: HULK, place: "BASE" }] }, { field: [{ no: IRON_MAN, place: "FRONT" }] });
    callIn(s, "PB02-020", "FRONT");
    expect(options(s)).toHaveLength(2);
    expect([offered(s, "u", "PB02-020"), offered(s, "u", FALCON)].every(Boolean)).toBe(true);
  });
});

describe("UNIQUE", () => {
  it.each(["BP02-054", "BP02-056", "BP02-057", "BP02-059", "BP02-061", "BP02-063", "BP02-067", "BP02-070", "BP02-072", "BP02-074", "BP02-075", "BP02-089", "BP02-097", "PB02-001", "PB02-002", "PB02-003", "PB02-007", "PB02-011", "PB02-017"])("%s is UNIQUE", (no) => {
    expect(BP02B.get(no)?.keywords).toContain("UNIQUE");
  });
  it("no other card of the batch is UNIQUE", () => {
    expect([...BP02B].filter(([, card]) => card.keywords?.includes("UNIQUE"))).toHaveLength(19);
  });
});

describe("whole batch", () => {
  const field: Placed[] = [{ no: FALCON, place: "FRONT" }, { no: "PB02-001", place: "WING_L", attached: ["PB02-006"] }, { no: THOR, place: "BASE" }, ...covered(3)];
  const enemy: Placed[] = [{ no: CAP4, place: "FRONT" }, { no: ANT_MAN, place: "WING_L" }, { no: HAWKEYE, place: "BACK" }, { no: FALCON, place: "BASE" }, ...covered(2)];
  it("has 51 cards", () => expect(BP02B.size).toBe(51));
  it.each([...BP02B.keys()])("%s plays from HAND without throwing", (no) => {
    const pile = ["BP02-088", "BP02-057", "PB02-005", CAP6, "PB02-014", THOR, FALCON];
    const s = scene({ hand: [no, "BP02-065", FALCON], field, retreat: pile, void: pile }, { field: enemy, retreat: pile, hand: ["SD03-014"] });
    for (let step = 0; step < 150 && s.decision && s.game.state.turn < 6; step++) {
      const best = [...options(s)].sort((a, b) => Number(known(s, b.uids, no)) - Number(known(s, a.uids, no)) || b.hint - a.hint)[0];
      if (!best) throw new Error("No option");
      choose(s, best.id);
    }
    expect(allCards(s)).toHaveLength(new Set(allCards(s).map((c) => c.uid)).size);
  });
});

const known = (s: Session, uids: number[] | undefined, no: string): boolean => {
  const own = allCards(s).filter((c) => c.no === no).map((c) => c.uid);
  return decision(s)?.kind === "action" && (uids ?? []).some((uid) => own.includes(uid));
};
