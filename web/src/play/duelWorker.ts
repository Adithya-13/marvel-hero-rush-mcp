import type { Card } from "../../../src/cards/schema.js";
import { toCards } from "../../../src/sim/cards.js";
import { playDuel, type Duel } from "../../../src/sim/duel.js";
import type { Cards } from "../../../src/sim/model.js";

export type DuelOrder = { catalog: Card[] } | { duel: Duel };

let cards: Cards = new Map();
addEventListener("message", ({ data }: MessageEvent<DuelOrder>) => {
  if ("catalog" in data) cards = toCards(data.catalog);
  else postMessage(playDuel(data.duel, cards));
});
