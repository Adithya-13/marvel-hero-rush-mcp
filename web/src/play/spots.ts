import { type State } from "../../../src/sim/model.js";

export const spotsOf = (state: State): Map<number, string> =>
  new Map(
    state.players.flatMap((p, side) => [
      ...p.deck.map((c): [number, string] => [c.uid, `deck-${side}`]),
      ...p.hand.map((c): [number, string] => [c.uid, `hand-${c.uid}`]),
      ...p.retreat.map((c): [number, string] => [c.uid, `retreat-${side}`]),
      ...p.void.map((c): [number, string] => [c.uid, `void-${side}`]),
      ...p.units.flatMap((u) => [u.card, ...u.attached].map((c): [number, string] => [c.uid, `unit-${u.card.uid}`])),
    ]),
  );
