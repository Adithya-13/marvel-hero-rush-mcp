import { describe, expect, it } from "vitest";
import { buildCatalog, cleanCardNo, cleanName, cleanText } from "../src/cards/normalize.js";
import type { RawCard } from "../src/cards/schema.js";

const raw = (overrides: Partial<RawCard>): RawCard => ({
  card_no: "BP01-019",
  card_type: "character",
  rarity: "R",
  name: "「Vibranium Mining」Black Panther",
  effect: "effect",
  feature: "Human/Avengers",
  attribute: "Red",
  level: "3",
  power: "1500",
  attack_range: "2",
  product_series: "BP01",
  ...overrides,
});

describe("text cleanup", () => {
  it("removes upstream R_ artifacts and keeps letter case", () => {
    expect(cleanName("[ViR_Branium Mining] R_Black Panther")).toBe("[Vibranium Mining] Black Panther");
    expect(cleanText("(R_BATTLE) amR_Bil")).toBe("(BATTLE) ambil");
    expect(cleanName("DaMerahevil")).toBe("Daredevil");
  });

  it("unifies name brackets and line breaks", () => {
    expect(cleanName("「The Web of Destiny」\nSpider-Man")).toBe("[The Web of Destiny] Spider-Man");
  });

  it("repairs card numbers", () => {
    expect(cleanCardNo("SPO1-021")).toBe("SP01-021");
    expect(cleanCardNo("SD06-001-SEC")).toBe("SD06-001");
    expect(cleanCardNo("BP01-096 ")).toBe("BP01-096");
  });
});

describe("buildCatalog", () => {
  it("merges languages and printings into one card", () => {
    const { cards, conflicts } = buildCatalog(
      [raw({}), raw({ rarity: "MR" })],
      [raw({ attribute: "Merah", effect: "efek" })],
    );
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ color: "red", rarities: ["MR", "R"], effect: { id: "efek", en: "effect" } });
    expect(conflicts).toEqual([]);
  });

  it("falls back to English when Indonesian is missing", () => {
    const { cards } = buildCatalog([raw({ card_no: "EB01-009" })], []);
    expect(cards[0]?.name).toEqual({ en: "[Vibranium Mining] Black Panther" });
  });

  it("corrects known Indonesian data errors without reporting a conflict", () => {
    const { cards, conflicts } = buildCatalog(
      [raw({ card_no: "BP02-098", power: "2500" })],
      [raw({ card_no: "BP02-098", power: "2300", effect: "efek" })],
    );
    expect(cards[0]).toMatchObject({ power: 2500, effect: { id: "efek", en: "effect" } });
    expect(conflicts).toEqual([]);
  });

  it("corrects known English data errors", () => {
    const { cards } = buildCatalog([raw({ card_no: "SP01-065", effect: "wrong text" })], []);
    expect(cards[0]?.effect.en).toContain("back to your HAND");
  });

  it("drops rush point cards and reports stat conflicts", () => {
    const { cards, conflicts } = buildCatalog(
      [
        raw({ power: "2000" }),
        raw({ card_type: "impact", card_no: "BP01-121" }),
        raw({ card_no: "SD05-019", name: "RUSH POINT" }),
      ],
      [raw({})],
    );
    expect(cards).toHaveLength(1);
    expect(conflicts).toEqual([{ cardNo: "BP01-019", field: "power", values: ["1500", "2000"] }]);
  });
});
