import { describe, expect, it } from "vitest";
import { attachCard, handKeyword, keyword } from "../../src/sim/engine.js";
import { SP01B } from "../../src/sim/sets/sp01b.js";
import type { Place, Unit } from "../../src/sim/model.js";
import { choose, type Session } from "../../src/sim/session.js";
import { type Placed, allCards, attacking, cards, covered, decision, lv, numbers, offered, onField, options, passTurn, pow, prompts, reach, repeat, scene, side, take, unitOf } from "../scene.js";

const CAP = "SD03-012";
const FALCON = "SD03-013";
const RONAN = "SD06-016";
const THOR = "LP01-030";
const VISION = "LP01-031";
const IRON_MAN = "LP01-012";
const HAWKEYE = "LP01-067";
const GWEN = "SP01-079";
const SILK = "SP01-070";
const PUNK = "SP01-077";

const at = (no: string, place: Place, ...attached: string[]): Placed => ({ no, place, attached });
const idle = (s: Session): void => expect(decision(s)?.kind).toBe("action");
const hidden = (s: Session, who: 0 | 1): number => side(s, who).units.filter((u) => u.faceDown).length;
const callTo = (s: Session, no: string, place: Place): void => {
  take(s, "panggil", no);
  take(s, place);
};

const attachFromHand = (s: Session, who: 0 | 1, no: string, to: Unit): void => {
  const card = side(s, who).hand.find((c) => c.no === no);
  if (!card) throw new Error(`${no} is not in hand`);
  attachCard(s.game, card, to);
  take(s, "tutup", FALCON);
};

describe("EB01", () => {
  it("EB01-006 weakens itself and an entering enemy Lv6 by 1000", () => {
    const s = scene({ hand: [IRON_MAN], field: covered(6) }, { field: [at("EB01-006", "FRONT")] });
    callTo(s, IRON_MAN, "FRONT");
    expect(pow(s, 0, IRON_MAN)).toBe(5000);
    expect(pow(s, 1, "EB01-006")).toBe(5000);
  });
  it.each([
    ["an enemy below Lv6", CAP, at("EB01-006", "FRONT")],
    ["Hulk in BASE", IRON_MAN, at("EB01-006", "BASE")],
  ] as [string, string, Placed][])("EB01-006 stays quiet with %s", (_l, no, hulk) => {
    const s = scene({ hand: [no], field: covered(6, FALCON) }, { field: [hulk] });
    callTo(s, no, "FRONT");
    expect(pow(s, 0, no)).toBe(cards.get(no)?.power);
    expect(pow(s, 1, "EB01-006")).toBe(6000);
  });
  it("EB01-006 ignores its own side's Lv6", () => {
    const s = scene({ hand: [IRON_MAN], field: [...covered(6), at("EB01-006", "FRONT")] }, {});
    take(s, "panggil", IRON_MAN);
    choose(s, options(s).find((o) => o.uids?.length === 6)?.id ?? "");
    take(s, "WING_L");
    expect(pow(s, 0, "EB01-006")).toBe(6000);
  });

  it("EB01-007 retreats a Lv3 Avengers and places another from HAND, once per turn", () => {
    const s = scene({ hand: [THOR, CAP, RONAN], field: [at("EB01-007", "FRONT"), at(FALCON, "BASE")] }, {});
    take(s, "efek", "EB01-007");
    expect(options(s)).toHaveLength(2);
    take(s, "", FALCON);
    expect(options(s).map((o) => o.uids?.length ?? 0)).toEqual([1, 0]);
    take(s, "", THOR);
    take(s, "BACK");
    expect(numbers(side(s, 0).retreat)).toEqual([FALCON]);
    expect(unitOf(s, 0, THOR).place).toBe("BACK");
    expect(offered(s, "efek", "EB01-007")).toBeUndefined();
  });
  it("EB01-007 does nothing from BASE, and the placing can be skipped", () => {
    expect(offered(scene({ field: [at("EB01-007", "BASE")] }, {}), "efek", "EB01-007")).toBeUndefined();
    const s = scene({ hand: [THOR], field: [at("EB01-007", "FRONT")] }, {});
    take(s, "efek", "EB01-007");
    take(s, "cukup");
    expect(numbers(side(s, 0).hand)).toEqual([THOR]);
    expect(numbers(side(s, 0).retreat)).toEqual(["EB01-007"]);
  });

  it.each([["FRONT", "BASE"], ["BASE", "FRONT"]] as [Place, Place][])("EB01-008 gains 1000 per card in its VOID when moving %s to %s", (from, to) => {
    const s = scene({ field: [at("EB01-008", from)], void: [CAP, FALCON, RONAN] }, { void: [CAP] });
    take(s, "pindah", "EB01-008", to);
    expect(pow(s, 0, "EB01-008")).toBe(3500);
  });
  it("EB01-008 ignores another character moving", () => {
    const s = scene({ field: [at("EB01-008", "FRONT"), at(CAP, "WING_L")], void: [CAP] }, {});
    take(s, "pindah", CAP, "BASE");
    expect(pow(s, 0, "EB01-008")).toBe(500);
  });

  it("EB01-009 trades itself for an enemy Lv3 or below after winning", () => {
    const s = attacking({ field: [at("EB01-009", "FRONT")] }, { field: [at(VISION, "FRONT"), at(RONAN, "WING_L"), at(CAP, "BACK")] });
    take(s, "serang", "EB01-009", "FRONT");
    expect(prompts(s, "EB01-009")).toBe(true);
    take(s, "pakai");
    expect(numbers(side(s, 0).retreat)).toEqual(["EB01-009"]);
    expect(numbers(side(s, 1).retreat)).toEqual([VISION, RONAN].sort());
  });
  it("EB01-009 is not offered when only Lv4 or above is left", () => {
    const s = attacking({ field: [at("EB01-009", "FRONT")] }, { field: [at(VISION, "FRONT"), at(CAP, "BACK")] });
    take(s, "serang", "EB01-009", "FRONT");
    expect(prompts(s, "EB01-009")).toBe(false);
    expect(onField(s, 0, "EB01-009")).toBe(true);
  });

  it("EB01-011 can be called in the Counter Phase", () => {
    const s = scene({}, { hand: ["EB01-011"] });
    take(s, "selesai");
    while (!offered(s, "counter", "EB01-011")) choose(s, options(s).find((o) => ["tetap", "tahan", "lewat"].includes(o.id))?.id ?? "");
    take(s, "counter", "EB01-011");
    take(s, "FRONT");
    expect(onField(s, 1, "EB01-011")).toBe(true);
  });

  it("EB01-014 prunes 5 Web from RETREAT, enters BATTLE and retreats an enemy", () => {
    const s = scene({ hand: ["EB01-014"], retreat: [...repeat(PUNK, 5), CAP] }, { field: [at(CAP, "BASE")] });
    take(s, "efek", "EB01-014");
    take(s, "FRONT");
    expect(numbers(side(s, 0).void)).toEqual(repeat(PUNK, 5));
    expect(numbers(side(s, 0).retreat)).toEqual([CAP]);
    expect(unitOf(s, 0, "EB01-014").place).toBe("FRONT");
    expect(numbers(side(s, 1).retreat)).toEqual([CAP]);
  });
  it.each([
    ["only 4 Web in RETREAT", 4, []],
    ["no Weakness", 5, [at(CAP, "FRONT"), at(CAP, "WING_L"), at(CAP, "WING_R"), at(CAP, "BACK")]],
  ] as [string, number, Placed[]][])("EB01-014 cannot be used with %s", (_l, count, field) => {
    const s = scene({ hand: ["EB01-014"], retreat: repeat(PUNK, count), field }, { field: [at(CAP, "FRONT")] });
    expect(offered(s, "efek", "EB01-014")).toBeUndefined();
  });
  it("EB01-014 returns a Web from RETREAT or VOID to HAND when attached", () => {
    const s = scene({ hand: ["EB01-014", FALCON], field: [at(CAP, "FRONT")], retreat: [PUNK, CAP], void: ["SP01-064"] }, {});
    attachFromHand(s, 0, "EB01-014", unitOf(s, 0, CAP));
    expect(options(s)).toHaveLength(2);
    take(s, "", "SP01-064");
    expect(numbers(side(s, 0).hand)).toEqual([CAP, "SP01-064"]);
    expect(numbers(side(s, 0).retreat)).toEqual([CAP, PUNK]);
  });
  it("EB01-014 still serves the player who attached it to an enemy", () => {
    const s = scene({ hand: ["EB01-014", FALCON], retreat: [PUNK] }, { field: [at(CAP, "FRONT")], retreat: ["SP01-064"] });
    attachFromHand(s, 0, "EB01-014", unitOf(s, 1, CAP));
    expect(numbers(side(s, 0).hand)).toEqual([CAP, PUNK]);
    expect(numbers(side(s, 1).retreat)).toEqual(["SP01-064"]);
  });
});

describe("PB01", () => {
  it("PB01-001 gives R+1 to the other GOTG in BATTLE after winning", () => {
    const s = attacking({ field: [at("PB01-001", "FRONT"), at("PB01-002", "WING_L"), at("PB01-005", "BASE"), at(FALCON, "BACK")] }, { field: [at(CAP, "FRONT")] });
    take(s, "serang", "PB01-001", "FRONT");
    expect(reach(s, 0, "PB01-002")).toBe(4);
    expect(reach(s, 0, "PB01-001")).toBe(1);
    expect(reach(s, 0, "PB01-005")).toBe(2);
    expect(reach(s, 0, FALCON)).toBe(2);
  });

  it("PB01-002 retreats a target that was attacked earlier this turn", () => {
    const s = attacking({ field: [at(FALCON, "FRONT"), at("PB01-002", "WING_L")] }, { field: [at(CAP, "FRONT")] });
    take(s, "serang", FALCON, "FRONT");
    take(s, "serang", "PB01-002", "FRONT");
    expect(numbers(side(s, 1).retreat)).toEqual([CAP]);
  });
  it("PB01-002 does nothing to a target attacked for the first time", () => {
    const s = attacking({ field: [at(FALCON, "FRONT"), at("PB01-002", "WING_L")] }, { field: [at(CAP, "FRONT"), at(CAP, "WING_L")] });
    take(s, "serang", FALCON, "WING_L");
    take(s, "serang", "PB01-002", "FRONT");
    expect(numbers(side(s, 0).retreat)).toEqual(["PB01-002", FALCON]);
    expect(side(s, 1).retreat).toHaveLength(0);
  });

  it("PB01-003 prunes itself from BASE to send an enemy placed by effect to the bottom of its deck", () => {
    const s = scene({ hand: ["PB01-005"], field: [at("PB01-001", "FRONT"), at("PB01-002", "WING_L")] }, { field: [at("PB01-003", "BASE")] });
    take(s, "efek", "PB01-005");
    take(s, "BACK");
    expect(prompts(s, "PB01-003")).toBe(true);
    take(s, "pakai");
    expect(side(s, 0).deck.at(-1)?.no).toBe("PB01-005");
    expect(numbers(side(s, 1).void)).toEqual(["PB01-003"]);
  });
  it.each([
    ["a called enemy", "BASE", FALCON],
    ["Star-Lord in BATTLE", "FRONT", "PB01-005"],
  ] as [string, Place, string][])("PB01-003 stays quiet with %s", (_l, place, no) => {
    const s = scene({ hand: [no], field: [at("PB01-001", "FRONT"), at("PB01-002", "WING_L")] }, { field: [at("PB01-003", place)] });
    take(s, no === FALCON ? "panggil" : "efek", no);
    take(s, "BACK");
    idle(s);
  });

  it("PB01-004 grows with the other GOTG in BATTLE only", () => {
    const s = scene({ field: [at("PB01-004", "FRONT"), at("PB01-001", "WING_L"), at("PB01-002", "BACK"), at("PB01-005", "BASE"), at(CAP, "WING_R")] }, { field: [at("PB01-001", "FRONT")] });
    expect([pow(s, 0, "PB01-004"), reach(s, 0, "PB01-004")]).toEqual([2500, 3]);
    const t = scene({ field: [at("PB01-004", "BASE"), at("PB01-001", "WING_L")] }, {});
    expect([pow(t, 0, "PB01-004"), reach(t, 0, "PB01-004")]).toEqual([500, 1]);
  });

  it("PB01-005 needs 2 GOTG in BATTLE", () => {
    const s = scene({ hand: ["PB01-005"], field: [at("PB01-001", "FRONT"), at("PB01-002", "WING_L")] }, {});
    take(s, "efek", "PB01-005");
    take(s, "BASE");
    expect(unitOf(s, 0, "PB01-005").place).toBe("BASE");
    expect(offered(scene({ hand: ["PB01-005"], field: [at("PB01-001", "FRONT"), at("PB01-002", "BASE")] }, {}), "efek", "PB01-005")).toBeUndefined();
  });

  it("PB01-006 loses 1000 per card in its HAND while in BATTLE", () => {
    const s = scene({ hand: repeat(CAP, 3), field: [at("PB01-006", "FRONT")] }, { hand: repeat(CAP, 5) });
    expect(pow(s, 0, "PB01-006")).toBe(4500);
    expect(pow(scene({ hand: repeat(CAP, 3), field: [at("PB01-006", "BASE")] }, {}), 0, "PB01-006")).toBe(7500);
  });

  it("PB01-007 weakens a stronger target by 2000", () => {
    const s = attacking({ field: [at("PB01-007", "FRONT")] }, { field: [at(FALCON, "FRONT")] });
    take(s, "serang", "PB01-007", "FRONT");
    expect(numbers(side(s, 0).retreat)).toEqual(["PB01-007"]);
    expect(numbers(side(s, 1).retreat)).toEqual([FALCON]);
  });
  it("PB01-007 leaves a target with equal Power alone", () => {
    const s = attacking({ field: [at("PB01-007", "FRONT"), at("PB01-002", "WING_L")] }, { field: [at("SP01-063", "FRONT")], hand: [PUNK] });
    take(s, "serang", "PB01-007", "FRONT");
    expect(pow(s, 1, "SP01-063")).toBe(1500);
    const t = attacking({ field: [at("PB01-007", "FRONT")] }, { field: [at(CAP, "FRONT")], hand: [PUNK] });
    take(t, "serang", "PB01-007", "FRONT");
    expect(pow(t, 1, CAP)).toBe(3500);
  });

  it("PB01-008 has COUNTER in HAND only while every BATTLE character is yellow", () => {
    const counter = (field: Placed[]): boolean => {
      const s = scene({ hand: ["PB01-008"], field }, {});
      const card = side(s, 0).hand[0];
      return card !== undefined && handKeyword(s.game, card, "COUNTER");
    };
    expect(counter([at(THOR, "FRONT"), at(VISION, "BACK"), at(CAP, "BASE")])).toBe(true);
    expect(counter([at(THOR, "FRONT"), at(CAP, "BACK")])).toBe(false);
    expect(counter([at(THOR, "BASE")])).toBe(false);
  });

  it("PB01-009 retreats 6 BASE cards to enter the field", () => {
    const s = scene({ hand: ["PB01-009"], field: [...covered(5), at(CAP, "BASE")] }, {});
    take(s, "efek", "PB01-009");
    take(s, "FRONT");
    expect(side(s, 0).retreat).toHaveLength(6);
    expect(onField(s, 0, "PB01-009")).toBe(true);
    expect(offered(scene({ hand: ["PB01-009"], field: covered(5) }, {}), "efek", "PB01-009")).toBeUndefined();
  });

  it("PB01-010 enters the enemy BATTLE and makes its controller retreat a character of 4500 or lower", () => {
    const s = scene({ hand: ["PB01-010"], field: covered(2) }, { field: [at(FALCON, "FRONT"), at(CAP, "WING_L"), ...covered(1)] });
    take(s, "efek", "PB01-010");
    take(s, "BACK");
    expect(decision(s)?.side).toBe(1);
    expect(options(s)).toHaveLength(2);
    take(s, "", FALCON);
    expect(numbers(side(s, 1).retreat)).toEqual([FALCON]);
    expect(unitOf(s, 1, "PB01-010").place).toBe("BACK");
  });
  it("PB01-010 needs more set cards than the opponent and can retreat itself", () => {
    expect(offered(scene({ hand: ["PB01-010"], field: covered(1) }, { field: covered(1) }), "efek", "PB01-010")).toBeUndefined();
    const s = scene({ hand: ["PB01-010"], field: covered(1) }, { field: [at(CAP, "FRONT")] });
    take(s, "efek", "PB01-010");
    take(s, "BACK");
    expect(numbers(side(s, 0).retreat)).toEqual(["PB01-010"]);
    expect(side(s, 1).units).toHaveLength(1);
  });

  it("PB01-011 prunes a Lv4 or above to come back from VOID", () => {
    const s = scene({ void: ["PB01-011"], retreat: [CAP, FALCON] }, {});
    take(s, "efek", "PB01-011");
    take(s, "FRONT");
    expect(onField(s, 0, "PB01-011")).toBe(true);
    expect(numbers(side(s, 0).void)).toEqual([CAP]);
    expect(offered(scene({ void: ["PB01-011"], retreat: [FALCON] }, {}), "efek", "PB01-011")).toBeUndefined();
    expect(offered(scene({ retreat: ["PB01-011", CAP] }, {}), "efek", "PB01-011")).toBeUndefined();
  });
});

describe("SP01 blue", () => {
  it("SP01-041 cuts the enemy FRONT R by its attached count", () => {
    const s = scene({ field: [at("SP01-041", "BACK", CAP, CAP)] }, { field: [at(THOR, "FRONT"), at(HAWKEYE, "BACK")] });
    expect(reach(s, 1, THOR)).toBe(2);
    expect(reach(s, 1, HAWKEYE)).toBe(5);
  });
  it.each([
    ["moves the enemy to BASE", [at("SP01-041", "FRONT")], [at(FALCON, "WING_L")], "BASE"],
    ["prunes it when a Machine is on the field", [at("SP01-041", "FRONT"), at(VISION, "BASE")], [at(FALCON, "WING_L")], "VOID"],
    ["retreats it without pruning when BASE is full", [at("SP01-041", "FRONT"), at(VISION, "BASE")], [at(FALCON, "WING_L"), ...covered(6, CAP)], "RETREAT"],
  ] as [string, Placed[], Placed[], string][])("SP01-041 after winning %s", (_l, mine, foe, end) => {
    const s = attacking({ field: mine }, { field: [at(RONAN, "FRONT"), ...foe] });
    take(s, "serang", "SP01-041", "FRONT");
    const p = side(s, 1);
    const found = p.void.some((c) => c.no === FALCON) ? "VOID" : p.retreat.some((c) => c.no === FALCON) ? "RETREAT" : unitOf(s, 1, FALCON).place;
    expect(found).toBe(end);
  });
  it("SP01-041 cannot move an enemy above 4000", () => {
    const s = attacking({ field: [at("SP01-041", "FRONT")] }, { field: [at(RONAN, "FRONT"), at(CAP, "WING_L")] });
    take(s, "serang", "SP01-041", "FRONT");
    expect(unitOf(s, 1, CAP).place).toBe("WING_L");
  });

  it("SP01-044 covers an original Lv3 or below in either BASE for R+3 and Power+3000", () => {
    const s = scene({ hand: ["SP01-044"], field: [...covered(4), at(FALCON, "BASE")] }, { field: [at(RONAN, "BASE"), at(CAP, "BASE")] });
    take(s, "panggil", "SP01-044");
    choose(s, options(s).find((o) => o.uids?.length === 4)?.id ?? "");
    take(s, "FRONT");
    take(s, "pakai");
    expect(options(s)).toHaveLength(2);
    take(s, "", RONAN);
    expect(unitOf(s, 1, RONAN).faceDown).toBe(true);
    expect([pow(s, 0, "SP01-044"), reach(s, 0, "SP01-044")]).toEqual([5000, 4]);
  });
  it.each([["no target", "FRONT", CAP], ["the card in BASE", "BASE", RONAN]] as [string, Place, string][])("SP01-044 is not offered with %s", (_l, place, foe) => {
    const s = scene({ hand: ["SP01-044"], field: covered(4) }, { field: [at(foe, "BASE")] });
    callTo(s, "SP01-044", place);
    idle(s);
  });

  it("SP01-045 sets the R of its BATTLE to the number of original Power 500 characters there", () => {
    const s = scene({ field: [at("SP01-045", "FRONT"), at("PB01-002", "WING_L"), at("EB01-008", "BACK"), at("PB01-004", "BASE")] }, { field: [at("PB01-002", "FRONT")] });
    expect([reach(s, 0, "SP01-045"), reach(s, 0, "PB01-002"), reach(s, 0, "EB01-008")]).toEqual([2, 2, 2]);
    expect(reach(s, 0, "PB01-004")).toBe(1);
    expect(reach(s, 1, "PB01-002")).toBe(3);
  });

  it("SP01-046 prunes a low enemy in BASE and grows by its own set cards", () => {
    const s = scene({ hand: ["SP01-046"], field: covered(6) }, { field: [at("SP01-069", "BASE"), at(FALCON, "BASE"), at(VISION, "FRONT")] });
    callTo(s, "SP01-046", "FRONT");
    expect(numbers(side(s, 1).void)).toEqual(["SP01-069"]);
    expect([pow(s, 0, "SP01-046"), reach(s, 0, "SP01-046")]).toEqual([2500, 3]);
  });
  it("SP01-046 gains nothing when no enemy is low enough", () => {
    const s = scene({ hand: ["SP01-046"], field: covered(6) }, { field: [at(FALCON, "BASE")] });
    callTo(s, "SP01-046", "FRONT");
    expect(pow(s, 0, "SP01-046")).toBe(500);
  });

  it("SP01-047 enters with 4 Symbiote in RETREAT and attaches different names", () => {
    const s = scene({ hand: ["SP01-047"], retreat: ["SP01-051", "SP01-051", "SP01-052", "SP01-054", CAP] }, {});
    take(s, "efek", "SP01-047");
    take(s, "FRONT");
    take(s, "", "SP01-051");
    expect(offered(s, "", "SP01-051")).toBeUndefined();
    take(s, "", "SP01-052");
    take(s, "cukup");
    expect(numbers(unitOf(s, 0, "SP01-047").attached)).toEqual(["SP01-051", "SP01-052"]);
    expect([pow(s, 0, "SP01-047"), reach(s, 0, "SP01-047")]).toEqual([4500, 2]);
    expect(offered(scene({ hand: ["SP01-047"], retreat: repeat("SP01-051", 3) }, {}), "efek", "SP01-047")).toBeUndefined();
  });
  it("SP01-047 gains the effects of an attached card this turn", () => {
    const s = scene({ field: [at("SP01-047", "FRONT", "SP01-051")] }, { field: [at(IRON_MAN, "FRONT")] });
    expect(keyword(s.game, unitOf(s, 0, "SP01-047"), "ASSAULT")).toBe(false);
    take(s, "efek", "SP01-047");
    expect(keyword(s.game, unitOf(s, 0, "SP01-047"), "ASSAULT")).toBe(true);
    expect(offered(s, "efek", "SP01-047")).toBeUndefined();
    passTurn(s);
    expect(keyword(s.game, unitOf(s, 0, "SP01-047"), "ASSAULT")).toBe(false);
  });

  it("SP01-048 retreats a Human for 1 card from BASE only", () => {
    const s = scene({ field: [at("SP01-048", "BASE"), at(CAP, "FRONT"), at(RONAN, "WING_L")] }, {});
    take(s, "efek", "SP01-048");
    expect(options(s)).toHaveLength(2);
    take(s, "", CAP);
    expect(numbers(side(s, 0).retreat)).toEqual([CAP]);
    expect(side(s, 0).hand).toHaveLength(1);
    expect(offered(s, "efek", "SP01-048")).toBeUndefined();
    expect(offered(scene({ field: [at("SP01-048", "FRONT")] }, {}), "efek", "SP01-048")).toBeUndefined();
  });

  it("SP01-049 lets the side with fewer BATTLE characters draw and discard its bottom card", () => {
    const s = scene({ field: [at("SP01-049", "FRONT")], deck: [CAP, CAP, FALCON] }, { field: [at(CAP, "FRONT"), at(CAP, "BACK")] });
    take(s, "efek", "SP01-049");
    expect(numbers(side(s, 0).hand)).toEqual([CAP]);
    expect(numbers(side(s, 0).retreat)).toEqual([FALCON]);
    const t = scene({ field: [at("SP01-049", "FRONT"), at(CAP, "BACK")] }, {});
    take(t, "efek", "SP01-049");
    expect([side(t, 0).hand.length, side(t, 1).hand.length, side(t, 1).retreat.length]).toEqual([0, 1, 1]);
    expect(offered(scene({ field: [at("SP01-049", "FRONT")] }, { field: [at(CAP, "FRONT")] }), "efek", "SP01-049")).toBeUndefined();
  });

  it("SP01-050 takes a Human Lv3 from the enemy RETREAT and attaches itself", () => {
    const s = scene({ hand: ["SP01-050"] }, { retreat: [FALCON, CAP, RONAN] });
    callTo(s, "SP01-050", "BASE");
    take(s, "pakai");
    take(s, "FRONT");
    expect(numbers(unitOf(s, 0, FALCON).attached)).toEqual(["SP01-050"]);
    expect(side(s, 0).units).toHaveLength(1);
    expect(numbers(side(s, 1).retreat)).toEqual([CAP, RONAN]);
  });
  it("SP01-050 is not offered without a Human Lv3", () => {
    const s = scene({ hand: ["SP01-050"], retreat: [FALCON] }, { retreat: [CAP, RONAN] });
    callTo(s, "SP01-050", "FRONT");
    idle(s);
  });
  it.each([["protects its host from a Lv1 effect", ["SP01-050"], 5500], ["is needed for that", [], 4500]] as [string, string[], number][])("SP01-050 %s", (_l, attached, left) => {
    const s = scene({ hand: [PUNK], retreat: [GWEN] }, { field: [at(CAP, "FRONT", ...attached)] });
    take(s, "efek", PUNK);
    take(s, "void");
    expect(pow(s, 1, CAP)).toBe(left);
  });
  it("SP01-050 does not protect from a Lv2 effect", () => {
    const s = scene({ hand: ["SD06-011"] }, { field: [at(CAP, "FRONT", "SP01-050")] });
    callTo(s, "SD06-011", "FRONT");
    take(s, "pakai");
    expect(pow(s, 1, CAP)).toBe(cards.get("SD06-011")?.level === 1 ? 5500 : 4500);
  });

  it.each([
    ["Lv1 in BASE", "FRONT", at(GWEN, "BASE"), true, false],
    ["Lv6 in BATTLE", "FRONT", at(IRON_MAN, "BACK"), false, true],
    ["Lv6 in BASE", "FRONT", at(IRON_MAN, "BASE"), false, false],
    ["a set card", "FRONT", { no: GWEN, place: "BASE", down: true }, false, false],
    ["Agony in BASE", "BASE", at(GWEN, "BASE"), false, false],
  ] as [string, Place, Placed, boolean, boolean][])("SP01-051 reads the enemy field: %s", (_l, place, foe, double, assault) => {
    const s = scene({ field: [at("SP01-051", place)] }, { field: [foe] });
    const agony = unitOf(s, 0, "SP01-051");
    expect([keyword(s.game, agony, "DOUBLE ATTACK"), keyword(s.game, agony, "ASSAULT")]).toEqual([double, assault]);
  });

  it("SP01-052 takes double Power reductions in BATTLE and has AIR STRIKE", () => {
    const s = scene({ hand: ["SD06-011"] }, { field: [at("SP01-052", "FRONT")] });
    callTo(s, "SD06-011", "FRONT");
    take(s, "pakai");
    expect(pow(s, 1, "SP01-052")).toBe(1000);
    const t = attacking({ field: [at("SP01-052", "FRONT")] }, { field: [at(CAP, "FRONT")] });
    take(t, "serang", "SP01-052", "air");
    expect(side(t, 0).points).toBe(1);
    const u = scene({ hand: ["SD06-011"] }, { field: [at(CAP, "FRONT", "SP01-052")] });
    callTo(u, "SD06-011", "FRONT");
    take(u, "pakai");
    expect(pow(u, 1, CAP)).toBe(4500);
  });

  it("SP01-053 discards the bottom 3 to attach to a Human attacker, cutting 1000 per original R", () => {
    const s = attacking({ field: [at("SP01-074", "BACK"), at("SP01-049", "FRONT")] }, { hand: ["SP01-053"], deck: [...repeat(CAP, 5), FALCON, FALCON, FALCON] });
    take(s, "serang", "SP01-049", "FRONT");
    expect(prompts(s, "SP01-053")).toBe(true);
    take(s, "pakai");
    expect(numbers(side(s, 1).retreat)).toEqual([...repeat(FALCON, 3), "SP01-053"]);
    expect(numbers(side(s, 0).retreat)).toEqual(["SP01-049"]);
    const t = scene({ field: [at(FALCON, "FRONT", "SP01-053"), at(RONAN, "WING_L", "SP01-053")] }, {});
    expect([pow(t, 0, FALCON), pow(t, 0, RONAN)]).toEqual([1500, 3500]);
  });
  it.each([["above 3000", FALCON], ["without Human", "SP01-052"]])("SP01-053 ignores an attacker %s", (_l, no) => {
    const s = attacking({ field: [at(no, "FRONT")] }, { hand: ["SP01-053"] });
    take(s, "serang", no, "FRONT");
    expect(numbers(side(s, 1).hand)).toContain("SP01-053");
    expect(side(s, 0).points).toBe(1);
  });

  it("SP01-054 weakens an enemy that moves, and prunes it when that kills it", () => {
    const s = scene({ field: [at(CAP, "FRONT"), at(GWEN, "WING_L")] }, { field: [at("SP01-054", "FRONT")] });
    take(s, "pindah", CAP, "BASE");
    expect(pow(s, 0, CAP)).toBe(4500);
    take(s, "pindah", GWEN, "BASE");
    expect(numbers(side(s, 0).void)).toEqual([GWEN]);
    expect(side(s, 0).retreat).toHaveLength(0);
  });
  it("SP01-054 ignores its own side and does nothing in BASE", () => {
    const s = scene({ field: [at(CAP, "FRONT"), at("SP01-054", "WING_L")] }, { field: [at("SP01-054", "BASE")] });
    take(s, "pindah", CAP, "BASE");
    expect(pow(s, 0, CAP)).toBe(5500);
  });

  it("SP01-055 discards 3 cards to attach a Machine from RETREAT", () => {
    const s = scene({ hand: repeat(CAP, 3), field: [at("SP01-055", "FRONT")], retreat: [VISION, FALCON] }, {});
    take(s, "pindah", "SP01-055", "BASE");
    take(s, "pakai");
    expect(numbers(unitOf(s, 0, "SP01-055").attached)).toEqual([VISION]);
    expect(side(s, 0).hand).toHaveLength(0);
    const t = scene({ hand: repeat(CAP, 2), field: [at("SP01-055", "FRONT")], retreat: [VISION] }, {});
    take(t, "pindah", "SP01-055", "BASE");
    idle(t);
  });

  it("SP01-056 retreats 1 enemy set card when it moves", () => {
    const s = scene({ field: [at("SP01-056", "BASE"), ...covered(1)] }, { field: [...covered(2), at(CAP, "BASE")] });
    take(s, "pindah", "SP01-056", "FRONT");
    expect([hidden(s, 0), hidden(s, 1)]).toEqual([1, 1]);
    expect(side(s, 1).retreat).toHaveLength(1);
  });

  it("SP01-057 discards itself to retreat an entering enemy Human Lv2", () => {
    const s = scene({ hand: ["SP01-069"] }, { hand: ["SP01-057"] });
    callTo(s, "SP01-069", "FRONT");
    expect(prompts(s, "SP01-057")).toBe(true);
    take(s, "pakai");
    expect(numbers(side(s, 0).retreat)).toEqual(["SP01-069"]);
    expect(numbers(side(s, 1).retreat)).toEqual(["SP01-057"]);
  });
  it.each([["a Lv2 without Human", VISION], ["a Human Lv3", FALCON]])("SP01-057 ignores %s", (_l, no) => {
    const s = scene({ hand: [no] }, { hand: ["SP01-057"] });
    callTo(s, no, "FRONT");
    idle(s);
  });

  it("SP01-058 discards both bottoms per enemy WING character and gains that R", () => {
    const s = scene({ field: [at("SP01-058", "FRONT")] }, { field: [at(CAP, "WING_L"), at(CAP, "WING_R"), at(CAP, "BACK")] });
    take(s, "efek", "SP01-058");
    expect(reach(s, 0, "SP01-058")).toBe(2);
    expect([side(s, 0).retreat.length, side(s, 1).retreat.length]).toEqual([2, 2]);
    expect(offered(s, "efek", "SP01-058")).toBeUndefined();
    expect(offered(scene({ field: [at("SP01-058", "WING_L")] }, { field: [at(CAP, "WING_L")] }), "efek", "SP01-058")).toBeUndefined();
    expect(offered(scene({ field: [at("SP01-058", "FRONT")] }, { field: [at(CAP, "FRONT")] }), "efek", "SP01-058")).toBeUndefined();
  });

  it("SP01-059 attaches to a Human for Power+1000 and prunes it if it never attacked", () => {
    const s = scene({ hand: ["SP01-059"], field: [at(CAP, "FRONT"), at(RONAN, "WING_L")] }, {});
    take(s, "efek", "SP01-059");
    expect(numbers(unitOf(s, 0, CAP).attached)).toEqual(["SP01-059"]);
    expect(pow(s, 0, CAP)).toBe(6500);
    passTurn(s);
    expect(numbers(side(s, 0).void)).toEqual([CAP]);
    expect(onField(s, 0, RONAN)).toBe(true);
  });
  it("SP01-059 spares a host that attacked, and a host on the enemy side until that side's turn ends", () => {
    const s = attacking({ field: [at(CAP, "FRONT", "SP01-059")] }, { field: [at(CAP, "WING_L", "SP01-059")] });
    take(s, "serang", CAP, "FRONT");
    expect(s.game.state.active).toBe(1);
    expect(onField(s, 0, CAP)).toBe(true);
    expect(onField(s, 1, CAP)).toBe(true);
    passTurn(s);
    expect(onField(s, 1, CAP)).toBe(false);
  });

  it("SP01-060 reveals a set card and sets a RETREAT character of the same Lv", () => {
    const s = scene({ field: [at("SP01-060", "BASE"), ...covered(1, FALCON)], retreat: [CAP, RONAN] }, {});
    take(s, "pindah", "SP01-060", "FRONT");
    expect(hidden(s, 0)).toBe(2);
    expect(numbers(side(s, 0).retreat)).toEqual([CAP]);
    const t = scene({ field: [at("SP01-060", "BASE")], retreat: [CAP, RONAN] }, {});
    take(t, "pindah", "SP01-060", "FRONT");
    expect(side(t, 0).retreat).toHaveLength(2);
  });
});

describe("SP01 green", () => {
  it("SP01-061 enters WING, flips the whole BASE and bans paying with Lv5 or above", () => {
    const s = scene({ hand: ["SP01-061", IRON_MAN], field: [at(HAWKEYE, "FRONT"), at(CAP, "BASE"), ...covered(1, FALCON)] }, {});
    take(s, "efek", "SP01-061");
    expect(unitOf(s, 0, "SP01-061").place).toBe("WING_L");
    expect(unitOf(s, 0, CAP).faceDown).toBe(true);
    expect(unitOf(s, 0, FALCON).faceDown).toBe(false);
    expect(offered(s, "panggil", IRON_MAN)).toBeUndefined();
    const open = scene({ hand: [IRON_MAN], field: [at(HAWKEYE, "FRONT"), ...covered(1)] }, {});
    expect(offered(open, "panggil", IRON_MAN)).toBeDefined();
  });
  it("SP01-061 cannot be used with unequal BASE counts or after a call", () => {
    expect(offered(scene({ hand: ["SP01-061"], field: covered(1) }, {}), "efek", "SP01-061")).toBeUndefined();
    const s = scene({ hand: ["SP01-061", FALCON] }, {});
    expect(offered(s, "efek", "SP01-061")).toBeDefined();
    callTo(s, FALCON, "FRONT");
    expect(offered(s, "efek", "SP01-061")).toBeUndefined();
  });

  it("SP01-062 prunes a Human from HAND, draws, and places a no-effect character of that Lv", () => {
    const s = scene({ hand: ["SP01-053", "SP01-048", FALCON, "SD03-014"], field: [at("SP01-062", "BASE")] }, {});
    take(s, "efek", "SP01-062");
    expect(offered(s, "", "SP01-053")).toBeUndefined();
    take(s, "", "SP01-048");
    expect(options(s)).toHaveLength(2);
    take(s, "", FALCON);
    take(s, "FRONT");
    expect(numbers(side(s, 0).void)).toEqual(["SP01-048"]);
    expect(onField(s, 0, FALCON)).toBe(true);
    expect(numbers(side(s, 0).hand)).toEqual([CAP, "SD03-014", "SP01-053"]);
    expect(offered(scene({ hand: [FALCON], field: [at("SP01-062", "FRONT")] }, {}), "efek", "SP01-062")).toBeUndefined();
  });

  it("SP01-063 follows a Web character from HAND and sets a random enemy HAND card", () => {
    const s = scene({ hand: [PUNK, "SP01-063"] }, { hand: [CAP, FALCON] });
    callTo(s, PUNK, "FRONT");
    expect(prompts(s, "SP01-063")).toBe(true);
    take(s, "pakai");
    take(s, "BASE");
    expect(onField(s, 0, "SP01-063")).toBe(true);
    expect([side(s, 1).hand.length, hidden(s, 1)]).toEqual([1, 1]);
  });
  it("SP01-063 ignores a non-Web, respects UNIQUE, and overflows a full BASE to RETREAT", () => {
    const s = scene({ hand: [FALCON, "SP01-063"] }, {});
    callTo(s, FALCON, "FRONT");
    idle(s);
    const t = scene({ hand: [PUNK, "SP01-063"], field: [at("SP01-063", "BASE")] }, {});
    callTo(t, PUNK, "FRONT");
    idle(t);
    const u = scene({ hand: ["SP01-063"] }, { hand: [CAP], field: covered(6) });
    callTo(u, "SP01-063", "FRONT");
    expect([hidden(u, 1), numbers(side(u, 1).retreat)]).toEqual([6, [CAP]]);
  });

  it("SP01-064 swaps up over its Web host and gets AIR STRIKE", () => {
    const s = scene({ field: [at(SILK, "FRONT", "SP01-064")] }, {});
    take(s, "efek", "SP01-064");
    const unit = unitOf(s, 0, "SP01-064");
    expect([unit.place, numbers(unit.attached)]).toEqual(["FRONT", [SILK]]);
    expect(keyword(s.game, unit, "AIR STRIKE")).toBe(true);
    expect(offered(s, "efek", "SP01-064")).toBeUndefined();
    expect(offered(scene({ field: [at(CAP, "FRONT", "SP01-064")] }, {}), "efek", "SP01-064")).toBeUndefined();
    expect(offered(scene({ field: [at("SP01-064", "FRONT", SILK)] }, {}), "efek", "SP01-064")).toBeUndefined();
  });
  it("SP01-064 swaps under a Web card at the start of the enemy turn and gives it BLOCK", () => {
    const s = scene({ field: [at("SP01-064", "FRONT", SILK, CAP)] }, {});
    passTurn(s);
    const unit = unitOf(s, 0, SILK);
    expect(numbers(unit.attached)).toEqual([CAP, "SP01-064"]);
    expect(keyword(s.game, unit, "BLOCK")).toBe(true);
    passTurn(s);
    expect(keyword(s.game, unitOf(s, 0, SILK), "BLOCK")).toBe(false);
    expect(onField(s, 0, "SP01-064")).toBe(false);
  });

  it.each([["Lv4 or above costs an extra discard", "SP01-044", 0], ["Lv3 does not", "SP01-056", 1]])("SP01-066 brings a Multiverse back from VOID: %s", (_l, no, left) => {
    const s = scene({ hand: [CAP, CAP], field: [at("SP01-066", "FRONT")], void: [no, FALCON] }, {});
    take(s, "efek", "SP01-066");
    take(s, "BACK");
    if (prompts(s, no)) take(s, "lewat");
    expect(unitOf(s, 0, no).place).toBe("BACK");
    expect(side(s, 0).hand).toHaveLength(left);
    expect(offered(s, "efek", "SP01-066")).toBeUndefined();
  });
  it("SP01-066 needs a card in HAND", () => {
    expect(offered(scene({ field: [at("SP01-066", "FRONT")], void: ["SP01-056"] }, {}), "efek", "SP01-066")).toBeUndefined();
  });

  it("SP01-067 attaches after a call and silences its host", () => {
    const s = scene({ hand: ["SP01-067"] }, { field: [at("PB01-004", "FRONT", "SP01-053"), at("PB01-001", "BACK")] });
    expect(pow(s, 1, "PB01-004")).toBe(1500);
    callTo(s, "SP01-067", "FRONT");
    take(s, "pakai");
    take(s, "", "PB01-004");
    expect(numbers(unitOf(s, 1, "PB01-004").attached)).toEqual(["SP01-053", "SP01-067"]);
    expect(pow(s, 1, "PB01-004")).toBe(500);
    expect(side(s, 0).units).toHaveLength(0);
  });
  it("SP01-067 stays quiet when called to BASE", () => {
    const s = scene({ hand: ["SP01-067"] }, { field: [at(CAP, "FRONT")] });
    callTo(s, "SP01-067", "BASE");
    idle(s);
  });

  it("SP01-068 attaches to an enemy after losing and pushes it to BASE when at 4000 or lower", () => {
    const s = attacking({ field: [at("SP01-068", "FRONT")] }, { field: [at(CAP, "FRONT"), at(FALCON, "WING_L")] });
    take(s, "serang", "SP01-068", "FRONT");
    take(s, "", FALCON);
    const unit = unitOf(s, 1, FALCON);
    expect([unit.place, unit.faceDown, numbers(unit.attached)]).toEqual(["BASE", false, ["SP01-068"]]);
  });
  it("SP01-068 covers the moved character when another Machine is on the field", () => {
    const s = attacking({ field: [at("SP01-068", "FRONT"), at(VISION, "BASE")] }, { field: [at(CAP, "FRONT"), at(FALCON, "WING_L")] });
    take(s, "serang", "SP01-068", "FRONT");
    take(s, "", FALCON);
    expect(unitOf(s, 1, FALCON).faceDown).toBe(true);
    expect(numbers(side(s, 0).retreat)).toEqual(["SP01-068"]);
  });
  it("SP01-068 leaves a host above 4000 in place, and ignores being retreated as a cost", () => {
    const s = attacking({ field: [at("SP01-068", "FRONT")] }, { field: [at(CAP, "FRONT")] });
    take(s, "serang", "SP01-068", "FRONT");
    expect(unitOf(s, 1, CAP).place).toBe("FRONT");
    const t = scene({ hand: [HAWKEYE], field: [at("SP01-068", "FRONT")] }, { field: [at(FALCON, "FRONT")] });
    callTo(t, HAWKEYE, "FRONT");
    expect(numbers(side(t, 0).retreat)).toEqual(["SP01-068"]);
  });

  it("SP01-069 boosts a Web character and covers itself", () => {
    const s = scene({ field: [at("SP01-069", "BASE"), at(PUNK, "FRONT"), at(CAP, "BACK")] }, {});
    take(s, "efek", "SP01-069");
    expect([pow(s, 0, PUNK), reach(s, 0, PUNK)]).toEqual([2000, 2]);
    expect(unitOf(s, 0, "SP01-069").faceDown).toBe(true);
    expect(offered(scene({ field: [at("SP01-069", "FRONT"), at(PUNK, "WING_L")] }, {}), "efek", "SP01-069")).toBeUndefined();
    expect(offered(scene({ field: [at("SP01-069", "BASE"), at(CAP, "FRONT")] }, {}), "efek", "SP01-069")).toBeUndefined();
  });

  it.each([["unit", [at(SILK, "BASE")]], ["attached card", [at(CAP, "BASE", SILK)]]] as [string, Placed[]][])("SP01-070 as %s prunes itself to place a Web that entered VOID", (_l, field) => {
    const s = scene({ hand: [PUNK, FALCON], field, retreat: ["SP01-064"] }, {});
    take(s, "efek", PUNK);
    take(s, "void");
    expect(prompts(s, SILK)).toBe(true);
    take(s, "pakai");
    take(s, "FRONT");
    expect(side(s, 0).void.some((c) => c.no === SILK)).toBe(true);
    expect(side(s, 0).units.filter((u) => u.place === "FRONT")).toHaveLength(1);
    expect(numbers(side(s, 0).hand)).toEqual([FALCON]);
  });
  it("SP01-070 discards 1 card extra when the returned Web is Lv4 or above", () => {
    const s = scene({ hand: ["SP01-074", CAP, RONAN], field: [at(SILK, "BASE"), at("SP01-062", "BASE")] }, {});
    take(s, "efek", "SP01-062");
    take(s, "", "SP01-074");
    expect(prompts(s, SILK)).toBe(true);
    take(s, "pakai");
    take(s, "FRONT");
    expect(decision(s)?.kind).toBe("discard");
    take(s, "", RONAN);
    expect(onField(s, 0, "SP01-074")).toBe(true);
    expect(numbers(side(s, 0).retreat)).toEqual([RONAN]);
  });
  it("SP01-070 ignores a non-Web, the enemy's VOID and a full BATTLE", () => {
    const s = scene({ hand: [FALCON], field: [at(SILK, "BASE"), at("SP01-062", "BASE")] }, {});
    take(s, "efek", "SP01-062");
    idle(s);
    const t = scene({ hand: [PUNK] }, { field: [at(SILK, "BASE")] });
    take(t, "efek", PUNK);
    take(t, "void");
    expect(numbers(side(t, 0).void)).toEqual([PUNK]);
    expect(onField(t, 1, SILK)).toBe(true);
    const u = scene({ hand: [PUNK], field: [at(SILK, "BASE"), at(CAP, "FRONT"), at(CAP, "WING_L"), at(CAP, "WING_R"), at(CAP, "BACK")] }, {});
    take(u, "efek", PUNK);
    take(u, "void");
    idle(u);
  });
  it.each([[SILK, 3], ["SP01-074", 2]])("%s discards the top %i cards when attached", (no, count) => {
    const s = scene({ hand: [no, FALCON], field: [at(CAP, "FRONT")] }, {});
    attachFromHand(s, 0, no, unitOf(s, 0, CAP));
    expect(numbers(side(s, 0).retreat)).toEqual(repeat(CAP, count));
    expect(side(s, 1).retreat).toHaveLength(0);
  });

  it("SP01-071 attaches to its own Human from HAND and lowers an enemy Lv by 3", () => {
    const s = scene({ hand: ["SP01-071"], field: [at(CAP, "FRONT"), at(RONAN, "WING_L")] }, { field: [at(IRON_MAN, "FRONT")] });
    take(s, "efek", "SP01-071");
    expect(numbers(unitOf(s, 0, CAP).attached)).toEqual(["SP01-071"]);
    expect(lv(s, 1, IRON_MAN)).toBe(3);
    expect(offered(scene({ hand: ["SP01-071"], field: [at(RONAN, "FRONT")] }, { field: [at(CAP, "FRONT")] }), "efek", "SP01-071")).toBeUndefined();
  });
  it("SP01-071 answers an enemy Power cut on its host with the host's current Power", () => {
    const s = scene({ hand: ["SD06-011"], field: [at(IRON_MAN, "BACK")] }, { field: [at(FALCON, "FRONT", "SP01-071")] });
    callTo(s, "SD06-011", "FRONT");
    take(s, "pakai");
    take(s, "", IRON_MAN);
    expect(pow(s, 1, FALCON)).toBe(2500);
    expect(pow(s, 0, IRON_MAN)).toBe(3500);
  });

  it("SP01-072 moves a Web or Archenemy to BASE and draws", () => {
    const s = scene({ field: [at("SP01-072", "FRONT"), at("SP01-056", "WING_L"), at(CAP, "BACK")] }, {});
    take(s, "efek", "SP01-072");
    expect(unitOf(s, 0, "SP01-056").place).toBe("BASE");
    expect(side(s, 0).hand).toHaveLength(1);
    expect(offered(scene({ field: [at("SP01-072", "FRONT"), at(CAP, "BACK")] }, {}), "efek", "SP01-072")).toBeUndefined();
    expect(offered(scene({ field: [at("SP01-072", "FRONT"), at(PUNK, "BACK"), ...covered(6)] }, {}), "efek", "SP01-072")).toBeUndefined();
  });

  it.each([["BATTLE", "FRONT", 1000], ["BASE", "BASE", 4000]] as [string, Place, number][])("SP01-073 with an enemy Web in %s", (_l, place, left) => {
    expect(pow(scene({ field: [at("SP01-073", "FRONT"), at(PUNK, "BACK")] }, { field: [at(PUNK, place)] }), 0, "SP01-073")).toBe(left);
  });

  it("SP01-074 discards a Web to retreat a random enemy set card", () => {
    const s = scene({ hand: [PUNK, CAP], field: [at("SP01-074", "FRONT")] }, { field: covered(2) });
    take(s, "efek", "SP01-074");
    expect(numbers(side(s, 0).retreat)).toEqual([PUNK]);
    expect([hidden(s, 1), side(s, 1).retreat.length]).toEqual([1, 1]);
    expect(offered(scene({ hand: [CAP], field: [at("SP01-074", "FRONT")] }, { field: covered(2) }), "efek", "SP01-074")).toBeUndefined();
  });

  it("SP01-075 prunes a Human to place the same name from RETREAT, from BACK only", () => {
    const s = scene({ hand: [FALCON, "SP01-052"], field: [at("SP01-075", "BACK")], retreat: [FALCON, CAP] }, {});
    take(s, "efek", "SP01-075");
    expect(options(s)).toHaveLength(2);
    take(s, "", FALCON);
    take(s, "FRONT");
    expect(numbers(side(s, 0).void)).toEqual([FALCON]);
    expect(onField(s, 0, FALCON)).toBe(true);
    expect(offered(scene({ hand: [FALCON], field: [at("SP01-075", "FRONT")] }, {}), "efek", "SP01-075")).toBeUndefined();
  });

  it("SP01-076 retreats a Human card, attached ones too, to come back from RETREAT", () => {
    const s = scene({ field: [at(RONAN, "FRONT", CAP), at(FALCON, "BASE")], retreat: ["SP01-076"] }, {});
    take(s, "efek", "SP01-076");
    take(s, "BACK");
    expect(unitOf(s, 0, "SP01-076").place).toBe("BACK");
    expect(unitOf(s, 0, RONAN).attached).toHaveLength(0);
    expect(numbers(side(s, 0).retreat)).toEqual([CAP]);
    expect(offered(scene({ field: [at(FALCON, "BASE")], retreat: ["SP01-076"] }, {}), "efek", "SP01-076")).toBeUndefined();
  });
  it("SP01-076 gives its attacker ASSAULT", () => {
    const s = attacking({ field: [at(CAP, "FRONT")] }, { field: [at("SP01-076", "FRONT")] });
    take(s, "serang", CAP, "FRONT");
    expect(side(s, 0).points).toBe(1);
    expect(numbers(side(s, 1).retreat)).toEqual(["SP01-076"]);
  });

  it("SP01-077 limits its host to the enemy FRONT", () => {
    const s = attacking({ field: [at(IRON_MAN, "FRONT", PUNK)] }, { field: [at(CAP, "WING_L")] });
    expect(options(s).map((o) => o.slot).filter(Boolean)).toEqual(["FRONT"]);
    const free = attacking({ field: [at(IRON_MAN, "FRONT")] }, { field: [at(CAP, "WING_L")] });
    expect(options(free).map((o) => o.slot).filter(Boolean)).toEqual(["FRONT", "WING_L", "WING_R"]);
  });
  it("SP01-077 moves every Web between RETREAT and VOID", () => {
    const spec = { hand: [PUNK], retreat: ["SP01-064", CAP], void: ["SP01-074", FALCON] };
    const s = scene(spec, {});
    take(s, "efek", PUNK);
    take(s, "void");
    expect(numbers(side(s, 0).void)).toEqual([FALCON, "SP01-064", "SP01-074", PUNK].sort());
    expect(numbers(side(s, 0).retreat)).toEqual([CAP]);
    const t = scene(spec, {});
    take(t, "efek", PUNK);
    take(t, "retreat");
    expect(numbers(side(t, 0).retreat)).toEqual([CAP, "SP01-064", "SP01-074", PUNK].sort());
    expect(numbers(side(t, 0).void)).toEqual([FALCON]);
  });

  it("SP01-078 sets a Web from RETREAT and covers itself", () => {
    const s = scene({ field: [at("SP01-078", "BASE")], retreat: [PUNK, CAP] }, {});
    take(s, "efek", "SP01-078");
    expect(hidden(s, 0)).toBe(2);
    expect(numbers(side(s, 0).retreat)).toEqual([CAP]);
    expect(offered(scene({ field: [at("SP01-078", "BASE")], retreat: [CAP] }, {}), "efek", "SP01-078")).toBeUndefined();
    expect(offered(scene({ field: [at("SP01-078", "BASE"), ...covered(5)], retreat: [PUNK] }, {}), "efek", "SP01-078")).toBeUndefined();
  });

  it("SP01-079 stops a Lv3 or below host from paying for a call", () => {
    const pays = (...field: Placed[]): boolean => offered(scene({ hand: [CAP], field: [...field, ...covered(1)] }, {}), "panggil", CAP) !== undefined;
    expect(pays(at(FALCON, "FRONT", GWEN))).toBe(false);
    expect(pays(at(FALCON, "FRONT"))).toBe(true);
    expect(pays(at(CAP, "FRONT", GWEN))).toBe(true);
  });
  it("SP01-079 weakens an enemy in BATTLE by 1000 when it enters VOID", () => {
    const s = scene({ hand: [PUNK], retreat: [GWEN] }, { field: [at(CAP, "FRONT"), at(FALCON, "BASE")] });
    take(s, "efek", PUNK);
    take(s, "void");
    expect([pow(s, 1, CAP), pow(s, 1, FALCON)]).toEqual([4500, 3500]);
  });

  it("SP01-080 moves an enemy Lv3 or below out of BATTLE, or out of BASE when called there", () => {
    const foe = { field: [at(FALCON, "FRONT"), at(CAP, "BACK"), at(RONAN, "BASE")] };
    const roomy = { field: [at(CAP, "BACK"), at(RONAN, "BASE")] };
    const s = scene({ hand: ["SP01-080"] }, foe);
    callTo(s, "SP01-080", "FRONT");
    take(s, "pakai");
    expect(unitOf(s, 1, FALCON).place).toBe("BASE");
    const t = scene({ hand: ["SP01-080"] }, roomy);
    callTo(t, "SP01-080", "BASE");
    take(t, "pakai");
    expect(decision(t)?.side).toBe(0);
    take(t, "WING_L");
    expect(unitOf(t, 1, RONAN).place).toBe("WING_L");
  });
  it("SP01-080 retreats the enemy when its BASE is full, and needs a call", () => {
    const s = scene({ hand: ["SP01-080"] }, { field: [at(FALCON, "FRONT"), ...covered(6)] });
    callTo(s, "SP01-080", "FRONT");
    take(s, "pakai");
    expect(numbers(side(s, 1).retreat)).toEqual([FALCON]);
    const t = scene({ hand: [CAP], void: ["SP01-080"], field: [at("SP01-066", "FRONT")] }, { field: [at(FALCON, "FRONT")] });
    take(t, "efek", "SP01-066");
    take(t, "BACK");
    expect(onField(t, 0, "SP01-080")).toBe(true);
    idle(t);
  });
});

describe("edges between cards", () => {
  it.each([
    ["SP01-047", { field: [at("SP01-047", "FRONT", "SP01-051")] }],
    ["SP01-048", { field: [at("SP01-048", "BASE")] }],
    ["SP01-069", { field: [at("SP01-069", "BASE"), at(PUNK, "FRONT")] }],
    ["SP01-071", { hand: ["SP01-071"], field: [at(CAP, "FRONT")] }],
    [PUNK, { hand: [PUNK] }],
  ])("%s can be used in the enemy's Counter Phase", (no, foe) => {
    const s = scene({}, foe, { phase: "counter" });
    expect(decision(s)).toMatchObject({ side: 1, kind: "counter" });
    expect(offered(s, "efek", no)).toBeDefined();
  });
  it("SP01-056 reacts to a move by effect, but only once per turn", () => {
    const s = scene({ field: [at("SP01-056", "BASE"), at("SP01-072", "BACK")] }, { field: covered(3) });
    take(s, "pindah", "SP01-056", "FRONT");
    expect(hidden(s, 1)).toBe(2);
    take(s, "efek", "SP01-072");
    expect(unitOf(s, 0, "SP01-056").place).toBe("BASE");
    expect(hidden(s, 1)).toBe(2);
  });
  it("SP01-053 counts the original R, not the current one", () => {
    const s = scene({ field: [at("SP01-074", "FRONT", "SP01-053"), at("SP01-069", "BASE")] }, {});
    expect(pow(s, 0, "SP01-074")).toBe(5000);
    take(s, "efek", "SP01-069");
    expect([pow(s, 0, "SP01-074"), reach(s, 0, "SP01-074")]).toEqual([5500, 2]);
  });
  it("SP01-050 keeps SP01-076, a Lv1, from giving its attacker ASSAULT", () => {
    const s = attacking({ field: [at(CAP, "FRONT", "SP01-050")] }, { field: [at("SP01-076", "FRONT")] });
    take(s, "serang", CAP, "FRONT");
    expect(numbers(side(s, 1).retreat)).toEqual(["SP01-076"]);
    expect(side(s, 0).points).toBe(0);
  });
  it.each([
    ["an attached Machine", at(CAP, "BASE", VISION), "VOID"],
    ["a face-down Machine", { no: VISION, place: "BASE", down: true }, "BASE"],
  ] as [string, Placed, string][])("SP01-041 reads %s", (_l, machine, end) => {
    const s = attacking({ field: [at("SP01-041", "FRONT"), machine] }, { field: [at(RONAN, "FRONT"), at(FALCON, "WING_L")] });
    take(s, "serang", "SP01-041", "FRONT");
    expect(onField(s, 1, FALCON) ? unitOf(s, 1, FALCON).place : "VOID").toBe(end);
    expect(side(s, 1).void.some((c) => c.no === FALCON)).toBe(end === "VOID");
  });
  it("SP01-071 ignores a cut made by its own side", () => {
    const s = scene({ hand: [IRON_MAN], field: covered(6) }, { field: [at("EB01-006", "FRONT", "SP01-071")] });
    callTo(s, IRON_MAN, "FRONT");
    expect([pow(s, 1, "EB01-006"), pow(s, 0, IRON_MAN)]).toEqual([5000, 5000]);
  });
  it("SP01-061 only reveals a set UNIQUE whose name is already on the field", () => {
    const s = scene({ hand: ["SP01-061"], field: [at("SP01-048", "FRONT"), at(CAP, "BASE"), ...covered(1, "SP01-048")] }, {});
    take(s, "efek", "SP01-061");
    expect(hidden(s, 0)).toBe(2);
    expect(side(s, 0).units.filter((u) => !u.faceDown && u.card.no === "SP01-048")).toHaveLength(1);
  });
});

describe("every card in the batch", () => {
  it.each([...SP01B.keys()])("%s plays from HAND, field and piles without throwing", (no) => {
    const mixed = { hand: [no, no, PUNK, FALCON, CAP], field: [at(no, "FRONT", GWEN), at(CAP, "WING_L", no), at(no, "BASE"), ...covered(3)], retreat: [no, ...repeat(SILK, 5), VISION, CAP], void: [no, "SP01-056"] };
    const s = scene(mixed, { ...mixed, field: [at(no, "FRONT"), at(VISION, "BACK", no), at(FALCON, "BASE"), ...covered(2)] });
    const known = new Map(allCards(s).map((c) => [c.uid, c.no]));
    for (let i = 0; i < 150 && s.decision; i++) {
      const fresh = options(s).filter((o) => o.id !== "lewat" && o.id !== "cukup");
      const about = fresh.filter((o) => (o.uids ?? []).some((uid) => known.get(uid) === no));
      const pool = about.length > 0 ? about : fresh.length > 0 ? fresh : options(s);
      choose(s, pool[i % pool.length]?.id ?? "");
    }
    expect(allCards(s)).toHaveLength(known.size);
  });
});
