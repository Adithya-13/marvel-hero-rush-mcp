import { describe, expect, it } from "vitest";
import { handLevel, reachable, setFlag } from "../../src/sim/engine.js";
import type { Place, Side } from "../../src/sim/model.js";
import { choose, type Session } from "../../src/sim/session.js";
import { BP01B } from "../../src/sim/sets/bp01b.js";
import { attacking, covered, decision, FILLER, lv, numbers, offered, onField, options, PASSES, passTurn, type Placed, pow, prompts, reach, repeat, scene, side, type SideSpec, take, unitOf } from "../scene.js";

const CAP = "SD03-012";
const FALCON = "SD03-013";
const GREEN = "LP01-066";
const MILLER = "SD03-006";
const SNIPER = "LP01-067";
const put = (no: string, place: Place, attached: string[] = []): Placed => ({ no, place, attached });
const sets = (s: Session, which: Side): number => side(s, which).units.filter((u) => u.faceDown).length;
const hand = (s: Session, which: Side): string[] => numbers(side(s, which).hand);
const retreat = (s: Session, which: Side): string[] => numbers(side(s, which).retreat);
const voidPile = (s: Session, which: Side): string[] => numbers(side(s, which).void);
const bottom = (s: Session, which: Side): string | undefined => side(s, which).deck.at(-1)?.no;
const call = (s: Session, no: string, place: Place): void => {
  take(s, "panggil", no);
  take(s, place);
};
const until = (s: Session, stop: () => boolean): boolean => {
  for (let i = 0; i < 40 && s.decision; i++) {
    if (stop()) return true;
    const pass = options(s).find((o) => PASSES.includes(o.id));
    if (!pass) return false;
    choose(s, pass.id);
  }
  return false;
};
const milled = (no: string, field: Placed[], foe: SideSpec): Session => {
  const s = scene({ field: [put(MILLER, "FRONT"), ...field], deck: [no, ...repeat(FILLER, 12)] }, foe);
  take(s, "efek", MILLER);
  return s;
};
const beaten = (no: string, mine: SideSpec = {}, foe: SideSpec = {}): Session => {
  const s = attacking({ ...mine, field: [put(no, "FRONT"), ...(mine.field ?? [])] }, { ...foe, field: [put("BP01-094", "FRONT"), ...(foe.field ?? [])] });
  take(s, "serang", no, "FRONT");
  return s;
};

describe("BP01-061 to BP01-070", () => {
  it("BP01-061 retreats 2 BASE cards and swaps in from HAND", () => {
    const s = scene({ hand: ["BP01-061"], field: [put(CAP, "FRONT"), ...covered(1), put(FALCON, "BASE")] }, {});
    take(s, "efek", "BP01-061");
    take(s, "", FALCON);
    expect(unitOf(s, 0, "BP01-061").place).toBe("FRONT");
    expect(hand(s, 0)).toEqual([CAP]);
    expect(retreat(s, 0)).toEqual([CAP, FALCON]);
  });
  it("BP01-061 cannot be paid with 1 BASE card", () => {
    expect(offered(scene({ hand: ["BP01-061"], field: [put(CAP, "FRONT"), ...covered(1)] }, {}), "efek", "BP01-061")).toBeUndefined();
  });
  it.each([FALCON, "BP01-093", "BP01-061"])("BP01-061 cannot swap with %s but may still pay", (no) => {
    const s = scene({ hand: ["BP01-061"], field: [put(no, "FRONT"), ...covered(2)] }, {});
    take(s, "efek", "BP01-061");
    take(s, "u");
    expect(unitOf(s, 0, no).place).toBe("FRONT");
    expect(hand(s, 0)).toEqual(["BP01-061"]);
    expect(retreat(s, 0)).toHaveLength(2);
  });
  it("BP01-061 works as a COUNTER", () => {
    const s = attacking({ field: [put(CAP, "FRONT")] }, { hand: ["BP01-061"], field: [put("BP01-064", "FRONT"), ...covered(2)] });
    take(s, "serang", CAP, "FRONT");
    expect(decision(s)).toMatchObject({ side: 1, kind: "counter" });
    take(s, "efek", "BP01-061");
    take(s, "u");
    expect(onField(s, 1, "BP01-061")).toBe(true);
    expect(retreat(s, 0)).toEqual([CAP]);
  });

  it("BP01-062 moves once per turn and gives Power +1000", () => {
    const s = scene({ field: [put("BP01-062", "BASE"), put(CAP, "FRONT")] }, {});
    take(s, "efek", "BP01-062");
    take(s, "WING_L");
    take(s, "", CAP);
    expect(unitOf(s, 0, "BP01-062").place).toBe("WING_L");
    expect(pow(s, 0, CAP)).toBe(6500);
    expect(offered(s, "efek", "BP01-062")).toBeUndefined();
  });
  it("BP01-062 cannot act while attached or with a full BASE", () => {
    expect(offered(scene({ field: [put(CAP, "FRONT", ["BP01-062"])] }, {}), "efek", "BP01-062")).toBeUndefined();
    expect(offered(scene({ field: [put("BP01-062", "FRONT"), ...covered(6)] }, {}), "efek", "BP01-062")).toBeUndefined();
  });
  it.each([["BASE", 3], ["FRONT", 2]] as [Place, number][])("BP01-062 at %s has R%i after an effect of a Lv1 character", (place, expected) => {
    const s = scene({ hand: ["BP01-100"] }, { field: [put("BP01-062", place)] });
    call(s, "BP01-100", "FRONT");
    expect(reach(s, 1, "BP01-062")).toBe(expected);
  });
  it("BP01-062 in BASE is still affected by a Lv6 character", () => {
    expect(offered(scene({ hand: ["BP01-061"], field: [put("BP01-062", "BASE"), ...covered(1)] }, {}), "efek", "BP01-061")).toBeDefined();
  });

  it("BP01-064 gets Power+2500 in Battle Phase with another blue character in BATTLE", () => {
    const field = [put("BP01-064", "FRONT"), put(FALCON, "WING_L")];
    expect(pow(attacking({ field }, {}), 0, "BP01-064")).toBe(6500);
    expect(pow(scene({ field }, {}), 0, "BP01-064")).toBe(4000);
  });
  it.each([[[]], [[put(GREEN, "WING_L")]], [[put(FALCON, "BASE")]]] as [Placed[]][])("BP01-064 stays at 4000 without a blue ally in BATTLE", (rest) => {
    expect(pow(attacking({ field: [put("BP01-064", "FRONT"), ...rest] }, {}), 0, "BP01-064")).toBe(4000);
  });

  it("BP01-065 sets 2 cards after losing", () => {
    expect(sets(beaten("BP01-065"), 0)).toBe(2);
    expect(sets(beaten("BP01-065", { field: covered(5) }), 0)).toBe(6);
  });
  it("BP01-065 also counts Both Lose", () => {
    const s = attacking({ field: [put("BP01-065", "FRONT")] }, { field: [put(CAP, "FRONT")] });
    take(s, "serang", "BP01-065", "FRONT");
    expect(sets(s, 0)).toBe(2);
  });
  it("BP01-065 ignores being retreated for a call", () => {
    const s = scene({ hand: [CAP], field: [put("BP01-065", "FRONT")] }, {});
    call(s, CAP, "FRONT");
    expect(retreat(s, 0)).toEqual(["BP01-065"]);
    expect(sets(s, 0)).toBe(0);
  });

  it("BP01-067 redirects one attack per turn", () => {
    const s = attacking({ field: [put(FALCON, "FRONT"), put(MILLER, "WING_L")] }, { field: [put("SD03-014", "FRONT"), put(CAP, "WING_L"), put("BP01-067", "BASE")] });
    take(s, "serang", FALCON, "FRONT");
    expect(prompts(s, "BP01-067")).toBe(true);
    take(s, "pakai");
    expect(options(s).some((o) => o.slot === "FRONT")).toBe(false);
    expect(options(s).some((o) => o.slot === "BACK")).toBe(false);
    take(s, "arah", undefined, "WING_L");
    expect(retreat(s, 0)).toEqual([FALCON]);
    expect(onField(s, 1, "SD03-014")).toBe(true);
    take(s, "serang", MILLER, "FRONT");
    expect(prompts(s, "BP01-067")).toBe(false);
  });
  it("BP01-067 needs another legal target and an enemy attack", () => {
    const only = attacking({ field: [put(CAP, "FRONT")] }, { field: [put("SD03-014", "FRONT"), put("BP01-067", "BASE")] });
    take(only, "serang", CAP, "FRONT");
    expect(retreat(only, 1)).toEqual(["SD03-014"]);
    const ours = attacking({ field: [put(FALCON, "FRONT"), put("BP01-067", "BASE")] }, {});
    take(ours, "serang", FALCON, "FRONT");
    expect(side(ours, 0).points).toBe(1);
  });

  it.each([[CAP, false], ["BP02-076", true]] as [string, boolean][])("BP01-068 against winner %s leaves it on the field: %s", (winner, stays) => {
    const s = attacking({ field: [put("BP01-068", "FRONT")] }, { field: [put(winner, "FRONT")] });
    take(s, "serang", "BP01-068", "FRONT");
    expect(retreat(s, 0)).toEqual(["BP01-068"]);
    expect(onField(s, 1, winner)).toBe(stays);
  });

  it("BP01-069 swaps in LvX+1, draws and goes to the bottom of the deck", () => {
    const s = scene({ hand: ["BP01-071"], field: [put("BP01-069", "BASE"), put(CAP, "FRONT")], deck: repeat(GREEN, 10) }, {});
    take(s, "efek", "BP01-069");
    expect(unitOf(s, 0, "BP01-071").place).toBe("FRONT");
    expect(hand(s, 0)).toEqual([GREEN, CAP].sort());
    expect(bottom(s, 0)).toBe("BP01-069");
    expect(onField(s, 0, "BP01-069")).toBe(false);
  });
  it("BP01-069 needs exactly one Lv more and cannot swap itself", () => {
    expect(offered(scene({ hand: ["BP01-061"], field: [put("BP01-069", "BASE"), put(CAP, "FRONT")] }, {}), "efek", "BP01-069")).toBeUndefined();
    expect(offered(scene({ hand: ["BP01-071"], field: [put("BP01-069", "FRONT")] }, {}), "efek", "BP01-069")).toBeUndefined();
    expect(offered(scene({ hand: ["BP01-071"], field: [put("BP01-069", "FRONT"), put(CAP, "BASE")] }, {}), "efek", "BP01-069")).toBeUndefined();
  });

  it("BP01-070 sets the top card once per turn when a blue character enters", () => {
    const s = scene({ hand: [FALCON, FALCON], field: [put("BP01-070", "BASE")] }, {});
    call(s, FALCON, "FRONT");
    expect(prompts(s, "BP01-070")).toBe(true);
    take(s, "pakai");
    expect(sets(s, 0)).toBe(1);
    call(s, FALCON, "WING_L");
    expect(prompts(s, "BP01-070")).toBe(false);
  });
  it("BP01-070 counts itself, but no other colour and no enemy", () => {
    const own = scene({ hand: ["BP01-070"] }, {});
    call(own, "BP01-070", "FRONT");
    expect(prompts(own, "BP01-070")).toBe(true);
    const green = scene({ hand: [GREEN], field: [put("BP01-070", "BASE")] }, {});
    call(green, GREEN, "FRONT");
    expect(prompts(green, "BP01-070")).toBe(false);
    const foe = scene({ hand: [FALCON] }, { field: [put("BP01-070", "BASE")] });
    call(foe, FALCON, "FRONT");
    expect(prompts(foe, "BP01-070")).toBe(false);
  });
});

describe("BP01-071 to BP01-080", () => {
  it.each([["FRONT", 6000, 1], ["WING_L", 5000, 3], ["BACK", 5000, 1], ["BASE", 5000, 1]] as [Place, number, number][])("BP01-071 at %s has Power %i and R%i", (place, power, range) => {
    const s = scene({ field: [put("BP01-071", place)] }, {});
    expect([pow(s, 0, "BP01-071"), reach(s, 0, "BP01-071")]).toEqual([power, range]);
  });

  it("BP01-072 cuts R by 2 and returns a card when a weakness is attacked", () => {
    const s = attacking({ field: [put(FALCON, "WING_L")] }, { hand: ["BP01-072"], retreat: ["BP01-072", FALCON] });
    take(s, "serang", FALCON, "FRONT");
    expect(prompts(s, "BP01-072")).toBe(true);
    take(s, "pakai");
    expect(voidPile(s, 1)).toEqual(["BP01-072"]);
    expect(retreat(s, 1)).toEqual(["BP01-072"]);
    expect(bottom(s, 1)).toBe(FALCON);
    expect(side(s, 0).points).toBe(0);
  });
  it("BP01-072 ignores an attack on a character", () => {
    const s = attacking({ field: [put(CAP, "FRONT")] }, { hand: ["BP01-072"], field: [put(FALCON, "FRONT")] });
    take(s, "serang", CAP, "FRONT");
    expect(hand(s, 1)).toContain("BP01-072");
    expect(retreat(s, 1)).toEqual([FALCON]);
  });

  it("BP01-073 grows per Fantastic Four card on the field, attached cards included", () => {
    const s = scene({ field: [put("BP01-073", "FRONT"), put("BP01-104", "WING_L", ["BP01-075"])], retreat: [FALCON] }, { field: [put("BP01-073", "FRONT")] });
    take(s, "efek", "BP01-104");
    expect([pow(s, 0, "BP01-073"), reach(s, 0, "BP01-073")]).toEqual([6000, 3]);
    expect([pow(s, 1, "BP01-073"), reach(s, 1, "BP01-073")]).toEqual([4000, 2]);
  });
  it("BP01-073 triggers once per turn", () => {
    const s = scene({ field: [put("BP01-073", "FRONT"), put("BP01-104", "WING_L"), put("BP01-104", "WING_R")], retreat: [FALCON, FALCON] }, {});
    take(s, "efek", "BP01-104");
    take(s, "efek", "BP01-104");
    expect(retreat(s, 0)).toEqual([]);
    expect(pow(s, 0, "BP01-073")).toBe(5000);
  });

  it("BP01-074 places a Lv4 with exactly 4 cards in HAND", () => {
    const s = scene({ hand: ["BP01-064", FALCON, FALCON, FALCON], field: [put("BP01-074", "BACK")], retreat: [GREEN] }, {});
    take(s, "efek", "BP01-074");
    take(s, "FRONT");
    expect(unitOf(s, 0, "BP01-064").place).toBe("FRONT");
    expect(retreat(s, 0)).toEqual([GREEN]);
    expect(offered(s, "efek", "BP01-074")).toBeUndefined();
  });
  it("BP01-074 returns a RETREAT card with another hand size", () => {
    const s = scene({ hand: ["BP01-064"], field: [put("BP01-074", "BACK")], retreat: [GREEN] }, {});
    take(s, "efek", "BP01-074");
    expect(bottom(s, 0)).toBe(GREEN);
    expect(hand(s, 0)).toEqual(["BP01-064"]);
  });
  it("BP01-074 only works in BACK", () => {
    expect(offered(scene({ field: [put("BP01-074", "FRONT")], retreat: [GREEN] }, {}), "efek", "BP01-074")).toBeUndefined();
  });

  it("BP01-075 lowers the Lv of own Fantastic Four cards in HAND", () => {
    const s = scene({ hand: ["BP01-069", CAP], field: [put("BP01-075", "BASE")] }, { hand: ["BP01-069"] });
    const levels = [0, 1].flatMap((i) => side(s, i as Side).hand.map((c) => handLevel(s.game, c)));
    expect(levels).toEqual([3, 4, 4]);
  });

  it("BP01-076 counts Loki cards in its own RETREAT", () => {
    const s = scene({ field: [put("BP01-076", "BASE")], retreat: ["BP01-063", "BP01-094", FALCON] }, { retreat: ["BP01-063"] });
    expect(pow(s, 0, "BP01-076")).toBe(2500);
  });

  it.each([["BP01-064", true], [FALCON, false], ["BP01-093", false]] as [string, boolean][])("BP01-078 shows %s and places it in BASE: %s", (top, placed) => {
    const s = beaten("BP01-078", { deck: [top, ...repeat(FILLER, 5)] });
    expect(prompts(s, "BP01-078")).toBe(true);
    take(s, "pakai");
    expect(onField(s, 0, top)).toBe(placed);
    expect(retreat(s, 0).includes(top)).toBe(!placed);
  });
  it("BP01-078 may be skipped", () => {
    const s = beaten("BP01-078");
    take(s, "lewat");
    expect(retreat(s, 0)).toEqual(["BP01-078"]);
  });

  it.each([[CAP, 3], [FALCON, 2]] as [string, number][])("BP01-079 facing %s gives BACK R%i", (foe, expected) => {
    const s = scene({ field: [put("BP01-079", "FRONT"), put(FALCON, "BACK")] }, { field: [put(foe, "BASE")] });
    expect(reach(s, 0, FALCON)).toBe(expected);
    expect(reach(s, 0, "BP01-079")).toBe(2);
  });

  it("BP01-080 retreats an attacking Lv3 with less total Lv in BATTLE", () => {
    const s = attacking({ field: [put(FALCON, "FRONT")] }, { hand: ["BP01-080"] });
    take(s, "serang", FALCON, "FRONT");
    expect(prompts(s, "BP01-080")).toBe(true);
    take(s, "pakai");
    expect(retreat(s, 0)).toEqual([FALCON]);
    expect(voidPile(s, 1)).toEqual(["BP01-080"]);
  });
  it.each([[FALCON, [put(FALCON, "WING_L")]], [CAP, []]] as [string, Placed[]][])("BP01-080 ignores attacker %s when a condition fails", (attacker, field) => {
    const s = attacking({ field: [put(attacker, "FRONT")] }, { hand: ["BP01-080"], field });
    take(s, "serang", attacker, "FRONT");
    expect(hand(s, 1)).toContain("BP01-080");
    expect(side(s, 0).points).toBe(1);
  });
});

describe("BP01-084 to BP01-094", () => {
  it.each([[[put(CAP, "FRONT")], 2], [[], 1], [[put(CAP, "BASE")], 1]] as [Placed[], number][])("BP01-084 compares both BATTLE (case %#)", (foe, expected) => {
    expect(reach(scene({ field: [put("BP01-084", "FRONT")] }, { field: foe }), 0, "BP01-084")).toBe(expected);
  });
  it("BP01-084 does nothing from BASE", () => {
    expect(reach(scene({ field: [put("BP01-084", "BASE"), put(FALCON, "FRONT")] }, { field: [put(CAP, "FRONT")] }), 0, FALCON)).toBe(2);
  });

  it.each([0, 1] as Side[])("BP01-085 of P%i works at the end of the turn of P0", (which) => {
    const spec: SideSpec = { field: [put("BP01-085", "FRONT"), put(CAP, "BASE")], retreat: [GREEN] };
    const s = which === 0 ? scene(spec, {}) : scene({}, spec);
    expect(until(s, () => prompts(s, "BP01-085"))).toBe(true);
    take(s, "pakai");
    take(s, "", CAP);
    take(s, "WING_L");
    expect(unitOf(s, which, CAP).place).toBe("WING_L");
    expect(voidPile(s, which)).toEqual([GREEN]);
  });
  it("BP01-085 needs a card in RETREAT", () => {
    const s = scene({ field: [put("BP01-085", "FRONT"), put(CAP, "BASE")] }, {});
    expect(until(s, () => prompts(s, "BP01-085") || s.game.state.turn > 3)).toBe(true);
    expect(prompts(s, "BP01-085")).toBe(false);
  });

  it("BP01-086 gives only a Human in FRONT Power+500", () => {
    const s = scene({ field: [put("BP01-086", "BASE"), put(FALCON, "FRONT"), put(CAP, "WING_L")] }, {});
    expect([pow(s, 0, FALCON), pow(s, 0, CAP), pow(s, 0, "BP01-086")]).toEqual([4000, 5500, 4500]);
    expect(pow(scene({ field: [put("BP01-086", "BASE"), put("BP02-076", "FRONT")] }, {}), 0, "BP02-076")).toBe(5500);
  });

  it("BP01-087 discards an Avengers once per turn for Power-1000", () => {
    const s = scene({ hand: [FALCON, FALCON], field: [put("BP01-087", "FRONT")] }, { field: [put(CAP, "FRONT")] });
    take(s, "efek", "BP01-087");
    expect(pow(s, 1, CAP)).toBe(4500);
    expect(retreat(s, 0)).toEqual([FALCON]);
    expect(offered(s, "efek", "BP01-087")).toBeUndefined();
  });
  it.each([["BASE", FALCON], ["FRONT", "BP01-063"]] as [Place, string][])("BP01-087 at %s cannot discard %s", (place, card) => {
    expect(offered(scene({ hand: [card], field: [put("BP01-087", place)] }, { field: [put(CAP, "FRONT")] }), "efek", "BP01-087")).toBeUndefined();
  });

  it("BP01-089 compares with exactly 1 Lv6", () => {
    const one = scene({ field: [put("BP01-089", "FRONT")] }, { field: [put("BP01-061", "FRONT"), put(CAP, "WING_L")] });
    expect([reach(one, 0, "BP01-089"), reach(one, 1, "BP01-061"), reach(one, 1, CAP)]).toEqual([2, 1, 1]);
    const two = scene({ field: [put("BP01-089", "FRONT")] }, { field: [put("BP01-061", "FRONT"), put("SD03-008", "WING_L")] });
    expect([reach(two, 0, "BP01-089"), reach(two, 1, "BP01-061")]).toEqual([1, 2]);
  });

  it("BP01-091 retreats 2 set cards after the enemy sets one", () => {
    const s = scene({ hand: ["BP01-109", GREEN], field: [put("BP01-091", "FRONT")] }, { hand: [CAP], field: covered(2) });
    call(s, "BP01-109", "WING_L");
    expect(prompts(s, "BP01-091")).toBe(true);
    take(s, "pakai");
    take(s, "u");
    take(s, "u");
    expect(sets(s, 1)).toBe(1);
    expect(retreat(s, 0)).toEqual([GREEN]);
  });
  it("BP01-091 needs an all green field", () => {
    const s = scene({ hand: ["BP01-109", GREEN], field: [put("BP01-091", "FRONT"), put(FALCON, "BASE")] }, { hand: [CAP], field: covered(2) });
    call(s, "BP01-109", "WING_L");
    expect(sets(s, 1)).toBe(3);
    expect(prompts(s, "BP01-091")).toBe(false);
  });
  it("BP01-091 ignores its own side setting a card", () => {
    const s = scene({ hand: [GREEN, GREEN], field: [put("BP01-091", "FRONT")] }, { field: covered(2) });
    take(s, "tutup", GREEN);
    expect(prompts(s, "BP01-091")).toBe(false);
  });

  it("BP01-092 prunes itself and may place an Avengers into BASE", () => {
    const s = beaten("BP01-092", { hand: [FALCON, "BP01-063"], field: covered(4) });
    expect(offered(s, "c", "BP01-063")).toBeUndefined();
    take(s, "c", FALCON);
    expect(unitOf(s, 0, FALCON).place).toBe("BASE");
    expect(voidPile(s, 0)).toEqual(["BP01-092"]);
  });
  it("BP01-092 with 3 BASE cards only prunes itself", () => {
    const s = beaten("BP01-092", { hand: [FALCON], field: covered(3) });
    expect(hand(s, 0)).toEqual([FALCON]);
    expect(voidPile(s, 0)).toEqual(["BP01-092"]);
  });
  it("BP01-092 also triggers when it follows its host", () => {
    const s = attacking({ field: [put(FALCON, "FRONT", ["BP01-092"])] }, { field: [put(CAP, "FRONT")] });
    take(s, "serang", FALCON, "FRONT");
    expect(voidPile(s, 0)).toEqual(["BP01-092"]);
    expect(retreat(s, 0)).toEqual([FALCON]);
  });

  it("BP01-093 borrows the Power of the other WING, which cannot attack any more", () => {
    const s = attacking({ field: [put("BP01-093", "WING_L"), put(FALCON, "WING_R"), put(SNIPER, "BACK")] }, {});
    take(s, "serang", "BP01-093", "FRONT");
    expect(pow(s, 0, "BP01-093")).toBe(7000);
    expect(offered(s, "serang", FALCON)).toBeUndefined();
  });
  it("BP01-093 gets nothing from a WING above 4000 or one that attacked", () => {
    const strong = attacking({ field: [put("BP01-093", "WING_L"), put(CAP, "WING_R"), put(SNIPER, "BACK")] }, {});
    take(strong, "serang", "BP01-093", "FRONT");
    expect(pow(strong, 0, "BP01-093")).toBe(3500);
    const spent = attacking({ field: [put("BP01-093", "WING_L"), put(FALCON, "WING_R"), put(SNIPER, "BACK")] }, {});
    take(spent, "serang", FALCON, "FRONT");
    take(spent, "serang", "BP01-093", "FRONT");
    expect(pow(spent, 0, "BP01-093")).toBe(3500);
  });
  it("BP01-093 gets nothing in FRONT", () => {
    const s = attacking({ field: [put("BP01-093", "FRONT"), put(FALCON, "WING_R"), put(SNIPER, "BACK")] }, {});
    take(s, "serang", "BP01-093", "FRONT");
    expect(pow(s, 0, "BP01-093")).toBe(3500);
  });

  it.each([["karakter", ["BP01-078"], 3], ["tertutup", [FILLER, FILLER], 1]] as [string, string[], number][])("BP01-094 with 2 idle characters, option %s", (mode, gone, left) => {
    const s = scene({ field: [put("BP01-094", "FRONT"), put(FALCON, "WING_L")] }, { field: [put("BP01-078", "FRONT"), put(FALCON, "WING_L"), ...covered(3)] });
    expect(until(s, () => prompts(s, "BP01-094"))).toBe(true);
    take(s, "pakai");
    take(s, mode);
    expect(retreat(s, 1)).toEqual(gone);
    expect(sets(s, 1)).toBe(left);
  });
  it("BP01-094 does not count characters that attacked", () => {
    const s = attacking({ field: [put("BP01-094", "FRONT"), put(FALCON, "WING_L")] }, { field: covered(3) });
    take(s, "serang", "BP01-094", "FRONT");
    expect(until(s, () => prompts(s, "BP01-094"))).toBe(true);
    take(s, "pakai");
    expect(sets(s, 1)).toBe(2);
  });
  it("BP01-094 ignores the end of the enemy turn", () => {
    const s = scene({}, { field: [put("BP01-094", "FRONT")] });
    passTurn(s);
    expect(s.game.state.turn).toBe(4);
    const started = scene({ field: covered(2) }, { field: [put("BP01-094", "FRONT")] });
    expect(until(started, () => prompts(started, "BP01-094") || started.game.state.turn > 3)).toBe(true);
    expect(started.game.state.turn).toBe(4);
  });
});

describe("BP01-095 to BP01-107", () => {
  it("BP01-095 moves a Lv3 or below to BASE", () => {
    const s = milled("BP01-095", [], { field: [put(FALCON, "FRONT"), put(CAP, "WING_L"), put(GREEN, "BASE")] });
    expect(prompts(s, "BP01-095")).toBe(true);
    take(s, "pakai");
    expect(unitOf(s, 1, FALCON).place).toBe("BASE");
    expect(unitOf(s, 1, CAP).place).toBe("WING_L");
    expect(voidPile(s, 0)).toEqual(["BP01-095"]);
  });
  it("BP01-095 sends to RETREAT when the BASE is full", () => {
    const s = milled("BP01-095", [], { field: [put(FALCON, "FRONT"), ...covered(6)] });
    take(s, "pakai");
    expect(retreat(s, 1)).toEqual([FALCON]);
  });
  it("BP01-095 ignores the hand limit and lost fights", () => {
    const s = scene({ hand: ["BP01-095", ...repeat("SD03-008", 9)] }, { field: [put(FALCON, "FRONT")] });
    until(s, () => decision(s)?.kind === "discard");
    take(s, "c", "BP01-095");
    expect(s.game.state.turn).toBe(4);
    expect(voidPile(s, 0)).toEqual([]);
    expect(prompts(beaten("BP01-095", {}, { field: [put(FALCON, "WING_L")] }), "BP01-095")).toBe(false);
  });

  it("BP01-096 swaps places with a Captain America in BATTLE", () => {
    const s = scene({ hand: [GREEN], field: [put("BP01-096", "BASE"), put(CAP, "FRONT")] }, {});
    take(s, "efek", "BP01-096");
    expect([unitOf(s, 0, "BP01-096").place, unitOf(s, 0, CAP).place]).toEqual(["FRONT", "BASE"]);
    expect(retreat(s, 0)).toEqual([GREEN]);
  });
  it.each([
    [{ hand: [GREEN], field: [put("BP01-096", "FRONT"), put(FALCON, "WING_L")] }],
    [{ hand: [GREEN], field: [put("BP01-096", "FRONT"), put(CAP, "BASE")] }],
    [{ field: [put("BP01-096", "BASE"), put(CAP, "FRONT")] }],
  ] as [SideSpec][])("BP01-096 is not available (case %#)", (mine) => {
    expect(offered(scene(mine, {}), "efek", "BP01-096")).toBeUndefined();
  });

  it("BP01-097 sets R of the own FRONT to 3 from BATTLE only", () => {
    const s = scene({ field: [put("BP01-097", "WING_L"), put(GREEN, "FRONT")] }, { field: [put(CAP, "FRONT")] });
    expect([reach(s, 0, GREEN), reach(s, 0, "BP01-097"), reach(s, 1, CAP)]).toEqual([3, 1, 1]);
    expect(reach(scene({ field: [put("BP01-097", "BASE"), put(GREEN, "FRONT")] }, {}), 0, GREEN)).toBe(0);
  });

  it("BP01-098 attaches to an enemy, strips it and limits it to Lv6 targets", () => {
    const s = milled("BP01-098", [put("BP01-061", "WING_L")], { field: [put(FALCON, "FRONT", [CAP])] });
    take(s, "pakai");
    const target = unitOf(s, 1, FALCON);
    expect(numbers(target.attached)).toEqual(["BP01-098"]);
    expect(retreat(s, 1)).toEqual([CAP]);
    expect(reachable(s.game, target).map((t) => t.slot)).toEqual(["WING_L"]);
  });
  it("BP01-098 does not limit itself while unattached", () => {
    const s = attacking({ field: [put("BP01-098", "FRONT")] }, {});
    expect(offered(s, "serang", "BP01-098", "FRONT")).toBeDefined();
  });

  it("BP01-099 discards 2 to prune itself and an enemy", () => {
    const s = scene({ hand: [CAP], field: covered(4) }, { hand: [GREEN, GREEN], field: [put("BP01-099", "BASE")] });
    call(s, CAP, "FRONT");
    expect(prompts(s, "BP01-099")).toBe(true);
    take(s, "pakai");
    expect(retreat(s, 1)).toEqual([GREEN, GREEN]);
    expect(voidPile(s, 1)).toEqual(["BP01-099"]);
    expect(voidPile(s, 0)).toEqual([CAP]);
  });
  it("BP01-099 needs Lv4 and 2 cards in HAND", () => {
    const low = scene({ hand: [FALCON] }, { hand: [GREEN, GREEN], field: [put("BP01-099", "BASE")] });
    call(low, FALCON, "FRONT");
    expect(prompts(low, "BP01-099")).toBe(false);
    const poor = scene({ hand: [CAP], field: covered(4) }, { hand: [GREEN], field: [put("BP01-099", "BASE")] });
    call(poor, CAP, "FRONT");
    expect(prompts(poor, "BP01-099")).toBe(false);
  });
  it("BP01-099 still resolves after another effect removed the character that entered", () => {
    const s = scene({ hand: [CAP], field: [put(FALCON, "FRONT"), ...covered(4)] }, { hand: repeat(GREEN, 4), field: [put("BP01-099", "BASE"), put("BP01-099", "WING_L")] });
    take(s, "panggil", CAP);
    take(s, "s");
    take(s, "WING_L");
    take(s, "pakai");
    take(s, "u", CAP);
    expect(voidPile(s, 0)).toEqual([CAP]);
    expect(prompts(s, "BP01-099")).toBe(true);
    take(s, "pakai");
    expect(voidPile(s, 0)).toEqual([CAP, FALCON].sort());
    expect(voidPile(s, 1)).toEqual(["BP01-099", "BP01-099"]);
  });
  it("BP01-099 reads the Lv on the field", () => {
    const raised = scene({ hand: ["BP01-110"] }, { hand: [GREEN, GREEN], field: [put("BP01-099", "BASE")] });
    call(raised, "BP01-110", "BASE");
    expect(prompts(raised, "BP01-099")).toBe(true);
    const lowered = scene({ hand: [CAP], field: covered(4) }, { hand: [GREEN, GREEN], field: [put("BP01-099", "BASE"), put("BP01-115", "BASE")] });
    call(lowered, CAP, "BACK");
    expect(prompts(lowered, "BP01-099")).toBe(false);
  });

  it("BP01-100 can be called as a COUNTER and lowers R by 1", () => {
    const s = attacking({ field: [put(MILLER, "WING_L"), put(SNIPER, "BACK")] }, { hand: ["BP01-100"], field: [put("SD03-014", "FRONT")] });
    take(s, "serang", MILLER, "FRONT");
    take(s, "counter", "BP01-100");
    take(s, "WING_L");
    take(s, "u", MILLER);
    expect(unitOf(s, 1, "BP01-100").place).toBe("WING_L");
    expect(reach(s, 0, MILLER)).toBe(2);
  });

  it("BP01-101 trades BASE cards for a character of that Lv", () => {
    const s = attacking({ field: [put(CAP, "FRONT")] }, { hand: [FALCON, "BP01-078"], field: [put("BP01-101", "BACK"), ...covered(4)] });
    take(s, "serang", CAP, "FRONT");
    expect(prompts(s, "BP01-101")).toBe(true);
    take(s, "pakai");
    take(s, "u");
    take(s, "u");
    take(s, "cukup");
    expect(offered(s, "c", FALCON)).toBeUndefined();
    take(s, "c", "BP01-078");
    take(s, "WING_L");
    expect(unitOf(s, 1, "BP01-078").place).toBe("WING_L");
    expect(sets(s, 1)).toBe(2);
  });
  it("BP01-101 may choose 0 and stops at 3", () => {
    const build = (): Session => {
      const s = attacking({ field: [put(CAP, "FRONT")] }, { hand: [FALCON], field: [put("BP01-101", "BACK"), ...covered(4)] });
      take(s, "serang", CAP, "FRONT");
      take(s, "pakai");
      return s;
    };
    const none = build();
    take(none, "cukup");
    expect(sets(none, 1)).toBe(4);
    expect(hand(none, 1)).toContain(FALCON);
    const full = build();
    take(full, "u");
    take(full, "u");
    take(full, "u");
    expect(sets(full, 1)).toBe(1);
    expect(offered(full, "c", FALCON)).toBeDefined();
  });

  it("BP01-102 prunes itself and an enemy Lv3 or below in BASE", () => {
    const s = beaten("BP01-102", {}, { field: [put(FALCON, "BASE"), put(CAP, "BASE"), put(GREEN, "WING_L")] });
    expect(voidPile(s, 0)).toEqual(["BP01-102"]);
    expect(voidPile(s, 1)).toEqual([FALCON]);
  });

  it("BP01-103 pushes the enemy FRONT to BACK after moving", () => {
    const s = scene({ field: [put("BP01-103", "BASE")] }, { field: [put(CAP, "FRONT")] });
    take(s, "pindah", "BP01-103", "FRONT");
    expect(prompts(s, "BP01-103")).toBe(true);
    take(s, "pakai");
    expect(unitOf(s, 1, CAP).place).toBe("BACK");
  });
  it("BP01-103 needs a free BACK and a move", () => {
    const blocked = scene({ field: [put("BP01-103", "BASE")] }, { field: [put(CAP, "FRONT"), put(FALCON, "BACK")] });
    take(blocked, "pindah", "BP01-103", "FRONT");
    expect(prompts(blocked, "BP01-103")).toBe(false);
    const entering = scene({ hand: ["BP01-103"] }, { field: [put(CAP, "FRONT")] });
    call(entering, "BP01-103", "FRONT");
    expect(prompts(entering, "BP01-103")).toBe(false);
  });

  it("BP01-104 returns a pair with the same Lv to the top of each deck", () => {
    const s = milled("BP01-104", [], { field: [put("BP01-064", "FRONT"), put(FALCON, "WING_L")] });
    expect(prompts(s, "BP01-104")).toBe(true);
    take(s, "pakai");
    expect(side(s, 0).deck[0]?.no).toBe(MILLER);
    expect(side(s, 1).deck[0]?.no).toBe("BP01-064");
    expect(onField(s, 1, FALCON)).toBe(true);
  });
  it("BP01-104 needs the same Lv in both BATTLE", () => {
    expect(prompts(milled("BP01-104", [], { field: [put(FALCON, "FRONT"), put("BP01-064", "BASE")] }), "BP01-104")).toBe(false);
  });
  it("BP01-104 returns a RETREAT card once per turn from BATTLE", () => {
    const s = scene({ field: [put("BP01-104", "FRONT")], retreat: [GREEN, GREEN] }, {});
    take(s, "efek", "BP01-104");
    expect(bottom(s, 0)).toBe(GREEN);
    expect(offered(s, "efek", "BP01-104")).toBeUndefined();
    expect(offered(scene({ field: [put("BP01-104", "BASE")], retreat: [GREEN] }, {}), "efek", "BP01-104")).toBeUndefined();
  });

  it.each([[CAP, 6500], ["PB02-012", 5500]] as [string, number][])("BP01-105 attacking %s leaves the attacker at %i", (target, expected) => {
    const s = attacking({ field: [put(CAP, "FRONT"), put(SNIPER, "BACK"), put("BP01-105", "BASE")] }, { field: [put(target, "FRONT")] });
    take(s, "serang", CAP, "FRONT");
    expect(pow(s, 0, CAP)).toBe(expected);
  });
  it("BP01-105 ignores enemy attacks", () => {
    const s = attacking({ field: [put("BP01-061", "FRONT"), put(SNIPER, "BACK")] }, { field: [put(CAP, "FRONT"), put("BP01-105", "BASE")] });
    take(s, "serang", "BP01-061", "FRONT");
    expect(pow(s, 0, "BP01-061")).toBe(6000);
  });

  it("BP01-106 discards a green card to draw 2", () => {
    const s = scene({ hand: ["BP01-106", GREEN, FALCON] }, {});
    call(s, "BP01-106", "FRONT");
    take(s, "pakai");
    expect(retreat(s, 0)).toEqual([GREEN]);
    expect(side(s, 0).hand).toHaveLength(3);
  });
  it("BP01-106 needs a green card", () => {
    const s = scene({ hand: ["BP01-106", FALCON] }, {});
    call(s, "BP01-106", "FRONT");
    expect(prompts(s, "BP01-106")).toBe(false);
  });

  it("BP01-107 weakens Lv4 or below with a strong green ally", () => {
    const foe = { field: [put(CAP, "FRONT"), put("BP01-061", "WING_L"), put(FALCON, "BASE")] };
    const s = scene({ field: [put("BP01-107", "FRONT"), put(GREEN, "WING_L")] }, foe);
    expect([pow(s, 1, CAP), pow(s, 1, "BP01-061"), pow(s, 1, FALCON)]).toEqual([5000, 6000, 3500]);
    expect(pow(scene({ field: [put("BP01-107", "FRONT"), put(CAP, "WING_L")] }, foe), 1, CAP)).toBe(5500);
  });
  it("BP01-107 may set itself after a discard", () => {
    const s = milled("BP01-107", [], {});
    expect(prompts(s, "BP01-107")).toBe(true);
    take(s, "pakai");
    expect(side(s, 0).units.find((u) => u.card.no === "BP01-107")).toMatchObject({ place: "BASE", faceDown: true });
  });
});

describe("BP01-108 to BP01-120", () => {
  it("BP01-108 discards an Avengers to set 2 cards", () => {
    const s = scene({ hand: [FALCON, FALCON], field: [put("BP01-108", "BASE")] }, {});
    take(s, "efek", "BP01-108");
    expect(sets(s, 0)).toBe(2);
    expect(retreat(s, 0)).toEqual([FALCON]);
    expect(offered(s, "efek", "BP01-108")).toBeUndefined();
    expect(offered(scene({ hand: ["BP01-063"], field: [put("BP01-108", "BASE")] }, {}), "efek", "BP01-108")).toBeUndefined();
  });

  it("BP01-109 lets the enemy choose a card to set", () => {
    const s = scene({ hand: ["BP01-109"] }, { hand: [CAP, GREEN] });
    call(s, "BP01-109", "FRONT");
    expect(decision(s)?.side).toBe(1);
    take(s, "c", GREEN);
    expect(hand(s, 1)).toEqual([CAP]);
    expect(side(s, 1).units).toMatchObject([{ card: { no: GREEN }, place: "BASE", faceDown: true }]);
  });

  it.each([[[], 5], [[put(FALCON, "FRONT")], 1]] as [Placed[], number][])("BP01-110 in BASE (case %#) is Lv%i", (rest, expected) => {
    expect(lv(scene({ field: [put("BP01-110", "BASE"), ...rest] }, {}), 0, "BP01-110")).toBe(expected);
  });

  it("BP01-111 prunes itself and moves a character", () => {
    const s = beaten("BP01-111", { field: [put(CAP, "BASE")] });
    take(s, "FRONT");
    expect(unitOf(s, 0, CAP).place).toBe("FRONT");
    expect(voidPile(s, 0)).toEqual(["BP01-111"]);
  });

  it("BP01-112 retreats 1 set card", () => {
    const s = scene({ hand: ["BP01-112"] }, { field: [...covered(3), put(FALCON, "BASE")] });
    call(s, "BP01-112", "FRONT");
    expect(sets(s, 1)).toBe(2);
    expect(onField(s, 1, FALCON)).toBe(true);
  });

  it("BP01-113 moves when the enemy BACK attacks", () => {
    const s = attacking({ field: [put(MILLER, "BACK")] }, { field: [put("BP01-113", "BASE")] });
    take(s, "serang", MILLER, "FRONT");
    expect(prompts(s, "BP01-113")).toBe(true);
    take(s, "pakai");
    take(s, "FRONT");
    expect(unitOf(s, 1, "BP01-113").place).toBe("FRONT");
  });
  it("BP01-113 ignores WING attacks", () => {
    const s = attacking({ field: [put(MILLER, "WING_L")] }, { field: [put("BP01-113", "BASE")] });
    take(s, "serang", MILLER, "FRONT");
    expect(side(s, 0).points).toBe(1);
  });

  it("BP01-114 gives Power-1000 after moving either way", () => {
    for (const [from, to] of [["BASE", "FRONT"], ["FRONT", "BASE"]] as [Place, Place][]) {
      const s = scene({ field: [put("BP01-114", from)] }, { field: [put(CAP, "FRONT")] });
      take(s, "pindah", "BP01-114", to);
      expect(pow(s, 1, CAP)).toBe(4500);
    }
  });
  it("BP01-114 ignores the move of its host", () => {
    const s = scene({ field: [put(FALCON, "BASE", ["BP01-114"])] }, { field: [put(CAP, "FRONT")] });
    take(s, "pindah", FALCON, "FRONT");
    expect(pow(s, 1, CAP)).toBe(5500);
  });

  it("BP01-115 lowers only the enemy BACK by 2 Lv", () => {
    const s = scene({ field: [put("BP01-115", "BASE"), put(CAP, "BACK")] }, { field: [put(CAP, "BACK"), put("BP01-064", "FRONT")] });
    expect([lv(s, 1, CAP), lv(s, 1, "BP01-064"), lv(s, 0, CAP)]).toEqual([2, 4, 4]);
  });

  it("BP01-116 trades places when the enemy WING attacks", () => {
    const s = attacking({ field: [put(MILLER, "WING_L")] }, { field: [put("BP01-116", "BASE"), put("SD03-014", "FRONT")] });
    take(s, "serang", MILLER, "FRONT");
    expect(prompts(s, "BP01-116")).toBe(true);
    take(s, "pakai");
    expect(unitOf(s, 1, "SD03-014").place).toBe("BASE");
    take(s, "FRONT");
    expect(unitOf(s, 1, "BP01-116").place).toBe("FRONT");
  });
  it("BP01-116 ignores FRONT attacks", () => {
    const s = attacking({ field: [put(CAP, "FRONT")] }, { field: [put("BP01-116", "BASE"), put("SD03-014", "FRONT")] });
    take(s, "serang", CAP, "FRONT");
    expect(retreat(s, 1)).toEqual(["SD03-014"]);
  });

  it.each([[[put(CAP, "FRONT")], 1], [[put("BP01-093", "FRONT")], 0], [[put(CAP, "WING_L")], 0]] as [Placed[], number][])("BP01-117 compares colours in FRONT (case %#)", (foe, expected) => {
    expect(reach(scene({ field: [put("BP01-117", "WING_L"), put(GREEN, "FRONT")] }, { field: foe }), 0, GREEN)).toBe(expected);
  });

  it("BP01-118 draws then discards after moving", () => {
    const s = scene({ hand: [GREEN], field: [put("BP01-118", "BASE")] }, {});
    take(s, "pindah", "BP01-118", "FRONT");
    take(s, "c", GREEN);
    expect(hand(s, 0)).toEqual([FILLER]);
    expect(retreat(s, 0)).toEqual([GREEN]);
  });

  it("BP01-119 swaps with a Lv6 on the field", () => {
    const s = milled("BP01-119", [put("SD03-008", "BASE")], {});
    expect(prompts(s, "BP01-119")).toBe(true);
    take(s, "pakai");
    expect(unitOf(s, 0, "BP01-119").place).toBe("BASE");
    expect(retreat(s, 0)).toEqual([FILLER, "SD03-008"].sort());
  });
  it("BP01-119 needs an own Lv6", () => {
    expect(prompts(milled("BP01-119", [put(CAP, "BASE")], { field: [put("SD03-008", "FRONT")] }), "BP01-119")).toBe(false);
  });

  it("BP01-119 may swap with a Lv6 that cannot move, because both cards are placed", () => {
    const s = scene({ field: [put(MILLER, "FRONT"), put("SD03-008", "WING_L")], deck: ["BP01-119", ...repeat(FILLER, 12)] }, {});
    setFlag(s.game, unitOf(s, 0, "SD03-008"), "noMove");
    take(s, "efek", MILLER);
    expect(prompts(s, "BP01-119")).toBe(true);
    take(s, "pakai");
    expect(unitOf(s, 0, "BP01-119").place).toBe("WING_L");
  });

  it("BP01-120 prunes itself and returns a Lv3 that is not Ant-Man", () => {
    const s = beaten("BP01-120", { void: [FALCON, "SD04-012", CAP] });
    expect(side(s, 0).deck[0]?.no).toBe(FALCON);
    expect(voidPile(s, 0)).toEqual(["BP01-120", "SD04-012", CAP].sort());
  });
});

describe("attached cards", () => {
  it.each(["BP01-064", "BP01-071", "BP01-076"])("%s does not strengthen its host", (no) => {
    const s = attacking({ field: [put(CAP, "FRONT", [no]), put(FALCON, "WING_L", [no])], retreat: ["BP01-063"] }, {});
    expect([pow(s, 0, CAP), reach(s, 0, FALCON)]).toEqual([5500, 2]);
  });
});

describe("every card plays", () => {
  it.each([...BP01B.keys()])("%s resolves in a mixed game", (no) => {
    const field = [put(CAP, "FRONT"), put("BP01-064", "WING_L"), put(GREEN, "BASE"), ...covered(3)];
    for (const step of [1, 3, 5]) {
      const s = scene(
        { hand: [no, FALCON, GREEN, no], field, retreat: [FALCON, "BP01-063"], void: [FALCON] },
        { hand: [no, FALCON, CAP], field: [put(FALCON, "FRONT"), put("BP01-061", "BACK"), put(no, "WING_L"), ...covered(2)], retreat: [GREEN] },
      );
      take(s, "panggil", no);
      for (let i = 0; i < 150 && s.decision; i++) {
        const all = options(s);
        const picked = all.find((o) => o.id === "pakai") ?? all[(i * step) % all.length];
        if (picked) choose(s, picked.id);
      }
      expect(numbers([...side(s, 0).units.flatMap((u) => [u.card, ...u.attached]), ...side(s, 1).units.flatMap((u) => [u.card, ...u.attached]), ...[0, 1].flatMap((i) => [...side(s, i as Side).deck, ...side(s, i as Side).hand, ...side(s, i as Side).retreat, ...side(s, i as Side).void])])).toHaveLength(4 + 6 + 2 + 1 + 20 + 3 + 5 + 1 + 20);
    }
  });
});
