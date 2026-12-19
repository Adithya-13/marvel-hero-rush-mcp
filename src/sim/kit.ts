import {
  addMod,
  ask,
  attachCard,
  base,
  battle,
  canAttach,
  deploy,
  def,
  findUnit,
  freePlaces,
  freeSlots,
  hideCard,
  level,
  nameHas,
  pickCard,
  pickPlace,
  pickUnit,
  player,
  power,
  pruneFromRetreat,
  pruneUnit,
  randomOf,
  range,
  relocate,
  retreatUnit,
  say,
  setTopOfDeck,
  short,
  targetable,
  traitHas,
  uniqueAllows,
  type AutoEffect,
  type Script,
  type Source,
  type Trigger,
} from "./engine.js";
import { BASE_LIMIT, isBattle, isWing, other, type Card, type Game, type GameEvent, type Place, type Side, type Steps, type Unit } from "./model.js";

export const vanilla: Script = {};
export const mine = (g: Game, s: Source): Unit[] => player(g, s.side).units.filter((u) => !u.faceDown);
export const myBattle = (g: Game, s: Source): Unit[] => battle(g, s.side);
export const myBase = (g: Game, s: Source): Unit[] => base(g, s.side).filter((u) => !u.faceDown);
export const mySet = (g: Game, s: Source): Unit[] => base(g, s.side).filter((u) => u.faceDown);
export const foes = (g: Game, s: Source): Unit[] => battle(g, other(s.side));
export const foeField = (g: Game, s: Source): Unit[] => player(g, other(s.side)).units.filter((u) => !u.faceDown);
export const foeBase = (g: Game, s: Source): Unit[] => base(g, other(s.side)).filter((u) => !u.faceDown);
export const foeSet = (g: Game, s: Source): Unit[] => base(g, other(s.side)).filter((u) => u.faceDown);
export const hittable = (g: Game, s: Source, units: Unit[]): Unit[] => units.filter((u) => targetable(g, s, u));
export const onFront = (units: Unit[]): Unit[] => units.filter((u) => u.place === "FRONT");
export const onWing = (units: Unit[]): Unit[] => units.filter((u) => isWing(u.place));
export const onBack = (units: Unit[]): Unit[] => units.filter((u) => u.place === "BACK");

export const unitName = (g: Game, u: Unit, part: string): boolean => !u.faceDown && nameHas(g, u.card, part);
export const unitTrait = (g: Game, u: Unit, part: string): boolean => !u.faceDown && traitHas(g, u.card, part);
export const unitColor = (g: Game, u: Unit, color: string): boolean => !u.faceDown && def(g, u.card).color === color;
export const cardsOn = (g: Game, side: Side): Card[] => player(g, side).units.flatMap((u) => (u.faceDown ? [] : [u.card, ...u.attached]));
export const otherName = (g: Game, s: Source, card: Card): boolean => def(g, card).name !== def(g, s.card).name;

export const self = (s: Source, ev: GameEvent): boolean => "uid" in ev && ev.uid === s.card.uid;
export const entered = (s: Source, ev: GameEvent): boolean => ev.type === "enter" && ev.uid === s.card.uid;
export const called = (s: Source, ev: GameEvent): boolean => ev.type === "enter" && ev.uid === s.card.uid && ev.byCall;
export const attacks = (s: Source, ev: GameEvent): boolean => ev.type === "attack" && ev.uid === s.card.uid && !s.attached;
export const hostAttacks = (s: Source, ev: GameEvent): boolean => ev.type === "attack" && s.attached && ev.uid === s.unit?.card.uid;
export const movedBase = (s: Source, ev: GameEvent): boolean => ev.type === "moved" && ev.kind === "battleBase" && ev.uid === s.card.uid;
export const FALLS = ["retreated", "followed", "unattached"] as const;
export const fellFromField = (s: Source, ev: GameEvent): boolean =>
  (ev.type === "retreated" || ((ev.type === "followed" || ev.type === "unattached") && ev.to === "RETREAT")) && ev.card.uid === s.card.uid;
export const followedHost = (s: Source, ev: GameEvent): boolean => ev.type === "followed" && ev.to === "RETREAT" && ev.card.uid === s.card.uid;
export const paidForCall = (s: Source, ev: GameEvent): boolean => ev.type === "retreated" && ev.reason === "rule" && ev.card.uid === s.card.uid;
export const lostFight = (s: Source, ev: GameEvent): boolean => ev.type === "retreated" && ev.reason === "fight" && ev.card.uid === s.card.uid;
export const discardedByEffect = (s: Source, ev: GameEvent): boolean => ev.type === "discarded" && ev.byEffect && ev.card.uid === s.card.uid;
export const lostOrFoeEffect = (s: Source, ev: GameEvent): boolean =>
  ev.type === "retreated" && ev.side === s.side && (ev.reason === "fight" || (ev.reason === "effect" && ev.by !== s.side));

export const grave = (g: Game, side: Side, test: (c: Card) => boolean = () => true): Card[] => player(g, side).retreat.filter(test);
export const voided = (g: Game, side: Side, test: (c: Card) => boolean = () => true): Card[] => player(g, side).void.filter(test);
export const inHand = (g: Game, side: Side, test: (c: Card) => boolean = () => true): Card[] => player(g, side).hand.filter(test);
export const lowHint = (g: Game) => (c: Card): number => -def(g, c).power / 1000 + (def(g, c).level > 4 ? 1 : 0);
export const strongHint = (g: Game) => (c: Card): number => def(g, c).power / 1000 + def(g, c).range * 0.4;
export const threat = (g: Game) => (u: Unit): number => power(g, u) / 1000 + range(g, u);
export const ownLoss = (g: Game) => (u: Unit): number => (u.faceDown ? 1 : -power(g, u) / 1000 - (isBattle(u.place) ? 1 : 0));
export const worthIt = (useful: boolean): number => (useful ? 1 : -1);

export const still = (g: Game, unit: Unit | null | undefined): Unit | undefined => (unit && findUnit(g, unit.card.uid) === unit ? unit : undefined);
export const modsIn = (zone: AutoEffect["zone"], mods: NonNullable<AutoEffect["mods"]>): AutoEffect => ({ zone, mods });
export const flagsIn = (zone: AutoEffect["zone"], flags: NonNullable<AutoEffect["flags"]>): AutoEffect => ({ zone, flags });
export const own = (s: Source): Unit | null => (s.attached ? null : s.unit);
export const host = (s: Source): Unit | null => (s.attached ? s.unit : null);
export const canMill: Pick<Trigger, "can"> = { can: (g, s) => player(g, s.side).deck.length > 1 };
export const spots = (g: Game, side: Side, zone: "FIELD" | "BATTLE" | "WING" | "BASE"): Place[] => {
  if (zone === "FIELD") return freePlaces(g, side);
  if (zone === "BASE") return base(g, side).length < BASE_LIMIT ? ["BASE"] : [];
  return zone === "WING" ? freeSlots(g, side).filter(isWing) : freeSlots(g, side);
};
export const canBring = (g: Game, side: Side, card: Card, zone: "FIELD" | "BATTLE" | "WING" | "BASE"): boolean =>
  spots(g, side, zone).length > 0 && uniqueAllows(g, side, card);
export function* bring(g: Game, side: Side, card: Card, zone: "FIELD" | "BATTLE" | "WING" | "BASE", chooser: Side = card.owner): Steps<Unit | null> {
  if (!canBring(g, side, card, zone)) return null;
  const place = yield* pickPlace(g, chooser, card, spots(g, side, zone));
  return deploy(g, side, card, place);
}
export function* bringOne(g: Game, s: Source, prompt: string, cards: Card[], zone: "FIELD" | "BATTLE" | "WING" | "BASE", skip?: string): Steps<Unit | null> {
  const card = yield* pickCard(g, s, prompt, cards.filter((c) => canBring(g, s.side, c, zone)), strongHint(g), "target", skip);
  return card ? yield* bring(g, s.side, card, zone, s.side) : null;
}
export function* attachOne(g: Game, s: Source, prompt: string, cards: Card[], hosts: Unit[], skip?: string): Steps<Unit | null> {
  const card = yield* pickCard(g, s, prompt, cards.filter((c) => hosts.some((h) => canAttach(g, c, h))), strongHint(g), "target", skip);
  if (!card) return null;
  const to = yield* pickUnit(g, s, `Pasang ${short(g, card)} ke siapa?`, hosts.filter((h) => canAttach(g, card, h)), (u) => power(g, u) / 1000 + (isBattle(u.place) ? 2 : 0));
  if (to) attachCard(g, card, to);
  return to;
}

export const sendToBase = (g: Game, unit: Unit, by: Side): "BASE" | "RETREAT" | null => {
  if (base(g, unit.side).length >= BASE_LIMIT) {
    retreatUnit(g, unit, "effect", by);
    return "RETREAT";
  }
  return relocate(g, unit, "BASE") ? "BASE" : null;
};
export const canMoveOnce = (g: Game, unit: Unit): boolean =>
  !unit.faceDown && (unit.place === "BASE" ? freeSlots(g, unit.side).length > 0 : base(g, unit.side).length < BASE_LIMIT);
export function* moveOnce(g: Game, s: Source, unit: Unit): Steps<boolean> {
  if (!canMoveOnce(g, unit)) return false;
  return relocate(g, unit, unit.place === "BASE" ? yield* pickPlace(g, s.side, unit.card, freeSlots(g, unit.side)) : "BASE");
}

export function* weaken(g: Game, s: Source, amount: number, units: Unit[] = foes(g, s)): Steps<Unit | null> {
  const hint = (u: Unit): number => (power(g, u) <= amount ? 10 : 0) + power(g, u) / 1000;
  const unit = yield* pickUnit(g, s, `Siapa yang Power-nya dikurangi ${amount}?`, units, hint);
  if (unit) addMod(g, unit, "power", -amount, s.side);
  return unit;
}
export function* strengthen(g: Game, s: Source, amount: number, units: Unit[]): Steps<Unit | null> {
  const unit = yield* pickUnit(g, s, `Siapa yang dapat Power +${amount}?`, units, (u) => (isBattle(u.place) ? 3 : 0) + power(g, u) / 2000);
  if (unit) addMod(g, unit, "power", amount, s.side);
  return unit;
}
export function* retreatOne(g: Game, s: Source, units: Unit[], prompt = "Siapa yang masuk RETREAT?"): Steps<Unit | null> {
  const unit = yield* pickUnit(g, s, prompt, units, threat(g));
  if (unit) retreatUnit(g, unit, "effect", s.side);
  return unit;
}
export function* pruneOne(g: Game, s: Source, units: Unit[], prompt = "Siapa yang masuk VOID?"): Steps<Unit | null> {
  const unit = yield* pickUnit(g, s, prompt, units, threat(g));
  if (unit) pruneUnit(g, unit, s.side);
  return unit;
}
export function* discardOne(g: Game, s: Source, test: (c: Card) => boolean, drop: (g: Game, c: Card) => void): Steps<Card | null> {
  const card = yield* pickCard(g, s, "Buang kartu mana dari tangan?", inHand(g, s.side, test), lowHint(g), "discard");
  if (card) drop(g, card);
  return card;
}
export function* pruneGrave(g: Game, s: Source, cards: Card[] = grave(g, s.side)): Steps<Card | null> {
  const card = yield* pickCard(g, s, "Kartu mana yang dipindah dari RETREAT ke VOID?", cards, lowHint(g));
  if (card) pruneFromRetreat(g, card, s.side);
  return card;
}
export const setTops = (g: Game, side: Side, count: number): number => {
  let done = 0;
  while (done < count && setTopOfDeck(g, side)) done++;
  return done;
};
export const hideAll = (g: Game, side: Side, cards: Card[]): Card[] => cards.filter((c) => hideCard(g, side, c));
export const retreatRandomSet = (g: Game, s: Source, count: number): Unit[] => {
  const hit = randomOf(g, foeSet(g, s), count);
  hit.forEach((u) => retreatUnit(g, u, "effect", s.side));
  return hit;
};
export const deckTop = (g: Game, side: Side, count: number): Card[] => player(g, side).deck.slice(0, count);
export const reveal = (g: Game, s: Source, cards: Card[], where: string): void =>
  say(g, s.side, "effect", `${player(g, s.side).name} nunjukin ${cards.map((c) => short(g, c)).join(", ")} dari ${where}`, { cards: cards.map((c) => c.no), act: "ditunjukin" });
export function* yesNo(g: Game, s: Source, prompt: string, hint: number, side: Side = s.side): Steps<boolean> {
  const answer = yield* ask(g, side, "optional", prompt, [{ id: "pakai", label: "Ya", hint }, { id: "lewat", label: "Nggak", hint: 0 }], { source: s.card.no });
  return answer === "pakai";
}
export const levelTotal = (g: Game, units: Unit[]): number => units.reduce((sum, u) => sum + (u.faceDown ? 0 : level(g, u)), 0);
export const powerTotal = (g: Game, units: Unit[]): number => units.reduce((sum, u) => sum + power(g, u), 0);
