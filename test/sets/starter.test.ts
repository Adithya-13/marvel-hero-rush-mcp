import { describe, expect, it } from "vitest";
import { keyword } from "../../src/sim/engine.js";
import type { Place, Side } from "../../src/sim/model.js";
import { choose, type Session } from "../../src/sim/session.js";
import { STARTER } from "../../src/sim/sets/starter.js";
import { type Placed, type SideSpec, FILLER, PASSES, allCards, attacking, cards, covered, decision, lv, numbers, offered, onField, options, passTurn, pow, prompts, reach, repeat, scene, side, take, unitOf } from "../scene.js";

const HIDDEN_COST = "SD03-013";
const enter = (no: string, place: Place, mine: SideSpec = {}, foe: SideSpec = {}): Session => {
  const need = cards.get(no)?.level ?? 0;
  const s = scene({ ...mine, hand: [no, ...(mine.hand ?? [])], field: [...(mine.field ?? []), ...covered(need > 3 ? need : 0, HIDDEN_COST)] }, foe);
  take(s, "panggil", no);
  if (decision(s)?.kind === "sacrifice") {
    const hidden = new Set(side(s, 0).units.filter((u) => u.faceDown).map((u) => u.card.uid));
    const paid = options(s).find((o) => (o.uids ?? []).every((uid) => hidden.has(uid)));
    if (!paid) throw new Error("No hidden payment");
    choose(s, paid.id);
  }
  take(s, place);
  return s;
};
const hiddenCards = (s: Session, which: Side): string[] => side(s, which).units.filter((u) => u.faceDown).map((u) => u.card.no).sort();
const idle = (s: Session): boolean => decision(s)?.kind === "action";
const millWith = (no: string, mine: SideSpec = {}, foe: SideSpec = {}): Session => {
  const s = scene({ ...mine, field: [{ no: "SD03-006", place: "BACK" }, ...(mine.field ?? [])], deck: [no, ...repeat(FILLER, 19)] }, foe);
  take(s, "efek", "SD03-006");
  return s;
};
const hit = (attacker: Placed, foe: SideSpec, slot: string, mine: SideSpec = {}): Session => {
  const s = attacking({ ...mine, field: [attacker, ...(mine.field ?? [])] }, foe);
  take(s, "serang", attacker.no, slot);
  return s;
};
const LV4: Placed = { no: "SD03-012", place: "FRONT" };
const LV3: Placed = { no: "SD03-013", place: "FRONT" };
const LV6: Placed = { no: "SD03-008", place: "FRONT" };

describe("printed keywords", () => {
  it.each(["SD02-001", "SD02-002", "SD05-001", "SD05-002", "SD05-003", "SD05-004", "SD05-005", "TB01-001"])("%s is UNIQUE", (no) => {
    const s = scene({ field: [{ no, place: "BASE" }] }, {});
    expect(keyword(s.game, unitOf(s, 0, no), "UNIQUE")).toBe(true);
  });

  it.each(["SD05-011", "TB01-001"])("%s can be called in the Counter Step", (no) => {
    const s = hit(LV4, { hand: [no], field: covered(6) }, "FRONT");
    expect(offered(s, "counter", no)).toBeDefined();
  });

  it.each([["SD04-004", 1], ["SD05-012", 0]] as [string, number][])("%s blocks an attack on a weakness", (no, gone) => {
    const s = hit(LV3, { field: [{ no, place: "FRONT" }] }, "WING_L");
    take(s, "block", no);
    passTurn(s);
    expect(side(s, 0).points).toBe(0);
    expect(numbers(side(s, 0).retreat)).toEqual(["SD03-013"]);
    expect(side(s, 1).retreat).toHaveLength(gone);
  });
});

describe("red cards", () => {
  describe.each(["LP01-002", "SD01-002"])("%s", (no) => {
    const field: Placed[] = [{ no, place: "BASE" }, { ...LV3, attached: ["SD06-014"] }, { no: "SD03-014", place: "WING_L" }];

    it("attaches from the field, retreats another attached card and boosts the host, once per turn", () => {
      const s = scene({ field }, {});
      expect(pow(s, 0, no)).toBe(2500);
      take(s, "efek", no);
      take(s, "", "SD03-013");
      expect(numbers(unitOf(s, 0, "SD03-013").attached)).toEqual([no]);
      expect([pow(s, 0, "SD03-013"), reach(s, 0, "SD03-013")]).toEqual([6000, 4]);
      expect(numbers(side(s, 0).retreat)).toEqual(["SD06-014"]);
      expect(offered(s, "efek", no)).toBeUndefined();
    });

    it("works in the opponent's Counter Step", () => {
      expect(offered(hit(LV4, { field: [{ no, place: "BASE" }, { no: "SD03-013", place: "BACK" }] }, "FRONT"), "efek", no)).toBeDefined();
    });

    it("can move from one host to another", () => {
      const s = scene({ field: [{ ...LV3, attached: [no] }, { no: "SD03-014", place: "WING_L" }] }, {});
      take(s, "efek", no);
      expect([pow(s, 0, "SD03-013"), pow(s, 0, "SD03-014")]).toEqual([3500, 4000]);
    });

    it("needs another character of its owner", () => {
      expect(offered(scene({ field: [{ no, place: "BASE" }, ...covered(1)] }, { field: [LV3] }), "efek", no)).toBeUndefined();
    });
  });

  const hourglassField: SideSpec = { field: [LV3, { no: "SD03-014", place: "BASE" }, ...covered(1)] };
  const hourglassFoes: SideSpec = { field: [LV4, { no: "SD03-008", place: "BACK" }] };

  it("LP01-006 retreats a BATTLE character, a face-up BASE character and an enemy of Lv5 or below", () => {
    const s = scene({ ...hourglassField, hand: ["LP01-006"] }, hourglassFoes);
    take(s, "efek", "LP01-006");
    expect(numbers(side(s, 0).retreat)).toEqual(["LP01-006", "SD03-013", "SD03-014"]);
    expect(numbers(side(s, 1).retreat)).toEqual(["SD03-012"]);
    expect(hiddenCards(s, 0)).toEqual([FILLER]);
  });

  it("SD01-006 may retreat a set card from BASE", () => {
    const s = scene({ ...hourglassField, hand: ["SD01-006"] }, hourglassFoes);
    take(s, "efek", "SD01-006");
    expect(offered(s, "", "SD03-014")).toBeDefined();
    take(s, "", FILLER);
    expect(numbers(side(s, 0).retreat)).toEqual(["SD01-006", FILLER, "SD03-013"].sort());
    expect(numbers(side(s, 1).retreat)).toEqual(["SD03-012"]);
  });

  it.each(["LP01-006", "SD01-006"])("%s still hits the enemy with an empty own field", (no) => {
    const s = scene({ hand: [no] }, hourglassFoes);
    take(s, "efek", no);
    expect(numbers(side(s, 0).retreat)).toEqual([no]);
    expect(numbers(side(s, 1).retreat)).toEqual(["SD03-012"]);
  });

  const attachTo = (field: Placed[], foe: Placed[]): Session => {
    const s = scene({ hand: ["SD01-010"], field }, { field: foe });
    take(s, "efek", "SD01-010");
    return s;
  };

  it("SD01-001 retreats every attached card to prune an enemy up to their total Lv", () => {
    const s = attachTo([{ no: "SD01-001", place: "FRONT", attached: ["SD06-014"] }], [LV4, { no: "SD03-008", place: "BACK" }, { no: "SD03-013", place: "BASE" }]);
    expect(prompts(s, "SD01-001")).toBe(true);
    take(s, "pakai");
    expect(numbers(side(s, 0).retreat)).toEqual(["SD01-010", "SD06-014"]);
    expect([offered(s, "", "SD03-008"), offered(s, "", "SD03-013") === undefined]).toEqual([undefined, false]);
    take(s, "", "SD03-012");
    expect(numbers(side(s, 1).void)).toEqual(["SD03-012"]);
  });

  it.each([
    ["no enemy of Lv5 or above in BATTLE", "FRONT", [LV4, { no: "SD03-008", place: "BASE" }]],
    ["this card in BASE", "BASE", [LV6]],
  ] as [string, Place, Placed[]][])("SD01-001 stays quiet with %s", (_label, place, foe) => {
    expect(idle(attachTo([{ no: "SD01-001", place }], foe))).toBe(true);
  });

  it("SD01-001 stays quiet when it is attached to another character itself", () => {
    const s = scene({ hand: ["SD01-010"], field: [{ ...LV3, attached: ["SD01-001"] }] }, { field: [LV6] });
    take(s, "efek", "SD01-010");
    expect(idle(s)).toBe(true);
  });

  it("SD01-003 cuts 1000 when the R of any own character rises, once per turn", () => {
    const s = scene({ field: [{ no: "SD01-003", place: "WING_L" }, LV3, { no: "SD02-008", place: "BASE" }, { no: "SD02-008", place: "BASE" }] }, { field: [LV4] });
    take(s, "efek", "SD02-008");
    take(s, "", "SD03-013");
    expect(pow(s, 1, "SD03-012")).toBe(4500);
    take(s, "efek", "SD02-008");
    take(s, "", "SD01-003");
    expect(pow(s, 1, "SD03-012")).toBe(4500);
  });

  it("SD01-003 counts a Power increase, and works only in BATTLE", () => {
    const after = (place: Place): number => {
      const s = scene({ hand: [FILLER], field: [{ no: "SD01-003", place }, { no: "SD05-013", place: "FRONT" }] }, { field: [LV4] });
      take(s, "efek", "SD05-013");
      take(s, "", "SD05-013");
      return pow(s, 1, "SD03-012");
    };
    expect([after("BACK"), after("BASE")]).toEqual([4500, 5500]);
  });

  it("SD01-004 gets 1000 per enemy in BATTLE only in the opponent's Battle Phase", () => {
    const crowd: Placed[] = [LV4, { no: "SD03-013", place: "BACK" }, { no: "SD03-014", place: "BASE" }];
    const guard: SideSpec = { field: [{ no: "SD01-004", place: "BACK" }] };
    expect(pow(attacking({ field: crowd }, guard), 1, "SD01-004")).toBe(4000);
    expect(pow(scene({ field: crowd }, guard), 1, "SD01-004")).toBe(2000);
    expect(pow(attacking(guard, { field: crowd }), 0, "SD01-004")).toBe(2000);
    expect(pow(attacking({ field: crowd }, { field: [{ no: "SD01-004", place: "BASE" }] }), 1, "SD01-004")).toBe(2000);
  });

  it.each([["SD01-007", 2], [FILLER, 0]] as [string, number][])("SD01-005 retreats 2 BASE cards, the second being %s, and draws %i", (no, drawn) => {
    const s = enter("SD01-005", "FRONT", { field: [...covered(1, "SD01-009"), ...covered(1, no)] });
    take(s, "pakai");
    take(s, "", "SD01-009");
    expect(numbers(side(s, 0).retreat)).toEqual(["SD01-009", no].sort());
    expect(side(s, 0).hand).toHaveLength(drawn);
  });

  it("SD01-005 needs 2 cards in BASE, and may pick itself there", () => {
    expect(idle(enter("SD01-005", "FRONT", { field: covered(1, "SD01-007") }))).toBe(true);
    expect(prompts(enter("SD01-005", "BASE", { field: covered(1, "SD01-007") }), "SD01-005")).toBe(true);
  });

  it("SD01-005 cannot retreat an own BASE character that Lv4 or below effects do not affect", () => {
    const immune: Placed = { no: "BP01-062", place: "BASE" };
    expect(idle(enter("SD01-005", "FRONT", { field: [immune, ...covered(1, "SD01-007")] }))).toBe(true);
    const s = enter("SD01-005", "FRONT", { field: [immune, ...covered(1, "SD01-007"), ...covered(1, "SD01-009")] });
    take(s, "pakai");
    expect(offered(s, "", "BP01-062")).toBeUndefined();
    take(s, "", "SD01-007");
    expect([onField(s, 0, "BP01-062"), side(s, 0).hand.length]).toEqual([true, 2]);
    expect(numbers(side(s, 0).retreat)).toEqual(["SD01-007", "SD01-009"]);
  });

  it("SD01-007 discards 1 to cut an enemy of Lv5 or below by 2000", () => {
    const s = enter("SD01-007", "BASE", { hand: [FILLER] }, hourglassFoes);
    take(s, "pakai");
    expect([pow(s, 1, "SD03-012"), pow(s, 1, "SD03-008")]).toEqual([3500, 6000]);
    expect(numbers(side(s, 0).retreat)).toEqual([FILLER]);
  });

  it("SD01-007 needs a card in HAND", () => {
    expect(idle(enter("SD01-007", "FRONT", {}, hourglassFoes))).toBe(true);
  });

  it("SD01-008 is Lv3 in HAND while nobody has a character of Lv4 or above", () => {
    const canCall = (mine: Placed[], foe: Placed[]): boolean => offered(scene({ hand: ["SD01-008"], field: mine }, { field: foe }), "panggil", "SD01-008") !== undefined;
    expect(canCall([], [])).toBe(true);
    expect(canCall(covered(1), [LV3, ...covered(1)])).toBe(true);
    expect(canCall([], [{ no: "SD03-012", place: "BASE" }])).toBe(false);
    expect(canCall([{ no: "SD03-012", place: "BASE" }], [])).toBe(false);
  });

  it("SD01-009 discards another card to attach from HAND", () => {
    const s = scene({ hand: ["SD01-009", FILLER], field: [LV3] }, {});
    take(s, "efek", "SD01-009");
    expect(numbers(unitOf(s, 0, "SD03-013").attached)).toEqual(["SD01-009"]);
    expect(numbers(side(s, 0).retreat)).toEqual([FILLER]);
    expect(offered(scene({ hand: ["SD01-009"], field: [LV3] }, {}), "efek", "SD01-009")).toBeUndefined();
  });

  it.each([
    ["after a fight", { no: "SD01-009", place: "FRONT" }, ["SD01-009", "SD03-012"]],
    ["together with its host", { no: "SD03-014", place: "FRONT", attached: ["SD01-009"] }, ["SD01-009", "SD03-012", "SD03-014"]],
  ] as [string, Placed, string[]][])("SD01-009 shows a set card and sets 2 of the same Lv %s", (_label, placed, left) => {
    const s = hit(LV4, { field: [placed, ...covered(1, "SD03-013")], retreat: ["SD06-016", "SD01-010", "SD03-012"] }, "FRONT");
    take(s, "", "SD06-016");
    if (offered(s, "", "SD01-010")) take(s, "", "SD01-010");
    expect(hiddenCards(s, 1)).toEqual(["SD01-010", "SD03-013", "SD06-016"]);
    expect(numbers(side(s, 1).retreat)).toEqual(left);
  });

  it("SD01-009 does nothing without a set card", () => {
    const s = hit(LV4, { field: [{ no: "SD01-009", place: "FRONT" }], retreat: ["SD06-004"] }, "FRONT");
    expect(numbers(side(s, 1).retreat)).toEqual(["SD01-009", "SD06-004"]);
  });

  it("SD01-010 attaches to a Human for R+1", () => {
    const s = attachTo([LV3, { no: "SD06-016", place: "WING_L" }], []);
    expect([reach(s, 0, "SD03-013"), reach(s, 0, "SD06-016")]).toEqual([3, 1]);
    expect(offered(scene({ hand: ["SD01-010"], field: [{ no: "SD06-016", place: "FRONT" }] }, { field: [LV3] }), "efek", "SD01-010")).toBeUndefined();
    expect(reach(scene({ field: [{ no: "SD01-010", place: "FRONT" }] }, {}), 0, "SD01-010")).toBe(1);
  });
});

describe("yellow cards", () => {
  it.each([[9, 2500], [8, 500]])("SD02-001 counts set cards, and shares with Lv1 Machines at %i yellow cards in RETREAT", (count, shared) => {
    const s = scene({ field: [{ no: "SD02-001", place: "FRONT" }, { no: "SD02-005", place: "WING_L" }, { no: "SD02-010", place: "WING_R" }, { no: "SD02-008", place: "BASE" }, ...covered(2)], retreat: repeat("SD02-015", count) }, {});
    expect([pow(s, 0, "SD02-001"), pow(s, 0, "SD02-005"), pow(s, 0, "SD02-010"), pow(s, 0, "SD02-008")]).toEqual([2500, shared, 1500, 500]);
  });

  it("SD02-001 does nothing in BASE", () => {
    expect(pow(scene({ field: [{ no: "SD02-001", place: "BASE" }, ...covered(2)] }, {}), 0, "SD02-001")).toBe(500);
  });

  it("SD02-002 gets R for each set card in BASE", () => {
    const at = (place: Place): number => reach(scene({ field: [{ no: "SD02-002", place }, { no: "SD02-008", place: "BASE" }, ...covered(2)] }, {}), 0, "SD02-002");
    expect([at("BACK"), at("BASE")]).toEqual([3, 1]);
  });

  it.each([
    ["a Machine", "SD02-005", "BACK", true],
    ["a Human", "SD03-014", "BACK", false],
    ["a Machine while it sits in BASE", "SD02-005", "BASE", false],
  ] as [string, string, Place, boolean][])("SD02-002 sees %s lose", (_label, loser, place, saved) => {
    const s = hit(LV4, { field: [{ no: "SD02-002", place }, { no: loser, place: "FRONT" }] }, "FRONT");
    expect(hiddenCards(s, 1)).toEqual(saved ? [loser] : []);
    expect(numbers(side(s, 1).retreat)).toEqual(saved ? [] : [loser]);
  });

  it.each([["FRONT", true], ["WING_L", false]] as [Place, boolean][])("SD02-003 on %s survives Both Lose: %s", (place, alive) => {
    const s = hit({ no: "SD02-003", place }, { field: [LV6] }, "FRONT");
    expect(onField(s, 0, "SD02-003")).toBe(alive);
    expect(numbers(side(s, 1).retreat)).toEqual(["SD03-008"]);
  });

  it("SD02-003 cuts only the enemy FRONT, only from BACK", () => {
    const powers = (place: Place): number[] => {
      const s = scene({ field: [{ no: "SD02-003", place }] }, { field: [LV4, { no: "SD03-013", place: "WING_L" }] });
      return [pow(s, 1, "SD03-012"), pow(s, 1, "SD03-013")];
    };
    expect([powers("BACK"), powers("WING_L")]).toEqual([[5000, 3500], [5500, 3500]]);
  });

  it("SD02-005 mills 3, draws 1 and covers itself, only in BASE", () => {
    const s = scene({ field: [{ no: "SD02-005", place: "BASE" }] }, {});
    take(s, "efek", "SD02-005");
    expect([side(s, 0).retreat.length, side(s, 0).hand.length, side(s, 0).deck.length]).toEqual([3, 1, 16]);
    expect(hiddenCards(s, 0)).toEqual(["SD02-005"]);
    expect(offered(scene({ field: [{ no: "SD02-005", place: "FRONT" }] }, {}), "efek", "SD02-005")).toBeUndefined();
  });

  const drones = ["SD02-005", "SD02-008", "SD02-010"];
  it("SD02-006 attaches 2 Lv1 Machines from RETREAT, then moves one to BASE once per turn", () => {
    const s = enter("SD02-006", "FRONT", { retreat: drones });
    take(s, "pakai");
    expect(offered(s, "", "SD02-010")).toBeUndefined();
    take(s, "", "SD02-005");
    expect(numbers(unitOf(s, 0, "SD02-006").attached)).toEqual(["SD02-005", "SD02-008"]);
    take(s, "efek", "SD02-006");
    take(s, "", "SD02-008");
    expect(unitOf(s, 0, "SD02-008")).toMatchObject({ place: "BASE", faceDown: false });
    expect(offered(s, "efek", "SD02-006")).toBeUndefined();
  });

  it("SD02-006 attaches nothing when called to BASE, and only releases Lv1 cards", () => {
    expect(idle(enter("SD02-006", "BASE", { retreat: drones }))).toBe(true);
    expect(offered(scene({ field: [{ no: "SD02-006", place: "FRONT", attached: ["SD06-014"] }] }, {}), "efek", "SD02-006")).toBeUndefined();
  });

  it("SD02-007 enters from HAND with 9 cards in RETREAT, all yellow", () => {
    const start = (retreat: string[]): Session => scene({ hand: ["SD02-007"], retreat }, {});
    const s = start(repeat("SD02-015", 9));
    take(s, "efek", "SD02-007");
    take(s, "FRONT");
    expect(unitOf(s, 0, "SD02-007").place).toBe("FRONT");
    expect(side(s, 0).hand).toHaveLength(0);
    expect(offered(start(repeat("SD02-015", 8)), "efek", "SD02-007")).toBeUndefined();
    expect(offered(start([...repeat("SD02-015", 9), FILLER]), "efek", "SD02-007")).toBeUndefined();
  });

  it("SD02-008 gives a BATTLE character R+1 and covers itself", () => {
    const s = scene({ field: [{ no: "SD02-008", place: "BASE" }, LV3] }, {});
    take(s, "efek", "SD02-008");
    expect(reach(s, 0, "SD03-013")).toBe(3);
    expect(hiddenCards(s, 0)).toEqual(["SD02-008"]);
    expect(offered(scene({ field: [{ no: "SD02-008", place: "FRONT" }] }, {}), "efek", "SD02-008")).toBeUndefined();
  });

  it("SD02-009 cuts an enemy in BATTLE by 1000 and covers itself", () => {
    const s = scene({ field: [{ no: "SD02-009", place: "BASE" }] }, { field: [LV4, { no: "SD03-013", place: "BASE" }] });
    take(s, "efek", "SD02-009");
    expect([pow(s, 1, "SD03-012"), pow(s, 1, "SD03-013")]).toEqual([4500, 3500]);
    expect(hiddenCards(s, 0)).toEqual(["SD02-009"]);
    expect(offered(scene({ field: [{ no: "SD02-009", place: "FRONT" }] }, { field: [LV4] }), "efek", "SD02-009")).toBeUndefined();
  });

  it.each([["SD02-010", "FRONT", true], ["SD02-010", "BASE", false], ["SD02-015", "FRONT", true], ["SD02-015", "BASE", true]] as [string, Place, boolean][])(
    "%s called to %s returns a Lv1 Machine to BASE: %s",
    (no, place, works) => {
      const s = enter(no, place, { retreat: ["SD02-005", "LP01-031"] });
      expect(onField(s, 0, "SD02-005")).toBe(works);
      if (works) expect(unitOf(s, 0, "SD02-005").place).toBe("BASE");
      expect(onField(s, 0, "LP01-031")).toBe(false);
    },
  );

  const thorWatches = (loser: string, place: Place = "BACK"): Session =>
    hit(LV6, { field: [{ no: "SD02-011", place }, { no: loser, place: "FRONT" }, ...covered(1, "SD06-016"), ...covered(1, "SD06-014")] }, "FRONT");

  it.each([["SD06-016", true], ["SD06-014", false]] as [string, boolean][])("SD02-011 shows set card %s after a Lv3 loss, flipped: %s", (shown, flipped) => {
    const s = thorWatches("SD03-013");
    take(s, "", shown);
    expect(onField(s, 1, shown)).toBe(flipped);
    expect(hiddenCards(s, 1)).toHaveLength(flipped ? 1 : 2);
  });

  it("SD02-011 ignores a Lv4 loser, and a loss while it is not on BACK", () => {
    expect(prompts(thorWatches("SD03-012"), "SD02-011")).toBe(false);
    expect(hiddenCards(thorWatches("SD03-012"), 1)).toHaveLength(2);
    expect(hiddenCards(thorWatches("SD03-013", "WING_L"), 1)).toHaveLength(2);
  });

  it("SD02-011 counts Both Lose for a character that stays on the field", () => {
    const s = hit({ no: "SD05-003", place: "FRONT" }, { field: [LV3] }, "FRONT", { field: [{ no: "SD02-011", place: "BACK" }, ...covered(1, "SD06-016")] });
    expect([onField(s, 0, "SD05-003"), onField(s, 0, "SD06-016")]).toEqual([true, true]);
  });
});

describe("blue cards", () => {
  describe.each(["LP01-039", "SD03-003"])("%s", (no) => {
    it("places an Avengers card from HAND after its move and retreats", () => {
      const s = scene({ hand: ["SD03-014", "SD06-016"], field: [{ no, place: "FRONT" }] }, {});
      take(s, "pindah", no, "BASE");
      expect(prompts(s, no)).toBe(true);
      take(s, "pakai");
      expect(options(s).some((o) => o.id === "BASE")).toBe(false);
      take(s, "FRONT");
      expect(unitOf(s, 0, "SD03-014").place).toBe("FRONT");
      expect(numbers(side(s, 0).retreat)).toEqual([no]);
    });

    it("needs an Avengers card, and ignores the move of its host", () => {
      const s = scene({ hand: ["SD06-016"], field: [{ no, place: "FRONT" }] }, {});
      take(s, "pindah", no, "BASE");
      expect(idle(s)).toBe(true);
      const under = scene({ hand: ["SD03-014"], field: [{ ...LV3, attached: [no] }] }, {});
      take(under, "pindah", "SD03-013", "BASE");
      expect(idle(under)).toBe(true);
    });
  });

  it("SD03-004 gets R+2 on BACK and Lv+1 in BASE", () => {
    const stats = (place: Place): number[] => {
      const s = scene({ field: [{ no: "SD03-004", place }] }, {});
      return [reach(s, 0, "SD03-004"), lv(s, 0, "SD03-004")];
    };
    expect([stats("BACK"), stats("BASE"), stats("FRONT")]).toEqual([[3, 3], [1, 4], [1, 3]]);
  });

  it("SD03-005 returns a set card to HAND after its move, once per turn", () => {
    const s = scene({ field: [{ no: "SD03-005", place: "FRONT" }, { no: "SD04-007", place: "WING_L" }, ...covered(1, "SD06-016"), ...covered(1, "SD06-014")] }, {});
    take(s, "pindah", "SD03-005", "BASE");
    take(s, "pakai");
    take(s, "", "SD06-016");
    expect(numbers(side(s, 0).hand)).toEqual(["SD06-016"]);
    take(s, "efek", "SD04-007");
    take(s, "", "SD03-005");
    take(s, "FRONT");
    expect(idle(s)).toBe(true);
    expect(side(s, 0).hand).toHaveLength(1);
  });

  it("SD03-005 needs a set card", () => {
    const s = scene({ field: [{ no: "SD03-005", place: "FRONT" }, { no: "SD06-016", place: "BASE" }] }, {});
    take(s, "pindah", "SD03-005", "BASE");
    expect(idle(s)).toBe(true);
  });

  it.each([[0, 3], [5, 1]])("SD03-007 prunes itself after its move with %i set cards and sets %i more", (before, added) => {
    const s = scene({ field: [{ no: "SD03-007", place: "FRONT" }, ...covered(before)] }, {});
    take(s, "pindah", "SD03-007", "BASE");
    take(s, "pakai");
    expect(numbers(side(s, 0).void)).toEqual(["SD03-007"]);
    expect(hiddenCards(s, 0)).toHaveLength(before + added);
    expect(side(s, 0).deck).toHaveLength(20 - added);
  });

  it("SD03-009 swaps places with the winner", () => {
    const s = hit(LV4, { field: [{ no: "SD06-016", place: "FRONT" }] }, "FRONT", { field: [{ no: "SD03-009", place: "BASE" }] });
    expect(prompts(s, "SD03-009")).toBe(true);
    take(s, "pakai");
    expect([unitOf(s, 0, "SD03-009").place, unitOf(s, 0, "SD03-012").place]).toEqual(["FRONT", "BASE"]);
  });

  it("SD03-009 swaps with its host when the host wins", () => {
    const s = hit({ ...LV4, attached: ["SD03-009"] }, { field: [{ no: "SD06-016", place: "FRONT" }] }, "FRONT");
    take(s, "pakai");
    expect(unitOf(s, 0, "SD03-009")).toMatchObject({ place: "FRONT", attached: [{ no: "SD03-012" }] });
  });

  it("SD03-009 ignores its own win and the opponent's win", () => {
    expect(decision(hit({ no: "SD03-009", place: "FRONT" }, { field: [{ no: "SD06-014", place: "FRONT" }] }, "FRONT"))?.kind).not.toBe("optional");
    expect(decision(hit(LV4, { field: [{ no: "SD06-016", place: "FRONT" }, { no: "SD03-009", place: "BASE" }] }, "FRONT"))?.kind).not.toBe("optional");
  });

  it("SD03-010 enters BATTLE from HAND when an enemy Lv6 enters the field", () => {
    const s = enter("SD03-008", "BASE", {}, { hand: ["SD03-010"] });
    expect(prompts(s, "SD03-010")).toBe(true);
    take(s, "pakai");
    expect(options(s).some((o) => o.id === "BASE")).toBe(false);
    take(s, "FRONT");
    expect(unitOf(s, 1, "SD03-010").place).toBe("FRONT");
  });

  it("SD03-010 ignores an enemy Lv4 and its owner's own Lv6", () => {
    expect(idle(enter("SD03-012", "FRONT", {}, { hand: ["SD03-010"] }))).toBe(true);
    expect(idle(enter("SD03-008", "FRONT", { hand: ["SD03-010"] }))).toBe(true);
  });
});

describe("green cards", () => {
  it.each(["LP01-056", "SD04-002"])("%s mills 2 and cuts 1000 per Lv milled", (no) => {
    const s = enter(no, "BASE", { deck: ["SD03-014", "SD06-014", ...repeat(FILLER, 18)] }, { field: [LV6] });
    expect(pow(s, 1, "SD03-008")).toBe(1000);
    expect(side(s, 0).deck).toHaveLength(18);
    expect(side(s, 0).retreat.map((c) => c.no)).toEqual(expect.arrayContaining(["SD03-014", "SD06-014"]));
  });

  it("SD04-001 attaches to an attacking Human, whose R becomes 0", () => {
    const s = hit({ no: "SD03-013", place: "WING_L" }, { hand: ["SD04-001"] }, "FRONT");
    take(s, "efek", "SD04-001");
    expect([reach(s, 0, "SD03-013"), pow(s, 0, "SD03-013"), side(s, 0).points]).toEqual([0, 4500, 0]);
    expect(numbers(unitOf(s, 0, "SD03-013").attached)).toEqual(["SD04-001"]);
  });

  it("SD04-001 may also attach to an own Human, never to others", () => {
    const s = scene({ hand: ["SD04-001"], field: [LV3] }, { field: [LV4, { no: "SD06-016", place: "BACK" }] });
    take(s, "efek", "SD04-001");
    expect([offered(s, "", "SD03-013") !== undefined, offered(s, "", "SD03-012") !== undefined, offered(s, "", "SD06-016")]).toEqual([true, true, undefined]);
    expect(offered(scene({ hand: ["SD04-001"] }, { field: [{ no: "SD06-016", place: "BACK" }] }), "efek", "SD04-001")).toBeUndefined();
  });

  it("SD04-003 prunes itself and returns the highest own and the lowest enemy character", () => {
    const s = hit(LV6, { field: [{ no: "SD04-003", place: "FRONT" }, { no: "LP01-048", place: "WING_L" }, { no: "SD03-013", place: "BACK" }] }, "FRONT", {
      field: [{ no: "SD03-014", place: "BACK" }, { no: "SD06-014", place: "WING_L" }, { no: "SD02-005", place: "BASE" }],
    });
    expect(numbers(side(s, 1).void)).toEqual(["SD04-003"]);
    expect(numbers(side(s, 1).hand).filter((no) => no !== FILLER)).toEqual(["LP01-048"]);
    expect(numbers(side(s, 0).hand)).toEqual(["SD06-014"]);
  });

  it("SD04-003 does nothing when it is discarded from the deck", () => {
    expect(numbers(side(millWith("SD04-003"), 0).void)).toEqual([]);
  });

  it("SD04-005 prunes itself to give a character of Lv3 or below AIR STRIKE", () => {
    const s = hit({ no: "SD04-005", place: "FRONT" }, { field: [LV6] }, "FRONT", { field: [{ no: "SD03-013", place: "WING_L" }, { no: "SD03-012", place: "WING_R" }] });
    expect(numbers(side(s, 0).void)).toEqual(["SD04-005"]);
    expect(offered(s, "serang", "SD03-012", "FRONT:air")).toBeUndefined();
    take(s, "serang", "SD03-013", "FRONT:air");
    expect(side(s, 0).points).toBe(1);
    expect(onField(s, 1, "SD03-008")).toBe(true);
  });

  it.each([["SD03-013", 2], ["SD06-016", 0]] as [string, number][])("SD04-006 moves with %s on the field and ends with %i cards in HAND", (no, held) => {
    const s = scene({ field: [{ no: "SD04-006", place: "FRONT" }, { no, place: "BASE" }] }, {});
    take(s, "pindah", "SD04-006", "BASE");
    expect(side(s, 0).hand).toHaveLength(held);
    expect(onField(s, 0, no)).toBe(held === 0);
  });

  it("SD04-007 moves a character placed this turn, once per turn", () => {
    const s = scene({ field: [{ no: "SD04-007", place: "BASE" }, { no: "SD03-013", place: "BASE", placedTurn: 3 }] }, {});
    take(s, "efek", "SD04-007");
    take(s, "", "SD03-013");
    take(s, "FRONT");
    expect(unitOf(s, 0, "SD03-013").place).toBe("FRONT");
    expect(offered(s, "efek", "SD04-007")).toBeUndefined();
  });

  it("SD04-007 has nobody to move into a full BASE", () => {
    expect(offered(scene({ field: [{ no: "SD04-007", place: "FRONT" }, ...covered(6)] }, {}), "efek", "SD04-007")).toBeUndefined();
  });

  it("SD04-008 sets the top 2 cards when an effect discards it", () => {
    const s = millWith("SD04-008");
    expect(hiddenCards(s, 0)).toHaveLength(2);
    expect(side(s, 0).deck).toHaveLength(15);
    expect(hiddenCards(hit(LV6, { field: [{ no: "SD04-008", place: "BACK" }, { no: "SD04-008", place: "FRONT" }] }, "FRONT"), 1)).toEqual([]);
  });

  it("SD04-009 enters the field when an effect discards it, and the opponent sets 1 card", () => {
    const s = millWith("SD04-009");
    expect(prompts(s, "SD04-009")).toBe(true);
    take(s, "pakai");
    take(s, "FRONT");
    expect(unitOf(s, 0, "SD04-009").place).toBe("FRONT");
    expect([hiddenCards(s, 0).length, hiddenCards(s, 1).length, side(s, 1).deck.length]).toEqual([0, 1, 19]);
  });

  it("SD04-009 stays in RETREAT after a lost fight", () => {
    const s = hit(LV4, { field: [{ no: "SD04-009", place: "FRONT" }] }, "FRONT");
    expect(numbers(side(s, 1).retreat)).toEqual(["SD04-009"]);
    expect(decision(s)?.kind).not.toBe("optional");
  });

  it("SD04-011 changes the R of a BATTLE character to 2, once per turn, only from BATTLE", () => {
    const s = scene({ field: [{ no: "SD04-011", place: "BACK" }, { no: "SD06-014", place: "FRONT" }] }, {});
    take(s, "efek", "SD04-011");
    take(s, "", "SD06-014");
    expect([reach(s, 0, "SD06-014"), reach(s, 0, "SD04-011")]).toEqual([2, 1]);
    expect(offered(s, "efek", "SD04-011")).toBeUndefined();
    expect(offered(scene({ field: [{ no: "SD04-011", place: "BASE" }, LV3] }, {}), "efek", "SD04-011")).toBeUndefined();
  });
});

describe("orange cards", () => {
  it.each([
    ["BACK", "SD03-013", ["SD03-013"], 1],
    ["BACK", "SD03-012", [], 0],
    ["FRONT", "SD03-013", [], 0],
  ] as [Place, string, string[], number][])("SD05-001 on %s ends its turn against %s in BASE", (place, no, gone, drawn) => {
    const s = scene({ field: [{ no: "SD05-001", place }] }, { field: [{ no, place: "BASE" }, { no: "SD06-014", place: "FRONT" }] });
    passTurn(s);
    expect(numbers(side(s, 1).retreat)).toEqual(gone);
    expect(side(s, 0).hand).toHaveLength(drawn);
  });

  it("SD05-002 prunes itself and an enemy of equal or lower Power anywhere on the field", () => {
    const s = scene({ field: [{ no: "SD05-002", place: "FRONT" }] }, { field: [{ no: "SD03-008", place: "BASE" }, { ...LV3, attached: ["SD01-002", "SD01-002"] }] });
    expect(pow(s, 1, "SD03-013")).toBe(8500);
    take(s, "efek", "SD05-002");
    expect(numbers(side(s, 0).void)).toEqual(["SD05-002"]);
    expect(numbers(side(s, 1).void)).toEqual(["SD03-008"]);
  });

  it("SD05-002 works in the Counter Step, not from BASE", () => {
    expect(offered(hit(LV4, { field: [{ no: "SD05-002", place: "BACK" }] }, "FRONT"), "efek", "SD05-002")).toBeDefined();
    expect(offered(scene({ field: [{ no: "SD05-002", place: "BASE" }] }, { field: [LV3] }), "efek", "SD05-002")).toBeUndefined();
  });

  it("SD05-003 survives Both Lose only in its own turn", () => {
    const ancient: Placed = { no: "SD05-003", place: "FRONT" };
    const mine = hit(ancient, { field: [LV3] }, "FRONT");
    expect([onField(mine, 0, "SD05-003"), onField(mine, 1, "SD03-013")]).toEqual([true, false]);
    const theirs = hit(LV3, { field: [ancient] }, "FRONT");
    expect([onField(theirs, 1, "SD05-003"), onField(theirs, 0, "SD03-013")]).toEqual([false, false]);
  });

  it.each([["SD03-008", true], ["SD03-012", false]] as [string, boolean][])("SD05-003 discards 2 after %s enters and places a Lv6: %s", (no, works) => {
    const s = enter(no, "FRONT", {}, { hand: [FILLER, FILLER], field: [{ no: "SD05-003", place: "BASE" }], retreat: ["SD05-012", "LP01-012"] });
    expect(prompts(s, "SD05-003")).toBe(true);
    take(s, "pakai");
    if (works) take(s, "FRONT");
    expect(side(s, 1).hand).toHaveLength(0);
    expect(onField(s, 1, "SD05-012")).toBe(works);
    expect(onField(s, 1, "LP01-012")).toBe(false);
  });

  it("SD05-003 needs 2 cards in HAND and an enemy newcomer", () => {
    const field: Placed[] = [{ no: "SD05-003", place: "BASE" }];
    expect(idle(enter("SD03-014", "FRONT", {}, { hand: [FILLER], field }))).toBe(true);
    expect(idle(enter("SD03-014", "FRONT", { hand: [FILLER, FILLER], field }))).toBe(true);
  });

  it("SD05-004 mills 1, places an orange Human of Lv3 or below and retreats", () => {
    const s = enter("SD05-004", "FRONT", { retreat: ["SD05-003", "SD05-010", "SD03-014"] });
    take(s, "pakai");
    take(s, "WING_L");
    expect(unitOf(s, 0, "SD05-003").place).toBe("WING_L");
    expect(numbers(side(s, 0).retreat)).toEqual([FILLER, "SD03-014", "SD05-004", "SD05-010"]);
  });

  it("SD05-004 may be left alone", () => {
    const s = enter("SD05-004", "FRONT", { retreat: ["SD05-003"] });
    take(s, "lewat");
    expect([onField(s, 0, "SD05-004"), side(s, 0).deck.length]).toEqual([true, 20]);
  });

  it("SD05-005 places 1 of the top 3 cards and discards the rest", () => {
    const s = enter("SD05-005", "FRONT", { deck: ["SD05-015", "SD05-013", "SD05-014", ...repeat(FILLER, 10)] });
    expect(offered(s, "", "SD05-014")).toBeUndefined();
    take(s, "", "SD05-015");
    take(s, "WING_L");
    expect(unitOf(s, 0, "SD05-015").place).toBe("WING_L");
    expect(numbers(side(s, 0).retreat)).toEqual(["SD05-013", "SD05-014"]);
    expect(side(s, 0).deck).toHaveLength(10);
  });

  it("SD05-005 discards all 3 cards without a match", () => {
    const s = enter("SD05-005", "FRONT");
    expect([side(s, 0).retreat.length, side(s, 0).deck.length, idle(s)]).toEqual([3, 17, true]);
  });

  it("SD05-006 discards itself to return an orange Lv3 Human or Asgard", () => {
    const s = scene({ hand: ["SD05-006"], retreat: ["SD05-015", "SD05-014", "SD03-013"] }, {});
    take(s, "efek", "SD05-006");
    expect(numbers(side(s, 0).hand)).toEqual(["SD05-015"]);
    expect(numbers(side(s, 0).retreat)).toEqual(["SD03-013", "SD05-006", "SD05-014"]);
  });

  it("SD05-007 cannot attack until it discards 1 card to lose its effects", () => {
    const toAttack = (s: Session): Session => {
      take(s, "selesai");
      take(s, "tetap");
      return s;
    };
    const start = (): Session => scene({ hand: [FILLER], field: [{ no: "SD05-007", place: "FRONT" }, { no: "SD03-013", place: "BASE" }] }, {});
    expect(decision(toAttack(start()))?.kind).not.toBe("attack");
    const s = start();
    take(s, "efek", "SD05-007");
    expect(numbers(side(s, 0).retreat)).toEqual([FILLER]);
    expect(offered(toAttack(s), "serang", "SD05-007")).toBeDefined();
    expect(offered(scene({ field: [{ no: "SD05-007", place: "FRONT" }] }, {}), "efek", "SD05-007")).toBeUndefined();
  });

  it("SD05-008 returns a Human to the bottom of the deck when an orange character enters, once per turn", () => {
    const s = scene({ hand: ["SD05-015", "SD05-013"], field: [{ no: "SD05-008", place: "BASE" }], retreat: ["SD03-013", "SD03-013", "SD06-016"] }, {});
    take(s, "panggil", "SD05-015");
    take(s, "FRONT");
    take(s, "pakai");
    expect(side(s, 0).deck.at(-1)?.no).toBe("SD03-013");
    expect(numbers(side(s, 0).retreat)).toEqual(["SD03-013", "SD06-016"]);
    take(s, "panggil", "SD05-013");
    take(s, "BACK");
    expect(idle(s)).toBe(true);
  });

  it("SD05-008 counts itself, but no other colour and no enemy", () => {
    const watcher: SideSpec = { field: [{ no: "SD05-008", place: "BASE" }], retreat: ["SD03-013"] };
    expect(prompts(enter("SD05-008", "FRONT", { retreat: ["SD03-013"] }), "SD05-008")).toBe(true);
    expect(idle(enter("SD03-014", "FRONT", watcher))).toBe(true);
    expect(idle(enter("SD05-015", "FRONT", {}, watcher))).toBe(true);
  });

  it("SD05-009 may mill 1 when it enters", () => {
    const s = enter("SD05-009", "BASE");
    take(s, "pakai");
    expect(side(s, 0).retreat).toHaveLength(1);
  });

  const endTurn = (s: Session, no: string): boolean => {
    const { turn } = s.game.state;
    while (s.game.state.turn === turn && !prompts(s, no)) {
      const pass = options(s).find((o) => PASSES.includes(o.id)) ?? options(s)[0];
      if (!pass) throw new Error("Nothing to pass with");
      choose(s, pass.id);
    }
    return prompts(s, no);
  };

  it("SD05-009 retreats at the end of the opponent's turn to retreat a Lv3 in BATTLE", () => {
    const s = scene({ field: [LV3, { no: "SD06-014", place: "BACK" }, { no: "SD03-012", place: "WING_L" }] }, { field: [{ no: "SD05-009", place: "BASE" }] });
    expect(endTurn(s, "SD05-009")).toBe(true);
    take(s, "pakai");
    expect(numbers(side(s, 0).retreat)).toEqual(["SD03-013"]);
    expect(numbers(side(s, 1).retreat)).toEqual(["SD05-009"]);
  });

  it("SD05-009 stays quiet at the end of its own turn", () => {
    expect(endTurn(scene({ field: [{ no: "SD05-009", place: "BASE" }] }, { field: [LV3] }), "SD05-009")).toBe(false);
  });

  it.each([[0, "BASE"], [6, "RETREAT"]] as [number, string][])("SD05-010 mills 1 and moves an enemy of Lv3 or below with %i cards in BASE to %s", (full, landed) => {
    const s = enter("SD05-010", "FRONT", {}, { field: [LV4, { no: "SD03-013", place: "BACK" }, ...covered(full)] });
    take(s, "pakai");
    expect(side(s, 0).retreat).toHaveLength(1);
    const moved = side(s, 1).units.find((u) => u.card.no === "SD03-013" && !u.faceDown);
    expect(moved?.place ?? "RETREAT").toBe(landed);
    expect(unitOf(s, 1, "SD03-012").place).toBe("FRONT");
  });

  it("SD05-011 discards 1 to move an enemy WING of any Lv to BASE", () => {
    const foe: SideSpec = { field: [LV4, { no: "SD03-008", place: "WING_R" }] };
    const s = enter("SD05-011", "FRONT", { hand: [FILLER] }, foe);
    take(s, "pakai");
    expect([unitOf(s, 1, "SD03-008").place, unitOf(s, 1, "SD03-012").place]).toEqual(["BASE", "FRONT"]);
    expect(numbers(side(s, 0).retreat)).toEqual([FILLER]);
    expect(idle(enter("SD05-011", "FRONT", {}, foe))).toBe(true);
  });

  it("SD05-012 cannot be called and goes back to the top of the deck", () => {
    const s = scene({ hand: ["SD05-012"], field: covered(6) }, {});
    expect(offered(s, "panggil", "SD05-012")).toBeUndefined();
    take(s, "efek", "SD05-012");
    expect([side(s, 0).deck[0]?.no, side(s, 0).hand.length]).toEqual(["SD05-012", 0]);
  });

  it("SD05-012 counts as revealing a card in HAND", () => {
    const s = scene({ hand: ["SD05-012"], field: [{ no: "BP02-081", place: "BASE" }] }, { hand: [FILLER] });
    take(s, "efek", "SD05-012");
    expect(numbers(side(s, 0).hand)).toEqual(["SD05-012"]);
  });

  it.each([["SD05-013", 4000, 2], ["SD03-013", 4500, 3]] as [string, number, number][])("SD05-013 boosts %s to Power %i and R%i, once per turn", (no, power, range) => {
    const s = scene({ hand: [FILLER, FILLER], field: [{ no: "SD05-013", place: "FRONT" }, { no: "SD03-013", place: "BASE" }] }, {});
    take(s, "efek", "SD05-013");
    take(s, "", no);
    expect([pow(s, 0, no), reach(s, 0, no), side(s, 0).hand.length]).toEqual([power, range, 1]);
    expect(offered(s, "efek", "SD05-013")).toBeUndefined();
  });

  it.each(["SD05-013", "SD05-014", "SD05-015"])("%s needs a card in HAND and a place in BATTLE", (no) => {
    expect(offered(scene({ field: [{ no, place: "FRONT" }] }, { field: [LV3] }), "efek", no)).toBeUndefined();
    expect(offered(scene({ hand: [FILLER], field: [{ no, place: "BASE" }] }, { field: [LV3] }), "efek", no)).toBeUndefined();
  });

  it("SD05-014 discards 1 to move an enemy of its Power or below to BASE", () => {
    const s = scene({ hand: [FILLER], field: [{ no: "SD05-014", place: "BACK" }] }, { field: [LV4, { no: "SD03-013", place: "WING_L" }] });
    take(s, "efek", "SD05-014");
    expect([unitOf(s, 1, "SD03-013").place, unitOf(s, 1, "SD03-012").place]).toEqual(["BASE", "FRONT"]);
    expect(numbers(side(s, 0).retreat)).toEqual([FILLER]);
  });

  it("SD05-015 discards 1 to cut an enemy by 1000, once per turn", () => {
    const s = scene({ hand: [FILLER, FILLER], field: [{ no: "SD05-015", place: "BACK" }] }, { field: [LV4] });
    take(s, "efek", "SD05-015");
    expect([pow(s, 1, "SD03-012"), side(s, 0).hand.length]).toEqual([4500, 1]);
    expect(offered(s, "efek", "SD05-015")).toBeUndefined();
  });

  it("SD05-016 gets Power+2000 with exactly 1 attached card, in its own turn, in BATTLE", () => {
    const hela = (count: number, place: Place = "FRONT"): SideSpec => ({ field: [{ no: "SD05-016", place, attached: repeat(FILLER, count) }] });
    expect([0, 1, 2].map((n) => pow(scene(hela(n), {}), 0, "SD05-016"))).toEqual([4000, 6000, 4000]);
    expect(pow(scene({}, hela(1)), 1, "SD05-016")).toBe(4000);
    expect(pow(scene(hela(1, "BASE"), {}), 0, "SD05-016")).toBe(4000);
  });

  it("SD05-016 mills 1 to attach an Asgard character from RETREAT", () => {
    const s = enter("SD05-016", "FRONT", { retreat: ["SD05-015"] });
    take(s, "pakai");
    expect(numbers(unitOf(s, 0, "SD05-016").attached)).toEqual(["SD05-015"]);
    expect(pow(s, 0, "SD05-016")).toBe(6000);
    expect(side(s, 0).deck).toHaveLength(19);
  });

  it("SD05-017 places a Hela from RETREAT when an effect discards it, itself included", () => {
    const s = millWith("SD05-017", { retreat: ["SD05-016", "SD05-015"] });
    take(s, "pakai");
    expect([offered(s, "", "SD05-017") !== undefined, offered(s, "", "SD05-015")]).toEqual([true, undefined]);
    take(s, "", "SD05-016");
    take(s, "BASE");
    expect(unitOf(s, 0, "SD05-016").place).toBe("BASE");
  });

  it("SD05-018 places an Asgard character from RETREAT when an effect discards it", () => {
    const s = millWith("SD05-018", { retreat: ["SD05-014", "SD05-016"] });
    take(s, "pakai");
    take(s, "BASE");
    expect(unitOf(s, 0, "SD05-014").place).toBe("BASE");
    expect(idle(millWith("SD05-018", { retreat: ["SD05-016"] }))).toBe(true);
  });

  it.each(["SD05-017", "SD05-018"])("%s stays quiet after a lost fight", (no) => {
    expect(decision(hit(LV6, { field: [{ no, place: "FRONT" }], retreat: ["SD05-014", "SD05-016"] }, "FRONT"))?.kind).not.toBe("optional");
  });
});

describe("purple cards", () => {
  const PURPLE = "BP02-098";
  const CABAL = "SD06-016";

  it.each([["FRONT", ["SD03-012"]], ["WING_L", []]] as [Place, string[]][])("SD06-002 called to %s retreats a wounded enemy of Lv5 or below", (place, gone) => {
    const s = enter("SD06-002", place, { field: [{ no: "SD02-003", place: "BACK" }], retreat: [PURPLE] }, { field: [LV4, { no: "SD03-013", place: "WING_L" }] });
    take(s, "pakai");
    expect(numbers(side(s, 0).void)).toEqual([PURPLE]);
    expect(numbers(side(s, 1).retreat)).toEqual(gone);
  });

  it("SD06-002 spares an unhurt enemy and a wounded Lv6", () => {
    const spared = (cutter: Placed[], foe: Placed): string[] => {
      const s = enter("SD06-002", "FRONT", { field: cutter, retreat: [PURPLE] }, { field: [foe] });
      take(s, "pakai");
      return numbers(side(s, 1).retreat);
    };
    expect(spared([], LV4)).toEqual([]);
    expect(spared([{ no: "SD02-003", place: "BACK" }], LV6)).toEqual([]);
  });

  it.each([["FRONT", ["BP02-071"]], ["BACK", []]] as [Place, string[]][])("SD06-003 called to %s retreats an enemy with R0", (place, gone) => {
    const s = enter("SD06-003", place, { retreat: [PURPLE] }, { field: [LV4, { no: "BP02-071", place: "BACK" }] });
    take(s, "pakai");
    expect(numbers(side(s, 0).void)).toEqual([PURPLE]);
    expect(numbers(side(s, 1).retreat)).toEqual(gone);
  });

  it("SD06-005 gains the Power of 1 own BATTLE character, or of all of them on FRONT", () => {
    const start = (place: Place): Session => {
      const s = enter("SD06-005", place, { field: [{ no: "SD03-013", place: "WING_L" }, { no: "SD03-014", place: "WING_R" }, { no: "SD06-014", place: "BASE" }], retreat: [PURPLE] });
      take(s, "pakai");
      return s;
    };
    const back = start("BACK");
    take(back, "", "SD03-013");
    expect(pow(back, 0, "SD06-005")).toBe(4500);
    expect(pow(start("FRONT"), 0, "SD06-005")).toBe(1000 + 1000 + 3500 + 1500);
  });

  it.each([["FRONT", 1], ["WING_L", 2]] as [Place, number][])("SD06-006 called to %s leaves an R3 enemy at R%i", (place, left) => {
    const s = enter("SD06-006", place, { retreat: [PURPLE] }, { field: [{ no: "SD06-014", place: "BACK" }] });
    take(s, "pakai");
    expect(reach(s, 1, "SD06-014")).toBe(left);
  });

  it.each(["SD06-002", "SD06-003", "SD06-005", "SD06-006"])("%s needs a purple card in RETREAT and a place in BATTLE", (no) => {
    expect(idle(enter(no, "FRONT", { retreat: [FILLER] }, { field: [LV4] }))).toBe(true);
    expect(idle(enter(no, "BASE", { retreat: [PURPLE] }, { field: [LV4] }))).toBe(true);
  });

  it("SD06-007 prunes a The Cabal card to prune a card in the enemy RETREAT", () => {
    const s = enter("SD06-007", "FRONT", { retreat: [CABAL, FILLER] }, { retreat: ["SD03-013"] });
    take(s, "pakai");
    expect([numbers(side(s, 0).void), numbers(side(s, 1).void), numbers(side(s, 0).retreat)]).toEqual([[CABAL], ["SD03-013"], [FILLER]]);
  });

  const fuelThatStaysQuiet = "SD06-011";
  it("SD06-009 prunes a The Cabal card to draw 1", () => {
    const s = enter("SD06-009", "BACK", { retreat: [fuelThatStaysQuiet] });
    take(s, "pakai");
    expect([numbers(side(s, 0).void), side(s, 0).hand.length]).toEqual([[fuelThatStaysQuiet], 1]);
  });

  it("SD06-010 prunes a The Cabal card to return a Black Order card with another name", () => {
    const s = enter("SD06-010", "WING_L", { retreat: [fuelThatStaysQuiet, "SD06-010", "SD06-009", FILLER] });
    take(s, "pakai");
    expect(numbers(side(s, 0).hand)).toEqual(["SD06-009"]);
    expect(numbers(side(s, 0).retreat)).toEqual([FILLER, "SD06-010"]);
  });

  it.each(["SD06-007", "SD06-009", "SD06-010"])("%s needs a The Cabal card in RETREAT and a place in BATTLE", (no) => {
    expect(idle(enter(no, "FRONT", { retreat: ["SD06-004"] }, { retreat: [FILLER] }))).toBe(true);
    expect(idle(enter(no, "BASE", { retreat: [fuelThatStaysQuiet] }, { retreat: [FILLER] }))).toBe(true);
  });

  it.each([["WING_L", true], ["BASE", false]] as [Place, boolean][])("SD06-013 in %s gives Lv4 Black Order cards in HAND COUNTER: %s", (place, works) => {
    const s = hit(LV4, { hand: ["SD06-004", "SD06-009", "SD03-012"], field: [{ no: "SD06-013", place }, { no: "SD04-007", place: "BACK" }, { no: "SD05-002", place: "WING_R" }, ...covered(4)] }, "FRONT");
    expect(offered(s, "counter", "SD06-004") !== undefined).toBe(works);
    expect([offered(s, "counter", "SD06-009"), offered(s, "counter", "SD03-012")]).toEqual([undefined, undefined]);
  });

  it("SD06-013 gives COUNTER only in the opponent's turn", () => {
    const s = hit(LV4, { field: [{ no: "SD03-013", place: "BACK" }, { no: "SD05-002", place: "BASE" }] }, "FRONT", { hand: ["SD06-004"], field: [{ no: "SD06-013", place: "WING_L" }, ...covered(4)] });
    while (decision(s)?.kind === "counter") {
      expect(offered(s, "counter", "SD06-004")).toBeUndefined();
      take(s, "lewat");
    }
  });

  it("SD06-013 in BASE gives the own FRONT character R+1", () => {
    const ranges = (place: Place): number[] => {
      const s = scene({ field: [{ no: "SD06-013", place }, LV3, { no: "SD03-012", place: "WING_L" }] }, { field: [LV4] });
      return [reach(s, 0, "SD03-013"), reach(s, 0, "SD03-012"), reach(s, 1, "SD03-012")];
    };
    expect([ranges("BASE"), ranges("BACK")]).toEqual([[3, 1, 1], [2, 1, 1]]);
  });

  it("SD06-015 cuts 1000 and goes under the deck when its owner prunes it from RETREAT", () => {
    const start = (foe: Placed[]): Session => {
      const s = scene({ field: [{ no: "SD06-008", place: "BACK" }], retreat: ["SD06-015"] }, { field: foe });
      take(s, "efek", "SD06-008");
      return s;
    };
    const s = start([LV4]);
    expect(pow(s, 1, "SD03-012")).toBe(4000);
    expect([side(s, 0).void.length, side(s, 0).deck.at(-1)?.no]).toEqual([0, "SD06-015"]);
    expect(numbers(side(start([]), 0).void)).toEqual(["SD06-015"]);
  });

  it("SD06-015 ignores a prune by the opponent", () => {
    const s = enter("SD06-007", "FRONT", { field: [{ no: "SD03-012", place: "WING_L" }], retreat: [CABAL] }, { retreat: ["SD06-015"] });
    take(s, "pakai");
    expect(numbers(side(s, 1).void)).toEqual(["SD06-015"]);
    expect(pow(s, 0, "SD03-012")).toBe(5500);
  });

  it("SD06-018 mills 1 to retreat an enemy of Lv3 or below with an ACTI effect, BLOCK included", () => {
    const s = enter("SD06-018", "BASE", {}, { field: [{ no: "SD04-007", place: "FRONT" }, { no: "SD04-004", place: "WING_L" }, { no: "SD03-014", place: "WING_R" }, { no: "SD04-011", place: "BACK" }] });
    take(s, "pakai");
    expect(["SD04-007", "SD04-004", "SD03-014", "SD04-011"].map((no) => offered(s, "", no) !== undefined)).toEqual([true, true, false, false]);
    take(s, "", "SD04-007");
    expect(numbers(side(s, 1).retreat)).toEqual(["SD04-007"]);
    expect(side(s, 0).deck).toHaveLength(19);
  });
});

describe("TB01-001", () => {
  const foe: SideSpec = { field: [{ ...LV3, attached: ["SD06-011"] }, { no: "SD06-014", place: "BASE" }, ...covered(1, "SD02-005")] };

  it.each(["SD06-011", "SD06-014"])("prunes %s, an enemy card of Lv2 or below on the field", (no) => {
    const s = enter("TB01-001", "BASE", {}, foe);
    take(s, "pakai");
    expect([offered(s, "", "SD03-013"), offered(s, "", "SD02-005")]).toEqual([undefined, undefined]);
    take(s, "", no);
    expect(numbers(side(s, 1).void)).toEqual([no]);
  });

  it("has nothing to prune among face-down cards and higher Lv", () => {
    expect(idle(enter("TB01-001", "FRONT", {}, { field: [LV3, ...covered(2, "SD02-005")] }))).toBe(true);
  });
});

describe("every card plays through", () => {
  const listed = [...STARTER.keys()];
  const pick = (seed: number, length: number): number => (Math.imul(seed ^ (seed >>> 7), 2654435761) >>> 5) % length;
  const mixed = (no: string): SideSpec => ({
    hand: [no, FILLER, "SD05-015", "SD06-004"],
    field: [{ no: "SD03-013", place: "FRONT", attached: ["SD02-005"] }, { no: "SD04-007", place: "WING_L" }, { no: "SD06-008", place: "BACK" }, ...covered(5, "SD01-007")],
    retreat: ["SD06-016", "SD05-016", "SD05-014", "SD02-008", "BP02-098"],
    deck: [no, ...repeat("SD05-013", 6), ...repeat("SD01-009", 6), ...repeat(FILLER, 20)],
  });

  it("covers the whole list", () => {
    expect(listed).toHaveLength(70);
  });

  it.each(listed)("%s", (no) => {
    for (let round = 0; round < 12; round++) {
      const s = scene(mixed(no), mixed(listed[pick(round + 31, listed.length)] ?? FILLER));
      const count = allCards(s).length;
      const first = offered(s, round % 2 ? "efek" : "panggil", no) ?? offered(s, "panggil", no) ?? offered(s, "efek", no);
      if (first) choose(s, first.id);
      for (let step = 0; step < 150 && s.decision; step++) {
        const option = options(s)[pick(round * 1009 + step * 37 + 1, options(s).length)];
        if (option) choose(s, option.id);
      }
      const uids = allCards(s).map((c) => c.uid);
      expect([uids.length, new Set(uids).size]).toEqual([count, count]);
    }
  });
});
