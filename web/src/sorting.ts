import type { Card } from "../../src/cards/schema.js";

export type SortId = "level" | "power" | "color" | "number";

export const sorts: readonly { id: SortId; label: string }[] = [
  { id: "level", label: "Urut level" },
  { id: "power", label: "Urut power" },
  { id: "color", label: "Urut warna" },
  { id: "number", label: "Urut nomor" },
];

const byNumber = (left: Card, right: Card): number => left.cardNo.localeCompare(right.cardNo);
const byLevel = (left: Card, right: Card): number => (left.level ?? 0) - (right.level ?? 0);

const orders: Record<SortId, (left: Card, right: Card) => number> = {
  level: byLevel,
  power: (left, right) => (right.power ?? 0) - (left.power ?? 0),
  color: (left, right) => (left.color ?? "").localeCompare(right.color ?? "") || byLevel(left, right),
  number: byNumber,
};

export const sortCards = (cards: Card[], sort: SortId): Card[] => [...cards].sort((left, right) => orders[sort](left, right) || byNumber(left, right));
