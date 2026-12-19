import type { Card, Color, Language } from "../../src/cards/schema.js";

export const colors: readonly { id: Color; label: string }[] = [
  { id: "red", label: "Merah" },
  { id: "yellow", label: "Kuning" },
  { id: "blue", label: "Biru" },
  { id: "green", label: "Hijau" },
  { id: "orange", label: "Oranye" },
  { id: "purple", label: "Ungu" },
];

export const colorLabel = (id: string): string => colors.find((color) => color.id === id)?.label ?? "Tanpa warna";

export const cardName = (card: Card): string => card.name.id ?? card.name.en ?? card.cardNo;

export const pictureUrl = (card: Card, width: 320 | 640): string | null =>
  card.image ? `${card.image}?imageView2/2/w/${width}/q/80/format/webp/ignore-error/1` : null;

const abilityStart = /(?<!COUNTER[\u00b7\-\s]*)(?=(?:COUNTER[\u00b7\-\s]*)?(?:ACTI|TRIG|AUTO)\s*[\u3010(])|(?=\[(?:COUNTER[\u00b7\-\s]*)?(?:ACTI|TRIG|AUTO)[\]\s])/g;

export const splitAbilities = (effect: string): string[] =>
  effect
    .split(/\n+/)
    .flatMap((line) => line.split(abilityStart))
    .map((part) => part.trim())
    .filter(Boolean);

export const effectIn = (card: Card, language: Language): string => card.effect[language] ?? card.effect.id ?? card.effect.en ?? "";

export const languagesOf = (card: Card): Language[] => (["id", "en"] as const).filter((language) => Boolean(card.effect[language]));
