import { describe, expect, it } from "vitest";
import catalog from "../data/cards.json" with { type: "json" };
import { attachCard, attachUnit, setFlag, swapIn } from "../src/sim/engine.js";
import type { Place } from "../src/sim/model.js";
import type { Session } from "../src/sim/session.js";
import { type Placed, attacking, cards, covered, decision, numbers, offered, onField, options, pow, prompts, reach, repeat, scene, side, take, unitOf } from "./scene.js";

const CAP = "SD03-012";
const FALCON = "SD03-013";
const PUNK = "SP01-077";
const at = (no: string, place: Place, ...attached: string[]): Placed => ({ no, place, attached });
const labels = (s: Session): string[] => options(s).map((o) => o.label);
const attachFirstHandCard = (s: Session, host: string): void => {
  const [card] = side(s, 0).hand;
  if (!card) throw new Error("HAND is empty");
  attachCard(s.game, card, unitOf(s, 0, host));
  take(s, "tutup", FALCON);
};

describe("a card that leaves its place", () => {
  it.each([
    ["a character", [at("BP01-102", "FRONT")]],
    ["an attached card", [at(CAP, "FRONT", "BP01-102")]],
  ] as [string, Placed[]][])("triggers its RETREAT effect when %s is swapped out to RETREAT", (_label, field) => {
    const s = scene({ hand: [FALCON], field, retreat: ["SD03-008"] }, { field: [at("SD06-011", "BASE")] });
    const [fresh] = side(s, 0).retreat;
    const [unit] = side(s, 0).units;
    const old = field[0]?.no === "BP01-102" ? unit?.card : unit?.attached[0];
    if (!fresh || !unit || !old) throw new Error("Scene is incomplete");
    swapIn(s.game, 0, fresh, unit, old);
    take(s, "tutup", FALCON);
    if (prompts(s, "BP01-102")) take(s, "pakai");
    expect(numbers(side(s, 0).void)).toEqual(["BP01-102"]);
    expect(numbers(side(s, 1).void)).toEqual(["SD06-011"]);
  });

  it("may still take its own BATTLE-BASE move after it is detached", () => {
    const s = scene({ field: [at("BP02-071", "WING_L", "BP02-090")], retreat: [FALCON] }, {});
    take(s, "efek", "BP02-090");
    take(s, "FRONT");
    expect(offered(s, "pindah", "BP02-090")).toBeDefined();
  });

  it("counts as a BATTLE-BASE move when it is detached from BATTLE to BASE", () => {
    const s = scene({ field: [at("SD02-006", "FRONT", "SD04-006"), at(CAP, "WING_L")] }, {});
    take(s, "efek", "SD02-006");
    expect(side(s, 0).units.some((u) => u.card.no === "SD04-006" && u.place === "BASE")).toBe(true);
    expect([decision(s)?.source, decision(s)?.kind]).toEqual(["SD04-006", "target"]);
  });
});

describe("effects that name several cards", () => {
  it("offers the same card from RETREAT and from VOID separately", () => {
    const s = scene({ hand: ["EB01-014", FALCON], field: [at(CAP, "FRONT")], retreat: [PUNK], void: [PUNK, PUNK] }, {});
    attachFirstHandCard(s, CAP);
    expect(labels(s)).toEqual([expect.stringContaining("di RETREAT"), expect.stringContaining("di VOID")]);
  });

  it("lets BP02-001 choose which weakened enemy it reacts to", () => {
    const s = scene({ hand: ["LP01-047"], field: [at("BP02-001", "WING_L")] }, { field: [at(CAP, "WING_L"), at(FALCON, "WING_R")] });
    take(s, "panggil", "LP01-047");
    take(s, "FRONT");
    expect(decision(s)?.kind).toBe("order");
    const falcon = options(s).find((o) => o.label.includes("Falcon"));
    expect(labels(s)).toHaveLength(2);
    take(s, falcon?.id ?? "");
    expect(numbers(side(s, 1).void)).toEqual([FALCON]);
  });

  it("names the Web that SP01-070 would bring back", () => {
    const s = scene({ hand: [PUNK], field: [at("SP01-070", "BASE")] }, {});
    take(s, "efek", PUNK);
    take(s, "void");
    expect(prompts(s, "SP01-070")).toBe(true);
    expect(decision(s)?.prompt).toContain("Spider-Punk");
  });
});

describe("attached cards", () => {
  it("BP02-011 also silences an attached BP02-083, so it no longer protects", () => {
    const s = scene({ hand: ["SD06-011"] }, { field: [at("BP02-011", "FRONT", "BP02-083", "BP02-030")] });
    expect(pow(s, 1, "BP02-011")).toBe(8000);
    take(s, "panggil", "SD06-011");
    take(s, "WING_L");
    take(s, "pakai");
    expect(pow(s, 1, "BP02-011")).toBe(7000);
  });

  it("SP01-050 also protects the cards attached to its host from a Lv1 effect", () => {
    const s = scene({ hand: ["BP01-008"] }, { field: [at(CAP, "FRONT", "SP01-050", FALCON), at(CAP, "BASE", PUNK)] });
    take(s, "panggil", "BP01-008");
    take(s, "FRONT");
    take(s, "pakai");
    expect(numbers(side(s, 1).void)).toEqual([PUNK]);
  });

  it.each([
    ["BATTLE", "WING_L", 2],
    ["BASE", "BASE", 1],
  ] as [string, Place, number][])("SP01-016 sees a card moved from %s under a BASE host", (_label, place, expected) => {
    const s = scene({ hand: [FALCON, FALCON], field: [at("SP01-016", "FRONT"), at(CAP, "BASE"), at("SP01-079", place)] }, {});
    attachUnit(s.game, unitOf(s, 0, "SP01-079"), unitOf(s, 0, CAP));
    take(s, "panggil", FALCON);
    take(s, "WING_L");
    expect(reach(s, 0, "SP01-016")).toBe(expected);
  });

  it("CB01-006 moves from under its host to the enemy BASE, or to RETREAT when that BASE is full", () => {
    const start = (filled: number): Session => {
      const s = scene({ field: [at(CAP, "FRONT", "CB01-006")] }, { field: covered(filled) });
      take(s, "efek", "CB01-006");
      return s;
    };
    expect(unitOf(start(5), 1, "CB01-006").place).toBe("BASE");
    expect(numbers(side(start(6), 0).retreat)).toEqual(["CB01-006"]);
  });

  it.each([
    ["SD03-006", {}],
    ["SD03-008", { field: covered(1) }],
    ["SD06-008", { retreat: ["SD06-014"] }],
    ["PB02-015", { retreat: [FALCON] }],
  ])("%s keeps its activated effect under a BATTLE host and loses it in BASE", (no, extra) => {
    const under = (place: Place): Session => scene({ ...extra, field: [at(CAP, place, no), ...("field" in extra ? extra.field : [])] }, { field: [at(FALCON, "FRONT")] });
    expect(offered(under("FRONT"), "efek", no)).toBeDefined();
    expect(offered(under("BASE"), "efek", no) !== undefined).toBe(no === "PB02-015");
  });

  it("BP02-032 attaches a Doombot to another Doctor Doom while attached itself", () => {
    const s = scene({ hand: ["BP02-092"], field: [at("BP02-071", "FRONT", "BP02-032")] }, {});
    take(s, "efek", "BP02-032");
    expect(numbers(unitOf(s, 0, "BP02-071").attached)).toEqual(["BP02-032", "BP02-092"]);
  });
});

describe("card data", () => {
  it("gives every printing of a card the same name and text", () => {
    expect(cards.get("SP01-081")?.name).toBe(cards.get("SP01-061")?.name);
    const english = (no: string): string | undefined => catalog.find((c) => c.cardNo === no)?.effect.en;
    expect(english("SP01-065")).toBe(english("EB01-014"));
  });
});
