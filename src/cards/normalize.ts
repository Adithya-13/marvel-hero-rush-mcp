import { correctIndonesian } from "./corrections.js";
import type { Card, Color, Conflict, Language, RawCard } from "./schema.js";

const colorByLabel: Record<string, Color> = {
  Red: "red",
  Merah: "red",
  Yellow: "yellow",
  Kuning: "yellow",
  Blue: "blue",
  Biru: "blue",
  Green: "green",
  Hijau: "green",
  Orange: "orange",
  Oranye: "orange",
  Purple: "purple",
  Ungu: "purple",
};

export const cleanCardNo = (value: string): string =>
  value
    .trim()
    .replace(/^SPO1/, "SP01")
    .replace(/-(SEC|UR)$/, "");

export const cleanText = (value: string): string =>
  value
    .replace(/(?<=[a-z])R_B/g, "b")
    .replace(/R_(?=[A-Za-z])/g, "")
    .replace(/(?<=[A-Za-z])Merah(?=[a-z])/g, "red")
    .trim();

export const cleanName = (value: string): string =>
  cleanText(value)
    .replace(/\s*\n\s*/g, " ")
    .replace(/^[「\[]([^」\]]*)[」\]]\s*/, "[$1] ");

const parseStat = (value: string): number | null => {
  const trimmed = value.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
};

const parseColor = (value: string): Color | null => colorByLabel[value.trim()] ?? null;

const misspelledTraits: Readonly<Record<string, string>> = { Symblote: "Symbiote" };
const parseTraits = (value: string): string[] =>
  value
    .split("/")
    .map((trait) => misspelledTraits[trait.trim()] ?? trait.trim())
    .filter(Boolean);

const toCard = (raw: RawCard, language: Language): Card => ({
  cardNo: cleanCardNo(raw.card_no),
  series: raw.product_series.trim(),
  color: parseColor(raw.attribute),
  level: parseStat(raw.level),
  power: parseStat(raw.power),
  range: parseStat(raw.attack_range),
  traits: parseTraits(raw.feature),
  rarities: [raw.rarity.trim()],
  name: { [language]: cleanName(raw.name) },
  effect: { [language]: cleanText(raw.effect) },
  image: raw.image?.url.startsWith("https://") ? raw.image.url : null,
});

const union = (left: string[], right: string[]): string[] => [...new Set([...left, ...right])].sort();

const mergeCards = (primary: Card, secondary: Card): Card => ({
  cardNo: primary.cardNo,
  series: primary.series,
  color: primary.color ?? secondary.color,
  level: primary.level ?? secondary.level,
  power: primary.power ?? secondary.power,
  range: primary.range ?? secondary.range,
  traits: primary.traits.length > 0 ? primary.traits : secondary.traits,
  rarities: union(primary.rarities, secondary.rarities),
  name: { ...secondary.name, ...primary.name },
  effect: { ...secondary.effect, ...primary.effect },
  image: primary.image ?? secondary.image,
});

const comparedFields = ["color", "level", "power", "range"] as const;

const findConflicts = (left: Card, right: Card): Conflict[] =>
  comparedFields
    .filter((field) => left[field] !== null && right[field] !== null && left[field] !== right[field])
    .map((field) => ({ cardNo: left.cardNo, field, values: [String(left[field]), String(right[field])] }));

const dedupeConflicts = (conflicts: Conflict[]): Conflict[] => [
  ...new Map(conflicts.map((conflict) => [JSON.stringify(conflict), conflict])).values(),
];

export const buildCatalog = (
  english: RawCard[],
  indonesian: RawCard[],
): { cards: Card[]; conflicts: Conflict[] } => {
  const prioritized = [
    ...indonesian.map((raw) => ({ raw, language: "id" as const })),
    ...english.map((raw) => ({ raw, language: "en" as const })),
  ].filter(({ raw }) => raw.card_type === "character" && raw.name.trim() !== "RUSH POINT");

  const catalog = new Map<string, Card>();
  const conflicts: Conflict[] = [];

  for (const { raw, language } of prioritized) {
    const parsed = toCard(raw, language);
    const card = language === "id" ? correctIndonesian(parsed) : parsed;
    const existing = catalog.get(card.cardNo);
    if (existing) conflicts.push(...findConflicts(existing, card));
    catalog.set(card.cardNo, existing ? mergeCards(existing, card) : card);
  }

  return {
    cards: [...catalog.values()].sort((a, b) => a.cardNo.localeCompare(b.cardNo)),
    conflicts: dedupeConflicts(conflicts),
  };
};
