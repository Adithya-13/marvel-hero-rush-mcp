import type { Card } from "../cards/schema.js";
import type { CardDef, Cards } from "./model.js";

const toDef = (card: Card): CardDef => ({
  no: card.cardNo,
  name: card.name.en || card.name.id || card.cardNo,
  level: card.level ?? 0,
  power: card.power ?? 0,
  range: card.range ?? 0,
  color: card.color ?? "",
  traits: card.traits,
  text: card.effect.id || card.effect.en || "",
});

export const toCards = (catalog: readonly Card[]): Cards => new Map(catalog.map((card) => [card.cardNo, toDef(card)]));
