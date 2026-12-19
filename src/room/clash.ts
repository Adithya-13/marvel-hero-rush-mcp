import { findUnit } from "../sim/engine.js";
import { other, type Decision, type Game, type Place, type Side, type Slot } from "../sim/model.js";

export type Strike = { uid: number; side: Side; slot: Slot };
export type Clash = { uid: number; side: Side; place: Place };

export const strikeOf = (side: Side, choice: string): Strike | null => {
  const [kind, uid, slot] = choice.split(":");
  return kind === "serang" && uid && slot ? { uid: Number(uid), side, slot: slot as Slot } : null;
};

export const clashAfter = (game: Game, clash: Clash | null, side: Side, id: string): Clash | null => {
  const [verb, first, slot] = id.split(":");
  if (verb === "serang") return { uid: Number(first), side: other(side), place: slot as Place };
  if (!clash) return null;
  if (verb === "target") return { ...clash, place: first as Place };
  const blocker = verb === "block" ? findUnit(game, Number(first)) : undefined;
  return blocker ? { ...clash, place: blocker.place } : clash;
};

export const isClashing = (game: Game, next: Decision | null): boolean => next !== null && !next.checkpoint && game.state.phase === "attack";
