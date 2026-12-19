import catalog from "../../data/cards.json" with { type: "json" };
import type { Card } from "../cards/schema.js";
import { toCards } from "../sim/cards.js";

const all = catalog as Card[];
export const catalogCards: ReadonlyMap<string, Card> = new Map(all.map((card) => [card.cardNo, card]));
export const tableCards = toCards(all);
