import { describe, expect, it } from "vitest";
import { BP02A } from "../../src/sim/sets/bp02a.js";
import { choose, type Session } from "../../src/sim/session.js";
import type { Place, Side } from "../../src/sim/model.js";
import { attacking, covered, decision, FILLER, lv, numbers, offered, onField, options, pow, prompts, passTurn, reach, repeat, scene, side, take, unitOf, type Placed, type SideSpec } from "../scene.js";

const at = (no: string, place: Place, attached: string[] = []): Placed => ({ no, place, attached });
const act = (s: Session, no: string, suffix = ""): void => take(s, "efek", no, suffix);
const can = (mine: SideSpec, foe: SideSpec, no: string, suffix = ""): boolean => offered(scene(mine, foe), "efek", no, suffix) !== undefined;
const call = (s: Session, no: string, place: Place): void => {
  take(s, "panggil", no);
  take(s, place);
};
const base = (s: Session, which: Side) => side(s, which).units.filter((u) => u.place === "BASE");
const hidden = (s: Session, which: Side): number => base(s, which).filter((u) => u.faceDown).length;
const held = (s: Session, which: Side): string[] => numbers(side(s, which).hand);
const grave = (s: Session, which: Side): string[] => numbers(side(s, which).retreat);
const voided = (s: Session, which: Side): string[] => numbers(side(s, which).void);
const under = (s: Session, which: Side, no: string): string[] => numbers(unitOf(s, which, no).attached);
const bottom = (s: Session, which: Side): string | undefined => side(s, which).deck.at(-1)?.no;
const weakenWith = (s: Session, target?: string): void => {
  take(s, "panggil", "SD06-011");
  take(s, "WING_L");
  take(s, "pakai");
  if (target) take(s, "u", target);
};

describe("BP02 red", () => {
  it("BP02-001 gains 1000 and prunes the weakened enemy when it ends up lower", () => {
    const s = scene({ hand: ["SD06-011"], field: [at("BP02-001", "FRONT")] }, { field: [at("SD03-013", "FRONT")] });
    weakenWith(s);
    expect(pow(s, 0, "BP02-001")).toBe(4500);
    expect(voided(s, 1)).toEqual(["SD03-013"]);
  });
  it("BP02-001 spares a stronger enemy and works once per turn", () => {
    const s = scene({ hand: ["SD06-011", "SD06-011"], field: [at("BP02-001", "FRONT")] }, { field: [at("LP01-012", "FRONT")] });
    weakenWith(s);
    expect([pow(s, 0, "BP02-001"), pow(s, 1, "LP01-012")]).toEqual([4500, 5000]);
    take(s, "panggil", "SD06-011");
    take(s, "WING_R");
    take(s, "pakai");
    expect([pow(s, 0, "BP02-001"), pow(s, 1, "LP01-012")]).toEqual([4500, 4000]);
  });
  it.each([["in BASE", at("BP02-001", "BASE"), 3500], ["attached", at("SD03-012", "FRONT", ["BP02-001"]), 5500]] as const)("BP02-001 does nothing %s", (_label, spot, power) => {
    const s = scene({ hand: ["SD06-011"], field: [spot] }, { field: [at("SD03-013", "FRONT")] });
    weakenWith(s);
    expect([pow(s, 0, spot.no), pow(s, 1, "SD03-013")]).toEqual([power, 2500]);
  });
  it("BP02-001 ignores its own side losing Power", () => {
    const s = scene({ hand: ["SD06-011"] }, { field: [at("BP02-001", "WING_L"), at("SD03-013", "FRONT")] });
    weakenWith(s, "SD03-013");
    expect([pow(s, 1, "BP02-001"), pow(s, 1, "SD03-013")]).toEqual([3500, 2500]);
  });

  it("BP02-002 gets the effects of another Asgard in RETREAT for this turn", () => {
    const s = scene({ field: [at("BP02-002", "FRONT"), at("SD03-013", "BASE")], retreat: ["BP02-052"] }, {});
    act(s, "BP02-002");
    expect(pow(s, 0, "BP02-002")).toBe(7500);
    expect(offered(s, "efek", "BP02-002")).toBeUndefined();
    passTurn(s);
    expect(pow(s, 0, "BP02-002")).toBe(6500);
  });
  it("BP02-002 needs an Asgard with another name", () => {
    expect(can({ field: [at("BP02-002", "FRONT")], retreat: ["BP02-002", "SD03-013"] }, {}, "BP02-002")).toBe(false);
  });

  it("BP02-003 gives another Thunderbolts one more activation", () => {
    const s = scene({ field: [at("BP02-003", "BACK"), at("BP02-008", "FRONT")] }, { field: [at("BP02-028", "FRONT"), at("BP02-028", "WING_L")] });
    act(s, "BP02-008");
    take(s, "u", "BP02-028");
    expect(offered(s, "efek", "BP02-008")).toBeUndefined();
    act(s, "BP02-003");
    expect(offered(s, "efek", "BP02-003")).toBeUndefined();
    act(s, "BP02-008");
    expect(base(s, 1)).toHaveLength(2);
    expect(offered(s, "efek", "BP02-008")).toBeUndefined();
  });
  it("BP02-003 cannot pick itself, a card without ACTI or a card without Thunderbolts", () => {
    expect(can({ field: [at("BP02-003", "BACK"), at("SD03-006", "FRONT"), at("BP02-038", "WING_L")] }, {}, "BP02-003")).toBe(false);
  });

  it("BP02-004 discards another Mutant, enters and prunes an enemy Lv3 on WING", () => {
    const s = scene({ hand: ["BP02-004", "BP02-016"] }, { field: [at("SD03-013", "WING_L"), at("SD03-012", "WING_R"), at("LP01-013", "FRONT")] });
    act(s, "BP02-004");
    take(s, "FRONT");
    expect(grave(s, 0)).toEqual(["BP02-016"]);
    expect(onField(s, 0, "BP02-004")).toBe(true);
    expect(voided(s, 1)).toEqual(["SD03-013"]);
  });
  it("BP02-004 prunes nothing when called or when it enters BASE", () => {
    const foe: SideSpec = { field: [at("SD03-013", "WING_L")] };
    const s = scene({ hand: ["BP02-004", "BP02-016"] }, foe);
    call(s, "BP02-004", "FRONT");
    expect(voided(s, 1)).toEqual([]);
    const other = scene({ hand: ["BP02-004", "BP02-016"] }, foe);
    act(other, "BP02-004");
    take(other, "BASE");
    expect(voided(other, 1)).toEqual([]);
  });
  it("BP02-004 needs a Weakness and another Mutant", () => {
    const full = (["FRONT", "WING_L", "WING_R", "BACK"] as const).map((p) => at(FILLER, p));
    expect(can({ hand: ["BP02-004", "BP02-016"], field: full }, {}, "BP02-004")).toBe(false);
    expect(can({ hand: ["BP02-004", "BP02-004", "SD03-013"] }, {}, "BP02-004")).toBe(false);
  });

  it("BP02-005 turns an attached card into Power", () => {
    const s = scene({ field: [at("BP02-005", "BACK"), at("SD03-012", "FRONT", ["SD03-013"])] }, {});
    act(s, "BP02-005");
    take(s, "u", "SD03-012");
    expect(voided(s, 0)).toEqual(["SD03-013"]);
    expect(pow(s, 0, "SD03-012")).toBe(9000);
  });
  it("BP02-005 cannot use the opponent's attached cards", () => {
    expect(can({ field: [at("BP02-005", "BACK")] }, { field: [at("SD03-012", "FRONT", ["SD03-013"])] }, "BP02-005")).toBe(false);
  });

  it("BP02-006 shifts 1000 Power from the first character that enters", () => {
    const s = scene({ hand: ["SD03-013", "LP01-013"] }, { field: [at("BP02-006", "FRONT")] });
    call(s, "SD03-013", "FRONT");
    expect([pow(s, 0, "SD03-013"), pow(s, 1, "BP02-006")]).toEqual([2500, 5000]);
    call(s, "LP01-013", "WING_L");
    expect([pow(s, 0, "LP01-013"), pow(s, 1, "BP02-006")]).toEqual([4500, 5000]);
  });
  it("BP02-006 ignores an attached card and its own side, and sleeps in BASE", () => {
    const s = scene({ hand: ["BP02-007"], field: [at("LP01-031", "FRONT")] }, { field: [at("BP02-006", "FRONT")] });
    act(s, "BP02-007");
    expect(pow(s, 1, "BP02-006")).toBe(4000);
    const own = scene({ hand: ["SD03-013"], field: [at("BP02-006", "FRONT")] }, {});
    call(own, "SD03-013", "WING_L");
    expect([pow(own, 0, "SD03-013"), pow(own, 0, "BP02-006")]).toEqual([3500, 4000]);
    const asleep = scene({ hand: ["SD03-013"] }, { field: [at("BP02-006", "BASE")] });
    call(asleep, "SD03-013", "FRONT");
    expect(pow(asleep, 0, "SD03-013")).toBe(3500);
  });

  it("BP02-007 attaches to a Machine and counts Ultron names on BATTLE", () => {
    const s = scene({ hand: ["BP02-007"], field: [at("LP01-031", "FRONT"), at("BP02-012", "WING_L"), at("BP02-013", "BASE"), at("SD03-013", "BACK")] }, {});
    act(s, "BP02-007");
    expect(offered(s, "u", "SD03-013")).toBeUndefined();
    take(s, "u", "LP01-031");
    expect(pow(s, 0, "LP01-031")).toBe(3500);
  });
  it("BP02-007 needs a Machine", () => {
    expect(can({ hand: ["BP02-007"], field: [at("SD03-013", "FRONT")] }, {}, "BP02-007")).toBe(false);
  });

  it("BP02-008 moves a BLOCK character to BASE and covers only a lower Lv", () => {
    const foe: SideSpec = { field: [at("BP02-028", "BACK"), at("SD03-012", "FRONT")] };
    const same = scene({ field: [at("BP02-008", "FRONT")] }, foe);
    act(same, "BP02-008");
    expect([unitOf(same, 1, "BP02-028").place, hidden(same, 1)]).toEqual(["BASE", 0]);
    const lower = scene({ field: [at("BP02-008", "FRONT"), at("BP02-030", "WING_L")], hand: ["BP02-022"] }, foe);
    act(lower, "BP02-030");
    act(lower, "BP02-008");
    expect([unitOf(lower, 1, "BP02-028").place, hidden(lower, 1)]).toEqual(["BASE", 1]);
  });
  it("BP02-008 needs a BLOCK target and sends it to RETREAT when BASE is full", () => {
    expect(can({ field: [at("BP02-008", "FRONT")] }, { field: [at("SD03-012", "FRONT"), at("BP02-028", "BASE")] }, "BP02-008")).toBe(false);
    const s = scene({ field: [at("BP02-008", "FRONT")] }, { field: [at("BP02-028", "FRONT"), ...covered(6)] });
    act(s, "BP02-008");
    expect(grave(s, 1)).toEqual(["BP02-028"]);
  });

  it("BP02-008 compares the Lv the target has in BASE, without a BACK penalty", () => {
    const s = scene({ field: [at("BP02-008", "FRONT"), at("BP02-010", "WING_L")] }, { field: [at("BP02-028", "BACK")] });
    expect(lv(s, 1, "BP02-028")).toBe(0);
    act(s, "BP02-008");
    expect([unitOf(s, 1, "BP02-028").place, hidden(s, 1), lv(s, 1, "BP02-028")]).toEqual(["BASE", 0, 3]);
  });

  it("BP02-009 attaches itself and weakens an enemy", () => {
    const s = scene({ field: [at("BP02-009", "WING_L"), at("SD03-008", "FRONT")] }, { field: [at("SD03-012", "FRONT")] });
    act(s, "BP02-009");
    expect(under(s, 0, "SD03-008")).toEqual(["BP02-009"]);
    expect(pow(s, 1, "SD03-012")).toBe(4500);
    expect(offered(s, "efek", "BP02-009")).toBeUndefined();
  });
  it("BP02-009 needs a Captain America or Thunderbolts on BATTLE", () => {
    expect(can({ field: [at("BP02-009", "WING_L"), at("SD03-008", "BASE"), at("SD03-013", "FRONT")] }, {}, "BP02-009")).toBe(false);
  });

  it("BP02-009 moves from its host to another one for the second use", () => {
    const s = scene({ field: [at("BP02-009", "WING_L"), at("SD03-008", "FRONT"), at("BP02-038", "BACK")] }, { field: [at("SD03-012", "FRONT")] });
    act(s, "BP02-009");
    take(s, "u", "SD03-008");
    act(s, "BP02-009");
    expect([under(s, 0, "SD03-008"), under(s, 0, "BP02-038"), pow(s, 1, "SD03-012")]).toEqual([[], ["BP02-009"], 3500]);
    expect(offered(s, "efek", "BP02-009")).toBeUndefined();
  });
  it("BP02-009 does nothing when it cannot move", () => {
    const foe: SideSpec = { field: [at("PB02-007", "FRONT"), at("BP02-045", "WING_L")] };
    expect(can({ field: [at("BP02-009", "BACK"), at("SD03-008", "FRONT")] }, foe, "BP02-009")).toBe(false);
    expect(can({ field: [at("BP02-009", "WING_L"), at("SD03-008", "FRONT")] }, foe, "BP02-009")).toBe(true);
  });

  it("BP02-010 changes only an enemy Human on BACK", () => {
    const s = scene({ field: [at("BP02-010", "FRONT")] }, { field: [at("SD03-012", "BACK"), at("SD03-013", "FRONT")] });
    expect([lv(s, 1, "SD03-012"), pow(s, 1, "SD03-012"), lv(s, 1, "SD03-013"), pow(s, 1, "SD03-013")]).toEqual([1, 8000, 3, 3500]);
    expect(pow(scene({ field: [at("BP02-010", "FRONT")] }, { field: [at("SD06-016", "BACK")] }), 1, "SD06-016")).toBe(3500);
    expect(pow(scene({ field: [at("BP02-010", "BASE")] }, { field: [at("SD03-012", "BACK")] }), 1, "SD03-012")).toBe(5500);
  });
  it("BP02-010 hides a RETREAT character in BASE after winning", () => {
    const s = attacking({ field: [at("SD03-013", "FRONT")] }, { field: [at("BP02-010", "FRONT")], retreat: ["LP01-012"] });
    take(s, "serang", "SD03-013");
    expect([hidden(s, 1), grave(s, 1), grave(s, 0)]).toEqual([1, [], ["SD03-013"]]);
  });
});

describe("BP02 yellow", () => {
  it("BP02-011 silences its attached cards, counts them, and steals the loser", () => {
    const s = attacking({ field: [at("BP02-011", "FRONT", ["BP02-007", "BP02-030"]), at("BP02-012", "BACK")] }, { field: [at("SD03-013", "FRONT")] });
    expect([pow(s, 0, "BP02-011"), lv(s, 0, "BP02-011")]).toEqual([8000, 6]);
    take(s, "serang", "BP02-011", "FRONT");
    expect(side(s, 0).points).toBe(1);
    expect(prompts(s, "BP02-011")).toBe(true);
    take(s, "pakai");
    expect(under(s, 0, "BP02-011")).toEqual(["BP02-007", "BP02-030", "SD03-013"]);
    expect(pow(s, 0, "BP02-011")).toBe(9000);
  });
  it("BP02-011 does not silence or boost while attached", () => {
    const s = scene({ field: [at("SD03-012", "FRONT", ["BP02-011", "BP02-030"])] }, {});
    expect([pow(s, 0, "SD03-012"), lv(s, 0, "SD03-012")]).toEqual([5500, 8]);
  });

  const summon = (extra: string[], place: Place): Session => {
    const s = scene({ hand: ["BP02-012", ...extra], field: [at("SD03-012", "FRONT"), ...covered(3)] }, {});
    take(s, "panggil", "BP02-012");
    take(s, place);
    return s;
  };
  it("BP02-012 flips a set card and draws 2 with an empty hand", () => {
    const s = summon([], "FRONT");
    take(s, "pakai");
    expect([hidden(s, 0), base(s, 0).length, held(s, 0).length]).toEqual([0, 1, 2]);
  });
  it("BP02-012 does not draw with cards in HAND and does not trigger in BASE", () => {
    const s = summon(["SD03-013"], "FRONT");
    take(s, "pakai");
    expect([hidden(s, 0), held(s, 0)]).toEqual([0, ["SD03-013"]]);
    expect(prompts(summon([], "BASE"), "BP02-012")).toBe(false);
  });

  it("BP02-013 counts Machine cards on FRONT, attached ones included", () => {
    const rest = [at("SD03-012", "BACK", ["LP01-031"]), at("SD06-016", "BASE")];
    expect(pow(scene({ field: [at("BP02-013", "FRONT"), ...rest] }, {}), 0, "BP02-013")).toBe(5000);
    expect(pow(scene({ field: [at("BP02-013", "WING_L"), ...rest] }, {}), 0, "BP02-013")).toBe(3000);
  });
  it("BP02-013 returns RETREAT cards for R+1 twice per turn", () => {
    const s = scene({ field: [at("BP02-013", "FRONT")], retreat: repeat("SD03-013", 3) }, {});
    act(s, "BP02-013");
    expect([reach(s, 0, "BP02-013"), bottom(s, 0)]).toEqual([1, "SD03-013"]);
    act(s, "BP02-013");
    expect(reach(s, 0, "BP02-013")).toBe(2);
    expect(offered(s, "efek", "BP02-013")).toBeUndefined();
  });

  const webs = (count: number): Placed[] => (["FRONT", "WING_L", "WING_R", "BACK", "BASE"] as const).slice(0, count).map((p) => at("BP02-014", p));
  it("BP02-014 sends an enemy to the bottom of its deck with 5 Web characters", () => {
    const s = scene({ hand: ["BP02-014"], field: webs(5) }, { field: [at("SD03-013", "FRONT")] });
    act(s, "BP02-014");
    expect([voided(s, 0), bottom(s, 1), onField(s, 1, "SD03-013")]).toEqual([["BP02-014"], "SD03-013", false]);
  });
  it("BP02-014 is only pruned with 4 Web characters", () => {
    const s = scene({ hand: ["BP02-014"], field: webs(4) }, { field: [at("SD03-013", "FRONT")] });
    act(s, "BP02-014");
    expect([voided(s, 0), onField(s, 1, "SD03-013")]).toEqual([["BP02-014"], true]);
  });

  it("BP02-015 places a Human Hulk from RETREAT and retreats itself", () => {
    const s = scene({ hand: ["BP02-015"], retreat: ["LP01-013", "SD03-013"] }, {});
    call(s, "BP02-015", "FRONT");
    take(s, "pakai");
    take(s, "WING_L");
    expect([onField(s, 0, "LP01-013"), grave(s, 0)]).toEqual([true, ["BP02-015", "SD03-013"]]);
  });
  it("BP02-015 stays when no other Hulk can enter", () => {
    const s = scene({ hand: ["BP02-015"], retreat: ["BP02-015", "SD03-013"] }, {});
    call(s, "BP02-015", "FRONT");
    expect([prompts(s, "BP02-015"), onField(s, 0, "BP02-015")]).toEqual([false, true]);
  });
  it("BP02-015 prunes an enemy Lv3 after its own character goes from the field to VOID", () => {
    const s = scene({ field: [at("BP02-015", "BASE"), at("BP02-050", "FRONT")] }, { field: [at("SD03-013", "FRONT"), at("SD03-012", "BACK")] });
    act(s, "BP02-050");
    expect(prompts(s, "BP02-015")).toBe(true);
    take(s, "pakai");
    expect(voided(s, 1)).toEqual(["SD03-013"]);
  });
  it("BP02-015 ignores an attached card that goes to VOID", () => {
    const s = scene({ field: [at("BP02-015", "BASE"), at("BP02-005", "FRONT", ["SD03-013"])] }, { field: [at("SD03-013", "FRONT")] });
    act(s, "BP02-005");
    take(s, "u", "BP02-005");
    expect(prompts(s, "BP02-015")).toBe(false);
  });

  it("BP02-016 discards a Mutant and returns a yellow Lv3", () => {
    const s = scene({ hand: ["BP02-047", "SD03-013"], field: [at("BP02-016", "FRONT"), at("LP01-030", "BASE"), at("LP01-013", "BACK"), at("LP01-031", "WING_L")] }, {});
    act(s, "BP02-016");
    expect([grave(s, 0), held(s, 0)]).toEqual([["BP02-047"], ["LP01-030", "SD03-013"]]);
  });
  it("BP02-016 needs a Mutant in HAND and BATTLE", () => {
    expect(can({ hand: ["SD03-013"], field: [at("BP02-016", "FRONT")] }, {}, "BP02-016")).toBe(false);
    expect(can({ hand: ["BP02-047"], field: [at("BP02-016", "BASE")] }, {}, "BP02-016")).toBe(false);
  });

  it("BP02-017 counts yellow cards, places a Machine and retreats the lowest yellow card", () => {
    const s = scene({ hand: ["BP02-007", "BP02-006"], field: [at("BP02-017", "FRONT"), at("SD03-012", "WING_L", ["LP01-031"])] }, {});
    act(s, "BP02-017");
    take(s, "BACK");
    expect([onField(s, 0, "BP02-007"), grave(s, 0), under(s, 0, "SD03-012"), held(s, 0)]).toEqual([true, ["LP01-031"], [], ["BP02-006"]]);
  });
  it("BP02-017 uses the Lv the placed card has on the field", () => {
    const s = scene({ hand: ["LP01-031"], field: [at("BP02-017", "FRONT"), at("BP02-014", "BASE")] }, { field: [at("LP01-070", "BASE")] });
    act(s, "BP02-017");
    take(s, "BACK");
    expect([grave(s, 0), onField(s, 0, "BP02-014")]).toEqual([["LP01-031"], true]);
  });
  it("BP02-017 cannot place a Machine above X or another trait", () => {
    expect(can({ hand: ["LP01-031", "BP02-014"], field: [at("BP02-017", "FRONT")] }, {}, "BP02-017")).toBe(false);
    expect(can({ hand: ["LP01-031"], field: [at("BP02-017", "FRONT"), at("BP02-014", "BASE")] }, {}, "BP02-017")).toBe(true);
  });

  it("BP02-018 boosts Hulks on BATTLE only with fewer cards in HAND", () => {
    const field = [at("BP02-018", "BASE"), at("LP01-013", "FRONT"), at("EB01-011", "BASE"), at("SD03-013", "BACK")];
    const s = scene({ field }, { hand: [FILLER] });
    expect([pow(s, 0, "LP01-013"), reach(s, 0, "LP01-013"), pow(s, 0, "EB01-011"), pow(s, 0, "SD03-013")]).toEqual([5500, 2, 3000, 3500]);
    expect(pow(scene({ hand: [FILLER], field }, { hand: [FILLER] }), 0, "LP01-013")).toBe(4500);
  });
  it("BP02-018 discards a Hulk and may draw", () => {
    const mine: SideSpec = { hand: ["LP01-013"], field: [at("BP02-018", "FRONT")], deck: ["SD03-013", FILLER, FILLER] };
    const s = scene(mine, {});
    act(s, "BP02-018");
    take(s, "pakai");
    expect([grave(s, 0), held(s, 0)]).toEqual([["LP01-013"], ["SD03-013"]]);
    const no = scene(mine, {});
    act(no, "BP02-018");
    take(no, "lewat");
    expect(held(no, 0)).toEqual([]);
    expect(can({ hand: ["SD03-013"], field: [at("BP02-018", "FRONT")] }, {}, "BP02-018")).toBe(false);
  });

  it("BP02-019 gives Lv4 Machines on BATTLE R equal to the line size", () => {
    const line = [at("LP01-031", "WING_L"), at("BP02-006", "BACK"), at("SD03-012", "WING_R")];
    const s = scene({ field: [at("BP02-019", "FRONT"), ...line] }, {});
    expect(["BP02-019", "BP02-006", "LP01-031", "SD03-012"].map((no) => reach(s, 0, no))).toEqual([4, 5, 3, 1]);
    expect(reach(scene({ field: [at("BP02-019", "BASE"), ...line] }, {}), 0, "BP02-006")).toBe(1);
  });

  it("BP02-020 cannot attack next to its namesake on BATTLE", () => {
    const attackers = (second: Place): boolean => offered(attacking({ field: [at("BP02-020", "FRONT"), at("BP02-020", second)] }, {}), "serang", "BP02-020") !== undefined;
    expect([attackers("WING_L"), attackers("BASE")]).toEqual([false, true]);
  });
  it("BP02-020 replaces a Mutant on BATTLE when its side scores", () => {
    const s = attacking({ hand: ["BP02-020"], field: [at("BP02-016", "FRONT")] }, {});
    take(s, "serang", "BP02-016", "FRONT");
    expect(prompts(s, "BP02-020")).toBe(true);
    take(s, "pakai");
    take(s, "WING_L");
    expect([side(s, 0).points, unitOf(s, 0, "BP02-020").place, grave(s, 0)]).toEqual([1, "WING_L", ["BP02-016"]]);
  });
  it("BP02-020 stays in HAND without a Mutant or when the opponent scores", () => {
    const s = attacking({ hand: ["BP02-020"], field: [at("SD03-012", "FRONT")] }, {});
    take(s, "serang", "SD03-012", "FRONT");
    expect(prompts(s, "BP02-020")).toBe(false);
    const foe = attacking({ field: [at("SD03-012", "FRONT")] }, { hand: ["BP02-020"], field: [at("BP02-016", "BACK")] });
    take(foe, "serang", "SD03-012", "FRONT");
    expect(prompts(foe, "BP02-020")).toBe(false);
  });
});

describe("BP02 blue", () => {
  it("BP02-021 enters after an enemy BATTLE-BASE Move and covers a character in BASE", () => {
    const s = scene({ field: [at("SD03-013", "FRONT")] }, { hand: ["BP02-021"] });
    take(s, "pindah", "SD03-013", "BASE");
    expect([prompts(s, "BP02-021"), decision(s)?.side]).toEqual([true, 1]);
    take(s, "pakai");
    expect(offered(s, "BASE")).toBeUndefined();
    take(s, "FRONT");
    take(s, "pakai");
    expect([onField(s, 1, "BP02-021"), hidden(s, 0)]).toEqual([true, 1]);
  });
  it("BP02-021 ignores its own side moving", () => {
    const s = scene({ hand: ["BP02-021"], field: [at("SD03-013", "FRONT")] }, {});
    take(s, "pindah", "SD03-013", "BASE");
    expect(prompts(s, "BP02-021")).toBe(false);
  });

  it("BP02-022 attaches and helps only in the Battle Phase", () => {
    const s = scene({ hand: ["BP02-022"], field: [at("SD03-012", "FRONT")] }, {});
    act(s, "BP02-022");
    expect([pow(s, 0, "SD03-012"), under(s, 0, "SD03-012")]).toEqual([5500, ["BP02-022"]]);
    take(s, "selesai");
    take(s, "tetap");
    expect([pow(s, 0, "SD03-012"), reach(s, 0, "SD03-012")]).toEqual([7500, 2]);
    passTurn(s);
    expect([pow(s, 0, "SD03-012"), reach(s, 0, "SD03-012")]).toEqual([5500, 1]);
  });
  it("BP02-022 needs a Lv4 character and does not boost itself", () => {
    expect(can({ hand: ["BP02-022"], field: [at("SD03-013", "FRONT")] }, {}, "BP02-022")).toBe(false);
    expect(pow(attacking({ field: [at("BP02-022", "FRONT")] }, {}), 0, "BP02-022")).toBe(3000);
  });

  it("BP02-023 jumps to FRONT against a WING attack, sets WING R to 2 and discards 2", () => {
    const s = attacking({ field: [at("LP01-030", "WING_L"), at("SD03-012", "WING_R"), at("LP01-067", "BACK")] }, { hand: ["BP02-023", FILLER, FILLER, FILLER] });
    take(s, "serang", "LP01-030", "FRONT");
    expect(prompts(s, "BP02-023")).toBe(true);
    take(s, "pakai");
    expect(unitOf(s, 1, "BP02-023").place).toBe("FRONT");
    expect([held(s, 1).length, grave(s, 1).length]).toEqual([1, 2]);
    expect([reach(s, 0, "SD03-012"), reach(s, 0, "LP01-067")]).toEqual([2, 5]);
    expect([grave(s, 0), side(s, 0).points]).toEqual([["LP01-030"], 0]);
  });
  it("BP02-023 ignores a FRONT attack and an occupied FRONT", () => {
    const front = attacking({ field: [at("SD03-012", "FRONT")] }, { hand: ["BP02-023"] });
    take(front, "serang", "SD03-012", "FRONT");
    expect(prompts(front, "BP02-023")).toBe(false);
    const busy = attacking({ field: [at("LP01-030", "WING_L")] }, { hand: ["BP02-023"], field: [at("SD03-012", "FRONT")] });
    take(busy, "serang", "LP01-030", "FRONT");
    expect(prompts(busy, "BP02-023")).toBe(false);
  });

  it("BP02-024 enters with 4 cards in HAND, returns another Lv4 Fantastic Four and cuts 2000", () => {
    const s = scene({ hand: ["BP02-024", FILLER, FILLER, FILLER], field: [at("BP02-026", "FRONT"), at("SD03-012", "BACK")] }, { field: [at("SD03-012", "FRONT"), at("LP01-067", "BACK")] });
    act(s, "BP02-024");
    take(s, "WING_L");
    expect([onField(s, 0, "BP02-024"), held(s, 0), pow(s, 1, "SD03-012"), pow(s, 1, "LP01-067")]).toEqual([true, ["BP02-026", FILLER, FILLER, FILLER].sort(), 3500, 3500]);
  });
  it.each([3, 5])("BP02-024 cannot enter with %i cards in HAND", (size) => {
    expect(can({ hand: ["BP02-024", ...repeat(FILLER, size - 1)] }, {}, "BP02-024")).toBe(false);
  });

  it("BP02-025 deepens cuts on the enemy FRONT for this turn", () => {
    const setup = (): Session => scene({ hand: ["SD06-011"], field: [at("BP02-025", "BASE")], retreat: ["SD03-013"] }, { field: [at("SD03-012", "FRONT"), at("SD03-013", "WING_L")] });
    const front = setup();
    act(front, "BP02-025");
    expect(voided(front, 0)).toEqual(["SD03-013"]);
    weakenWith(front, "SD03-012");
    expect(pow(front, 1, "SD03-012")).toBe(3500);
    const wing = setup();
    act(wing, "BP02-025");
    weakenWith(wing, "SD03-013");
    expect(pow(wing, 1, "SD03-013")).toBe(2500);
    expect(can({ field: [at("BP02-025", "FRONT")] }, {}, "BP02-025")).toBe(false);
  });

  it("BP02-026 weakens an enemy when it is revealed from HAND", () => {
    const s = scene({ hand: ["BP02-026"], field: [at("BP02-030", "FRONT")] }, { field: [at("SD03-012", "FRONT")] });
    act(s, "BP02-030");
    expect([pow(s, 1, "SD03-012"), held(s, 0)]).toEqual([4500, ["BP02-026"]]);
  });
  it("BP02-026 stays quiet when another card is revealed", () => {
    const s = scene({ hand: ["BP02-026", "SD03-013"], field: [at("BP02-030", "FRONT")] }, { field: [at("SD03-012", "FRONT")] });
    act(s, "BP02-030");
    take(s, "c", "SD03-013");
    expect(pow(s, 1, "SD03-012")).toBe(5500);
  });
  it("BP02-026 trades 1000 Power for R+1 on BATTLE", () => {
    const foe: SideSpec = { field: [at("SD03-012", "FRONT")] };
    const s = scene({ field: [at("BP02-026", "FRONT")] }, foe);
    act(s, "BP02-026");
    expect([pow(s, 0, "BP02-026"), reach(s, 0, "BP02-026"), pow(s, 1, "SD03-012")]).toEqual([3000, 3, 4500]);
    expect(offered(s, "efek", "BP02-026")).toBeUndefined();
    expect(can({ field: [at("BP02-026", "BASE")] }, foe, "BP02-026")).toBe(false);
    expect(can({ field: [at("SD03-012", "FRONT", ["BP02-026"])] }, foe, "BP02-026")).toBe(false);
  });

  it.each([["4 set cards", covered(4), true], ["3 cards", covered(3), false], ["5 cards", covered(5), false], ["an attached card as the 4th", [at("SD03-013", "BASE", ["SD03-014"]), ...covered(2)], true]] as [string, Placed[], boolean][])(
    "BP02-027 with %s in BASE",
    (_label, below, placed) => {
      const s = scene({ hand: ["BP02-022", "SD03-013"], field: [at("BP02-027", "BACK"), ...below] }, {});
      act(s, "BP02-027");
      if (placed) take(s, "FRONT");
      expect([onField(s, 0, "BP02-022"), held(s, 0).includes("BP02-022")]).toEqual([placed, !placed]);
    },
  );
  it("BP02-027 works only on BACK with a Lv4 in HAND", () => {
    expect(can({ hand: ["BP02-022"], field: [at("BP02-027", "WING_L")] }, {}, "BP02-027")).toBe(false);
    expect(can({ hand: ["SD03-013"], field: [at("BP02-027", "BACK")] }, {}, "BP02-027")).toBe(false);
  });

  it("BP02-028 gains the Power of a Lv1 in VOID when it moves", () => {
    const moved = (pile: string[]): number => {
      const s = scene({ field: [at("BP02-028", "FRONT")], void: pile }, {});
      take(s, "pindah", "BP02-028", "BASE");
      return pow(s, 0, "BP02-028");
    };
    expect([moved(["BP02-014", "SD03-012"]), moved(["SD03-012"])]).toEqual([4500, 4000]);
  });

  it("BP02-029 returns an attached Fantastic Four from BATTLE and may place a Lv4", () => {
    const s = scene({ hand: ["BP02-026", "SD03-012"], field: [at("BP02-029", "BASE"), at("SD03-012", "FRONT", ["BP02-030"])] }, {});
    act(s, "BP02-029");
    expect(under(s, 0, "SD03-012")).toEqual([]);
    take(s, "c", "BP02-026");
    take(s, "WING_L");
    expect([unitOf(s, 0, "BP02-026").place, held(s, 0)]).toEqual(["WING_L", ["BP02-030", "SD03-012"]]);
  });
  it("BP02-029 works from BASE and needs a Fantastic Four on BATTLE", () => {
    expect(can({ field: [at("BP02-029", "FRONT")] }, {}, "BP02-029")).toBe(false);
    expect(can({ field: [at("BP02-029", "BASE"), at("BP02-026", "BASE")] }, {}, "BP02-029")).toBe(false);
  });

  it("BP02-030 attaches itself after revealing a Fantastic Four and gives Lv+4", () => {
    const s = scene({ hand: ["BP02-022"], field: [at("BP02-030", "FRONT"), at("SD03-013", "WING_L")] }, {});
    act(s, "BP02-030");
    expect([under(s, 0, "SD03-013"), lv(s, 0, "SD03-013")]).toEqual([["BP02-030"], 7]);
  });
  it("BP02-030 stays after revealing another trait", () => {
    const s = scene({ hand: ["SD03-012"], field: [at("BP02-030", "FRONT"), at("SD03-013", "WING_L")] }, {});
    act(s, "BP02-030");
    expect([onField(s, 0, "BP02-030"), lv(s, 0, "SD03-013")]).toEqual([true, 3]);
  });
  it("BP02-030 moves from one host to another", () => {
    const s = scene({ hand: ["BP02-022"], field: [at("SD03-013", "FRONT", ["BP02-030"]), at("SD03-012", "WING_L")] }, {});
    act(s, "BP02-030");
    expect([lv(s, 0, "SD03-013"), lv(s, 0, "SD03-012")]).toEqual([3, 8]);
  });
});

describe("BP02 green", () => {
  const fall = (loser: string, attached: string[] = []): Session => {
    const s = attacking({ field: [at(loser, "FRONT"), at("BP02-031", "BACK", attached)] }, { field: [at("SD03-012", "FRONT")] });
    take(s, "serang", loser, "FRONT");
    return s;
  };
  it("BP02-031 takes in a fallen Asgard", () => {
    const s = fall("BP02-045");
    expect(prompts(s, "BP02-031")).toBe(true);
    take(s, "pakai");
    expect([under(s, 0, "BP02-031"), grave(s, 0)]).toEqual([["BP02-045"], []]);
  });
  it("BP02-031 ignores another trait and a second card", () => {
    expect(prompts(fall("SD03-013"), "BP02-031")).toBe(false);
    expect(prompts(fall("BP02-045", ["SD03-013"]), "BP02-031")).toBe(false);
  });
  it("BP02-031 prunes an attached card after scoring to attack again", () => {
    const s = attacking({ field: [at("BP02-031", "FRONT", ["LP01-030"])] }, {});
    take(s, "serang", "BP02-031", "FRONT");
    expect(prompts(s, "BP02-031")).toBe(true);
    take(s, "pakai");
    expect(voided(s, 0)).toEqual(["LP01-030"]);
    take(s, "serang", "BP02-031", "FRONT");
    expect([side(s, 0).points, offered(s, "serang", "BP02-031")]).toEqual([2, undefined]);
  });

  it("BP02-033 returns a VOID card, prunes a Lv3 and goes back to HAND at the end of the turn", () => {
    const s = scene({ field: [at("BP02-033", "FRONT")], void: ["SD03-013"] }, { field: [at("SD03-013", "FRONT"), at("SD03-012", "BACK")] });
    act(s, "BP02-033");
    expect([voided(s, 0), bottom(s, 0), voided(s, 1)]).toEqual([[], "SD03-013", ["SD03-013"]]);
    passTurn(s);
    expect([held(s, 0), side(s, 0).units.length]).toEqual([["BP02-033"], 0]);
  });
  it("BP02-033 also returns at the end of the opponent's turn but stays in BASE", () => {
    const s = scene({}, { field: [at("BP02-033", "FRONT")] });
    passTurn(s);
    expect(held(s, 1)).toContain("BP02-033");
    const below = scene({ field: [at("BP02-033", "BASE")] }, {});
    passTurn(below);
    expect(onField(below, 0, "BP02-033")).toBe(true);
    expect(can({ field: [at("BP02-033", "FRONT")] }, {}, "BP02-033")).toBe(false);
  });

  it("BP02-034 boosts the enemy FRONT of whoever controls it", () => {
    expect(pow(scene({ field: [at("BP02-034", "BASE")] }, { field: [at("SD03-012", "FRONT")] }), 1, "SD03-012")).toBe(7500);
    const s = scene({ hand: ["BP02-034"], field: [at("SD03-012", "FRONT")] }, { field: [at("SD03-013", "BACK"), at("LP01-067", "FRONT")] });
    act(s, "BP02-034");
    expect(offered(s, "u", "LP01-067")).toBeUndefined();
    take(s, "u", "SD03-013");
    expect([pow(s, 0, "SD03-012"), pow(s, 1, "LP01-067")]).toEqual([7500, 3500]);
  });
  it("BP02-034 needs a Lv4 or lower", () => {
    expect(can({ hand: ["BP02-034"] }, { field: [at("LP01-067", "FRONT")] }, "BP02-034")).toBe(false);
  });

  it("BP02-035 mills one card and moves a character placed this turn", () => {
    const s = scene({ field: [at("BP02-035", "BACK"), { no: "SD03-013", place: "BASE", placedTurn: 3 }] }, {});
    act(s, "BP02-035");
    take(s, "u", "SD03-013");
    take(s, "FRONT");
    expect([grave(s, 0), unitOf(s, 0, "SD03-013").place]).toEqual([[FILLER], "FRONT"]);
    expect(offered(s, "efek", "BP02-035")).toBeUndefined();
  });

  it("BP02-037 boosts FRONT from WING and WING from BACK", () => {
    const powers = (place: Place, others: Place[]): number[] => {
      const s = scene({ field: [at("BP02-037", place), ...others.map((p, i) => at(i === 0 ? "SD03-012" : "SD03-013", p))] }, {});
      return [pow(s, 0, "SD03-012"), pow(s, 0, "SD03-013")];
    };
    expect(powers("WING_L", ["FRONT", "WING_R"])).toEqual([6500, 3500]);
    expect(powers("BACK", ["FRONT", "WING_R"])).toEqual([5500, 4000]);
    expect(powers("BASE", ["FRONT", "WING_R"])).toEqual([5500, 3500]);
  });

  it("BP02-038 retreats 2 random set cards when an effect discards it from HAND or deck", () => {
    const hand = scene({ hand: ["BP02-038"], field: [at("BP02-051", "BASE")] }, { field: covered(3) });
    act(hand, "BP02-051");
    take(hand, "pakai");
    expect([hidden(hand, 1), grave(hand, 1).length]).toEqual([1, 2]);
    const deck = scene({ field: [at("BP02-035", "BASE")], deck: ["BP02-038", ...repeat(FILLER, 5)] }, { field: covered(1) });
    act(deck, "BP02-035");
    if (!prompts(deck, "BP02-038")) take(deck, "FRONT");
    take(deck, "pakai");
    expect(hidden(deck, 1)).toBe(0);
  });
  it("BP02-038 ignores the hand limit at the end of the turn", () => {
    const s = scene({ hand: repeat("BP02-038", 10) }, { field: covered(3) });
    passTurn(s);
    expect([grave(s, 0), hidden(s, 1)]).toEqual([["BP02-038"], 3]);
  });

  it("BP02-039 swaps a HAND card for a low Human after moving", () => {
    const s = scene({ hand: [FILLER], field: [at("BP02-039", "FRONT")], retreat: ["SD03-013", "SD06-016"] }, {});
    take(s, "pindah", "BP02-039", "BASE");
    take(s, "pakai");
    expect([held(s, 0), grave(s, 0)]).toEqual([["SD03-013"], [FILLER, "SD06-016"]]);
  });
  it("BP02-039 stays quiet with an empty HAND or when another card moves", () => {
    const empty = scene({ field: [at("BP02-039", "FRONT")], retreat: ["SD03-013"] }, {});
    take(empty, "pindah", "BP02-039", "BASE");
    expect(prompts(empty, "BP02-039")).toBe(false);
    const other = scene({ hand: [FILLER], field: [at("BP02-039", "FRONT"), at("SD03-013", "BACK")] }, {});
    take(other, "pindah", "SD03-013", "BASE");
    expect(prompts(other, "BP02-039")).toBe(false);
  });

  it("BP02-040 attaches a Wakanda from HAND and gives its host 1000", () => {
    const s = scene({ hand: ["BP02-037", FILLER], field: [at("BP02-040", "BASE"), at("SD03-012", "FRONT")] }, {});
    act(s, "BP02-040");
    take(s, "u", "SD03-012");
    expect([under(s, 0, "SD03-012"), pow(s, 0, "SD03-012")]).toEqual([["BP02-037"], 6500]);
    expect(can({ hand: [FILLER], field: [at("BP02-040", "BASE")] }, {}, "BP02-040")).toBe(false);
  });
});

describe("BP02 orange", () => {
  it("BP02-041 goes to an enemy BASE without set cards", () => {
    const s = scene({ hand: ["BP02-041"] }, { field: [at("SD03-013", "BASE")] });
    act(s, "BP02-041");
    expect([unitOf(s, 1, "BP02-041").place, held(s, 0)]).toEqual(["BASE", []]);
    expect(can({ hand: ["BP02-041"] }, { field: covered(1) }, "BP02-041")).toBe(false);
  });
  const haunted = (mine: Placed[]): Session => {
    const s = scene({ hand: ["BP02-041"], field: mine }, { field: [at("LP01-012", "BACK"), at("SD03-008", "BASE")] });
    act(s, "BP02-041");
    passTurn(s);
    expect(side(s, 1).void).toHaveLength(0);
    passTurn(s);
    return s;
  };
  it("BP02-041 prunes one of its controller's highest Lv, chosen by the other player", () => {
    const s = haunted([at("SD03-012", "BACK")]);
    expect([decision(s)?.side, options(s).length]).toEqual([0, 2]);
    take(s, "u", "SD03-008");
    expect(voided(s, 1)).toEqual(["SD03-008"]);
  });
  it("BP02-041 does nothing when its controller has no higher total Lv", () => {
    expect(voided(haunted([at("LP01-012", "BACK"), at("SD03-008", "BASE"), at("BP02-014", "BASE")]), 1)).toEqual([]);
  });

  it("BP02-042 mills 2 to weaken a character that enters at distance 4", () => {
    const s = scene({ hand: ["SD03-013"] }, { field: [at("BP02-042", "BACK")] });
    call(s, "SD03-013", "WING_L");
    expect([prompts(s, "BP02-042"), decision(s)?.side]).toEqual([true, 1]);
    take(s, "pakai");
    expect([pow(s, 0, "SD03-013"), grave(s, 1).length]).toEqual([1500, 2]);
  });
  it.each(["FRONT", "BASE"] as const)("BP02-042 ignores a character entering %s", (place) => {
    const s = scene({ hand: ["SD03-013"] }, { field: [at("BP02-042", "BACK")] });
    call(s, "SD03-013", place);
    expect(prompts(s, "BP02-042")).toBe(false);
  });

  const conjure = (top: string): Session => {
    const s = attacking({ field: [at("BP02-043", "FRONT"), at("SD03-013", "BACK"), at("SD03-012", "WING_L")], deck: [top, FILLER, FILLER] }, {});
    take(s, "serang", "BP02-043", "FRONT");
    take(s, "pakai");
    take(s, "u", "SD03-013");
    return s;
  };
  it("BP02-043 replaces another character with the top card of the deck", () => {
    const s = conjure("LP01-030");
    take(s, "BACK");
    expect([bottom(s, 0), unitOf(s, 0, "LP01-030").place]).toEqual(["SD03-013", "BACK"]);
  });
  it("BP02-043 leaves a card with a name already on BATTLE on the deck", () => {
    const s = conjure("SD03-012");
    expect([side(s, 0).deck[0]?.no, side(s, 0).units.length]).toEqual(["SD03-012", 2]);
  });
  it("BP02-043 needs another character on BATTLE", () => {
    const s = attacking({ field: [at("BP02-043", "FRONT"), at("SD03-013", "BASE")] }, {});
    take(s, "serang", "BP02-043", "FRONT");
    expect(prompts(s, "BP02-043")).toBe(false);
  });

  it("BP02-044 silences its attached cards and counts them", () => {
    const s = scene({ field: [at("BP02-044", "BASE", ["BP02-030"])] }, {});
    expect([pow(s, 0, "BP02-044"), lv(s, 0, "BP02-044")]).toEqual([5500, 3]);
  });
  it("BP02-044 discards 1 to attach 2 Humans from RETREAT", () => {
    const s = scene({ hand: ["SD03-012"], field: [at("BP02-044", "FRONT")], retreat: ["SD03-013", "SD06-016"] }, {});
    act(s, "BP02-044");
    take(s, "c", "SD03-013");
    expect([under(s, 0, "BP02-044"), grave(s, 0), pow(s, 0, "BP02-044")]).toEqual([["SD03-012", "SD03-013"], ["SD06-016"], 6500]);
    expect(can({ field: [at("BP02-044", "FRONT")], retreat: ["SD03-013"] }, {}, "BP02-044")).toBe(false);
  });

  it("BP02-045 prunes a HAND card to attach an Asgard when called to BATTLE", () => {
    const mine: SideSpec = { hand: ["BP02-045", FILLER], retreat: ["LP01-030", "SD03-013"] };
    const s = scene(mine, {});
    call(s, "BP02-045", "FRONT");
    take(s, "pakai");
    expect([voided(s, 0), under(s, 0, "BP02-045")]).toEqual([[FILLER], ["LP01-030"]]);
    const below = scene(mine, {});
    call(below, "BP02-045", "BASE");
    expect(prompts(below, "BP02-045")).toBe(false);
  });

  it("BP02-046 adds the Power of other Mutants with a Scarlet Witch in RETREAT", () => {
    const power = (place: Place, retreat: string[]): number =>
      pow(scene({ field: [at("BP02-046", place), at("BP02-016", "BASE"), at("BP02-042", "BACK"), at("SD03-013", "WING_L")], retreat }, {}), 0, "BP02-046");
    expect([power("FRONT", ["BP02-025"]), power("FRONT", ["SD03-013"]), power("BASE", ["BP02-025"])]).toEqual([7000, 1000, 1000]);
  });
  it("BP02-046 gets AIR STRIKE with a Vision in RETREAT", () => {
    const air = (retreat: string[]): boolean => offered(attacking({ field: [at("BP02-046", "FRONT")], retreat }, { field: [at("SD03-012", "FRONT")] }), "serang", "BP02-046", "FRONT:air") !== undefined;
    expect([air(["LP01-031"]), air(["BP02-025"])]).toEqual([true, false]);
  });

  it("BP02-047 attaches a Mutant from RETREAT up to 3 cards", () => {
    const s = scene({ field: [at("BP02-047", "BASE", ["SD03-012", "SD03-013"])], retreat: ["BP02-016", "SD03-014"] }, {});
    act(s, "BP02-047", ":0");
    expect(under(s, 0, "BP02-047")).toEqual(["BP02-016", "SD03-012", "SD03-013"]);
    expect(can({ field: [at("BP02-047", "BASE", ["SD03-012", "SD03-013", "SD03-014"])], retreat: ["BP02-016"] }, {}, "BP02-047", ":0")).toBe(false);
    expect(can({ field: [at("BP02-047", "FRONT")], retreat: ["BP02-016"] }, {}, "BP02-047", ":0")).toBe(false);
  });
  it("BP02-047 flips a set card whose Lv equals the cards in BASE", () => {
    const flip = (attached: string[]): number => {
      const s = scene({ field: [at("BP02-047", "BASE", attached), ...covered(1)] }, {});
      act(s, "BP02-047", ":1");
      return hidden(s, 0);
    };
    expect([flip(["SD03-013", "SD03-014"]), flip(["SD03-013"])]).toEqual([0, 1]);
  });

  it("BP02-048 skips the Counter Step of its own attack only", () => {
    const strike = (no: string): Session => {
      const s = attacking({ field: [at(no, "FRONT")] }, { field: [at("BP02-035", "BACK")] });
      take(s, "serang", no, "FRONT");
      return s;
    };
    expect(side(strike("BP02-048"), 0).points).toBe(1);
    const usual = strike("SD03-012");
    expect([decision(usual)?.kind, side(usual, 0).points]).toEqual(["counter", 0]);
  });

  it("BP02-049 discards 2 to swap with a Human or Mutant in RETREAT", () => {
    const s = scene({ hand: ["BP02-049", "SD06-016", "SD06-016"], retreat: ["LP01-012", "LP01-030"] }, {});
    call(s, "BP02-049", "FRONT");
    take(s, "pakai");
    expect([unitOf(s, 0, "LP01-012").place, grave(s, 0)]).toEqual(["FRONT", ["BP02-049", "LP01-030", "SD06-016", "SD06-016"]]);
  });
  it("BP02-049 can be swapped with RETREAT even when it cannot move", () => {
    const s = scene({ hand: ["BP02-049", "SD06-016", "SD06-016"], retreat: ["LP01-012"] }, { field: [at("PB02-007", "FRONT"), at("BP02-045", "WING_L")] });
    call(s, "BP02-049", "BACK");
    take(s, "pakai");
    expect([unitOf(s, 0, "LP01-012").place, grave(s, 0)]).toEqual(["BACK", ["BP02-049", "SD06-016", "SD06-016"]]);
  });
  it("BP02-049 needs 2 cards in HAND", () => {
    const s = scene({ hand: ["BP02-049", FILLER], retreat: ["LP01-012"] }, {});
    call(s, "BP02-049", "FRONT");
    expect(prompts(s, "BP02-049")).toBe(false);
  });

  it("BP02-050 prunes itself, an Asgard in RETREAT and an enemy with the same Lv", () => {
    const s = scene({ field: [at("BP02-050", "BASE")], retreat: ["BP02-045", "SD03-012"] }, { field: [at("SD03-013", "FRONT"), at("SD03-012", "BACK")] });
    act(s, "BP02-050");
    expect([voided(s, 0), voided(s, 1), grave(s, 0)]).toEqual([["BP02-045", "BP02-050"], ["SD03-013"], ["SD03-012"]]);
  });
  it("BP02-050 prunes only itself without a matching pair", () => {
    const s = scene({ field: [at("BP02-050", "BASE")], retreat: ["BP02-045"] }, { field: [at("SD03-012", "BACK")] });
    act(s, "BP02-050");
    expect([voided(s, 0), voided(s, 1), grave(s, 0)]).toEqual([["BP02-050"], [], ["BP02-045"]]);
  });

  it("BP02-051 discards, places an Asgard in BASE and covers itself", () => {
    const s = scene({ hand: ["SD03-012", "LP01-030"], field: [at("BP02-051", "BASE")] }, {});
    act(s, "BP02-051");
    take(s, "c", "SD03-012");
    take(s, "c", "LP01-030");
    expect([unitOf(s, 0, "LP01-030").place, unitOf(s, 0, "BP02-051").faceDown]).toEqual(["BASE", true]);
  });
  it("BP02-051 stays open when nothing is placed and works only in BASE", () => {
    const s = scene({ hand: ["SD03-012", "LP01-030"], field: [at("BP02-051", "BASE")] }, {});
    act(s, "BP02-051");
    take(s, "c", "SD03-012");
    take(s, "cukup");
    expect([unitOf(s, 0, "BP02-051").faceDown, held(s, 0)]).toEqual([false, ["LP01-030"]]);
    expect(can({ hand: [FILLER], field: [at("BP02-051", "FRONT")] }, {}, "BP02-051")).toBe(false);
  });

  it("BP02-052 counts characters in BASE and trades a set card for a Lv1", () => {
    const s = scene({ field: [at("BP02-052", "FRONT"), at("SD03-013", "BASE"), ...covered(1)], retreat: ["BP02-014", "LP01-031"] }, {});
    expect(pow(s, 0, "BP02-052")).toBe(1500);
    act(s, "BP02-052");
    expect([unitOf(s, 0, "BP02-014").place, grave(s, 0), pow(s, 0, "BP02-052")]).toEqual(["BASE", ["LP01-031", FILLER].sort(), 2500]);
    expect(can({ field: [at("BP02-052", "FRONT"), at("SD03-013", "BASE")], retreat: ["BP02-014"] }, {}, "BP02-052")).toBe(false);
    expect(pow(scene({ field: [at("BP02-052", "BASE"), at("SD03-013", "BASE")] }, {}), 0, "BP02-052")).toBe(500);
  });
});

describe("every BP02-001 to BP02-052 card plays without throwing", () => {
  const list = [...BP02A.keys()];
  const mixed = (no: string, spot: "hand" | "field" | "attached"): SideSpec => ({
    hand: [...(spot === "hand" ? [no] : []), "BP02-016", "LP01-013", "LP01-030", "BP02-037", "BP02-026"],
    field: [at("SD03-012", "FRONT", spot === "attached" ? [no] : ["SD03-013"]), at("LP01-031", "WING_L"), ...(spot === "field" ? [at(no, "BACK")] : []), at("BP02-014", "BASE"), ...covered(3)],
    retreat: ["BP02-045", "SD03-013", "BP02-025", "LP01-031", "LP01-013"],
    void: ["BP02-014", "SD03-012"],
  });
  const foe: SideSpec = { hand: [FILLER, "BP02-023", "BP02-021"], field: [at("SD03-013", "FRONT"), at("BP02-028", "WING_L"), at("LP01-030", "BASE")], retreat: ["SD03-013"] };
  const drive = (s: Session, no: string, pickLast: boolean): void => {
    const start = s.game.state.turn;
    for (let step = 0; step < 400 && s.decision && s.game.state.turn < start + 3; step++) {
      const open = options(s);
      const wanted = offered(s, "efek", no) ?? offered(s, "panggil", no) ?? offered(s, "serang", no) ?? open.find((o) => ["selesai", "tetap", "tahan", "lewat"].includes(o.id) && decision(s)?.kind !== "optional");
      const next = wanted ?? (pickLast ? open.at(-1) : open[0]);
      if (!next) throw new Error("No option");
      choose(s, next.id);
    }
  };
  it.each(list)("%s", (no) => {
    for (const spot of ["hand", "field", "attached"] as const) {
      for (const pickLast of [false, true]) {
        expect(() => drive(scene(mixed(no, spot), foe), no, pickLast)).not.toThrow();
        expect(() => drive(scene(foe, mixed(no, spot)), no, pickLast)).not.toThrow();
      }
    }
  });
  it("covers the whole list", () => {
    expect(list).toHaveLength(50);
  });
});
