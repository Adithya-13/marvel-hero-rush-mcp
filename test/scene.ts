import catalog from "../data/cards.json" with { type: "json" };
import type { Card as CatalogCard } from "../src/cards/schema.js";
import { toCards } from "../src/sim/cards.js";
import { deckById } from "../src/sim/decks.js";
import { level, power, range, settle } from "../src/sim/engine.js";
import { type Card, type Decision, type Option, type Place, type Player, type Side, type State, type Unit } from "../src/sim/model.js";
import { begin, choose, newState, type Session } from "../src/sim/session.js";

export type Placed = { no: string; place: Place; down?: boolean; attached?: string[]; placedTurn?: number };
export type SideSpec = { hand?: string[]; field?: Placed[]; retreat?: string[]; void?: string[]; deck?: string[]; points?: number };

export const cards = toCards(catalog as CatalogCard[]);
export const BU = deckById("biru-ungu").cards;
export const DOOM = deckById("doom").cards;
export const FILLER = "SD03-012";
export const repeat = (no: string, count: number): string[] => Array.from({ length: count }, () => no);
export const covered = (count: number, no = FILLER): Placed[] => repeat(no, count).map((each) => ({ no: each, place: "BASE", down: true }));

export const buildPlayer = (spec: SideSpec, side: Side, turn: number): Player => {
  const ids = { next: side * 1000 + 1 };
  const card = (no: string): Card => ({ uid: ids.next++, no, owner: side });
  const unit = (placed: Placed): Unit => ({
    card: card(placed.no),
    side,
    place: placed.place,
    faceDown: placed.down ?? false,
    attached: (placed.attached ?? []).map(card),
    placedTurn: placed.placedTurn ?? turn - 2,
    movedTurn: 0,
    attacks: 0,
    extraAttacks: 0,
    mods: [],
    autos: [],
    flags: [],
    autoFlags: [],
  });
  return {
    name: `P${side}`,
    deck: (spec.deck ?? repeat(FILLER, 20)).map(card),
    hand: (spec.hand ?? []).map(card),
    retreat: (spec.retreat ?? []).map(card),
    void: (spec.void ?? []).map(card),
    units: (spec.field ?? []).map(unit),
    points: spec.points ?? 0,
  };
};

export const scene = (mine: SideSpec, foe: SideSpec, extra: Partial<State> = {}): Session => {
  const turn = extra.turn ?? 3;
  const state: State = {
    ...newState({ seed: 1, decks: [BU, DOOM], names: ["P0", "P1"], first: 0 }),
    turn,
    phase: "action",
    players: [buildPlayer(mine, 0, turn), buildPlayer(foe, 1, turn)],
    ...extra,
  };
  settle({ state, cards, log: () => undefined });
  return begin(state, cards);
};
export const attacking = (mine: SideSpec, foe: SideSpec, extra: Partial<State> = {}): Session => scene(mine, foe, { phase: "attack", ...extra });

export const side = (session: Session, which: Side): Player => session.game.state.players[which];
export const allCards = (session: Session): Card[] =>
  session.game.state.players.flatMap((p) => [...p.deck, ...p.hand, ...p.retreat, ...p.void, ...p.units.flatMap((u) => [u.card, ...u.attached])]);
export const numbers = (list: Card[]): string[] => list.map((c) => c.no).sort();
export const unitOf = (session: Session, which: Side, no: string): Unit => {
  const found = side(session, which).units.find((u) => u.card.no === no);
  if (!found) throw new Error(`${no} is not on the field of P${which}`);
  return found;
};
export const onField = (session: Session, which: Side, no: string): boolean => side(session, which).units.some((u) => !u.faceDown && u.card.no === no);
export const pow = (session: Session, which: Side, no: string): number => power(session.game, unitOf(session, which, no));
export const reach = (session: Session, which: Side, no: string): number => range(session.game, unitOf(session, which, no));
export const lv = (session: Session, which: Side, no: string): number => level(session.game, unitOf(session, which, no));

export const decision = (session: Session): Decision | null => session.decision;
export const options = (session: Session): Option[] => decision(session)?.options ?? [];
export const offered = (session: Session, prefix: string, no?: string, suffix = ""): Option | undefined => {
  const known = new Map(allCards(session).map((c) => [c.uid, c.no]));
  return options(session).find((o) => o.id.startsWith(prefix) && o.id.endsWith(suffix) && (no === undefined || (o.uids ?? []).some((uid) => known.get(uid) === no)));
};
export const take = (session: Session, prefix: string, no?: string, suffix = ""): void => {
  const found = offered(session, prefix, no, suffix);
  if (!found) throw new Error(`No option ${prefix} ${no ?? ""} ${suffix} in: ${decision(session)?.prompt} [${options(session).map((o) => o.id).join(", ")}]`);
  choose(session, found.id);
};
export const prompts = (session: Session, no: string): boolean => decision(session)?.kind === "optional" && decision(session)?.source === no;
export const PASSES: readonly string[] = ["selesai", "tetap", "tahan", "lewat"];
export const passTurn = (session: Session): void => {
  const started = session.game.state.turn;
  while (session.decision && session.game.state.turn === started) {
    const pass = options(session).find((o) => PASSES.includes(o.id)) ?? options(session)[0];
    if (!pass) throw new Error("Nothing to pass with");
    choose(session, pass.id);
  }
};

