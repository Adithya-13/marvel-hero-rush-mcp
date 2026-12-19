import { z } from "zod";

export const rawCardSchema = z.object({
  card_no: z.string(),
  card_type: z.enum(["character", "impact"]),
  rarity: z.string(),
  name: z.string(),
  effect: z.string(),
  feature: z.string(),
  attribute: z.string(),
  level: z.string(),
  power: z.string(),
  attack_range: z.string(),
  product_series: z.string(),
  image: z.object({ url: z.string() }).nullish(),
});

export const rawPageSchema = z.object({
  total: z.number(),
  list: z.array(rawCardSchema),
});

export type RawCard = z.infer<typeof rawCardSchema>;
export type RawPage = z.infer<typeof rawPageSchema>;

export type Language = "id" | "en";
export type Color = "red" | "yellow" | "blue" | "green" | "orange" | "purple";
export type Localized = Partial<Record<Language, string>>;

export type Card = {
  cardNo: string;
  series: string;
  color: Color | null;
  level: number | null;
  power: number | null;
  range: number | null;
  traits: string[];
  rarities: string[];
  name: Localized;
  effect: Localized;
  image: string | null;
};

export type Conflict = {
  cardNo: string;
  field: "color" | "level" | "power" | "range";
  values: string[];
};
