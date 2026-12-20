import { describe, expect, it } from "vitest";
import catalog from "../../data/cards.json" with { type: "json" };
import { deploy, flush, handLevel, hasFlag, pruneFromRetreat, setFlag } from "../../src/sim/engine.js";
import type { Place, Side } from "../../src/sim/model.js";
import { choose, type Session } from "../../src/sim/session.js";
import { BP01A } from "../../src/sim/sets/bp01a.js";
import { type Placed, type SideSpec, allCards, attacking, covered, decision, FILLER, lv, numbers, offered, onField, options, passTurn, pow, prompts, reach, repeat, scene, side, take, unitOf } from "../scene.js";

const pay = (s: Session, ...nos: string[]): void => {
  const known = new Map(allCards(s).map((c) => [c.uid, c.no]));
  const wanted = [...nos].sort().join();
  const found = options(s).find((o) => (o.uids ?? []).map((uid) => known.get(uid) ?? "").sort().join() === wanted);
  if (!found) throw new Error(`Cannot pay with ${wanted}`);
  choose(s, found.id);
};
const call = (s: Session, no: string, place: Place = "FRONT"): void => {
  take(s, "panggil", no);
  if (decision(s)?.kind === "place") take(s, place);
};
const toAttack = (s: Session): void => {
  take(s, "selesai");
  if (decision(s)?.kind === "arrange") take(s, "tetap");
};
const hand = (s: Session, which: Side = 0): string[] => numbers(side(s, which).hand);
const grave = (s: Session, which: Side = 0): string[] => numbers(side(s, which).retreat);
const voided = (s: Session, which: Side = 0): string[] => numbers(side(s, which).void);
const sets = (s: Session, which: Side = 0): number => side(s, which).units.filter((u) => u.faceDown).length;
const at = (no: string, place: Place, ...attached: string[]): Placed => ({ no, place, attached });

describe("BP01-001 to BP01-010", () => {
  it("BP01-001 prunes up to the Lv equal to the number of cards paid", () => {
    const s = scene({ hand: ["BP01-001"], field: [at("SD03-013", "FRONT"), at("SD03-013", "WING_L")] }, { field: [at("SD06-011", "BASE"), at("SD06-016", "FRONT")] });
    call(s, "BP01-001");
    expect(voided(s, 1)).toEqual(["SD06-011"]);
    expect(onField(s, 1, "SD06-016")).toBe(true);
  });
  it("BP01-001 counts every set card paid and cannot read face-down cards", () => {
    const s = scene({ hand: ["BP01-001"], field: covered(6) }, { field: [at("LP01-012", "FRONT"), ...covered(1)] });
    call(s, "BP01-001");
    expect(voided(s, 1)).toEqual(["LP01-012"]);
    expect(sets(s, 1)).toBe(1);
  });

  it("BP01-002 is discarded to cut 2000 in the action phase", () => {
    const s = scene({ hand: ["BP01-002"] }, { field: [at("SD03-012", "FRONT"), at("SD03-013", "BASE")] });
    take(s, "efek", "BP01-002");
    expect(pow(s, 1, "SD03-012")).toBe(3500);
    expect(grave(s)).toEqual(["BP01-002"]);
  });
  it("BP01-002 works as a counter in the opponent's attack", () => {
    const s = attacking({ field: [at("SD03-013", "FRONT")] }, { hand: ["BP01-002"], field: [at("SD06-011", "FRONT")] });
    take(s, "serang", "SD03-013", "FRONT");
    take(s, "efek", "BP01-002");
    expect(onField(s, 1, "SD06-011")).toBe(true);
    expect(grave(s)).toEqual(["SD03-013"]);
  });

  it("BP01-003 cuts by its own Power at the end of its turn", () => {
    const s = scene({ field: [at("BP01-003", "WING_L")] }, { field: [at("SD03-013", "FRONT")] });
    passTurn(s);
    expect(grave(s, 1)).toEqual(["SD03-013"]);
  });
  it.each([["BACK"], ["FRONT"]] as [Place][])("BP01-003 does nothing from %s", (place) => {
    const s = scene({ field: [at("BP01-003", place)] }, { field: [at("SD03-013", "FRONT")] });
    passTurn(s);
    expect(onField(s, 1, "SD03-013")).toBe(true);
  });
  it("BP01-003 does nothing after it attacked, or at the end of the opponent's turn", () => {
    const s = attacking({ field: [at("BP01-003", "WING_L")] }, { field: [at("SD03-013", "FRONT")] });
    take(s, "serang", "BP01-003", "WING_L");
    passTurn(s);
    expect(onField(s, 1, "SD03-013")).toBe(true);
    const foe = scene({ field: [at("SD03-013", "FRONT")] }, { field: [at("BP01-003", "WING_L")] });
    passTurn(foe);
    expect(onField(foe, 0, "SD03-013")).toBe(true);
  });

  it("BP01-004 grows with the opponent's BATTLE while only red characters are face-up", () => {
    const foe: SideSpec = { field: [at("SD03-012", "FRONT"), at("SD03-013", "WING_L"), at("SD03-013", "BASE")] };
    const red = scene({ field: [at("BP01-004", "BASE"), at("LP01-013", "FRONT"), ...covered(1)] }, foe);
    expect([lv(red, 0, "BP01-004"), pow(red, 0, "BP01-004")]).toEqual([4, 2500]);
    const mixed = scene({ field: [at("BP01-004", "FRONT"), at("SD03-013", "BASE")] }, foe);
    expect([lv(mixed, 0, "BP01-004"), pow(mixed, 0, "BP01-004")]).toEqual([2, 500]);
  });

  it("BP01-005 is discarded for Power+3000 when a red character attacks", () => {
    const s = attacking({ hand: ["BP01-005"], field: [at("LP01-013", "FRONT")] }, { field: [at("SD03-012", "FRONT")] });
    take(s, "serang", "LP01-013", "FRONT");
    expect(prompts(s, "BP01-005")).toBe(true);
    take(s, "pakai");
    expect(grave(s)).toEqual(["BP01-005"]);
    expect(grave(s, 1)).toEqual(["SD03-012"]);
  });
  it("BP01-005 ignores an attacker that is not red and the opponent's attacker", () => {
    const blue = attacking({ hand: ["BP01-005"], field: [at("SD03-013", "FRONT"), at("LP01-013", "BACK")] }, { field: [at("SD03-012", "FRONT")] });
    take(blue, "serang", "SD03-013", "FRONT");
    expect(hand(blue)).toEqual(["BP01-005"]);
    const foe = attacking({ field: [at("LP01-013", "FRONT")] }, { hand: ["BP01-005"], field: [at("LP01-013", "FRONT")] });
    take(foe, "serang", "LP01-013", "FRONT");
    expect(hand(foe, 1)).toContain("BP01-005");
    expect(grave(foe, 1)).toEqual(["LP01-013"]);
  });

  it.each([[1, 4, 500], [2, 2, 6000], [0, 2, 6000]])("BP01-006 with %i cards in HAND has R%i and Power %i", (count, r, p) => {
    const s = scene({ hand: repeat(FILLER, count), field: [at("BP01-006", "FRONT")] }, {});
    expect([reach(s, 0, "BP01-006"), pow(s, 0, "BP01-006")]).toEqual([r, p]);
  });

  it("BP01-007 comes back from VOID for 2 discards and cuts the FRONT", () => {
    const s = scene({ hand: [FILLER, FILLER], field: [at("BP01-009", "FRONT")], retreat: ["BP01-007"] }, { field: [at("SD03-012", "FRONT")] });
    take(s, "efek", "BP01-009");
    expect(prompts(s, "BP01-007")).toBe(true);
    take(s, "pakai");
    take(s, "WING_L");
    expect(unitOf(s, 0, "BP01-007").place).toBe("WING_L");
    expect(grave(s)).toEqual([FILLER, FILLER]);
    expect(pow(s, 1, "SD03-012")).toBe(3500);
  });
  it("BP01-007 needs 2 cards in HAND", () => {
    const s = scene({ hand: [FILLER], field: [at("BP01-009", "FRONT")], retreat: ["BP01-007"] }, { field: [at("SD03-012", "FRONT")] });
    take(s, "efek", "BP01-009");
    expect(decision(s)?.kind).toBe("action");
    expect(voided(s)).toEqual(["BP01-007"]);
  });

  it("BP01-008 prunes every attached card on both fields", () => {
    const s = scene({ hand: ["BP01-008"], field: [at("SD03-012", "FRONT", "LP01-031")] }, { field: [at("SD03-013", "FRONT", "SD03-016", "LP01-030")] });
    call(s, "BP01-008", "WING_L");
    take(s, "pakai");
    expect([voided(s), voided(s, 1)]).toEqual([["LP01-031"], ["LP01-030", "SD03-016"]]);
    expect(unitOf(s, 1, "SD03-013").attached).toHaveLength(0);
  });
  it("BP01-008 leaves cards protected by BP02-083 and can be declined", () => {
    const s = scene({ hand: ["BP01-008"], field: [at("SD03-012", "FRONT", "LP01-031")] }, { field: [at("SD03-013", "FRONT", "BP02-083")] });
    call(s, "BP01-008", "WING_L");
    take(s, "pakai");
    expect([voided(s), voided(s, 1)]).toEqual([["LP01-031"], []]);
    const declined = scene({ hand: ["BP01-008"] }, { field: [at("SD03-013", "FRONT", "SD03-016")] });
    call(declined, "BP01-008");
    take(declined, "lewat");
    expect(voided(declined, 1)).toEqual([]);
  });

  it("BP01-009 prunes a red Lv5+ to cut 1000 once per turn", () => {
    const s = scene({ field: [at("BP01-009", "FRONT")], retreat: ["LP01-012", "LP01-012"] }, { field: [at("SD03-012", "FRONT")] });
    take(s, "efek", "BP01-009");
    expect([voided(s), pow(s, 1, "SD03-012")]).toEqual([["LP01-012"], 4500]);
    expect(offered(s, "efek", "BP01-009")).toBeUndefined();
  });
  it.each([
    ["a card in BASE", { field: [at("BP01-009", "FRONT"), ...covered(1)], retreat: ["LP01-012"] }],
    ["only a low red or a blue card", { field: [at("BP01-009", "FRONT")], retreat: ["LP01-013", "SD03-008"] }],
    ["the card itself in BASE", { field: [at("BP01-009", "BASE")], retreat: ["LP01-012"] }],
  ] as [string, SideSpec][])("BP01-009 is not offered with %s", (_label, mine) => {
    expect(offered(scene(mine, { field: [at("SD03-012", "FRONT")] }), "efek", "BP01-009")).toBeUndefined();
  });

  it("BP01-010 attaches from HAND to a Machine of Lv4 or above", () => {
    const s = scene({ hand: ["BP01-010"], field: [at("BP01-037", "BASE"), at("LP01-031", "FRONT"), at("SD03-012", "WING_L")] }, {});
    take(s, "efek", "BP01-010");
    expect(numbers(unitOf(s, 0, "BP01-037").attached)).toEqual(["BP01-010"]);
    expect(offered(scene({ hand: ["BP01-010"], field: [at("LP01-031", "FRONT"), at("SD03-012", "WING_L")] }, {}), "efek", "BP01-010")).toBeUndefined();
  });
  it("BP01-010 on BACK returns a shown Lv1 Machine and leaves any other set card", () => {
    const hit = scene({ field: [at("BP01-010", "BACK"), ...covered(1, "BP01-023")] }, {});
    take(hit, "efek", "BP01-010");
    expect([hand(hit), sets(hit)]).toEqual([["BP01-023"], 0]);
    const miss = scene({ field: [at("BP01-010", "BACK"), ...covered(1, "LP01-031")] }, {});
    take(miss, "efek", "BP01-010");
    expect([hand(miss), sets(miss)]).toEqual([[], 1]);
    expect(offered(miss, "efek", "BP01-010")).toBeUndefined();
    expect(offered(scene({ field: [at("BP01-010", "FRONT"), ...covered(1, "BP01-023")] }, {}), "efek", "BP01-010")).toBeUndefined();
  });
});

describe("BP01-011 to BP01-020", () => {
  it("BP01-011 draws and may attack a character a second time", () => {
    const s = scene({ hand: ["BP01-011"] }, { hand: ["BP01-066"], field: [at("SD03-014", "FRONT")] });
    call(s, "BP01-011");
    expect(side(s, 0).hand).toHaveLength(1);
    toAttack(s);
    take(s, "serang", "BP01-011", "FRONT");
    take(s, "pakai");
    take(s, "FRONT");
    expect(offered(s, "serang", "BP01-011", "FRONT")).toBeDefined();
    take(s, "serang", "BP01-011", "FRONT");
    expect(offered(s, "serang", "BP01-011")).toBeUndefined();
  });
  it("BP01-011 cannot use the second attack on a Weakness", () => {
    const s = scene({ hand: ["BP01-011"] }, { field: [at("SD06-011", "FRONT")] });
    call(s, "BP01-011");
    toAttack(s);
    take(s, "serang", "BP01-011", "FRONT");
    expect(offered(s, "serang", "BP01-011")).toBeUndefined();
    expect(side(s, 0).points).toBe(0);
  });

  it("BP01-012 sets the top 2 cards when a red character is in BASE", () => {
    const s = scene({ hand: ["BP01-012"], field: [at("LP01-013", "BASE")] }, {});
    call(s, "BP01-012");
    take(s, "pakai");
    expect([sets(s), side(s, 0).deck.length]).toEqual([2, 18]);
  });
  it.each([
    ["called to BASE", [at("LP01-013", "BASE")], "BASE"],
    ["no red in BASE", [at("SD03-013", "BASE"), ...covered(1, "LP01-013")], "FRONT"],
  ] as [string, Placed[], Place][])("BP01-012 does nothing with %s", (_label, field, place) => {
    const s = scene({ hand: ["BP01-012"], field }, {});
    call(s, "BP01-012", place);
    expect([decision(s)?.kind, side(s, 0).deck.length]).toEqual(["action", 20]);
  });

  it("BP01-013 moves a strong Human to BASE and covers it", () => {
    const s = scene({ hand: ["BP01-013"], field: covered(5) }, { field: [at("SD03-012", "FRONT"), at("SD03-013", "WING_L"), at("SD06-001", "BACK")] });
    call(s, "BP01-013");
    expect(unitOf(s, 1, "SD03-012")).toMatchObject({ place: "BASE", faceDown: true });
    expect([unitOf(s, 1, "SD03-013").place, unitOf(s, 1, "SD06-001").place]).toEqual(["WING_L", "BACK"]);
  });
  it("BP01-013 retreats the character when the BASE is full", () => {
    const s = scene({ hand: ["BP01-013"], field: covered(5) }, { field: [at("LP01-012", "FRONT"), ...covered(6)] });
    call(s, "BP01-013");
    expect([grave(s, 1), sets(s, 1)]).toEqual([["LP01-012"], 6]);
  });

  it("BP01-014 retreats a Lv3 or below only next to another Ultron", () => {
    const foe: SideSpec = { field: [at("SD03-013", "FRONT"), at("SD03-012", "WING_L"), at("SD06-011", "BASE")] };
    const s = scene({ hand: ["BP01-014"], field: [...covered(5), at("BP01-010", "BACK")] }, foe);
    take(s, "panggil", "BP01-014");
    pay(s, ...repeat(FILLER, 5));
    take(s, "FRONT");
    take(s, "pakai");
    expect(grave(s, 1)).toEqual(["SD03-013"]);
    const alone = scene({ hand: ["BP01-014"], field: covered(5) }, foe);
    call(alone, "BP01-014");
    expect(decision(alone)?.kind).toBe("action");
  });

  it("BP01-015 prunes a character of Power 4000 or lower in BATTLE", () => {
    const s = scene({ hand: ["BP01-015"], field: covered(6) }, { field: [at("PB02-015", "FRONT"), at("SD03-012", "WING_L"), at("SD03-013", "BASE")] });
    call(s, "BP01-015");
    take(s, "pakai");
    expect(voided(s, 1)).toEqual(["PB02-015"]);
  });
  it("BP01-015 has no target above 4000", () => {
    const s = scene({ hand: ["BP01-015"], field: covered(6) }, { field: [at("SD03-012", "WING_L"), at("SD03-013", "BASE")] });
    call(s, "BP01-015");
    expect(decision(s)?.kind).toBe("action");
  });

  it("BP01-016 moves a Lv3 to BASE when a Lv4 is called, once per turn", () => {
    const s = scene({ hand: ["SD03-012", "SD03-012"], field: [at("BP01-016", "FRONT"), ...covered(4)] }, { field: [at("SD03-013", "FRONT"), at("SD06-016", "WING_L"), at("SD03-012", "BACK")] });
    take(s, "panggil", "SD03-012");
    pay(s, ...repeat(FILLER, 4));
    take(s, "WING_L");
    take(s, "pakai");
    expect(offered(s, "u", "SD03-012")).toBeUndefined();
    take(s, "u", "SD03-013");
    expect(unitOf(s, 1, "SD03-013")).toMatchObject({ place: "BASE", faceDown: false });
    call(s, "SD03-012", "WING_L");
    expect(decision(s)?.kind).toBe("action");
  });
  it.each([
    ["a Lv3 call", { hand: ["SD03-013"], field: [at("BP01-016", "FRONT")] }, "SD03-013"],
    ["BP01-016 in BASE", { hand: ["SD03-012"], field: [at("BP01-016", "BASE"), ...covered(1), at("SD06-011", "BACK"), at("SP01-017", "FRONT")] }, "SD03-012"],
  ] as [string, SideSpec, string][])("BP01-016 ignores %s", (_label, mine, no) => {
    const s = scene(mine, { field: [at("SD03-013", "FRONT")] });
    take(s, "panggil", no);
    if (decision(s)?.kind === "sacrifice") pay(s, "BP01-016", FILLER);
    take(s, "WING_L");
    expect(unitOf(s, 1, "SD03-013").place).toBe("FRONT");
  });

  it("BP01-017 prunes from the opponent's RETREAT for Power+1000", () => {
    const s = scene({ hand: ["BP01-017"], field: covered(4), retreat: ["SD03-013"] }, { retreat: ["SD03-012"] });
    call(s, "BP01-017");
    take(s, "pakai");
    expect([voided(s), voided(s, 1), pow(s, 0, "BP01-017")]).toEqual([[], ["SD03-012"], 5000]);
  });
  it("BP01-017 stays at 4000 when the opponent's RETREAT is empty", () => {
    const s = scene({ hand: ["BP01-017"], field: covered(4), retreat: ["SD03-013"] }, {});
    call(s, "BP01-017");
    expect([decision(s)?.kind, pow(s, 0, "BP01-017")]).toEqual(["action", 4000]);
  });

  it("BP01-018 cuts a Lv3 by 2000 when its side has fewer characters in BATTLE", () => {
    const s = scene({ hand: ["BP01-018"], field: [at("SD03-013", "BASE")] }, { field: [at("SD03-013", "FRONT"), at("SD03-012", "WING_L")] });
    call(s, "BP01-018");
    expect([pow(s, 1, "SD03-013"), pow(s, 1, "SD03-012")]).toEqual([1500, 5500]);
  });
  it("BP01-018 does nothing at an equal count, itself included", () => {
    const s = scene({ hand: ["BP01-018"] }, { field: [at("SD03-013", "FRONT")] });
    call(s, "BP01-018");
    expect(pow(s, 1, "SD03-013")).toBe(3500);
  });

  it("BP01-019 discards the top card for Power+2000 when it attacks", () => {
    const s = attacking({ field: [at("BP01-019", "FRONT"), at("LP01-030", "WING_L")] }, { field: [at("BP01-027", "FRONT")] });
    take(s, "serang", "BP01-019", "FRONT");
    take(s, "pakai");
    expect([grave(s), side(s, 0).deck.length, grave(s, 1)]).toEqual([[FILLER], 19, ["BP01-027"]]);
    expect(pow(s, 0, "BP01-019")).toBe(3500);
  });
  it("BP01-019 does not react to another attacker", () => {
    const s = attacking({ field: [at("BP01-019", "BACK"), at("SD03-012", "FRONT")] }, { field: [at("BP01-027", "FRONT")] });
    take(s, "serang", "SD03-012", "FRONT");
    expect(prompts(s, "BP01-019")).toBe(false);
  });

  it("BP01-020 prunes a red character from its RETREAT to draw", () => {
    const s = scene({ hand: ["BP01-020"], retreat: ["LP01-013", "SD03-013"] }, {});
    call(s, "BP01-020");
    expect([voided(s), side(s, 0).hand.length]).toEqual([["LP01-013"], 1]);
    const none = scene({ hand: ["BP01-020"], retreat: ["SD03-013"] }, { retreat: ["LP01-013"] });
    call(none, "BP01-020");
    expect([voided(none), side(none, 0).hand.length]).toEqual([[], 0]);
  });
});

describe("BP01-021 to BP01-030", () => {
  it.each([
    ["BP01-021", ["LP01-013", "SD06-016", "SD03-013"], "LP01-013", ["SD03-013", "SD06-016"]],
    ["BP01-034", ["LP01-031", "SD06-016", "BP01-010"], "LP01-031", ["BP01-010", "SD06-016"]],
  ] as [string, string[], string, string[]][])("%s takes 1 match from the top 3 and discards the rest", (no, top, wanted, rest) => {
    const s = scene({ hand: [no], deck: [...top, ...repeat(FILLER, 5)] }, {});
    call(s, no);
    expect(offered(s, "c", "SD06-016")).toBeUndefined();
    take(s, "c", wanted);
    expect([hand(s), grave(s), side(s, 0).deck.length]).toEqual([[wanted], rest, 5]);
  });
  it("BP01-034 discards all 3 without a Machine", () => {
    const s = scene({ hand: ["BP01-034"] }, {});
    call(s, "BP01-034");
    expect([hand(s), grave(s)]).toEqual([[], repeat(FILLER, 3)]);
  });

  it.each([["BP01-024", "FRONT"], ["SD03-014", "BASE"]] as [string, Place][])("BP01-022 retreats %s, which has an AUTO effect", (no, place) => {
    const s = scene({ hand: ["BP01-022"], field: [at("SD03-013", "BACK")] }, { field: [at(no, place), at("SD06-011", "WING_L")] });
    call(s, "BP01-022");
    take(s, "pakai");
    expect(grave(s, 1)).toEqual([no]);
  });
  it.each([
    ["no AUTO effect", [at("SD03-013", "BACK")], [at("SD06-011", "FRONT"), at("SD03-013", "WING_L")]],
    ["no other Avengers", [at("SD06-011", "BACK")], [at("BP01-024", "FRONT")]],
    ["a Lv above 3", [at("SD03-013", "BACK")], [at("BP01-056", "FRONT")]],
  ] as [string, Placed[], Placed[]][])("BP01-022 does nothing with %s", (_label, mine, foe) => {
    const s = scene({ hand: ["BP01-022"], field: mine }, { field: foe });
    call(s, "BP01-022");
    expect(decision(s)?.kind).toBe("action");
  });

  const autoLine = /^\s*(AUTO|【?(UNIQUE|COUNTER|ONSLAUGHT|DOUBLE ATTACK|ASSAULT|AIR[ -](ATTACK|STRIKE))(?!\s*·))/m;
  it("BP01-022 offers exactly the Lv3 or below characters with an AUTO effect or an AUTO ability", () => {
    const wrong = catalog.filter((c) => (c.power ?? 0) > 0).flatMap(({ cardNo, effect }) => {
      const s = scene({ hand: ["BP01-022"], field: [at("SD03-013", "BACK")] }, { field: [at(cardNo, "WING_L")] });
      call(s, "BP01-022");
      const low = lv(s, 1, cardNo) <= 3;
      return prompts(s, "BP01-022") === (low && autoLine.test(effect.en ?? "")) ? [] : [cardNo];
    });
    expect(wrong).toEqual([]);
  });

  it("BP01-023 attaches from the field, retreats the other attached cards and gives Power+1000", () => {
    const s = scene({ field: [at("BP01-023", "BASE"), at("LP01-013", "FRONT", "LP01-031")] }, {});
    take(s, "efek", "BP01-023");
    expect([numbers(unitOf(s, 0, "LP01-013").attached), grave(s), pow(s, 0, "LP01-013")]).toEqual([["BP01-023"], ["LP01-031"], 5500]);
    expect(offered(s, "efek", "BP01-023")).toBeUndefined();
  });
  it("BP01-023 can move from one host to another and works as a counter", () => {
    const s = scene({ field: [at("LP01-013", "FRONT", "BP01-023"), at("SD03-013", "WING_L")] }, {});
    take(s, "efek", "BP01-023");
    expect([pow(s, 0, "LP01-013"), pow(s, 0, "SD03-013")]).toEqual([4500, 4500]);
    const counter = attacking({ field: [at("LP01-013", "FRONT")] }, { field: [at("SD06-016", "FRONT"), at("BP01-023", "BASE"), at("BP01-010", "BASE")] });
    take(counter, "serang", "LP01-013", "FRONT");
    take(counter, "efek", "BP01-023");
    take(counter, "u", "SD06-016");
    expect([onField(counter, 0, "LP01-013"), onField(counter, 1, "SD06-016")]).toEqual([false, false]);
  });

  it("BP01-024 changes the R of Iron Man in BATTLE to 2", () => {
    const s = scene({ field: [at("BP01-024", "BACK"), at("BP01-009", "FRONT"), at("BP01-016", "BASE"), at("LP01-013", "WING_L")] }, { field: [at("BP01-009", "FRONT")] });
    expect([reach(s, 0, "BP01-009"), reach(s, 0, "BP01-016"), reach(s, 0, "LP01-013"), reach(s, 1, "BP01-009")]).toEqual([2, 1, 1, 1]);
    expect(reach(scene({ field: [at("BP01-024", "BASE"), at("BP01-009", "FRONT")] }, {}), 0, "BP01-009")).toBe(1);
  });

  it.each([
    ["alone in BATTLE", [at("BP01-025", "FRONT"), at("SD03-013", "BASE")], 2],
    ["next to another character", [at("BP01-025", "FRONT"), at("SD03-013", "BACK")], 1],
    ["with an attached card", [at("BP01-025", "FRONT", "LP01-031")], 1],
  ] as [string, Placed[], number][])("BP01-025 %s", (_label, field, times) => {
    const s = attacking({ field }, {});
    for (let i = 0; i < times; i++) take(s, "serang", "BP01-025", "FRONT");
    expect(side(s, 0).points).toBe(times);
    expect(offered(s, "serang", "BP01-025")).toBeUndefined();
  });

  it("BP01-026 sets the top card and returns to the bottom of the deck when paid for a call", () => {
    const s = scene({ hand: ["BP01-017"], field: [at("BP01-026", "FRONT"), ...covered(1)], deck: repeat("SD03-013", 5) }, {});
    take(s, "panggil", "BP01-017");
    take(s, "WING_L");
    expect(prompts(s, "BP01-026")).toBe(true);
    take(s, "pakai");
    expect([sets(s), side(s, 0).deck.at(-1)?.no, side(s, 0).deck.length, grave(s)]).toEqual([1, "BP01-026", 5, [FILLER]]);
  });
  it("BP01-026 also works while attached to a character paid for a call", () => {
    const s = scene({ hand: ["SD03-012"], field: [at("SD03-013", "FRONT", "BP01-026"), ...covered(1)] }, {});
    take(s, "panggil", "SD03-012");
    take(s, "WING_L");
    expect(prompts(s, "BP01-026")).toBe(true);
  });
  it("BP01-026 stays quiet after losing a fight", () => {
    const s = attacking({ field: [at("BP01-026", "FRONT")] }, { field: [at("SD03-012", "FRONT")] });
    take(s, "serang", "BP01-026", "FRONT");
    expect([prompts(s, "BP01-026"), grave(s)]).toEqual([false, ["BP01-026"]]);
  });

  it.each([
    ["the same Lv", [at("BP01-027", "FRONT"), at("SD03-013", "WING_L"), at("SD06-016", "WING_R")], 4500],
    ["the same original Lv", [at("BP01-027", "FRONT"), at("SD03-013", "WING_L", "BP01-030"), at("SD06-016", "WING_R")], 4500],
    ["different Lv", [at("BP01-027", "FRONT"), at("SD03-013", "WING_L"), at("SD06-011", "WING_R")], 5500],
    ["1 WING", [at("BP01-027", "FRONT"), at("SD03-013", "WING_L")], 5500],
    ["BP01-027 in BASE", [at("BP01-027", "BASE"), at("SD03-013", "WING_L"), at("SD06-016", "WING_R")], 5500],
  ] as [string, Placed[], number][])("BP01-027 with %s", (_label, field, expected) => {
    const s = scene({ field }, { field: [at("SD03-012", "FRONT"), at("SD03-013", "WING_L")] });
    expect([pow(s, 1, "SD03-012"), pow(s, 1, "SD03-013")]).toEqual([expected, 3500]);
  });

  it("BP01-028 goes to the opponent's BASE and its owner picks who retreats there", () => {
    const s = scene({ hand: ["BP01-028"] }, { field: [at("SD03-013", "BASE"), at("LP01-013", "BASE"), at("SD03-012", "BASE"), at("SD06-011", "FRONT")] });
    take(s, "efek", "BP01-028");
    expect(decision(s)?.side).toBe(0);
    expect([offered(s, "u", "SD03-012"), offered(s, "u", "SD06-011")]).toEqual([undefined, undefined]);
    expect(offered(s, "u", "BP01-028")).toBeDefined();
    take(s, "u", "LP01-013");
    expect([grave(s, 1), onField(s, 1, "BP01-028")]).toEqual([["LP01-013"], true]);
  });
  it("BP01-028 called normally lets the opponent pick from its controller's BASE", () => {
    const s = scene({ hand: ["BP01-028"], field: [at("SD03-013", "BASE"), at("LP01-013", "BASE")] }, {});
    call(s, "BP01-028");
    expect(decision(s)?.side).toBe(1);
    take(s, "u", "SD03-013");
    expect(grave(s)).toEqual(["SD03-013"]);
  });
  it.each([
    ["only set cards", covered(2)],
    ["a full BASE", [...covered(5), at("SD03-013", "BASE")]],
  ] as [string, Placed[]][])("BP01-028 cannot go to a BASE with %s", (_label, field) => {
    expect(offered(scene({ hand: ["BP01-028"] }, { field }), "efek", "BP01-028")).toBeUndefined();
  });

  it("BP01-029 changes the R of both WING to 2, also from BASE", () => {
    const s = scene({ field: [at("BP01-029", "BASE"), at("LP01-030", "WING_L"), at("LP01-013", "WING_R"), at("SD03-012", "FRONT")] }, {});
    expect([reach(s, 0, "LP01-030"), reach(s, 0, "LP01-013"), reach(s, 0, "SD03-012")]).toEqual([2, 2, 1]);
    expect(reach(scene({ field: [at("BP01-029", "BASE"), at("LP01-030", "WING_L"), at("SD03-012", "WING_R")] }, {}), 0, "LP01-030")).toBe(4);
  });

  it("BP01-030 attaches to a red Lv1 and changes its Lv to 6", () => {
    const s = scene({ hand: ["BP01-030"], field: [at("BP01-020", "BASE"), at("BP01-054", "FRONT"), at("LP01-013", "BACK")] }, {});
    take(s, "efek", "BP01-030");
    expect(lv(s, 0, "BP01-020")).toBe(6);
    expect(offered(scene({ hand: ["BP01-030"], field: [at("BP01-054", "FRONT"), at("LP01-013", "BACK")] }, {}), "efek", "BP01-030")).toBeUndefined();
  });
});

describe("BP01-031 to BP01-040", () => {
  it("BP01-031 boosts Machine in WING and gives Ultron R+1", () => {
    const field = [at("BP01-040", "WING_L"), at("LP01-031", "WING_R"), at("BP01-045", "BACK")];
    const s = scene({ field: [at("BP01-031", "FRONT"), ...field] }, {});
    expect(field.map(({ no }) => [pow(s, 0, no), reach(s, 0, no)])).toEqual([[3500, 3], [3500, 3], [2500, 1]]);
    expect(pow(scene({ field: [at("BP01-031", "BASE"), ...field] }, {}), 0, "BP01-040")).toBe(2500);
  });

  it("BP01-032 enters BATTLE after a yellow Both Lose and cuts 1000", () => {
    const s = attacking({ hand: ["BP01-032"], field: [at("LP01-031", "FRONT")] }, { field: [at("SD01-014", "FRONT"), at("SD03-012", "BACK")] });
    take(s, "serang", "LP01-031", "FRONT");
    expect(prompts(s, "BP01-032")).toBe(true);
    take(s, "pakai");
    expect(offered(s, "BASE")).toBeUndefined();
    take(s, "FRONT");
    expect([onField(s, 0, "BP01-032"), pow(s, 1, "SD03-012")]).toEqual([true, 4500]);
  });
  it.each([
    ["a blue Both Lose", "SD03-013", "SD06-016", []],
    ["a yellow loss", "LP01-031", "SD06-016", []],
    ["another copy on the field", "LP01-031", "SD01-014", [at("BP01-032", "BASE")]],
  ] as [string, string, string, Placed[]][])("BP01-032 stays in HAND after %s", (_label, mine, foe, extra) => {
    const s = attacking({ hand: ["BP01-032"], field: [at(mine, "FRONT"), ...extra] }, { field: [at(foe, "FRONT")] });
    take(s, "serang", mine, "FRONT");
    expect([prompts(s, "BP01-032"), hand(s)]).toEqual([false, ["BP01-032"]]);
  });

  it.each([
    ["an Avengers attack", "BACK", "LP01-013", 5000],
    ["an attack by another team", "BACK", "SD06-016", 5500],
    ["BP01-033 in WING", "WING_L", "LP01-013", 5500],
  ] as [string, Place, string, number][])("BP01-033 with %s", (_label, place, attacker, expected) => {
    const s = attacking({ field: [at("BP01-033", place), at(attacker, "FRONT")] }, { field: [at("SD03-012", "FRONT")] });
    take(s, "serang", attacker, "FRONT");
    expect(pow(s, 1, "SD03-012")).toBe(expected);
  });

  it("BP01-035 attaches from the field and may BATTLE Move its host", () => {
    const s = scene({ field: [at("BP01-035", "BASE"), at("LP01-013", "FRONT", "LP01-031")] }, {});
    take(s, "efek", "BP01-035");
    expect(grave(s)).toEqual(["LP01-031"]);
    expect(prompts(s, "BP01-035")).toBe(true);
    take(s, "pakai");
    expect(offered(s, "BASE")).toBeUndefined();
    take(s, "BACK");
    expect(unitOf(s, 0, "LP01-013").place).toBe("BACK");
  });
  it("BP01-035 gives no move to a host in BASE", () => {
    const s = scene({ field: [at("BP01-035", "FRONT"), at("LP01-013", "BASE")] }, {});
    take(s, "efek", "BP01-035");
    expect([decision(s)?.kind, unitOf(s, 0, "LP01-013").place]).toEqual(["action", "BASE"]);
  });

  it("BP01-036 gets 1000 for each other yellow character in BATTLE", () => {
    const field = [at("LP01-031", "WING_L"), at("LP01-030", "BACK"), at("SD03-013", "WING_R"), at("BP01-045", "BASE")];
    expect(pow(scene({ field: [at("BP01-036", "FRONT"), ...field] }, {}), 0, "BP01-036")).toBe(6000);
    expect(pow(scene({ field: [at("BP01-036", "BASE"), ...field] }, {}), 0, "BP01-036")).toBe(4000);
  });

  it("BP01-037 places an Ultron of Lv2 or below from RETREAT", () => {
    const s = scene({ hand: ["BP01-037"], field: covered(4), retreat: ["BP01-040", "BP01-014", "LP01-031"] }, {});
    call(s, "BP01-037");
    take(s, "pakai");
    take(s, "BASE");
    expect(unitOf(s, 0, "BP01-040").place).toBe("BASE");
    const none = scene({ hand: ["BP01-037"], field: covered(4), retreat: ["BP01-014", "LP01-031"] }, {});
    call(none, "BP01-037");
    expect(decision(none)?.kind).toBe("action");
  });

  it("BP01-038 swaps with a yellow FRONT when the opponent's turn starts", () => {
    const s = scene({ field: [at("BP01-038", "WING_L"), at("LP01-030", "FRONT")] }, {});
    passTurn(s);
    expect(prompts(s, "BP01-038")).toBe(true);
    take(s, "pakai");
    expect([unitOf(s, 0, "BP01-038").place, unitOf(s, 0, "LP01-030").place]).toEqual(["FRONT", "WING_L"]);
    expect([pow(s, 0, "BP01-038"), pow(s, 0, "LP01-030")]).toEqual([3000, 2500]);
  });
  it.each([
    ["a blue FRONT", [at("BP01-038", "WING_L"), at("SD03-013", "FRONT")]],
    ["a Wasp on FRONT", [at("BP01-038", "WING_L"), at("BP01-055", "FRONT")]],
    ["BP01-038 in BASE", [at("BP01-038", "BASE"), at("LP01-030", "FRONT")]],
  ] as [string, Placed[]][])("BP01-038 does not swap with %s", (_label, field) => {
    const s = scene({ field }, {});
    passTurn(s);
    expect(prompts(s, "BP01-038")).toBe(false);
  });
  it("BP01-038 does not swap when its own turn starts", () => {
    const s = scene({}, { field: [at("BP01-038", "WING_L"), at("LP01-030", "FRONT")] });
    passTurn(s);
    expect(prompts(s, "BP01-038")).toBe(false);
  });

  it("BP01-039 is placed into BATTLE next to 3 yellow characters", () => {
    const field = [at("LP01-031", "FRONT"), at("LP01-030", "WING_L"), at("BP01-045", "WING_R")];
    const s = scene({ hand: ["BP01-039"], field }, {});
    take(s, "efek", "BP01-039");
    expect([unitOf(s, 0, "BP01-039").place, s.game.state.calls]).toEqual(["BACK", 0]);
    const two = [at("LP01-031", "FRONT"), at("LP01-030", "WING_L"), at("SD03-013", "WING_R"), at("BP01-045", "BASE")];
    expect(offered(scene({ hand: ["BP01-039"], field: two }, {}), "efek", "BP01-039")).toBeUndefined();
  });

  it("BP01-040 prunes 3 differently named Machine to enter the field", () => {
    const s = scene({ hand: ["BP01-040"], retreat: ["LP01-031", "LP01-031", "BP01-045", "BP01-023"] }, {});
    take(s, "efek", "BP01-040");
    take(s, "c", "LP01-031");
    expect(offered(s, "c", "LP01-031")).toBeUndefined();
    take(s, "c", "BP01-045");
    take(s, "WING_L");
    expect([voided(s), grave(s), onField(s, 0, "BP01-040")]).toEqual([["BP01-023", "BP01-045", "LP01-031"], ["LP01-031"], true]);
  });
  it("BP01-040 needs 3 different names", () => {
    expect(offered(scene({ hand: ["BP01-040"], retreat: ["LP01-031", "LP01-031", "BP01-045", "SD03-013"] }, {}), "efek", "BP01-040")).toBeUndefined();
  });
});

describe("BP01-041 to BP01-050", () => {
  it("BP01-041 draws and discards after it hits a Weakness", () => {
    const s = attacking({ hand: ["SD03-013"], field: [at("BP01-041", "FRONT")] }, {});
    take(s, "serang", "BP01-041", "FRONT");
    expect([side(s, 0).points, decision(s)?.kind]).toEqual([1, "discard"]);
    take(s, "c", "SD03-013");
    expect([hand(s), grave(s)]).toEqual([[FILLER], ["SD03-013"]]);
  });
  it("BP01-041 does nothing after beating a character", () => {
    const s = attacking({ field: [at("BP01-041", "FRONT")] }, { field: [at("SD06-011", "FRONT")] });
    take(s, "serang", "BP01-041", "FRONT");
    expect([hand(s), side(s, 0).deck.length]).toEqual([[], 20]);
  });

  it("BP01-042 places a yellow Lv2 or below from RETREAT into BATTLE", () => {
    const s = scene({ hand: ["BP01-042"], retreat: ["BP01-060", "LP01-030", "SD06-011"] }, { field: [at("SD03-012", "FRONT")] });
    call(s, "BP01-042");
    expect(offered(s, "BASE")).toBeUndefined();
    take(s, "WING_L");
    expect([unitOf(s, 0, "BP01-060").place, grave(s)]).toEqual(["WING_L", ["LP01-030", "SD06-011"]]);
    expect(pow(s, 1, "SD03-012")).toBe(5500);
  });

  it("BP01-043 retreats an Ultron, draws and may place a Machine", () => {
    const s = scene({ hand: ["BP01-043", "LP01-031", "BP01-037", "SD03-013"], field: [at("BP01-010", "BASE")] }, {});
    call(s, "BP01-043");
    expect([grave(s), side(s, 0).hand.length]).toEqual([["BP01-010"], 4]);
    expect([offered(s, "c", "BP01-037"), offered(s, "c", "SD03-013")]).toEqual([undefined, undefined]);
    take(s, "c", "LP01-031");
    take(s, "WING_L");
    expect(onField(s, 0, "LP01-031")).toBe(true);
  });
  it("BP01-043 draws nothing without an Ultron and may skip the placement", () => {
    const none = scene({ hand: ["BP01-043", "LP01-031"] }, { field: [at("BP01-010", "BASE")] });
    call(none, "BP01-043");
    expect([hand(none), grave(none, 1)]).toEqual([["LP01-031"], []]);
    const skip = scene({ hand: ["BP01-043", "LP01-031"], field: [at("BP01-010", "BASE")] }, {});
    call(skip, "BP01-043");
    take(skip, "cukup");
    expect(hand(skip)).toEqual(["LP01-031", FILLER]);
  });

  it("BP01-044 retreats to swap an Iron Man from HAND with the FRONT", () => {
    const s = scene({ hand: ["BP01-028", "BP01-009", "LP01-012"], field: [at("BP01-044", "BASE"), at("SD06-011", "FRONT")] }, { field: [at("SD03-013", "BASE")] });
    take(s, "efek", "BP01-028");
    expect(prompts(s, "BP01-044")).toBe(true);
    take(s, "pakai");
    expect(offered(s, "c", "LP01-012")).toBeUndefined();
    take(s, "c", "BP01-009");
    expect([unitOf(s, 0, "BP01-009").place, hand(s), grave(s)]).toEqual(["FRONT", ["LP01-012", "SD06-011"], ["BP01-044"]]);
  });
  it("BP01-044 ignores its own side and the opponent's turn", () => {
    const mine = scene({ hand: ["SD03-013", "BP01-009"], field: [at("BP01-044", "BASE")] }, {});
    call(mine, "SD03-013");
    expect(decision(mine)?.kind).toBe("action");
    const foe = scene({ hand: ["SD03-013"] }, { hand: ["BP01-009"], field: [at("BP01-044", "BASE"), at("SD06-011", "FRONT")] });
    call(foe, "SD03-013");
    expect(decision(foe)?.kind).toBe("action");
  });

  const boosted = (others: Placed[]): Session => {
    const s = scene({ hand: ["SD03-012"], field: [at("BP01-051", "BACK"), at("BP01-045", "FRONT"), ...others, ...covered(2)] }, {});
    take(s, "panggil", "SD03-012");
    pay(s, "BP01-051", FILLER, FILLER);
    take(s, "BACK");
    return s;
  };
  it("BP01-051 gives a yellow character 2000 when paid, and BP01-045 passes the increase on", () => {
    const s = boosted([at("LP01-031", "WING_L"), at("LP01-030", "WING_R")]);
    expect(offered(s, "u", "LP01-030")).toBeDefined();
    take(s, "u", "BP01-045");
    expect([pow(s, 0, "BP01-045"), pow(s, 0, "LP01-031"), pow(s, 0, "LP01-030")]).toEqual([4500, 4500, 2500]);
  });
  it("BP01-045 does not react to an increase on another card", () => {
    const s = boosted([at("LP01-031", "WING_L")]);
    take(s, "u", "LP01-031");
    expect([pow(s, 0, "BP01-045"), pow(s, 0, "LP01-031")]).toEqual([2500, 4500]);
  });
  it("BP01-045 reacts to an AUTO increase, only once per turn", () => {
    const s = scene({ hand: ["SD03-012"], field: [at("BP01-045", "FRONT"), at("LP01-031", "WING_L"), at("BP01-051", "BACK"), at("BP01-023", "BASE"), ...covered(2)] }, {});
    take(s, "efek", "BP01-023");
    take(s, "u", "BP01-045");
    expect([pow(s, 0, "BP01-045"), pow(s, 0, "LP01-031")]).toEqual([3500, 3500]);
    take(s, "panggil", "SD03-012");
    pay(s, "BP01-051", FILLER, FILLER);
    take(s, "BACK");
    take(s, "u", "BP01-045");
    expect([pow(s, 0, "BP01-045"), pow(s, 0, "LP01-031")]).toEqual([5500, 3500]);
  });

  it("BP01-051 still resolves when it already left RETREAT", () => {
    const s = scene({ hand: ["SD03-012"], field: [at("BP01-051", "BACK"), at("LP01-030", "FRONT"), ...covered(2)] }, {});
    take(s, "panggil", "SD03-012");
    pay(s, "BP01-051", FILLER, FILLER);
    const paid = side(s, 0).retreat.find((c) => c.no === "BP01-051");
    if (paid) pruneFromRetreat(s.game, paid, 0);
    expect(voided(s)).toEqual(["BP01-051"]);
    take(s, "WING_L");
    expect(pow(s, 0, "LP01-030")).toBe(4500);
  });

  it("BP01-051 does nothing after losing a fight", () => {
    const s = attacking({ field: [at("BP01-051", "FRONT"), at("LP01-030", "BACK")] }, { field: [at("SD03-012", "FRONT")] });
    take(s, "serang", "BP01-051", "FRONT");
    expect([grave(s), pow(s, 0, "LP01-030")]).toEqual([["BP01-051"], 2500]);
  });

  it("BP01-046 loses 1 Lv in HAND for each Avengers character on the field", () => {
    const s = scene({ hand: ["BP01-046"], field: [at("SD03-013", "FRONT", "LP01-031"), at("LP01-013", "WING_L"), at("LP01-030", "BASE"), at("SD06-011", "BACK")] }, { field: [at("SD03-012", "FRONT")] });
    const card = side(s, 0).hand[0];
    expect(card && handLevel(s.game, card)).toBe(3);
    take(s, "panggil", "BP01-046");
    expect(decision(s)?.kind).toBe("place");
    take(s, "WING_R");
    expect([lv(s, 0, "BP01-046"), grave(s)]).toEqual([6, []]);
  });

  it("BP01-047 detaches a Hulk Buster into BATTLE with Power+1000", () => {
    const s = scene({ field: [at("BP01-047", "BASE"), at("SD03-013", "FRONT", "BP01-023", "LP01-031")] }, {});
    take(s, "efek", "BP01-047");
    expect(offered(s, "BASE")).toBeUndefined();
    take(s, "WING_L");
    expect([pow(s, 0, "BP01-023"), pow(s, 0, "SD03-013"), numbers(unitOf(s, 0, "SD03-013").attached)]).toEqual([2000, 3500, ["LP01-031"]]);
  });
  it.each([
    ["no Hulk Buster attached", [at("BP01-047", "BASE"), at("SD03-013", "FRONT", "LP01-031"), at("BP01-023", "BASE")]],
    ["a full BATTLE", [at("BP01-047", "FRONT", "BP01-023"), at("SD03-013", "WING_L"), at("SD03-013", "WING_R"), at("SD03-013", "BACK")]],
  ] as [string, Placed[]][])("BP01-047 is not offered with %s", (_label, field) => {
    expect(offered(scene({ field }, {}), "efek", "BP01-047")).toBeUndefined();
  });

  it("BP01-048 puts shown cards on the top and the bottom in the chosen order", () => {
    const s = scene({ field: [at("BP01-048", "FRONT")], deck: ["SD03-013", "LP01-031", "LP01-013", ...repeat(FILLER, 5)] }, {});
    take(s, "efek", "BP01-048");
    take(s, "c", "LP01-013");
    take(s, "cukup");
    take(s, "c", "LP01-031");
    expect(side(s, 0).deck.map((c) => c.no)).toEqual(["LP01-013", ...repeat(FILLER, 5), "LP01-031", "SD03-013"]);
    expect(offered(s, "efek", "BP01-048")).toBeUndefined();
  });
  it("BP01-048 can put all 3 back on top in a new order, only from BATTLE", () => {
    const s = scene({ field: [at("BP01-048", "FRONT")], deck: ["SD03-013", "LP01-031", "LP01-013"] }, {});
    take(s, "efek", "BP01-048");
    ["LP01-013", "SD03-013", "LP01-031"].forEach((no) => take(s, "c", no));
    expect(side(s, 0).deck.map((c) => c.no)).toEqual(["LP01-013", "SD03-013", "LP01-031"]);
    expect(offered(scene({ field: [at("BP01-048", "BASE")] }, {}), "efek", "BP01-048")).toBeUndefined();
  });

  it("BP01-049 reaches a character on BACK in its own turn", () => {
    const s = attacking({ field: [at("BP01-049", "FRONT")] }, { field: [at("SD03-013", "BACK"), at("SD03-013", "WING_L"), at("SD03-012", "FRONT")] });
    expect(options(s).filter((o) => o.id.startsWith("serang")).map((o) => o.slot).sort()).toEqual(["BACK", "FRONT"]);
    take(s, "serang", "BP01-049", "BACK");
    expect(grave(s, 1)).toEqual(["SD03-013"]);
  });
  it("BP01-049 cannot reach an empty BACK and gives its attached host nothing", () => {
    const empty = attacking({ field: [at("BP01-049", "FRONT")] }, { field: [at("SD03-012", "FRONT")] });
    expect(offered(empty, "serang", "BP01-049", "BACK")).toBeUndefined();
    const host = attacking({ field: [at("SD03-012", "FRONT", "BP01-049")] }, { field: [at("SD03-013", "BACK")] });
    expect(offered(host, "serang", "SD03-012", "BACK")).toBeUndefined();
  });

  it("BP01-050 locks the movement of 1 enemy for this turn", () => {
    const s = scene({ hand: ["BP01-050", "SD03-012"], field: [at("BP01-016", "FRONT"), ...covered(4)] }, { field: [at("SD03-013", "FRONT")] });
    call(s, "BP01-050", "BACK");
    expect(hasFlag(unitOf(s, 1, "SD03-013"), "noMove")).toBe(true);
    take(s, "panggil", "SD03-012");
    pay(s, ...repeat(FILLER, 4));
    take(s, "WING_L");
    expect([decision(s)?.kind, unitOf(s, 1, "SD03-013").place]).toEqual(["action", "FRONT"]);
    passTurn(s);
    expect(hasFlag(unitOf(s, 1, "SD03-013"), "noMove")).toBe(false);
  });
});

describe("BP01-052 to BP01-060", () => {
  it("BP01-052 is placed when a Machine of Lv4 or above enters", () => {
    const s = scene({ hand: ["BP01-037", "BP01-052"], field: covered(4) }, {});
    call(s, "BP01-037");
    expect(prompts(s, "BP01-052")).toBe(true);
    take(s, "pakai");
    take(s, "WING_L");
    expect(onField(s, 0, "BP01-052")).toBe(true);
  });
  it.each([
    ["a Hulk Buster character on the field", "BP01-037", [...covered(4), at("BP01-023", "FRONT")], false],
    ["a Hulk Buster that is only attached", "BP01-037", [...covered(4), at("SD06-001", "FRONT", "BP01-023")], true],
    ["a Lv4 that is not a Machine", "SD03-012", covered(4), false],
    ["a Machine below Lv4", "LP01-031", [], false],
  ] as [string, string, Placed[], boolean][])("BP01-052 with %s", (_label, no, field, expected) => {
    const s = scene({ hand: [no, "BP01-052"], field }, {});
    take(s, "panggil", no);
    if (decision(s)?.kind === "sacrifice") pay(s, ...repeat(FILLER, 4));
    take(s, "WING_L");
    expect(prompts(s, "BP01-052")).toBe(expected);
  });

  it.each([["BP01-037", true], ["SD06-016", false]])("BP01-053 attacking %s wins: %s", (foe, wins) => {
    const s = attacking({ field: [at("BP01-053", "FRONT")] }, { field: [at(foe, "FRONT")] });
    take(s, "serang", "BP01-053", "FRONT");
    expect([onField(s, 0, "BP01-053"), onField(s, 1, foe)]).toEqual([wins, !wins]);
  });

  it("BP01-054 discards a Machine to take back an Ultron of Lv4 or above", () => {
    const s = scene({ hand: ["BP01-054", "LP01-031", "SD03-013"], retreat: ["BP01-014", "BP01-040", "BP01-015"] }, {});
    call(s, "BP01-054");
    take(s, "pakai");
    expect([hand(s), grave(s)]).toEqual([["BP01-014", "SD03-013"], ["BP01-015", "BP01-040", "LP01-031"]]);
    const none = scene({ hand: ["BP01-054", "SD03-013"], retreat: ["BP01-014"] }, {});
    call(none, "BP01-054");
    expect([decision(none)?.kind, hand(none)]).toEqual(["action", ["SD03-013"]]);
  });

  it.each([["LP01-012", "FRONT", 3], ["SD03-012", "FRONT", 2], ["SD06-011", "FRONT", 1], ["LP01-012", "WING_L", 1]] as [string, Place, number][])("BP01-055 against %s on %s has R%i", (no, place, r) => {
    expect(reach(scene({ field: [at("BP01-055", "BACK")] }, { field: [at(no, place)] }), 0, "BP01-055")).toBe(r);
  });

  it.each([["SD03-012", "FRONT", 5500], ["SD03-013", "FRONT", 4000], ["SD03-012", "WING_L", 4000]] as [string, Place, number][])("BP01-056 against %s on %s has Power %i", (no, place, p) => {
    expect(pow(scene({ field: [at("BP01-056", "BACK")] }, { field: [at(no, place)] }), 0, "BP01-056")).toBe(p);
  });

  it("BP01-057 places a Lv1 Machine from RETREAT into BASE", () => {
    const s = scene({ hand: ["BP01-057"], field: covered(5), retreat: ["BP01-010", "LP01-031", "BP01-020"] }, {});
    call(s, "BP01-057");
    expect(unitOf(s, 0, "BP01-010").place).toBe("BASE");
    expect([onField(s, 0, "LP01-031"), onField(s, 0, "BP01-020")]).toEqual([false, false]);
  });

  it.each([
    ["total R3", "BASE", [at("SD03-013", "FRONT"), at("SD03-012", "BACK")], 7000],
    ["total R2", "FRONT", [at("SD03-013", "FRONT"), at("LP01-030", "BASE")], 3500],
  ] as [string, Place, Placed[], number][])("BP01-058 against %s", (_label, place, field, p) => {
    expect(pow(scene({ field: [at("BP01-058", place)] }, { field }), 0, "BP01-058")).toBe(p);
  });

  it("BP01-059 scores by winning its attack in the turn it is called", () => {
    const s = scene({ hand: ["BP01-059"], field: covered(6) }, { field: [at("SD03-013", "FRONT")] });
    call(s, "BP01-059");
    toAttack(s);
    take(s, "serang", "BP01-059", "FRONT");
    expect([side(s, 0).points, grave(s, 1)]).toEqual([1, ["SD03-013"]]);
    const later = attacking({ field: [at("BP01-059", "FRONT")] }, { field: [at("SD03-013", "FRONT")] });
    take(later, "serang", "BP01-059", "FRONT");
    expect(side(later, 0).points).toBe(0);
  });

  it("BP01-060 cuts the FRONT by 1000 and nobody else", () => {
    const s = scene({ hand: ["BP01-060"] }, { field: [at("SD03-012", "FRONT"), at("SD03-013", "WING_L")] });
    call(s, "BP01-060");
    expect([pow(s, 1, "SD03-012"), pow(s, 1, "SD03-013")]).toEqual([4500, 3500]);
    const empty = scene({ hand: ["BP01-060"] }, { field: [at("SD03-013", "WING_L")] });
    call(empty, "BP01-060");
    expect(pow(empty, 1, "SD03-013")).toBe(3500);
  });
});

describe("edges of the printed text", () => {
  it("BP01-002 is usable in the Counter Phase of either player", () => {
    const s = scene({ hand: ["BP01-002"] }, { hand: ["BP01-002"], field: [at("SD03-012", "FRONT")] }, { phase: "counter" });
    expect([decision(s)?.side, offered(s, "efek", "BP01-002") !== undefined]).toEqual([1, true]);
    take(s, "lewat");
    expect(decision(s)?.side).toBe(0);
    take(s, "efek", "BP01-002");
    expect(pow(s, 1, "SD03-012")).toBe(3500);
  });
  it("BP01-012 stops setting cards when the BASE is full", () => {
    const s = scene({ hand: ["BP01-012"], field: [at("LP01-013", "BASE"), ...covered(4)] }, {});
    call(s, "BP01-012");
    take(s, "pakai");
    expect([sets(s), side(s, 0).deck.length]).toEqual([5, 19]);
  });
  it("BP01-014 cannot be used on a character in the opponent's BASE", () => {
    const s = scene({ hand: ["BP01-014"], field: [...covered(5), at("BP01-010", "BACK")] }, { field: [at("SD03-013", "BASE")] });
    take(s, "panggil", "BP01-014");
    pay(s, ...repeat(FILLER, 5));
    take(s, "FRONT");
    expect(decision(s)?.kind).toBe("action");
  });
  it("BP01-016 sends the target to RETREAT when the opponent's BASE is full", () => {
    const s = scene({ hand: ["SD03-012"], field: [at("BP01-016", "FRONT"), ...covered(4)] }, { field: [at("SD03-013", "FRONT"), ...covered(6)] });
    take(s, "panggil", "SD03-012");
    pay(s, ...repeat(FILLER, 4));
    take(s, "WING_L");
    take(s, "pakai");
    expect([grave(s, 1), sets(s, 1)]).toEqual([["SD03-013"], 6]);
  });
  it("BP01-023 loses its own attached cards to RETREAT when it attaches", () => {
    const s = scene({ field: [at("BP01-023", "BASE", "LP01-031"), at("LP01-013", "FRONT")] }, {});
    take(s, "efek", "BP01-023");
    expect([grave(s), numbers(unitOf(s, 0, "LP01-013").attached)]).toEqual([["LP01-031"], ["BP01-023"]]);
  });
  it("BP01-026 paid as a face-down card has no effect", () => {
    const s = scene({ hand: ["SD03-012"], field: covered(4, "BP01-026") }, {});
    call(s, "SD03-012");
    expect([prompts(s, "BP01-026"), grave(s)]).toEqual([false, repeat("BP01-026", 4)]);
  });
  it("BP01-031 boosts itself in WING", () => {
    const s = scene({ field: [at("BP01-031", "WING_L")] }, {});
    expect([pow(s, 0, "BP01-031"), reach(s, 0, "BP01-031")]).toEqual([6000, 3]);
  });
  it("BP01-032 also answers a Both Lose of its defending yellow character", () => {
    const s = attacking({ hand: ["BP01-002"], field: [at("SD01-014", "FRONT"), at("SD03-012", "BACK")] }, { hand: ["BP01-032"], field: [at("LP01-031", "FRONT")] });
    take(s, "serang", "SD01-014", "FRONT");
    take(s, "lewat");
    expect([decision(s)?.side, prompts(s, "BP01-032")]).toEqual([1, true]);
    take(s, "pakai");
    take(s, "FRONT");
    expect([onField(s, 1, "BP01-032"), pow(s, 0, "SD03-012")]).toEqual([true, 4500]);
  });
  it("BP01-033 also reacts to its own attack from BACK", () => {
    const s = attacking({ field: [at("BP01-033", "BACK")] }, { hand: ["BP01-002"], field: [at("SD03-012", "FRONT")] });
    take(s, "serang", "BP01-033", "FRONT");
    expect(pow(s, 1, "SD03-012")).toBe(5000);
  });
  it("BP01-041 also draws and discards when ASSAULT counts as hitting a Weakness", () => {
    const s = attacking({ hand: ["SD03-013"], field: [at("BP01-041", "FRONT")] }, { field: [at("SD06-011", "FRONT")] });
    setFlag(s.game, unitOf(s, 0, "BP01-041"), "+ASSAULT");
    take(s, "serang", "BP01-041", "FRONT");
    expect([side(s, 0).points, decision(s)?.kind]).toEqual([1, "discard"]);
  });
  it("BP01-046 ignores face-down Avengers", () => {
    const s = scene({ hand: ["BP01-046"], field: covered(3, "LP01-013") }, {});
    const card = side(s, 0).hand[0];
    expect(card && handLevel(s.game, card)).toBe(6);
  });
  it("BP01-050 can lock a face-up character in BASE but not a face-down card", () => {
    const s = scene({ hand: ["BP01-050"] }, { field: [at("SD03-013", "BASE"), ...covered(2)] });
    call(s, "BP01-050");
    expect(hasFlag(unitOf(s, 1, "SD03-013"), "noMove")).toBe(true);
  });
  it("BP01-054 can take back the Ultron it just discarded, and may be declined", () => {
    const s = scene({ hand: ["BP01-054", "BP01-014"] }, {});
    call(s, "BP01-054");
    take(s, "pakai");
    expect([hand(s), grave(s)]).toEqual([["BP01-014"], []]);
    const declined = scene({ hand: ["BP01-054", "BP01-014"] }, {});
    call(declined, "BP01-054");
    take(declined, "lewat");
    expect(hand(declined)).toEqual(["BP01-014"]);
  });
  it.each(["BP01-001", "BP01-011", "BP01-013", "BP01-015", "BP01-017", "BP01-018", "BP01-020", "BP01-037", "BP01-042", "BP01-050", "BP01-057", "BP01-059", "BP01-060"])("%s does nothing when it enters without being called", (no) => {
    const s = scene({ hand: [FILLER, FILLER], field: [at("BP01-037", "BASE")], retreat: ["BP01-010", "BP01-060", "LP01-013"] }, { field: [at("SD03-013", "FRONT"), at("SD03-012", "BACK")], retreat: [FILLER] });
    const before = [pow(s, 1, "SD03-013"), pow(s, 1, "SD03-012"), side(s, 0).deck.length];
    const card = side(s, 0).hand[0];
    if (!card) throw new Error("No card to place");
    card.no = no;
    deploy(s.game, 0, card, "FRONT");
    const steps = flush(s.game);
    expect(steps.next().done).toBe(true);
    expect([pow(s, 1, "SD03-013"), pow(s, 1, "SD03-012"), side(s, 0).deck.length]).toEqual(before);
    expect([voided(s), voided(s, 1), side(s, 0).retreat.length, side(s, 0).units.length]).toEqual([[], [], 3, 2]);
    expect(unitOf(s, 0, no).flags).toEqual([]);
  });
});

describe("every card of the set", () => {
  it.each(["BP01-004", "BP01-006", "BP01-036", "BP01-055", "BP01-056", "BP01-058"])("%s gives its host nothing while attached", (no) => {
    const s = scene({ field: [at("LP01-013", "FRONT", no)] }, { field: [at("SD03-012", "FRONT"), at("LP01-030", "BACK")] });
    expect([lv(s, 0, "LP01-013"), pow(s, 0, "LP01-013"), reach(s, 0, "LP01-013")]).toEqual([3, 4500, 1]);
  });

  it("covers BP01-001 to BP01-060", () => {
    expect([...BP01A.keys()]).toEqual(Array.from({ length: 60 }, (_, i) => `BP01-${String(i + 1).padStart(3, "0")}`));
  });

  const RETREAT = ["BP01-010", "BP01-014", "BP01-040", "LP01-031", "LP01-012", "BP01-060", "SD03-013"];
  it.each([...BP01A.keys()])("%s plays in a mixed field without throwing", (no) => {
    const s = scene(
      { hand: [no, no, "BP01-009", "LP01-031"], retreat: RETREAT, field: [at("BP01-037", "FRONT", "BP01-023"), at("BP01-020", "BACK"), at("LP01-013", "BASE"), ...covered(3)] },
      { hand: [no, "SD03-014"], retreat: RETREAT, field: [at("SD03-012", "FRONT", "SD03-016"), at(no, "WING_L"), at("BP01-024", "BACK"), at("SD06-011", "BASE"), ...covered(1)] },
    );
    const before = allCards(s).map((c) => c.uid).sort((a, b) => a - b);
    for (let step = 0; step < 200 && s.decision; step++) {
      const played = ["efek", "panggil"].map((verb) => offered(s, verb, no)).find((o) => o !== undefined);
      const attack = options(s).find((o) => o.id.startsWith("serang"));
      const pass = options(s).find((o) => ["selesai", "tetap", "tahan"].includes(o.id));
      const next = played ?? attack ?? pass ?? options(s)[step % options(s).length];
      if (next) choose(s, next.id);
    }
    expect(allCards(s).map((c) => c.uid).sort((a, b) => a - b)).toEqual(before);
    expect(s.game.state.turn).toBeGreaterThan(3);
  });
});
