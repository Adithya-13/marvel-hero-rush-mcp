import { beforeAll, describe, expect, it } from "vitest";
import { grant, installScripts, keyword, payable, type Script } from "../../src/sim/engine.js";
import type { Place } from "../../src/sim/model.js";
import { SCRIPTS as CORE } from "../../src/sim/scripts.js";
import { choose, type Session } from "../../src/sim/session.js";
import { SP01A } from "../../src/sim/sets/sp01a.js";
import { FILLER, attacking, cards, covered, decision, lv, numbers, offered, onField, options, passTurn, pow, prompts, reach, repeat, scene, side, take, unitOf, type Placed } from "../scene.js";

beforeAll(() => {
  scene({}, {});
  installScripts(new Map([...[...cards.keys()].map((no): [string, Script] => [no, {}]), ...CORE, ...SP01A]));
});

const FALCON = "SD03-013";
const LV6 = "LP01-012";
const LV5 = "SP01-017";
const MACHINE = "LP01-031";
const GWEN = "SP01-079";
const WEB = "SP01-025";
const HULK = "LP01-013";
const DESTINY = "SP01-021";
const MAGIK = "SP01-012";
const KNULL = "SP01-047";
const DAREDEVIL = "SP01-048";
const SHRINKER = "BP01-075";
const BUSTER = "BP01-023";
const ULTRON = "BP01-010";

const put = (no: string, place: Place, ...attached: string[]): Placed => ({ no, place, attached });
const attachedTo = (s: Session, which: 0 | 1, no: string): string[] => numbers(unitOf(s, which, no).attached);
const setCards = (s: Session, which: 0 | 1 = 0): string[] => numbers(side(s, which).units.filter((u) => u.faceDown).map((u) => u.card));
const call = (s: Session, no: string, place: Place): void => {
  take(s, "panggil", no);
  if (decision(s)?.kind === "place") take(s, place);
};
const webField = (...field: Placed[]): Placed[] => [put(DESTINY, "BASE"), ...field];
const attachByDestiny = (s: Session, hostNo: string, gwenAt: Place = "BASE"): void => {
  call(s, GWEN, gwenAt);
  expect(prompts(s, DESTINY)).toBe(true);
  take(s, "pakai");
  take(s, "u", hostNo);
};

describe("CB01", () => {
  it("CB01-001 gets +500 per differently named Web card in VOID, only on BATTLE", () => {
    const pile = [GWEN, GWEN, DESTINY, "CB01-001", FILLER];
    expect(pow(scene({ field: [put("CB01-001", "FRONT")], void: pile }, {}), 0, "CB01-001")).toBe(4000);
    expect(pow(scene({ field: [put("CB01-001", "BASE")], void: pile }, {}), 0, "CB01-001")).toBe(2500);
    expect(pow(scene({ field: [put("CB01-001", "FRONT")] }, { void: pile }), 0, "CB01-001")).toBe(2500);
  });
  it("CB01-001 may leave a Web host to BATTLE, but not a host without Web", () => {
    const s = scene({ hand: [GWEN, "CB01-001"], field: webField(put(WEB, "FRONT")) }, {});
    attachByDestiny(s, WEB);
    expect(prompts(s, "CB01-001")).toBe(true);
    take(s, "pakai");
    take(s, "WING_L");
    expect(unitOf(s, 0, "CB01-001").place).toBe("WING_L");
    expect(attachedTo(s, 0, WEB)).toEqual([]);

    const other = scene({ hand: [GWEN, "CB01-001"], field: webField(put(FILLER, "FRONT")) }, {});
    attachByDestiny(other, FILLER);
    expect(decision(other)?.kind).toBe("action");
    expect(attachedTo(other, 0, FILLER)).toEqual(["CB01-001"]);
  });
  it("CB01-002 swaps with its Human host only, once per turn", () => {
    const s = scene({ field: [put(FALCON, "FRONT", "CB01-002")] }, {});
    take(s, "efek", "CB01-002");
    expect(unitOf(s, 0, "CB01-002").place).toBe("FRONT");
    expect(attachedTo(s, 0, "CB01-002")).toEqual([FALCON]);
    expect(offered(s, "efek", "CB01-002")).toBeUndefined();
    expect(offered(scene({ field: [put(MACHINE, "FRONT", "CB01-002")] }, {}), "efek", "CB01-002")).toBeUndefined();
  });
  it("CB01-002 swaps from HAND with a Gwen or Ghost-Spider card and cuts 1000", () => {
    const s = scene({ hand: ["CB01-002"], field: [put(GWEN, "FRONT")] }, { field: [put(FILLER, "FRONT")] });
    take(s, "efek", "CB01-002");
    expect(unitOf(s, 0, "CB01-002").place).toBe("FRONT");
    expect(numbers(side(s, 0).hand)).toEqual([GWEN]);
    expect(pow(s, 1, FILLER)).toBe(4500);
  });
  it("CB01-002 swaps with an attached card, works as a counter, and needs the name", () => {
    const s = attacking({ hand: ["CB01-002"], field: [put(FILLER, "WING_L", "SP01-022")] }, { field: [put(FILLER, "FRONT")] }, { active: 1 });
    take(s, "serang", FILLER, "FRONT");
    take(s, "efek", "CB01-002");
    expect(attachedTo(s, 0, FILLER)).toEqual(["CB01-002"]);
    expect(numbers(side(s, 0).hand)).toContain("SP01-022");
    expect(numbers(side(s, 0).hand)).not.toContain("CB01-002");
    expect(offered(scene({ hand: ["CB01-002"], field: [put(FILLER, "FRONT")] }, { field: [put(GWEN, "FRONT")] }), "efek", "CB01-002")).toBeUndefined();
  });
  it("CB01-003 prunes the top card when its host attacks, not when it attacks itself", () => {
    const s = attacking({ field: [put(FILLER, "FRONT", "CB01-003")] }, {});
    take(s, "serang", FILLER, "FRONT");
    expect(side(s, 0).void).toHaveLength(1);
    const alone = attacking({ field: [put("CB01-003", "FRONT")] }, {});
    take(alone, "serang", "CB01-003", "FRONT");
    expect(side(alone, 0).void).toHaveLength(0);
  });
  it("CB01-003 takes 1 Web of the top 3 when called and prunes the rest", () => {
    const s = scene({ hand: ["CB01-003"], deck: [FILLER, GWEN, WEB, ...repeat(FILLER, 10)] }, {});
    call(s, "CB01-003", "FRONT");
    expect(offered(s, "c", FILLER)).toBeUndefined();
    take(s, "c", GWEN);
    expect(numbers(side(s, 0).hand)).toEqual([GWEN]);
    expect(numbers(side(s, 0).void)).toEqual([FILLER, WEB].sort());
    expect(side(s, 0).deck).toHaveLength(10);
  });
  it("CB01-003 does nothing when it enters without a call, and prunes all 3 without a Web", () => {
    const s = scene({ hand: [GWEN, "CB01-003"], field: webField(put(WEB, "FRONT")) }, {});
    attachByDestiny(s, WEB);
    expect(side(s, 0).void).toHaveLength(0);
    const none = scene({ hand: ["CB01-003"] }, {});
    call(none, "CB01-003", "BASE");
    expect(side(none, 0).void).toHaveLength(3);
  });
  it("CB01-004 discards 1 and may place an Archenemy from HAND, only from BACK", () => {
    const build = (place: Place): Session => scene({ hand: [FALCON, "SP01-020", FILLER], field: [put("CB01-004", place)] }, {});
    const s = build("BACK");
    take(s, "efek", "CB01-004");
    take(s, "c", FILLER);
    expect(offered(s, "c", FALCON)).toBeUndefined();
    take(s, "c", "SP01-020");
    take(s, "WING_L");
    expect(unitOf(s, 0, "SP01-020").place).toBe("WING_L");
    expect(numbers(side(s, 0).retreat)).toEqual([FILLER]);
    const skip = build("BACK");
    take(skip, "efek", "CB01-004");
    take(skip, "c", FILLER);
    take(skip, "cukup");
    expect(side(skip, 0).hand).toHaveLength(2);
    expect(offered(build("FRONT"), "efek", "CB01-004")).toBeUndefined();
    expect(offered(scene({ field: [put("CB01-004", "BACK")] }, {}), "efek", "CB01-004")).toBeUndefined();
  });
  it("CB01-005 gains the Power of the Human it prunes", () => {
    const s = scene({ field: [put("CB01-005", "FRONT"), put(FALCON, "WING_L"), put(FILLER, "BACK")] }, {});
    take(s, "efek", "CB01-005");
    expect(pow(s, 0, "CB01-005")).toBe(6500);
    expect(numbers(side(s, 0).void)).toEqual([FALCON]);
    expect(onField(s, 0, FILLER)).toBe(true);
    expect(offered(s, "efek", "CB01-005")).toBeUndefined();
  });
  it("CB01-005 cannot use its effect without a low Human on BATTLE or while attached", () => {
    expect(offered(scene({ field: [put("CB01-005", "FRONT"), put(FALCON, "BASE"), put(FILLER, "BACK")] }, {}), "efek", "CB01-005")).toBeUndefined();
    expect(offered(scene({ field: [put(FALCON, "FRONT", "CB01-005")] }, {}), "efek", "CB01-005")).toBeUndefined();
  });
  it("CB01-006 prunes 1, draws 2, moves to the enemy BASE and prunes that deck's bottom 3", () => {
    const s = scene({ field: [put("CB01-006", "FRONT")] }, { deck: [...repeat(FILLER, 10), ...repeat(GWEN, 3)] });
    take(s, "efek", "CB01-006");
    expect([side(s, 0).void.length, side(s, 0).hand.length, side(s, 0).deck.length]).toEqual([1, 2, 17]);
    expect(unitOf(s, 1, "CB01-006").place).toBe("BASE");
    passTurn(s);
    expect(numbers(side(s, 1).void)).toEqual(repeat(GWEN, 3));
    expect(side(s, 0).void).toHaveLength(1);
  });
  it("CB01-006 never prunes for its owner and goes to RETREAT when the enemy BASE is full", () => {
    const kept = scene({ field: [put("CB01-006", "BASE")] }, {});
    passTurn(kept);
    passTurn(kept);
    expect(side(kept, 0).void).toHaveLength(0);
    const full = scene({ field: [put("CB01-006", "FRONT")] }, { field: covered(6) });
    take(full, "efek", "CB01-006");
    expect(numbers(side(full, 0).retreat)).toEqual(["CB01-006"]);
    expect(side(full, 1).units).toHaveLength(6);
  });
  it("CB01-007 gives a Web on FRONT +1000 from BACK in the enemy turn", () => {
    const at = (place: Place, web: Placed, active: 0 | 1): number => pow(scene({ field: [put("CB01-007", place), web] }, {}, { active }), 0, web.no);
    expect(at("BACK", put(WEB, "FRONT"), 1)).toBe(4000);
    expect(at("BACK", put(WEB, "FRONT"), 0)).toBe(3000);
    expect(at("BACK", put(WEB, "WING_L"), 1)).toBe(3000);
    expect(at("BACK", put(FILLER, "FRONT"), 1)).toBe(5500);
    expect(at("BASE", put(WEB, "FRONT"), 1)).toBe(3000);
  });
  it("CB01-007 prunes a Human from RETREAT from BASE", () => {
    const s = scene({ field: [put("CB01-007", "BASE")], retreat: [FALCON, MACHINE] }, {});
    take(s, "efek", "CB01-007");
    expect(numbers(side(s, 0).void)).toEqual([FALCON]);
    expect(offered(scene({ field: [put("CB01-007", "BASE")], retreat: [MACHINE] }, {}), "efek", "CB01-007")).toBeUndefined();
    expect(offered(scene({ field: [put("CB01-007", "BACK")], retreat: [FALCON] }, {}), "efek", "CB01-007")).toBeUndefined();
  });
});

describe("SP01 red", () => {
  const carnageLoses = (hand: string[], helper: string): Session => {
    const s = attacking({ hand, field: [put("SP01-001", "FRONT"), put(helper, "WING_L")] }, { field: [put(FILLER, "FRONT"), put(FALCON, "WING_L")] });
    take(s, "serang", "SP01-001", "FRONT");
    return s;
  };
  it("SP01-001 attaches itself from RETREAT for a discard and cuts the weakest enemy", () => {
    const s = carnageLoses([MACHINE], FALCON);
    expect(prompts(s, "SP01-001")).toBe(true);
    take(s, "pakai");
    expect(attachedTo(s, 0, FALCON)).toEqual(["SP01-001"]);
    expect(numbers(side(s, 0).retreat)).toEqual([MACHINE]);
    expect([pow(s, 1, FILLER), pow(s, 1, FALCON)]).toEqual([5500, 1500]);
  });
  it("SP01-001 needs a card to discard and an original Lv5 or lower Human", () => {
    expect(prompts(carnageLoses([], FALCON), "SP01-001")).toBe(false);
    for (const helper of [LV6, MACHINE]) {
      const s = carnageLoses([WEB], helper);
      take(s, "pakai");
      expect(attachedTo(s, 0, helper)).toEqual([]);
      expect(numbers(side(s, 0).retreat)).toEqual(["SP01-001", WEB].sort());
    }
  });
  it("SP01-001 ignores a discard from HAND", () => {
    const s = scene({ hand: ["SP01-001", FILLER], field: [put("CB01-004", "BACK"), put(FALCON, "FRONT")] }, {});
    take(s, "efek", "CB01-004");
    take(s, "c", "SP01-001");
    expect(prompts(s, "SP01-001")).toBe(false);
  });
  const mysterio = (shown: string, place: Place): Session => {
    const s = scene({ hand: [GWEN, WEB, shown], field: webField(put("SP01-002", place)) }, {});
    attachByDestiny(s, "SP01-002");
    return s;
  };
  it("SP01-002 places a revealed red character of its own Lv when a card is attached to it", () => {
    const s = mysterio("SP01-013", "FRONT");
    take(s, "BACK");
    expect(unitOf(s, 0, "SP01-013").place).toBe("BACK");
  });
  it("SP01-002 leaves a red card of another Lv in HAND and is quiet in BASE", () => {
    const wrong = mysterio(LV5, "FRONT");
    expect(numbers(side(wrong, 0).hand)).toEqual([LV5]);
    expect(decision(wrong)?.kind).toBe("action");
    expect(numbers(side(mysterio("SP01-013", "BASE"), 0).hand)).toEqual(["SP01-013"]);
  });
  it("SP01-002 reacts only to the first card attached in a turn", () => {
    const s = scene({ hand: [GWEN, WEB, "SP01-013", "SP01-013"], field: webField(put("SP01-009", "WING_L", FALCON), put("SP01-002", "FRONT")) }, {});
    take(s, "efek", "SP01-009");
    if (decision(s)?.kind === "target") take(s, "c", "SP01-013");
    take(s, "BACK");
    expect(unitOf(s, 0, "SP01-013").place).toBe("BACK");
    attachByDestiny(s, "SP01-002");
    expect(attachedTo(s, 0, "SP01-002")).toEqual([FALCON, WEB].sort());
    expect(numbers(side(s, 0).hand)).toEqual(["SP01-013"]);
  });
  const jean = (foe: Placed[]): Session => scene({ hand: [FALCON], retreat: ["SP01-003"], field: [put(LV6, "FRONT")] }, { field: foe });
  it("SP01-003 trades your Lv6 for the enemy Lv6, returns a card and cannot pay a call", () => {
    const s = jean([put(LV6, "FRONT"), put(FILLER, "WING_L")]);
    take(s, "efek", "SP01-003");
    take(s, "FRONT");
    expect(numbers(side(s, 1).retreat)).toEqual([LV6]);
    expect(side(s, 0).hand).toHaveLength(0);
    expect(side(s, 0).deck.at(-1)?.no).toBe(FALCON);
    expect(payable(s.game, 0, unitOf(s, 0, "SP01-003"))).toBe(false);
  });
  it("SP01-003 keeps HAND and stays payable when no enemy Lv6 was retreated", () => {
    const s = jean([put(FILLER, "FRONT"), put(FILLER, "WING_L")]);
    take(s, "efek", "SP01-003");
    take(s, "FRONT");
    expect(numbers(side(s, 0).hand)).toEqual([FALCON]);
    expect(payable(s.game, 0, unitOf(s, 0, "SP01-003"))).toBe(true);
  });
  it("SP01-003 needs fewer characters than the enemy, a Lv6, BATTLE and RETREAT as origin", () => {
    expect(offered(jean([put(LV6, "FRONT")]), "efek", "SP01-003")).toBeUndefined();
    const noSix = scene({ retreat: ["SP01-003"], field: [put(FILLER, "FRONT")] }, { field: [put(LV6, "FRONT"), put(FILLER, "BACK")] });
    expect(offered(noSix, "efek", "SP01-003")).toBeUndefined();
    const based = jean([put(LV6, "FRONT"), put(FILLER, "WING_L")]);
    take(based, "efek", "SP01-003");
    take(based, "BASE");
    expect(onField(based, 1, LV6)).toBe(true);
    const fromHand = scene({ hand: ["SP01-003"] }, { field: [put(LV6, "FRONT")] });
    call(fromHand, "SP01-003", "FRONT");
    expect(onField(fromHand, 1, LV6)).toBe(true);
  });
  const elektra = (entering: string, foe: Placed[]): Session => {
    const s = scene({ hand: [entering], field: covered(4) }, { hand: ["SP01-004"], field: foe });
    call(s, entering, "FRONT");
    return s;
  };
  it("SP01-004 enters against a low Human and prunes it with a Daredevil on the field", () => {
    const s = elektra(FALCON, [put(DAREDEVIL, "BASE")]);
    expect(prompts(s, "SP01-004")).toBe(true);
    take(s, "pakai");
    take(s, "WING_L");
    expect(unitOf(s, 1, "SP01-004").place).toBe("WING_L");
    expect(numbers(side(s, 0).void)).toEqual([FALCON]);
  });
  it("SP01-004 prunes nothing without a Daredevil and ignores Lv4 and non-Human", () => {
    const s = elektra(FALCON, [put(FILLER, "BASE")]);
    take(s, "pakai");
    take(s, "WING_L");
    expect(onField(s, 0, FALCON)).toBe(true);
    expect(prompts(elektra(MACHINE, []), "SP01-004")).toBe(false);
    const four = scene({ hand: [FILLER], field: covered(4) }, { hand: ["SP01-004"] });
    take(four, "panggil", FILLER);
    take(four, "FRONT");
    expect(onField(four, 0, FILLER)).toBe(true);
    expect(prompts(four, "SP01-004")).toBe(false);
  });
  it("SP01-004 gives R+1 when an effect retreats it, not when it loses a fight", () => {
    const s = scene({ field: [put(MAGIK, "FRONT"), put("SP01-004", "WING_L")] }, {});
    take(s, "efek", MAGIK);
    expect(reach(s, 0, MAGIK)).toBe(2);
    const fought = attacking({ field: [put("SP01-004", "FRONT"), put(MAGIK, "WING_L")] }, { field: [put(FILLER, "FRONT")] });
    take(fought, "serang", "SP01-004", "FRONT");
    expect(numbers(side(fought, 0).retreat)).toEqual(["SP01-004"]);
    expect(reach(fought, 0, MAGIK)).toBe(1);
  });
  it("SP01-005 retreats every Buster card, enters BATTLE and grows per Buster in RETREAT", () => {
    const s = scene({ hand: ["SP01-005"], field: [put(BUSTER, "FRONT"), put(FILLER, "WING_L", "BP01-030")], retreat: [FALCON] }, {});
    take(s, "efek", "SP01-005");
    take(s, "FRONT");
    expect(numbers(side(s, 0).retreat)).toEqual([BUSTER, "BP01-030", FALCON].sort());
    expect(pow(s, 0, "SP01-005")).toBe(2500);
    expect(pow(scene({ field: [put("SP01-005", "BASE")], retreat: [BUSTER] }, {}), 0, "SP01-005")).toBe(500);
  });
  it("SP01-005 needs a Weakness and a Buster on the field", () => {
    const full = [put(BUSTER, "FRONT"), put(FILLER, "WING_L"), put(FILLER, "WING_R"), put(FILLER, "BACK")];
    expect(offered(scene({ hand: ["SP01-005"], field: full }, {}), "efek", "SP01-005")).toBeUndefined();
    expect(offered(scene({ hand: ["SP01-005"], field: [put(FILLER, "FRONT")] }, {}), "efek", "SP01-005")).toBeUndefined();
  });
  it("SP01-006 prunes itself and a partner to prune an enemy with the summed Lv", () => {
    const foe = { field: [put(LV6, "FRONT"), put(LV5, "WING_L")] };
    const s = scene({ field: [put("SP01-006", "FRONT"), put(FILLER, "BASE")] }, foe);
    take(s, "efek", "SP01-006");
    expect(numbers(side(s, 0).void)).toEqual([FILLER, "SP01-006"].sort());
    expect(numbers(side(s, 1).void)).toEqual([LV6]);

    const under = scene({ field: [put("SP01-006", "FRONT"), put(FILLER, "WING_L", FALCON)] }, foe);
    take(under, "efek", "SP01-006");
    take(under, "c", FALCON);
    expect(onField(under, 0, FILLER)).toBe(true);
    expect(numbers(side(under, 1).void)).toEqual([LV5]);
  });
  it("SP01-006 needs a partner and BATTLE", () => {
    expect(offered(scene({ field: [put("SP01-006", "FRONT"), ...covered(1)] }, {}), "efek", "SP01-006")).toBeUndefined();
    expect(offered(scene({ field: [put("SP01-006", "BASE"), put(FILLER, "FRONT")] }, {}), "efek", "SP01-006")).toBeUndefined();
  });
  it("SP01-007 gives its host ASSAULT, and R+1 only to a Web host", () => {
    const s = attacking({ field: [put(FILLER, "FRONT", "SP01-007")] }, { field: [put(FALCON, "FRONT")] });
    expect(reach(s, 0, FILLER)).toBe(1);
    take(s, "serang", FILLER, "FRONT");
    take(s, "lewat");
    expect(onField(s, 1, FALCON)).toBe(false);
    expect(side(s, 0).points).toBe(1);
    expect(reach(scene({ field: [put(WEB, "FRONT", "SP01-007")] }, {}), 0, WEB)).toBe(3);
    const alone = scene({ field: [put("SP01-007", "FRONT"), put(WEB, "WING_L")] }, {});
    expect(keyword(alone.game, unitOf(alone, 0, WEB), "ASSAULT")).toBe(false);
  });
  it("SP01-007 gives Power+2000 and then retreats", () => {
    const s = scene({ field: [put(FILLER, "FRONT", "SP01-007")] }, {});
    take(s, "efek", "SP01-007");
    expect(pow(s, 0, FILLER)).toBe(7500);
    expect(numbers(side(s, 0).retreat)).toEqual(["SP01-007"]);
  });
  it("SP01-008 turns a BASE card into a draw when your Human enters RETREAT, once per turn", () => {
    const s = scene({ field: [put(MAGIK, "FRONT"), put(FALCON, "WING_L"), put("SP01-008", "BASE"), ...covered(1, MACHINE)] }, {});
    take(s, "efek", MAGIK);
    expect(prompts(s, "SP01-008")).toBe(true);
    take(s, "pakai");
    take(s, "c", MACHINE);
    expect(numbers(side(s, 0).retreat)).toEqual([FALCON, MACHINE].sort());
    expect(side(s, 0).hand).toHaveLength(1);
  });
  it("SP01-008 draws only once when two Humans fall in one turn", () => {
    const s = attacking({ field: [put(FALCON, "FRONT"), put(FALCON, "WING_L"), put("SP01-008", "BASE"), ...covered(2, MACHINE)] }, { field: [put(FILLER, "FRONT"), put(FILLER, "WING_L"), put(FILLER, "WING_R"), put(FILLER, "BACK")] });
    take(s, "serang", FALCON, "FRONT");
    take(s, "pakai");
    take(s, "c", MACHINE);
    expect(side(s, 0).hand).toHaveLength(1);
    take(s, "serang", FALCON);
    expect(onField(s, 0, FALCON)).toBe(false);
    expect(prompts(s, "SP01-008")).toBe(false);
    expect(setCards(s)).toEqual([MACHINE]);
  });
  it("SP01-008 ignores a pruned Human and an enemy Human", () => {
    const pruned = scene({ field: [put("CB01-005", "FRONT"), put(FALCON, "WING_L"), put("SP01-008", "BASE"), ...covered(1)] }, {});
    take(pruned, "efek", "CB01-005");
    expect(prompts(pruned, "SP01-008")).toBe(false);
    const enemy = attacking({ field: [put(FILLER, "FRONT"), put("SP01-008", "BASE")] }, { field: [put(FALCON, "FRONT")] });
    take(enemy, "serang", FILLER, "FRONT");
    expect(onField(enemy, 1, FALCON)).toBe(false);
    expect(prompts(enemy, "SP01-008")).toBe(false);
  });
  it("SP01-009 pulls an attached card to itself and discards 2 from the enemy deck", () => {
    const s = scene({ field: [put("SP01-009", "FRONT"), put(FILLER, "BASE", GWEN)] }, {});
    take(s, "efek", "SP01-009");
    expect(attachedTo(s, 0, "SP01-009")).toEqual([GWEN]);
    expect(side(s, 1).retreat).toHaveLength(2);
    expect(offered(s, "efek", "SP01-009")).toBeUndefined();
  });
  it("SP01-009 discards nothing when giving a card away or when another effect attaches", () => {
    const give = scene({ field: [put("SP01-009", "FRONT", GWEN), put(FILLER, "WING_L")] }, {});
    take(give, "efek", "SP01-009");
    expect(attachedTo(give, 0, FILLER)).toEqual([GWEN]);
    expect(side(give, 1).retreat).toHaveLength(0);
    const given = scene({ hand: [GWEN, WEB], field: webField(put("SP01-009", "FRONT")) }, {});
    attachByDestiny(given, "SP01-009");
    expect(attachedTo(given, 0, "SP01-009")).toEqual([WEB]);
    expect(side(given, 1).retreat).toHaveLength(0);
    expect(offered(scene({ field: [put("SP01-009", "FRONT", GWEN), put(FILLER, "BASE")] }, {}), "efek", "SP01-009")).toBeUndefined();
  });
  it("SP01-010 sets a RETREAT card with the Lv of a revealed enemy HAND card", () => {
    const s = scene({ field: [put("SP01-010", "FRONT")], retreat: [FILLER, WEB] }, { hand: [FALCON] });
    take(s, "efek", "SP01-010");
    expect(setCards(s)).toEqual([WEB]);
    expect(numbers(side(s, 1).hand)).toEqual([FALCON]);
    const miss = scene({ field: [put("SP01-010", "FRONT")], retreat: [FILLER] }, { hand: [FALCON] });
    take(miss, "efek", "SP01-010");
    expect(setCards(miss)).toEqual([]);
    expect(offered(scene({ field: [put("SP01-010", "FRONT")], retreat: [WEB] }, {}), "efek", "SP01-010")).toBeUndefined();
  });
  it("SP01-011 discards 1 per enemy on BATTLE for Lv, R and Power", () => {
    const foe = { field: [put(FILLER, "FRONT"), put(FALCON, "WING_L"), put(FALCON, "BASE")] };
    const s = scene({ hand: repeat(FILLER, 3), field: [put("SP01-011", "FRONT")] }, foe);
    take(s, "efek", "SP01-011");
    expect([lv(s, 0, "SP01-011"), reach(s, 0, "SP01-011"), pow(s, 0, "SP01-011")]).toEqual([5, 3, 5000]);
    expect([side(s, 0).hand.length, side(s, 0).retreat.length]).toEqual([1, 2]);
    expect(offered(scene({ hand: [FILLER], field: [put("SP01-011", "FRONT")] }, foe), "efek", "SP01-011")).toBeUndefined();
  });
  it("SP01-012 prunes a low enemy only when your BATTLE ends up smaller", () => {
    const field = [put(MAGIK, "FRONT"), put(FALCON, "WING_L")];
    const s = scene({ field }, { field: [put(FILLER, "FRONT"), put(MACHINE, "BACK")] });
    take(s, "efek", MAGIK);
    expect(numbers(side(s, 0).retreat)).toEqual([FALCON]);
    expect(numbers(side(s, 1).void)).toEqual([MACHINE]);
    const even = scene({ field }, { field: [put(MACHINE, "BACK")] });
    take(even, "efek", MAGIK);
    expect(onField(even, 1, MACHINE)).toBe(true);
    expect(offered(scene({ field: [put(MAGIK, "FRONT"), put(FALCON, "BASE")] }, {}), "efek", MAGIK)).toBeUndefined();
  });
  it("SP01-013 softens Power cuts on BATTLE by 500 per Lv6, from BACK only", () => {
    const cut = (tony: Place, sixes: Placed[], target: string): number => {
      const s = scene({ field: [put("SP01-038", "FRONT")] }, { field: [put("SP01-013", tony), ...sixes] });
      take(s, "efek", "SP01-038");
      take(s, "u", target);
      return pow(s, 1, target);
    };
    expect(cut("BACK", [put(LV6, "FRONT")], LV6)).toBe(5500);
    expect(cut("BACK", [put(LV6, "FRONT"), put("SP01-016", "BASE"), put("SP01-009", "BASE")], LV6)).toBe(6000);
    expect(cut("BACK", [put(LV6, "BASE")], LV6)).toBe(5000);
    expect(cut("WING_L", [put(LV6, "FRONT")], LV6)).toBe(5000);
    expect(cut("BACK", [put(FILLER, "FRONT")], FILLER)).toBe(4500);
  });
  it("SP01-014 places a low Web from RETREAT or VOID into BASE when it follows its host", () => {
    const s = attacking({ field: [put(FILLER, "FRONT", "SP01-014")], retreat: [WEB, FALCON], void: [GWEN, "SP01-033"] }, { field: [put(LV6, "FRONT")] });
    take(s, "serang", FILLER, "FRONT");
    expect(options(s)).toHaveLength(2);
    take(s, "c", GWEN);
    expect(unitOf(s, 0, GWEN).place).toBe("BASE");
  });
  it("SP01-014 is quiet when it is removed without its host", () => {
    const s = scene({ hand: [GWEN, "SP01-034"], field: webField(put(WEB, "FRONT", "SP01-014")), void: [WEB] }, {});
    attachByDestiny(s, WEB);
    expect(numbers(side(s, 0).retreat)).toEqual(["SP01-014"]);
    expect(numbers(side(s, 0).void)).toEqual([WEB]);
  });
  it("SP01-014 discards itself to take back a set card", () => {
    const s = scene({ hand: ["SP01-014"], field: [...covered(1, FALCON), put(FILLER, "BASE")] }, {});
    take(s, "efek", "SP01-014");
    expect(numbers(side(s, 0).hand)).toEqual([FALCON]);
    expect(numbers(side(s, 0).retreat)).toEqual(["SP01-014"]);
  });
  it("SP01-015 may prune 1 from both decks when its host attacks", () => {
    const s = attacking({ field: [put(FILLER, "FRONT", "SP01-015")] }, {});
    take(s, "serang", FILLER, "FRONT");
    take(s, "pakai");
    expect([side(s, 0).void.length, side(s, 1).void.length]).toEqual([1, 1]);
  });
  it("SP01-015 may prune 3 from both decks when a Web effect brings it to BATTLE", () => {
    const build = (at: Place): Session => {
      const s = scene({ hand: [GWEN, "SP01-015"], field: webField(put(FILLER, at)) }, {});
      attachByDestiny(s, FILLER);
      return s;
    };
    const s = build("FRONT");
    expect(prompts(s, "SP01-015")).toBe(true);
    take(s, "pakai");
    expect([side(s, 0).void.length, side(s, 1).void.length]).toEqual([3, 3]);
    expect(prompts(build("BASE"), "SP01-015")).toBe(false);
    const called = scene({ hand: ["SP01-015"] }, {});
    call(called, "SP01-015", "FRONT");
    expect(prompts(called, "SP01-015")).toBe(false);
  });
  it("SP01-016 gets R+1 and cuts 500 when your BASE grows, once per turn", () => {
    const s = scene({ hand: [FALCON, GWEN], field: [put("SP01-016", "FRONT")] }, { field: [put(FILLER, "BASE")] });
    take(s, "tutup", FALCON);
    expect([reach(s, 0, "SP01-016"), pow(s, 1, FILLER)]).toEqual([2, 5000]);
    call(s, GWEN, "BASE");
    expect([reach(s, 0, "SP01-016"), pow(s, 1, FILLER)]).toEqual([2, 5000]);
  });
  it("SP01-016 counts a card attached in BASE and ignores a card placed on BATTLE", () => {
    const s = scene({ hand: [GWEN, WEB], field: webField(put("SP01-016", "FRONT")) }, { field: [put(FILLER, "FRONT")] });
    call(s, GWEN, "WING_L");
    expect(reach(s, 0, "SP01-016")).toBe(1);
    take(s, "pakai");
    take(s, "u", DESTINY);
    expect(reach(s, 0, "SP01-016")).toBe(2);
  });
  it("SP01-017 has no effect text", () => {
    expect(cards.get("SP01-017")?.text).toBe("");
    expect(SP01A.get("SP01-017")).toEqual({});
  });
  it("SP01-018 gets +1000 per enemy ability on BATTLE in Battle Phase only", () => {
    const mine = { field: [put("SP01-018", "FRONT")] };
    const foe = { field: [put("CB01-007", "FRONT"), put(FILLER, "WING_L", "SP01-007"), put("SP01-031", "BASE")] };
    expect(pow(attacking(mine, foe), 0, "SP01-018")).toBe(5000);
    expect(pow(scene(mine, foe), 0, "SP01-018")).toBe(2000);
    expect(pow(attacking({ field: [put("SP01-018", "BASE"), put(FILLER, "FRONT")] }, foe), 0, "SP01-018")).toBe(2000);
  });
  it("SP01-019 trades itself and an R2 WING partner for a Lv5 or lower enemy off FRONT", () => {
    const foe = { field: [put(FALCON, "FRONT"), put(FILLER, "WING_L"), put(LV6, "BACK")] };
    const s = scene({ field: [put("SP01-019", "WING_L"), put(FALCON, "WING_R")] }, foe);
    take(s, "efek", "SP01-019");
    expect(numbers(side(s, 0).retreat)).toEqual([FALCON, "SP01-019"].sort());
    expect(numbers(side(s, 1).retreat)).toEqual([FILLER]);
    expect(offered(scene({ field: [put("SP01-019", "WING_L"), put(FILLER, "WING_R"), put(FALCON, "FRONT")] }, foe), "efek", "SP01-019")).toBeUndefined();
    expect(offered(scene({ field: [put("SP01-019", "FRONT"), put(FALCON, "WING_R")] }, foe), "efek", "SP01-019")).toBeUndefined();
  });
  it("SP01-020 covers a low enemy Human in BASE and itself", () => {
    const s = scene({ field: [put("SP01-020", "BASE")] }, { field: [put("SP01-010", "BASE"), put(FALCON, "BASE"), put(MACHINE, "BASE")] });
    take(s, "efek", "SP01-020");
    expect(setCards(s)).toEqual(["SP01-020"]);
    expect(setCards(s, 1)).toEqual(["SP01-010"]);
    expect(offered(scene({ field: [put("SP01-020", "BASE")] }, { field: [put(FALCON, "BASE"), put("SP01-010", "FRONT")] }), "efek", "SP01-020")).toBeUndefined();
  });
});

describe("SP01 yellow", () => {
  it("SP01-021 may attach a Web from HAND to any character, once per turn, from BASE", () => {
    const s = scene({ hand: [GWEN, WEB, "SP01-037", FILLER], field: webField() }, { field: [put(FILLER, "FRONT")] });
    call(s, GWEN, "FRONT");
    take(s, "pakai");
    expect(offered(s, "c", FILLER)).toBeUndefined();
    take(s, "c", WEB);
    take(s, "u", FILLER);
    expect(attachedTo(s, 1, FILLER)).toEqual([WEB]);
    call(s, "SP01-037", "WING_L");
    expect(prompts(s, DESTINY)).toBe(false);
    const onBattle = scene({ hand: [GWEN, WEB], field: [put(DESTINY, "FRONT")] }, {});
    call(onBattle, GWEN, "WING_L");
    expect(prompts(onBattle, DESTINY)).toBe(false);
    const notWeb = scene({ hand: [FALCON, WEB], field: webField() }, {});
    call(notWeb, FALCON, "WING_L");
    expect(prompts(notWeb, DESTINY)).toBe(false);
  });
  it("SP01-021 returns from VOID to BASE after your effect, not after an enemy effect", () => {
    const s = scene({ hand: [DESTINY], field: [put("SP01-030", "FRONT")] }, {});
    take(s, "efek", "SP01-030");
    expect(prompts(s, DESTINY)).toBe(true);
    take(s, "pakai");
    expect(unitOf(s, 0, DESTINY).place).toBe("BASE");
    const enemy = attacking({ field: [put(FILLER, "FRONT", "SP01-015")] }, { deck: [DESTINY, ...repeat(FILLER, 9)] });
    take(enemy, "serang", FILLER, "FRONT");
    take(enemy, "pakai");
    expect(numbers(side(enemy, 1).void)).toEqual([DESTINY]);
    expect(prompts(enemy, DESTINY)).toBe(false);
  });
  it("SP01-022 gives DOUBLE ATTACK to the character it is attached to", () => {
    const s = scene({ hand: [GWEN, "SP01-022"], field: webField(put(FILLER, "FRONT")) }, {});
    attachByDestiny(s, FILLER);
    expect(keyword(s.game, unitOf(s, 0, FILLER), "DOUBLE ATTACK")).toBe(true);
  });
  it("SP01-022 swaps in for a Web that won by attacking and can attack again", () => {
    const s = attacking({ hand: ["SP01-022"], field: [put(WEB, "FRONT")] }, { field: [put(GWEN, "FRONT")] });
    take(s, "serang", WEB, "FRONT");
    expect(prompts(s, "SP01-022")).toBe(true);
    take(s, "pakai");
    expect(unitOf(s, 0, "SP01-022").place).toBe("FRONT");
    expect(numbers(side(s, 0).hand)).toEqual([WEB]);
    take(s, "serang", "SP01-022", "FRONT");
    expect(side(s, 0).points).toBe(1);
    expect(offered(s, "serang", "SP01-022")).toBeUndefined();
  });
  it("SP01-022 ignores a winner without Web and a win while defending", () => {
    const plain = attacking({ hand: ["SP01-022"], field: [put(FILLER, "FRONT")] }, { field: [put(GWEN, "FRONT")] });
    take(plain, "serang", FILLER, "FRONT");
    expect(prompts(plain, "SP01-022")).toBe(false);
    const defending = attacking({ hand: ["SP01-022"], field: [put(WEB, "FRONT")] }, { field: [put(GWEN, "FRONT")] }, { active: 1 });
    take(defending, "serang", GWEN, "FRONT");
    expect(numbers(side(defending, 1).retreat)).toEqual([GWEN]);
    expect(prompts(defending, "SP01-022")).toBe(false);
  });
  it("SP01-024 weakens a Machine host and returns with a Machine from RETREAT", () => {
    const s = attacking({ field: [put(MACHINE, "FRONT", "SP01-024")], retreat: [FALCON] }, { field: [put(FILLER, "FRONT")] });
    expect(pow(s, 0, MACHINE)).toBe(1500);
    take(s, "serang", MACHINE, "FRONT");
    expect(prompts(s, "SP01-024")).toBe(true);
    take(s, "pakai");
    take(s, "WING_L");
    expect(attachedTo(s, 0, "SP01-024")).toEqual([MACHINE]);
    expect(pow(scene({ field: [put(FILLER, "FRONT", "SP01-024")] }, {}), 0, FILLER)).toBe(5500);
  });
  it("SP01-028 costs its host R1 and may return to BATTLE when it follows", () => {
    const s = attacking({ field: [put(FALCON, "FRONT", "SP01-028")] }, { field: [put(FILLER, "FRONT")] });
    expect(reach(s, 0, FALCON)).toBe(1);
    take(s, "serang", FALCON, "FRONT");
    take(s, "pakai");
    expect(offered(s, "BASE")).toBeUndefined();
    take(s, "BACK");
    expect(unitOf(s, 0, "SP01-028").place).toBe("BACK");
  });
  it("SP01-028 stays in RETREAT when it loses a fight itself", () => {
    const s = attacking({ field: [put("SP01-028", "FRONT")] }, { field: [put(FILLER, "FRONT")] });
    take(s, "serang", "SP01-028", "FRONT");
    expect(prompts(s, "SP01-028")).toBe(false);
    expect(numbers(side(s, 0).retreat)).toEqual(["SP01-028"]);
  });
  it("SP01-029 gives a Lv4 host +3000 only as the single attached card", () => {
    const host = (no: string, ...attached: string[]): number => pow(scene({ field: [put(no, "FRONT", ...attached)] }, {}), 0, no);
    expect(host(FILLER, "SP01-029")).toBe(8500);
    expect(host(FILLER, "SP01-029", GWEN)).toBe(5500);
    expect(host(FALCON, "SP01-029")).toBe(3500);
  });
  it("SP01-029 attaches itself from BASE and gives R+1", () => {
    const s = scene({ field: [put("SP01-029", "BASE"), put(FALCON, "FRONT")] }, {});
    take(s, "efek", "SP01-029");
    expect(attachedTo(s, 0, FALCON)).toEqual(["SP01-029"]);
    expect(reach(s, 0, FALCON)).toBe(3);
    expect(offered(scene({ field: [put("SP01-029", "FRONT"), put(FALCON, "WING_L")] }, {}), "efek", "SP01-029")).toBeUndefined();
  });
  it("SP01-030 trades itself and a Web in RETREAT for 2 cards when attached", () => {
    const build = (retreat: string[]): Session => {
      const s = scene({ hand: [GWEN, "SP01-030"], retreat, field: webField(put(FILLER, "FRONT")) }, {});
      attachByDestiny(s, FILLER);
      return s;
    };
    const s = build([WEB, FALCON]);
    expect(prompts(s, "SP01-030")).toBe(true);
    take(s, "pakai");
    expect(numbers(side(s, 0).void)).toEqual([WEB, "SP01-030"].sort());
    expect(side(s, 0).hand).toHaveLength(2);
    expect(prompts(build([FALCON]), "SP01-030")).toBe(false);
  });
  it("SP01-030 swaps a Web in HAND for a draw on BATTLE", () => {
    const s = scene({ hand: [WEB, FALCON], field: [put("SP01-030", "FRONT")] }, {});
    take(s, "efek", "SP01-030");
    expect(numbers(side(s, 0).void)).toEqual([WEB]);
    expect(numbers(side(s, 0).hand)).toEqual([FILLER, FALCON].sort());
    expect(offered(scene({ hand: [FALCON], field: [put("SP01-030", "FRONT")] }, {}), "efek", "SP01-030")).toBeUndefined();
    expect(offered(scene({ hand: [WEB], field: [put("SP01-030", "BASE")] }, {}), "efek", "SP01-030")).toBeUndefined();
  });
  const benLoses = (attacker: string): Session => {
    const s = attacking({ field: [put(attacker, "FRONT")] }, { field: [put("SP01-031", "FRONT")], deck: [WEB, FILLER, "SP01-022", ...repeat(FILLER, 9)], void: [GWEN] });
    take(s, "serang", attacker, "FRONT");
    return s;
  };
  it("SP01-031 prunes 3 and places a lowest Lv Web from VOID after losing", () => {
    for (const attacker of [FILLER, "SP01-029"]) {
      const s = benLoses(attacker);
      expect(offered(s, "c", WEB)).toBeUndefined();
      expect(options(s)).toHaveLength(2);
      take(s, "c", "SP01-022");
      take(s, "BACK");
      expect(unitOf(s, 1, "SP01-022").place).toBe("BACK");
      expect(numbers(side(s, 1).void)).toEqual([WEB, GWEN, FILLER].sort());
    }
  });
  it("SP01-031 is quiet when an effect retreats it", () => {
    const s = scene({ field: [put(MAGIK, "FRONT"), put("SP01-031", "WING_L")] }, {});
    take(s, "efek", MAGIK);
    expect(numbers(side(s, 0).retreat)).toEqual(["SP01-031"]);
    expect(side(s, 0).void).toHaveLength(0);
  });
  it("SP01-032 cuts every enemy by 1000 per attached Web", () => {
    const s = scene({ field: [put("SP01-032", "BASE"), put(FILLER, "FRONT", GWEN)] }, { field: [put(FILLER, "FRONT", GWEN, WEB, FALCON), put(LV6, "BASE", GWEN), put(LV5, "BACK")] });
    expect([pow(s, 1, FILLER), pow(s, 1, LV6), pow(s, 1, LV5), pow(s, 0, FILLER)]).toEqual([3500, 5000, 4500, 5500]);
  });
  it("SP01-032 may prune 3 and draw 1 after a Web card prunes it, not after another card does", () => {
    const s = scene({ hand: ["SP01-032"], field: [put("SP01-030", "FRONT")] }, {});
    take(s, "efek", "SP01-030");
    expect(prompts(s, "SP01-032")).toBe(true);
    take(s, "pakai");
    expect([side(s, 0).void.length, side(s, 0).hand.length, side(s, 0).deck.length]).toEqual([4, 2, 15]);
    const goblin = scene({ field: [put("CB01-006", "FRONT")], deck: ["SP01-032", ...repeat(FILLER, 12)] }, {});
    take(goblin, "efek", "CB01-006");
    expect(numbers(side(goblin, 0).void)).toEqual(["SP01-032"]);
    expect(prompts(goblin, "SP01-032")).toBe(false);
  });
  it("SP01-033 boosts its host", () => {
    const s = scene({ field: [put(FALCON, "BASE", "SP01-033")] }, {});
    expect([reach(s, 0, FALCON), pow(s, 0, FALCON)]).toEqual([3, 4500]);
  });
  it("SP01-033 boosts your Webs on BATTLE in your turn while both BATTLEs are even", () => {
    const stats = (foe: Placed[], active: 0 | 1 = 0): number[] => {
      const s = scene({ field: [put("SP01-033", "FRONT"), put(FILLER, "WING_L"), put(WEB, "BASE")] }, { field: foe }, { active });
      return [reach(s, 0, "SP01-033"), pow(s, 0, "SP01-033"), pow(s, 0, FILLER), pow(s, 0, WEB)];
    };
    const even = [put(FILLER, "FRONT"), put(FILLER, "BACK")];
    expect(stats(even)).toEqual([2, 3000, 5500, 3000]);
    expect(stats(even, 1)).toEqual([1, 2000, 5500, 3000]);
    expect(stats([put(FILLER, "FRONT"), put(FILLER, "BASE")])).toEqual([1, 2000, 5500, 3000]);
  });
  it("SP01-034 strips the other attached cards when attached", () => {
    const s = scene({ hand: [GWEN, "SP01-034"], field: webField(put(FILLER, "FRONT", FALCON, MACHINE)) }, {});
    attachByDestiny(s, FILLER);
    expect(attachedTo(s, 0, FILLER)).toEqual(["SP01-034"]);
    expect(numbers(side(s, 0).retreat)).toEqual([FALCON, MACHINE].sort());
  });
  it("SP01-034 prunes a Web from RETREAT for host Power+1000", () => {
    const s = scene({ field: [put(FILLER, "FRONT", "SP01-034")], retreat: [WEB, FALCON] }, {});
    take(s, "efek", "SP01-034");
    expect(pow(s, 0, FILLER)).toBe(6500);
    expect(numbers(side(s, 0).void)).toEqual([WEB]);
    expect(offered(scene({ field: [put(FILLER, "FRONT", "SP01-034")], retreat: [FALCON] }, {}), "efek", "SP01-034")).toBeUndefined();
  });
  it("SP01-035 trades itself for a Lv3 Spider-Man in VOID after your Human loses", () => {
    const s = attacking({ field: [put(FALCON, "FRONT"), put("SP01-035", "WING_L")], void: [DESTINY, "SP01-033"] }, { field: [put(FILLER, "FRONT")] });
    take(s, "serang", FALCON, "FRONT");
    expect(prompts(s, "SP01-035")).toBe(true);
    take(s, "pakai");
    take(s, "BASE");
    expect(unitOf(s, 0, DESTINY).place).toBe("BASE");
    expect(numbers(side(s, 0).void)).toEqual(["SP01-033", "SP01-035"]);
  });
  it("SP01-035 ignores a retreat by effect, a non-Human loser and its own loss", () => {
    const effect = scene({ field: [put(MAGIK, "FRONT"), put(FALCON, "BACK"), put("SP01-035", "WING_L")] }, {});
    take(effect, "efek", MAGIK);
    take(effect, "u", FALCON);
    expect(prompts(effect, "SP01-035")).toBe(false);
    for (const loser of [MACHINE, "SP01-035"]) {
      const s = attacking({ field: [put(loser, "FRONT"), ...(loser === MACHINE ? [put("SP01-035", "WING_L")] : [])], void: [DESTINY] }, { field: [put(FILLER, "FRONT")] });
      take(s, "serang", loser, "FRONT");
      expect(numbers(side(s, 0).retreat)).toEqual([loser]);
      expect(prompts(s, "SP01-035")).toBe(false);
    }
  });
  it("SP01-036 gives its host +1000 and prunes itself to return a yellow Human", () => {
    const s = scene({ field: [put(WEB, "FRONT", "SP01-036"), put(FALCON, "WING_L"), put(MACHINE, "BACK")] }, {});
    expect(pow(s, 0, WEB)).toBe(4000);
    take(s, "efek", "SP01-036");
    expect(numbers(side(s, 0).void)).toEqual(["SP01-036"]);
    expect(numbers(side(s, 0).hand)).toEqual([WEB]);
    const none = scene({ field: [put(FALCON, "FRONT", "SP01-036")] }, {});
    take(none, "efek", "SP01-036");
    expect(onField(none, 0, FALCON)).toBe(true);
    expect(side(none, 0).hand).toHaveLength(0);
  });
  it("SP01-037 gives a BATTLE host R+2 and may return to BASE", () => {
    const s = attacking({ field: [put(FALCON, "FRONT", "SP01-037")] }, { field: [put(FILLER, "FRONT")] });
    expect(reach(s, 0, FALCON)).toBe(4);
    take(s, "serang", FALCON, "FRONT");
    take(s, "pakai");
    expect(unitOf(s, 0, "SP01-037").place).toBe("BASE");
    expect(reach(scene({ field: [put(FALCON, "BASE", "SP01-037")] }, {}), 0, FALCON)).toBe(2);
  });
  it("SP01-038 retreats itself to cut 1000 and draws only when the target falls", () => {
    const against = (no: string, place: Place): Session => {
      const s = scene({ field: [put("SP01-038", "FRONT")] }, { field: [put(no, place)] });
      take(s, "efek", "SP01-038");
      return s;
    };
    const kill = against(GWEN, "BASE");
    expect(numbers(side(kill, 1).retreat)).toEqual([GWEN]);
    expect(side(kill, 0).hand).toHaveLength(1);
    const cut = against(FILLER, "FRONT");
    expect(pow(cut, 1, FILLER)).toBe(4500);
    expect(side(cut, 0).hand).toHaveLength(0);
    expect(numbers(side(cut, 0).retreat)).toEqual(["SP01-038"]);
  });
  const spore = (sets: number, hand: string[]): Session => {
    const s = attacking({ hand, field: [put(FALCON, "FRONT", "SP01-024"), ...covered(sets)], retreat: ["SP01-039", ULTRON] }, { field: [put(FILLER, "FRONT")] });
    take(s, "serang", FALCON, "FRONT");
    take(s, "pakai");
    take(s, "FRONT");
    take(s, "c", "SP01-039");
    return s;
  };
  it("SP01-039 brings an Ultron from RETREAT and sets the whole HAND", () => {
    const s = spore(0, [WEB, MACHINE]);
    take(s, "WING_L");
    expect(unitOf(s, 0, ULTRON).place).toBe("WING_L");
    expect(setCards(s)).toEqual([MACHINE, WEB].sort());
    expect(side(s, 0).hand).toHaveLength(0);
  });
  it("SP01-039 sends cards that do not fit in BASE to RETREAT and stops at 4 BASE cards", () => {
    const over = spore(3, repeat(WEB, 5));
    take(over, "WING_L");
    expect(setCards(over)).toHaveLength(6);
    expect(numbers(side(over, 0).retreat)).toEqual([FALCON, WEB, WEB].sort());
    const full = spore(4, [WEB]);
    expect(onField(full, 0, ULTRON)).toBe(false);
    expect(numbers(side(full, 0).hand)).toEqual([WEB]);
  });
  it("SP01-039 does nothing when called from HAND", () => {
    const s = scene({ hand: ["SP01-039", WEB], retreat: [ULTRON] }, {});
    call(s, "SP01-039", "FRONT");
    expect(onField(s, 0, ULTRON)).toBe(false);
    expect(side(s, 0).hand).toHaveLength(1);
  });
  it("SP01-040 has a Lv equal to its current R on the field", () => {
    expect(lv(scene({ field: [put("SP01-040", "BASE")] }, {}), 0, "SP01-040")).toBe(1);
    expect(lv(scene({ field: [put("SP01-040", "FRONT", "SP01-037")] }, {}), 0, "SP01-040")).toBe(3);
  });
  it("SP01-040 prunes a Hulk to enter BATTLE and cut an enemy of the same Lv", () => {
    const s = scene({ hand: ["SP01-040"], field: [put(HULK, "FRONT")] }, { field: [put(FALCON, "FRONT"), put(FILLER, "BACK")] });
    take(s, "efek", "SP01-040");
    take(s, "FRONT");
    expect(numbers(side(s, 0).void)).toEqual([HULK]);
    expect([pow(s, 1, FALCON), pow(s, 1, FILLER)]).toEqual([500, 5500]);
    expect(offered(scene({ hand: ["SP01-040"], field: [put(HULK, "BASE"), put(FALCON, "FRONT")] }, {}), "efek", "SP01-040")).toBeUndefined();
  });
});

describe("every sp01a card plays", () => {
  it("covers the 43 cards of the list", () => {
    expect(SP01A.size).toBe(43);
  });
  it("CB01-005 retreats a Knull it is attached to and nobody else", () => {
    const s = scene({ field: [put("SP01-009", "FRONT", "CB01-005"), put(KNULL, "WING_L")] }, {});
    take(s, "efek", "SP01-009");
    expect(numbers(side(s, 0).retreat)).toEqual(["CB01-005", KNULL].sort());
    const other = scene({ field: [put("SP01-009", "FRONT", "CB01-005"), put(FILLER, "WING_L")] }, {});
    take(other, "efek", "SP01-009");
    expect(attachedTo(other, 0, FILLER)).toEqual(["CB01-005"]);
  });
  it.each([...SP01A.keys()])("%s survives mixed play", (no) => {
    for (const step of [1, 3, 7]) {
      const mixed = { hand: [no, no, GWEN, LV5, BUSTER], retreat: [WEB, MACHINE, ULTRON, "SP01-003"], void: [DESTINY, GWEN] };
      const s = scene(
        { ...mixed, field: [put(HULK, "FRONT", no), put(GWEN, "WING_L", MACHINE), put(DESTINY, "BASE"), ...covered(4)] },
        { ...mixed, field: [put(LV6, "FRONT", GWEN), put(FALCON, "WING_R"), put(no, "BASE"), ...covered(2)] },
      );
      if (offered(s, "panggil", no)) take(s, "panggil", no);
      for (let i = 0; i < 250 && s.decision; i++) {
        const pick = options(s)[(i * step) % options(s).length];
        if (pick) choose(s, pick.id);
      }
      expect(s.game.state.turn).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("SP01 audit", () => {
  const withLowerHand = (run: () => void): void => {
    const base = new Map([...[...cards.keys()].map((no): [string, Script] => [no, {}]), ...CORE, ...SP01A]);
    installScripts(new Map([...base, [SHRINKER, { hand: [{ zone: "FIELD", level: () => -1 }] }]]));
    try {
      run();
    } finally {
      installScripts(base);
    }
  };
  it("SP01-002 compares with the current Lv of the revealed HAND card", () => withLowerHand(() => {
    const s = scene({ hand: [GWEN, WEB, "SP01-020"], field: webField(put("SP01-002", "FRONT"), put(SHRINKER, "BASE")) }, {});
    attachByDestiny(s, "SP01-002");
    take(s, "BACK");
    expect(unitOf(s, 0, "SP01-020").place).toBe("BACK");
  }));
  it("SP01-010 uses the current Lv of the revealed enemy HAND card", () => withLowerHand(() => {
    const s = scene({ field: [put("SP01-010", "FRONT")], retreat: [WEB, "SP01-020"] }, { hand: [FALCON], field: [put(SHRINKER, "BASE")] });
    take(s, "efek", "SP01-010");
    expect(setCards(s)).toEqual(["SP01-020"]);
  }));
  it("SP01-004 tells that a Daredevil prunes the entering character", () => {
    const s = scene({ hand: [FALCON], field: covered(4) }, { hand: ["SP01-004"], field: [put(DAREDEVIL, "BASE")] });
    call(s, FALCON, "FRONT");
    expect(decision(s)?.prompt).toMatch(/Daredevil.*VOID/);
  });
  it("SP01-024 tells that it also attaches a Machine from RETREAT", () => {
    const s = attacking({ field: [put(MACHINE, "FRONT", "SP01-024")] }, { field: [put(FILLER, "FRONT")] });
    take(s, "serang", MACHINE, "FRONT");
    expect(decision(s)?.prompt).toMatch(/pasang 1 Machine/);
  });
  it("SP01-006 works while attached, also with its host as the partner", () => {
    const foe = { field: [put(LV6, "FRONT"), put(LV5, "WING_L")] };
    const s = scene({ field: [put(FILLER, "FRONT", "SP01-006")] }, foe);
    take(s, "efek", "SP01-006");
    expect(numbers(side(s, 0).void)).toEqual([FILLER, "SP01-006"].sort());
    expect(side(s, 0).retreat).toHaveLength(0);
    expect(numbers(side(s, 1).void)).toEqual([LV6]);
    const other = scene({ field: [put(FILLER, "FRONT", "SP01-006", FALCON)] }, foe);
    take(other, "efek", "SP01-006");
    take(other, "c", FALCON);
    expect(onField(other, 0, FILLER)).toBe(true);
    expect(numbers(side(other, 1).void)).toEqual([LV5]);
  });
  it("SP01-006 prunes a card attached to itself as the partner", () => {
    const s = scene({ field: [put("SP01-006", "FRONT", FALCON)] }, { field: [put(LV5, "WING_L")] });
    take(s, "efek", "SP01-006");
    expect(numbers(side(s, 0).void)).toEqual([FALCON, "SP01-006"].sort());
    expect(numbers(side(s, 1).void)).toEqual([LV5]);
  });
  it("SP01-019 works while attached on WING, with its host as the partner", () => {
    const s = scene({ field: [put(FALCON, "WING_L", "SP01-019")] }, { field: [put(FILLER, "WING_L")] });
    take(s, "efek", "SP01-019");
    expect(numbers(side(s, 0).retreat)).toEqual([FALCON, "SP01-019"].sort());
    expect(numbers(side(s, 1).retreat)).toEqual([FILLER]);
  });
  it("SP01-029 moves from a BASE host to another character and gives R+1", () => {
    const s = scene({ field: [put(FILLER, "BASE", "SP01-029"), put(FALCON, "FRONT")] }, {});
    take(s, "efek", "SP01-029");
    expect(attachedTo(s, 0, FILLER)).toEqual([]);
    expect(attachedTo(s, 0, FALCON)).toEqual(["SP01-029"]);
    expect(reach(s, 0, FALCON)).toBe(3);
    expect(offered(scene({ field: [put(FILLER, "BASE", "SP01-029")] }, {}), "efek", "SP01-029")).toBeUndefined();
  });
  it("SP01-029 gives no R when it cannot move, and is not offered then", () => {
    const s = scene({ hand: [GWEN], field: [put("SP01-029", "BASE"), put(FALCON, "FRONT")] }, {});
    grant(s.game, unitOf(s, 0, "SP01-029"), "noMove", 1);
    take(s, "efek", "SP01-029");
    expect(onField(s, 0, "SP01-029")).toBe(true);
    expect(reach(s, 0, FALCON)).toBe(2);
    const later = scene({ hand: [GWEN], field: [put("SP01-029", "BASE"), put(FALCON, "FRONT")] }, {});
    grant(later.game, unitOf(later, 0, "SP01-029"), "noMove", 1);
    call(later, GWEN, "WING_L");
    expect(offered(later, "efek", "SP01-029")).toBeUndefined();
  });
  it("SP01-030 asks for the Web card only once when you pick by hand", () => {
    const s = scene({ hand: [GWEN, "SP01-030"], retreat: [WEB], field: webField(put(FILLER, "FRONT")) }, {}, { freeHand: 0 });
    call(s, GWEN, "BASE");
    take(s, "pakai");
    take(s, "c", "SP01-030");
    take(s, "u", FILLER);
    take(s, "pakai");
    take(s, "c", WEB);
    expect(decision(s)?.kind).toBe("action");
    expect(side(s, 0).hand).toHaveLength(2);
  });
});
