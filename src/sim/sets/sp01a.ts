import {
  addMod,
  ask,
  attachCard,
  attachUnit,
  base,
  canAttach,
  cardToDeck,
  cardToHand,
  cardToRetreat,
  coverUnit,
  def,
  detach,
  discardFromHand,
  draw,
  emit,
  findUnit,
  freeSlots,
  grant,
  handLevel,
  hasFlag,
  hideCard,
  keyword,
  level,
  millTop,
  nameHas,
  pickCard,
  pickPlace,
  pickUnit,
  player,
  power,
  pruneDeck,
  pruneFromHand,
  pruneFromRetreat,
  pruneUnit,
  randomOf,
  range,
  reattach,
  removeAttached,
  retreatUnit,
  say,
  settle,
  short,
  swapHost,
  swapIn,
  takeOver,
  targetable,
  toHand,
  traitHas,
  uniqueAllows,
  type AutoEffect,
  type Keyword,
  type Script,
  type Source,
  type Trigger,
} from "../engine.js";
import {
  FALLS,
  bring,
  bringOne,
  canBring,
  called,
  deckTop,
  discardOne,
  entered,
  fellFromField,
  flagsIn,
  foeBase,
  foeField,
  foes,
  followedHost,
  grave,
  hideAll,
  hittable,
  host,
  hostAttacks,
  inHand,
  lostFight,
  lowHint,
  mine,
  modsIn,
  myBattle,
  mySet,
  onWing,
  otherName,
  own,
  ownLoss,
  pruneGrave,
  pruneOne,
  retreatOne,
  reveal,
  still,
  strengthen,
  strongHint,
  threat,
  unitName,
  unitTrait,
  vanilla,
  voided,
  weaken,
  worthIt,
} from "../kit.js";
import { BASE_LIMIT, isBattle, other, placeLabel, type Card, type Game, type GameEvent, type Side, type Steps, type Unit } from "../model.js";

type Held = { unit: Unit; card: Card };
type Way = "RETREAT" | "VOID";

const KEYWORDS: readonly Keyword[] = ["UNIQUE", "COUNTER", "BLOCK", "ONSLAUGHT", "DOUBLE ATTACK", "ASSAULT", "AIR STRIKE"];

const trait = (g: Game, part: string) => (c: Card): boolean => traitHas(g, c, part);
const named = (g: Game, ...parts: string[]) => (c: Card): boolean => parts.some((part) => nameHas(g, c, part));
const printedLevel = (g: Game, card: Card): number => def(g, card).level;
const isRed = (g: Game) => (c: Card): boolean => def(g, c).color === "red";
const lowWeb = (g: Game) => (c: Card): boolean => printedLevel(g, c) <= 3 && traitHas(g, c, "Web");
const spiderMen = (g: Game) => (c: Card): boolean => printedLevel(g, c) === 3 && nameHas(g, c, "Spider-Man");
const cardsIn = (unit: Unit): Card[] => [unit.card, ...unit.attached];

const held = (g: Game, s: Source, units: Unit[], test: (card: Card, unit: Unit) => boolean = () => true): Held[] =>
  hittable(g, s, units).flatMap((unit) => cardsIn(unit).filter((card) => test(card, unit)).map((card) => ({ unit, card })));
const isHost = ({ unit, card }: Held): boolean => unit.card === card;
const heldLevel = (g: Game, spot: Held): number => (isHost(spot) ? level(g, spot.unit) : printedLevel(g, spot.card));
const heldLabel = (g: Game, spot: Held): string =>
  isHost(spot)
    ? `${short(g, spot.card)}${spot.unit.faceDown ? " (tertutup)" : ""} di ${placeLabel[spot.unit.place]}`
    : `${short(g, spot.card)} yang terpasang di ${short(g, spot.unit.card)}`;
function* pickHeld(g: Game, s: Source, prompt: string, spots: Held[], hint: (spot: Held) => number): Steps<Held | null> {
  if (spots.length === 0) return null;
  const options = spots.map((spot) => ({ id: `c${spot.card.uid}`, label: heldLabel(g, spot), hint: hint(spot), uids: [spot.card.uid] }));
  const id = yield* ask(g, s.side, "target", prompt, options, { source: s.card.no });
  return spots.find(({ card }) => `c${card.uid}` === id) ?? null;
}
const removeHeld = (g: Game, s: Source, spot: Held, to: Way): void => {
  if (!isHost(spot)) removeAttached(g, spot.unit, spot.card, to, s.side);
  else if (to === "VOID") pruneUnit(g, spot.unit, s.side);
  else retreatUnit(g, spot.unit, "effect", s.side);
};
const here = (g: Game, s: Source): Held | null => {
  const unit = still(g, s.unit);
  if (!unit || unit.faceDown) return null;
  const card = s.attached ? unit.attached.find((c) => c.uid === s.card.uid) : unit.card;
  return card?.uid === s.card.uid ? { unit, card } : null;
};
const leave = (g: Game, s: Source, to: Way): boolean => {
  const spot = here(g, s);
  if (spot) removeHeld(g, s, spot, to);
  return spot !== null;
};

const cardByUid = (g: Game, uid: number): Card | undefined =>
  g.state.players.flatMap((p) => [...p.units.flatMap(cardsIn), ...p.hand, ...p.retreat, ...p.void, ...p.deck]).find((c) => c.uid === uid);
const bySourceTrait = (g: Game, ev: GameEvent, part: string): boolean => {
  const source = "source" in ev && ev.source !== undefined ? cardByUid(g, ev.source) : undefined;
  return source !== undefined && traitHas(g, source, part);
};
const youAttach = (s: Source, ev: GameEvent): boolean => ev.type === "attached" && ev.uid === s.card.uid && ev.by === s.side;
const gotAttached = (s: Source, ev: GameEvent): boolean => ev.type === "attached" && !s.attached && ev.host === s.card.uid;
const cameFromRetreat = (s: Source, ev: GameEvent): boolean => ev.type === "enter" && entered(s, ev) && ev.from === "RETREAT";
const fellByEffect = (s: Source, ev: GameEvent): boolean => fellFromField(s, ev) && (ev.type === "unattached" || ("reason" in ev && ev.reason === "effect"));
const myHumanFell = (g: Game, s: Source, ev: GameEvent): boolean => ev.type === "retreated" && ev.side === s.side && traitHas(g, ev.card, "Human");
const myHumanLost = (g: Game, s: Source, ev: GameEvent): boolean =>
  ev.type === "retreated" && myHumanFell(g, s, ev) && ev.reason === "fight" && isBattle(ev.from);
const winner = (g: Game, s: Source, ev: GameEvent): Unit | undefined => {
  const unit = ev.type === "won" && ev.attacking === true && ev.side === s.side ? findUnit(g, ev.uid) : undefined;
  return unit?.side === s.side ? unit : undefined;
};

const hostGets = (zone: AutoEffect["zone"], changes: (g: Game, unit: Unit) => { power?: number; range?: number }): AutoEffect =>
  modsIn(zone, (g, s) => {
    const unit = host(s);
    if (!unit) return [];
    const change = changes(g, unit);
    return [
      { target: unit, stat: "range", op: "add", value: change.range ?? 0 },
      { target: unit, stat: "power", op: "add", value: change.power ?? 0 },
    ];
  });
const deckOver = (g: Game, s: Source, count: number): boolean => player(g, s.side).deck.length > count;
const inCounter = (g: Game, value: number): number => (g.state.phase === "action" ? -2 : value);
const returnsWithHost = (zone: "BATTLE" | "BASE", prompt = `Taruh kartu ini dari RETREAT ke ${zone}?`, after?: (g: Game, s: Source, unit: Unit) => Steps): Trigger => ({
  zone: "RETREAT",
  on: "followed",
  optional: prompt,
  when: (_g, s, ev) => followedHost(s, ev),
  can: (g, s) => canBring(g, s.side, s.card, zone),
  *run(g, s) {
    const unit = yield* bring(g, s.side, s.card, zone);
    if (unit && after) yield* after(g, s, unit);
  },
});

const gwenSpots = (g: Game, s: Source): Held[] =>
  held(g, s, mine(g, s), (card, unit) => named(g, "Ghost-Spider", "Gwen")(card) && uniqueAllows(g, s.side, s.card, [card]) && !(unit.card === card && hasFlag(unit, "noMove")));
const lowHumans = (g: Game, s: Source): Unit[] => hittable(g, s, myBattle(g, s)).filter((u) => level(g, u) <= 3 && unitTrait(g, u, "Human"));
const weakest = (g: Game, s: Source): Unit[] => {
  const lowest = Math.min(...foes(g, s).map((u) => power(g, u)));
  return foes(g, s).filter((u) => power(g, u) === lowest);
};
const sixes = (g: Game, units: Unit[]): Unit[] => units.filter((u) => level(g, u) === 6);
const carnageHosts = (g: Game, s: Source): Unit[] =>
  hittable(g, s, mine(g, s)).filter((u) => printedLevel(g, u.card) <= 5 && unitTrait(g, u, "Human") && canAttach(g, s.card, u));
const busters = (g: Game, s: Source): Held[] => held(g, s, mine(g, s), named(g, "Buster"));
const goblinFuel = (g: Game, s: Source): Held[] => held(g, s, mine(g, s), (card) => card.uid !== s.card.uid);
const pantherKey = (s: Source): string => `panther:${s.card.uid}`;
const otherBattle = (g: Game, s: Source): Unit[] => hittable(g, s, myBattle(g, s)).filter((u) => u !== s.unit);
const pantherSpots = (g: Game, s: Source): Held[] =>
  held(g, s, mine(g, s), (card, unit) => unit.card !== card && (unit !== s.unit || otherBattle(g, s).length > 0));
const sablePartners = (g: Game, s: Source): Unit[] => onWing(hittable(g, s, myBattle(g, s))).filter((u) => u.card.uid !== s.card.uid && range(g, u) >= 2);
const sableTargets = (g: Game, s: Source): Unit[] => foes(g, s).filter((u) => level(g, u) <= 5 && u.place !== "FRONT");
const coverTargets = (g: Game, s: Source): Unit[] => {
  const unit = own(s);
  return unit ? foeBase(g, s).filter((u) => level(g, u) <= level(g, unit) && unitTrait(g, u, "Human")) : [];
};
const attachable = (g: Game, cards: Card[], hosts: Unit[]): Card[] => cards.filter((card) => hosts.some((unit) => canAttach(g, card, unit)));
const everyone = (g: Game, s: Source): Unit[] => hittable(g, s, [...mine(g, s), ...foeField(g, s)]);
const webInHand = (g: Game, s: Source): Card[] => attachable(g, inHand(g, s.side, trait(g, "Web")), everyone(g, s));
const mechHosts = (g: Game, s: Source): Unit[] =>
  !s.attached && s.unit && hasFlag(s.unit, "noMove") ? [] : hittable(g, s, mine(g, s)).filter((u) => u !== s.unit && canAttach(g, s.card, u));
const moveOnto = (g: Game, s: Source, to: Unit): boolean => {
  const spot = here(g, s);
  if (!spot) return false;
  if (isHost(spot)) return attachUnit(g, spot.unit, to);
  reattach(g, spot.card, spot.unit, to);
  return true;
};
const lowestWeb = (g: Game, side: Side): Card[] => {
  const webs = voided(g, side, trait(g, "Web"));
  const lowest = Math.min(...webs.map((c) => printedLevel(g, c)));
  return webs.filter((c) => printedLevel(g, c) === lowest);
};
const hulks = (g: Game, s: Source): Unit[] => hittable(g, s, myBattle(g, s)).filter((u) => unitName(g, u, "Hulk"));
const abilityCount = (g: Game, units: Unit[]): number => units.reduce((sum, u) => sum + KEYWORDS.filter((word) => keyword(g, u, word)).length, 0);
const baseCards = (g: Game, side: Side): number => base(g, side).reduce((sum, u) => sum + cardsIn(u).length, 0);
const pruneBothDecks = (g: Game, s: Source, count: number): void => {
  pruneDeck(g, s.side, count);
  pruneDeck(g, other(s.side), count);
};
function* hideWholeHand(g: Game, s: Source): Steps {
  const room = (): number => BASE_LIMIT - base(g, s.side).length;
  while (room() > 0 && inHand(g, s.side).length > room()) {
    const card = yield* pickCard(g, s, "BASE nggak muat semua. Kartu mana yang ditaruh tertutup?", inHand(g, s.side), strongHint(g));
    if (!card) return;
    hideCard(g, s.side, card);
  }
  hideAll(g, s.side, inHand(g, s.side));
  inHand(g, s.side).forEach((card) => cardToRetreat(g, card));
}

export const SP01A: ReadonlyMap<string, Script> = new Map<string, Script>([
  ["CB01-001", {
    keywords: ["UNIQUE"],
    autos: [modsIn("BATTLE", (g, s) => {
      const unit = own(s);
      return unit ? [{ target: unit, stat: "power", op: "add", value: 500 * voided(g, s.side, (c) => traitHas(g, c, "Web") && otherName(g, s, c)).length }] : [];
    })],
    triggers: [{
      zone: "FIELD",
      on: "attached",
      optional: "Lepas kartu ini ke BATTLE lu?",
      when: (g, s, ev) => youAttach(s, ev) && s.unit !== null && unitTrait(g, s.unit, "Web"),
      can: (g, s) => here(g, s) !== null && freeSlots(g, s.side).length > 0,
      *run(g, s) {
        const place = yield* pickPlace(g, s.side, s.card, freeSlots(g, s.side));
        const spot = here(g, s);
        if (spot) detach(g, spot.unit, spot.card, place);
      },
    }],
  }],
  ["CB01-002", {
    keywords: ["UNIQUE"],
    actions: [
      {
        zone: "FIELD",
        label: "tukar kartu ini dengan karakter yang dipasanginya",
        times: 1,
        can: (g, s) => {
          const unit = host(s);
          return unit !== null && unitTrait(g, unit, "Human") && targetable(g, s, unit) && !hasFlag(unit, "noMove");
        },
        hint: (g, s) => (s.unit && def(g, s.unit.card).power < def(g, s.card).power ? 25 : -3),
        *run(g, s) {
          if (s.unit) swapHost(g, s.unit, s.card);
        },
      },
      {
        zone: "HAND",
        label: "tukar kartu ini dengan Ghost-Spider atau Gwen di FIELD lu, 1 karakter lawan Power -1000",
        counter: true,
        can: (g, s) => gwenSpots(g, s).length > 0,
        hint: (g, s) => (gwenSpots(g, s).some((spot) => isHost(spot) && isBattle(spot.unit.place)) ? 28 : -3),
        *run(g, s) {
          const spot = yield* pickHeld(g, s, "Tukar dengan siapa?", gwenSpots(g, s), (x) => (isBattle(x.unit.place) ? 5 : 0) + (isHost(x) ? 4 : 0));
          if (!spot) return;
          swapIn(g, s.side, s.card, spot.unit, spot.card);
          yield* weaken(g, s, 1000);
        },
      },
    ],
  }],
  ["CB01-003", {
    triggers: [
      {
        zone: "BATTLE",
        on: "attack",
        when: (_g, s, ev) => hostAttacks(s, ev),
        *run(g, s) {
          pruneDeck(g, s.side, 1);
        },
      },
      {
        zone: "FIELD",
        on: "enter",
        when: (_g, s, ev) => called(s, ev),
        *run(g, s) {
          const cards = deckTop(g, s.side, 3);
          reveal(g, s, cards, "atas deck");
          const card = yield* pickCard(g, s, "Kartu Web mana yang masuk tangan?", cards.filter(trait(g, "Web")), strongHint(g));
          if (card) cardToHand(g, card);
          pruneDeck(g, s.side, cards.length - (card ? 1 : 0));
        },
      },
    ],
  }],
  ["CB01-004", {
    actions: [{
      zone: "BACK",
      label: "buang 1 kartu dari tangan, lalu boleh taruh 1 Archenemy dari tangan ke BATTLE",
      times: 1,
      counter: true,
      can: (g, s) => inHand(g, s.side).length > 0,
      hint: (g, s) => (inHand(g, s.side).length > 1 && inHand(g, s.side, named(g, "Archenemy")).some((c) => canBring(g, s.side, c, "BATTLE")) ? 26 : -3),
      *run(g, s) {
        const card = yield* pickCard(g, s, "Buang kartu mana dari tangan?", inHand(g, s.side), (c) => lowHint(g)(c) - (nameHas(g, c, "Archenemy") ? 9 : 0), "discard");
        if (!card) return;
        discardFromHand(g, card);
        yield* bringOne(g, s, "Archenemy mana yang ditaruh ke BATTLE?", inHand(g, s.side, named(g, "Archenemy")), "BATTLE", "Nggak usah");
      },
    }],
  }],
  ["CB01-005", {
    keywords: ["BLOCK"],
    triggers: [{
      zone: "FIELD",
      on: "attached",
      when: (g, s, ev) => youAttach(s, ev) && s.unit !== null && unitName(g, s.unit, "Knull"),
      *run(g, s) {
        const spot = here(g, s);
        if (spot && targetable(g, s, spot.unit)) retreatUnit(g, spot.unit, "effect", s.side);
      },
    }],
    actions: [{
      zone: "BATTLE",
      label: "VOID 1 Human Lv3 ke bawah di BATTLE lu, kartu ini dapat Power sebesar Power karakter itu",
      times: 1,
      counter: true,
      can: (g, s) => own(s) !== null && lowHumans(g, s).length > 0,
      hint: (g) => inCounter(g, 1),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Siapa yang masuk VOID?", lowHumans(g, s), (u) => power(g, u) / 1000);
        if (!unit) return;
        const gained = power(g, unit);
        pruneUnit(g, unit, s.side);
        const self = still(g, own(s));
        if (self) addMod(g, self, "power", gained, s.side);
      },
    }],
  }],
  ["CB01-006", {
    actions: [{
      zone: "BATTLE",
      label: "VOID 1 kartu teratas deck, ambil 2 kartu, lalu kartu ini pindah ke BASE lawan",
      times: 1,
      can: (g, s) => deckOver(g, s, 3),
      hint: (g, s) => (deckOver(g, s, 10) ? 16 : -3),
      *run(g, s) {
        if (pruneDeck(g, s.side, 1).length < 1) return;
        draw(g, s.side, 2);
        const spot = here(g, s);
        if (!spot) return;
        const { unit, card } = spot;
        const full = base(g, other(s.side)).length >= BASE_LIMIT;
        if (!isHost(spot)) {
          if (full) removeAttached(g, unit, card, "RETREAT", s.side);
          else detach(g, unit, card, "BASE", other(s.side));
        } else if (full) retreatUnit(g, unit, "effect", s.side);
        else takeOver(g, unit, other(s.side), "BASE");
      },
    }],
    triggers: [{
      zone: "FIELD",
      on: "turnStart",
      once: true,
      when: (_g, s, ev) => ev.type === "turnStart" && ev.side === s.side && s.card.owner !== s.side,
      *run(g, s) {
        pruneDeck(g, s.side, 3, "bottom");
      },
    }],
  }],
  ["CB01-007", {
    keywords: ["UNIQUE", "COUNTER"],
    autos: [modsIn("BACK", (g, s) =>
      g.state.active === s.side ? [] : myBattle(g, s).filter((u) => u.place === "FRONT" && unitTrait(g, u, "Web")).map((target) => ({ target, stat: "power", op: "add", value: 1000 })),
    )],
    actions: [{
      zone: "BASE",
      label: "pindahkan 1 Human dari RETREAT ke VOID",
      times: 1,
      can: (g, s) => grave(g, s.side, trait(g, "Human")).length > 0,
      hint: () => -1,
      *run(g, s) {
        yield* pruneGrave(g, s, grave(g, s.side, trait(g, "Human")));
      },
    }],
  }],
  ["SP01-001", {
    keywords: ["UNIQUE"],
    triggers: [
      {
        zone: "RETREAT",
        on: FALLS,
        optional: "Buang 1 kartu dari tangan buat masang kartu ini ke 1 Human lu yang Lv aslinya 5 ke bawah?",
        hint: (g, s) => worthIt(carnageHosts(g, s).length > 0 && inHand(g, s.side).length > 1),
        when: (_g, s, ev) => fellFromField(s, ev),
        can: (g, s) => inHand(g, s.side).length > 0,
        *run(g, s) {
          if (!(yield* discardOne(g, s, () => true, discardFromHand))) return;
          const unit = yield* pickUnit(g, s, "Pasang ke siapa?", carnageHosts(g, s), (u) => (isBattle(u.place) ? 5 : 0) + power(g, u) / 1000);
          if (unit) attachCard(g, s.card, unit);
        },
      },
      {
        zone: "BATTLE",
        on: "attached",
        when: (_g, s, ev) => youAttach(s, ev),
        *run(g, s) {
          yield* weaken(g, s, 2000, weakest(g, s));
        },
      },
    ],
  }],
  ["SP01-002", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "BATTLE",
      on: "attached",
      once: true,
      when: (_g, s, ev) => gotAttached(s, ev),
      can: (g, s) => inHand(g, s.side, isRed(g)).length > 0,
      *run(g, s) {
        const fits = (c: Card): boolean => {
          const unit = here(g, s)?.unit;
          return unit !== undefined && isBattle(unit.place) && level(g, unit) === handLevel(g, c);
        };
        const card = yield* pickCard(g, s, "Tunjukin karakter merah mana dari tangan?", inHand(g, s.side, isRed(g)), (c) => (fits(c) ? 9 : 0) + strongHint(g)(c));
        if (!card) return;
        reveal(g, s, [card], "tangan");
        emit(g, { type: "revealed", side: s.side, card });
        if (fits(card)) yield* bring(g, s.side, card, "BATTLE");
      },
    }],
  }],
  ["SP01-003", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "RETREAT",
      label: "masukin 1 karakter Lv6 BATTLE lu ke RETREAT, lalu taruh kartu ini ke FIELD",
      can: (g, s) => myBattle(g, s).length < foes(g, s).length && sixes(g, hittable(g, s, myBattle(g, s))).length > 0,
      hint: (g, s) => (uniqueAllows(g, s.side, s.card) && sixes(g, hittable(g, s, foes(g, s))).length > 0 ? 8 : -5),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Karakter Lv6 mana yang masuk RETREAT?", sixes(g, myBattle(g, s)), ownLoss(g));
        if (!unit) return;
        retreatUnit(g, unit, "effect", s.side);
        yield* bring(g, s.side, s.card, "FIELD");
      },
    }],
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      when: (_g, s, ev) => cameFromRetreat(s, ev),
      *run(g, s) {
        if (!(yield* retreatOne(g, s, sixes(g, foes(g, s)), "Karakter Lv6 lawan mana yang masuk RETREAT?"))) return;
        const card = yield* pickCard(g, s, "Kartu mana dari tangan yang balik ke bawah deck?", inHand(g, s.side), lowHint(g));
        if (card) cardToDeck(g, card, "bottom", s.side);
        const unit = still(g, own(s));
        if (unit) grant(g, unit, "noCost", s.side);
      },
    }],
  }],
  ["SP01-004", {
    triggers: [
      {
        zone: "HAND",
        on: "enter",
        optional: "Karakter Human lawan masuk FIELD. Taruh Elektra ini dari tangan ke BATTLE? Kalau ada Daredevil di FIELD lu, karakter itu masuk VOID.",
        when: (g, s, ev) => {
          const unit = ev.type === "enter" && ev.side !== s.side && !ev.attached ? findUnit(g, ev.uid) : undefined;
          return unit !== undefined && level(g, unit) <= 3 && unitTrait(g, unit, "Human");
        },
        can: (g, s) => canBring(g, s.side, s.card, "BATTLE"),
        *run(g, s, ev) {
          if (!(yield* bring(g, s.side, s.card, "BATTLE"))) return;
          const unit = ev.type === "enter" ? findUnit(g, ev.uid) : undefined;
          if (unit && unit.side !== s.side && targetable(g, s, unit) && mine(g, s).some((u) => unitName(g, u, "Daredevil"))) pruneUnit(g, unit, s.side);
        },
      },
      {
        zone: "RETREAT",
        on: FALLS,
        when: (_g, s, ev) => fellByEffect(s, ev),
        *run(g, s) {
          const unit = yield* pickUnit(g, s, "Siapa yang dapat R+1?", mine(g, s), (u) => (isBattle(u.place) ? 3 : 0) + power(g, u) / 2000);
          if (unit) addMod(g, unit, "range", 1, s.side);
        },
      },
    ],
  }],
  ["SP01-005", {
    keywords: ["UNIQUE"],
    autos: [modsIn("BATTLE", (g, s) => {
      const unit = own(s);
      return unit ? [{ target: unit, stat: "power", op: "add", value: 1000 * grave(g, s.side, named(g, "Buster")).length }] : [];
    })],
    actions: [{
      zone: "HAND",
      label: "masukin semua Buster lu di FIELD ke RETREAT, lalu taruh kartu ini ke BATTLE",
      counter: true,
      can: (g, s) => freeSlots(g, s.side).length > 0 && busters(g, s).length > 0,
      hint: (g, s) => (uniqueAllows(g, s.side, s.card) ? inCounter(g, 2) : -5),
      *run(g, s) {
        const gone = busters(g, s);
        const hosts = gone.filter(isHost);
        const loose = gone.filter(({ unit }) => !hosts.some((spot) => spot.unit === unit));
        [...hosts, ...loose].forEach((spot) => removeHeld(g, s, spot, "RETREAT"));
        yield* bring(g, s.side, s.card, "BATTLE");
      },
    }],
  }],
  ["SP01-006", {
    actions: [{
      zone: "BATTLE",
      label: "VOID kartu ini dan 1 karakter lain atau kartu terpasang di FIELD lu, lalu VOID 1 karakter lawan yang Lv-nya sama dengan totalnya",
      times: 1,
      can: (g, s) => goblinFuel(g, s).length > 0,
      hint: (g, s) => {
        const self = here(g, s);
        const sums = self ? goblinFuel(g, s).map((spot) => heldLevel(g, spot) + heldLevel(g, self)) : [];
        return hittable(g, s, foes(g, s)).some((u) => level(g, u) >= 5 && sums.includes(level(g, u))) ? 10 : -5;
      },
      *run(g, s) {
        const self = here(g, s);
        if (!self) return;
        const sum = (spot: Held): number => heldLevel(g, spot) + heldLevel(g, self);
        const useful = (spot: Held): boolean => hittable(g, s, foes(g, s)).some((u) => level(g, u) === sum(spot));
        const spot = yield* pickHeld(g, s, "Siapa yang ikut masuk VOID?", goblinFuel(g, s), (x) => (useful(x) ? 9 : 0) - def(g, x.card).power / 1000);
        if (!spot) return;
        const lv = sum(spot);
        (isHost(spot) ? [self, spot] : [spot, self]).forEach((gone) => removeHeld(g, s, gone, "VOID"));
        yield* pruneOne(g, s, foes(g, s).filter((u) => level(g, u) === lv), `Karakter Lv${lv} lawan mana yang masuk VOID?`);
      },
    }],
  }],
  ["SP01-007", {
    autos: [
      flagsIn("FIELD", (_g, s) => {
        const unit = host(s);
        return unit ? [{ target: unit, flag: "+ASSAULT" }] : [];
      }),
      hostGets("FIELD", (g, unit) => ({ range: unitTrait(g, unit, "Web") ? 1 : 0 })),
    ],
    actions: [{
      zone: "FIELD",
      label: "1 karakter lu Power +2000, lalu kartu ini masuk RETREAT",
      times: 1,
      counter: true,
      can: (g, s) => hittable(g, s, mine(g, s)).length > 0,
      hint: (g) => inCounter(g, 2),
      *run(g, s) {
        const unit = yield* strengthen(g, s, 2000, mine(g, s));
        if (unit) leave(g, s, "RETREAT");
      },
    }],
  }],
  ["SP01-008", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "FIELD",
      on: "retreated",
      once: true,
      optional: "Masukin 1 kartu BASE lu ke RETREAT buat ambil 1 kartu?",
      hint: (g, s) => worthIt(mySet(g, s).length > 0),
      when: (g, s, ev) => myHumanFell(g, s, ev),
      can: (g, s) => held(g, s, base(g, s.side)).length > 0 && deckOver(g, s, 1),
      *run(g, s) {
        const spot = yield* pickHeld(g, s, "Kartu BASE mana yang masuk RETREAT?", held(g, s, base(g, s.side)), ({ unit, card }) => (unit.faceDown ? 5 : 0) - def(g, card).power / 1000);
        if (!spot) return;
        removeHeld(g, s, spot, "RETREAT");
        draw(g, s.side, 1);
      },
    }],
  }],
  ["SP01-009", {
    actions: [{
      zone: "BATTLE",
      label: "pindahkan 1 kartu terpasang lu ke kartu ini, atau dari kartu ini ke karakter BATTLE lain",
      times: 1,
      can: (g, s) => own(s) !== null && pantherSpots(g, s).length > 0,
      hint: (g, s) => (pantherSpots(g, s).some(({ unit }) => unit !== s.unit) ? 14 : -3),
      *run(g, s) {
        const self = own(s);
        const spot = yield* pickHeld(g, s, "Kartu terpasang mana yang dipindah?", pantherSpots(g, s), ({ unit }) => (unit === self ? 0 : 5));
        if (!self || !spot) return;
        const target = spot.unit === self ? yield* pickUnit(g, s, `Pasang ${short(g, spot.card)} ke siapa?`, otherBattle(g, s), (u) => power(g, u)) : self;
        if (!target) return;
        g.state.memo[pantherKey(s)] = 1;
        reattach(g, spot.card, spot.unit, target);
        delete g.state.memo[pantherKey(s)];
      },
    }],
    triggers: [{
      zone: "BATTLE",
      on: "attached",
      when: (g, s, ev) => gotAttached(s, ev) && g.state.memo[pantherKey(s)] === 1,
      *run(g, s) {
        millTop(g, other(s.side), 2);
      },
    }],
  }],
  ["SP01-010", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "BATTLE",
      label: "tunjukin 1 kartu acak dari tangan lawan, taruh 1 karakter ber-Lv sama dari RETREAT tertutup ke BASE",
      times: 1,
      can: (g, s) => inHand(g, other(s.side)).length > 0,
      hint: (g, s) => (base(g, s.side).length < BASE_LIMIT && grave(g, s.side).length > 0 ? 14 : -1),
      *run(g, s) {
        const [shown] = randomOf(g, inHand(g, other(s.side)), 1);
        if (!shown) return;
        say(g, s.side, "effect", `${short(g, shown)} di tangan ${player(g, other(s.side)).name} ditunjukin`, { cards: [shown.no], act: "ditunjukin" });
        emit(g, { type: "revealed", side: s.side, card: shown });
        if (base(g, s.side).length >= BASE_LIMIT) return;
        const card = yield* pickCard(g, s, "Kartu mana yang ditaruh tertutup ke BASE?", grave(g, s.side, (c) => printedLevel(g, c) === handLevel(g, shown)), lowHint(g));
        if (card) hideCard(g, s.side, card);
      },
    }],
  }],
  ["SP01-011", {
    actions: [{
      zone: "BATTLE",
      label: "buang kartu sebanyak karakter BATTLE lawan, kartu ini dapat Lv+1, R+1, dan Power +1000 per kartu",
      times: 1,
      can: (g, s) => own(s) !== null && foes(g, s).length > 0 && inHand(g, s.side).length >= foes(g, s).length,
      hint: (g, s) => (foes(g, s).length <= 2 && inHand(g, s.side).length >= 5 ? 6 : -3),
      *run(g, s) {
        const count = foes(g, s).length;
        for (let i = 0; i < count; i++) {
          const card = yield* discardOne(g, s, () => true, discardFromHand);
          if (!card) return;
        }
        const unit = own(s);
        if (!unit) return;
        addMod(g, unit, "level", count, s.side);
        addMod(g, unit, "range", count, s.side);
        addMod(g, unit, "power", count * 1000, s.side);
      },
    }],
  }],
  ["SP01-012", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "BATTLE",
      label: "masukin 1 Human BATTLE lu ke RETREAT, lalu VOID 1 karakter lawan Lv3 ke bawah kalau BATTLE lu lebih sedikit",
      times: 1,
      can: (g, s) => hittable(g, s, myBattle(g, s)).some((u) => unitTrait(g, u, "Human")),
      hint: (g, s) => (myBattle(g, s).length - 1 < foes(g, s).length && hittable(g, s, foes(g, s)).some((u) => level(g, u) <= 3) ? 5 : -5),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Human mana yang masuk RETREAT?", myBattle(g, s).filter((u) => unitTrait(g, u, "Human")), ownLoss(g));
        if (!unit) return;
        retreatUnit(g, unit, "effect", s.side);
        if (myBattle(g, s).length < foes(g, s).length) yield* pruneOne(g, s, foes(g, s).filter((u) => level(g, u) <= 3));
      },
    }],
  }],
  ["SP01-013", {
    cuts: [{
      zone: "BACK",
      change: (g, s, unit, amount) => (unit.side === s.side && isBattle(unit.place) ? Math.max(0, amount - 500 * sixes(g, mine(g, s)).length) : amount),
    }],
  }],
  ["SP01-014", {
    triggers: [{
      zone: "RETREAT",
      on: "followed",
      when: (_g, s, ev) => followedHost(s, ev),
      *run(g, s) {
        yield* bringOne(g, s, "Karakter Web mana yang ditaruh ke BASE?", [...grave(g, s.side, lowWeb(g)), ...voided(g, s.side, lowWeb(g))], "BASE");
      },
    }],
    actions: [{
      zone: "HAND",
      label: "buang kartu ini, lalu ambil 1 kartu tertutup dari BASE ke tangan",
      can: () => true,
      hint: () => -4,
      *run(g, s) {
        discardFromHand(g, s.card);
        const sets = mySet(g, s);
        const card = yield* pickCard(g, s, "Kartu tertutup mana yang balik ke tangan?", sets.map((u) => u.card), strongHint(g));
        const unit = sets.find((u) => u.card === card);
        if (unit) toHand(g, unit, s.side);
      },
    }],
  }],
  ["SP01-015", {
    keywords: ["UNIQUE"],
    triggers: [
      {
        zone: "BATTLE",
        on: "attack",
        optional: "VOID 1 kartu teratas dari deck kedua pemain?",
        when: (_g, s, ev) => hostAttacks(s, ev),
        can: (g, s) => deckOver(g, s, 1),
        *run(g, s) {
          pruneBothDecks(g, s, 1);
        },
      },
      {
        zone: "BATTLE",
        on: "enter",
        optional: "VOID 3 kartu teratas dari deck kedua pemain?",
        hint: (g, s) => worthIt(deckOver(g, s, 12)),
        when: (g, s, ev) => entered(s, ev) && !called(s, ev) && bySourceTrait(g, ev, "Web"),
        can: (g, s) => deckOver(g, s, 3),
        *run(g, s) {
          pruneBothDecks(g, s, 3);
        },
      },
    ],
  }],
  ["SP01-016", {
    triggers: [{
      zone: "BATTLE",
      on: ["baseUp", "attached"],
      once: true,
      when: (g, s, ev) =>
        (ev.type === "baseUp" && ev.side === s.side) ||
        (ev.type === "attached" && ev.side === s.side && ev.fromPlace !== "BASE" && findUnit(g, ev.host)?.place === "BASE"),
      *run(g, s) {
        const unit = still(g, own(s));
        if (unit) addMod(g, unit, "range", 1, s.side);
        yield* weaken(g, s, 500, foeField(g, s));
      },
    }],
  }],
  ["SP01-017", vanilla],
  ["SP01-018", {
    autos: [modsIn("BATTLE", (g, s) => {
      const unit = own(s);
      const fighting = g.state.phase === "arrange" || g.state.phase === "attack";
      return unit && fighting ? [{ target: unit, stat: "power", op: "add", value: 1000 * abilityCount(g, foes(g, s)) }] : [];
    })],
  }],
  ["SP01-019", {
    actions: [{
      zone: "WING",
      label: "masukin kartu ini dan 1 karakter WING lain R2 ke atas ke RETREAT, lalu RETREAT 1 karakter lawan Lv5 ke bawah di WING atau BACK",
      times: 1,
      can: (g, s) => sablePartners(g, s).length > 0,
      hint: () => -3,
      *run(g, s) {
        const partner = yield* pickUnit(g, s, "Siapa yang ikut masuk RETREAT?", sablePartners(g, s), ownLoss(g));
        if (!partner || !leave(g, s, "RETREAT")) return;
        retreatUnit(g, partner, "effect", s.side);
        yield* retreatOne(g, s, sableTargets(g, s));
      },
    }],
  }],
  ["SP01-020", {
    actions: [{
      zone: "BASE",
      label: "tutup 1 Human di BASE lawan yang Lv-nya nggak lebih dari kartu ini, lalu tutup kartu ini",
      times: 1,
      can: (g, s) => hittable(g, s, coverTargets(g, s)).length > 0,
      hint: () => 3,
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Karakter mana yang ditutup?", coverTargets(g, s), threat(g));
        if (!unit) return;
        coverUnit(g, unit);
        const self = own(s);
        if (self) coverUnit(g, self);
      },
    }],
  }],
  ["SP01-021", {
    keywords: ["UNIQUE"],
    triggers: [
      {
        zone: "BASE",
        on: "enter",
        once: true,
        optional: "Pasang 1 karakter Web dari tangan ke 1 karakter di FIELD?",
        hint: (g, s) => worthIt(inHand(g, s.side).length > 2),
        when: (g, s, ev) => {
          const card = ev.type === "enter" && ev.side === s.side ? cardByUid(g, ev.uid) : undefined;
          return card !== undefined && traitHas(g, card, "Web");
        },
        can: (g, s) => webInHand(g, s).length > 0,
        *run(g, s) {
          const card = yield* pickCard(g, s, "Karakter Web mana yang dipasang?", webInHand(g, s), (c) => 5 - printedLevel(g, c));
          if (!card) return;
          const unit = yield* pickUnit(g, s, `Pasang ${short(g, card)} ke siapa?`, everyone(g, s).filter((u) => canAttach(g, card, u)), (u) => (u.side === s.side ? 5 : 0) + (isBattle(u.place) ? 3 : 0) + power(g, u) / 2000);
          if (unit) attachCard(g, card, unit);
        },
      },
      {
        zone: "VOID",
        on: "void",
        optional: "Taruh kartu ini dari VOID ke BASE?",
        when: (_g, s, ev) => ev.type === "void" && ev.card.uid === s.card.uid && ev.by === s.side,
        can: (g, s) => voided(g, s.side).includes(s.card) && canBring(g, s.side, s.card, "BASE"),
        *run(g, s) {
          yield* bring(g, s.side, s.card, "BASE");
        },
      },
    ],
  }],
  ["SP01-022", {
    triggers: [
      {
        zone: "FIELD",
        on: "attached",
        when: (_g, s, ev) => youAttach(s, ev),
        *run(g, s) {
          const spot = here(g, s);
          if (spot && targetable(g, s, spot.unit)) grant(g, spot.unit, "+DOUBLE ATTACK", s.side);
        },
      },
      {
        zone: "HAND",
        on: "won",
        optional: "Karakter Web lu menang. Tukar sama Ghost-Spider ini biar bisa nyerang lagi?",
        hint: (g, s, ev) => {
          const unit = winner(g, s, ev);
          return worthIt(unit !== undefined && power(g, unit) < 5000 && freeSlots(g, other(s.side)).length > 0);
        },
        when: (g, s, ev) => {
          const unit = winner(g, s, ev);
          return unit !== undefined && unitTrait(g, unit, "Web");
        },
        can: (g, s, ev) => {
          const unit = winner(g, s, ev);
          return unit !== undefined && !unit.faceDown && targetable(g, s, unit) && !hasFlag(unit, "noMove");
        },
        *run(g, s, ev) {
          const unit = winner(g, s, ev);
          if (!unit) return;
          swapIn(g, s.side, s.card, unit);
          grant(g, unit, "+DOUBLE ATTACK", s.side);
        },
      },
    ],
  }],
  ["SP01-024", {
    autos: [hostGets("FIELD", (g, unit) => ({ power: unitTrait(g, unit, "Machine") ? -1000 : 0 }))],
    triggers: [returnsWithHost("BATTLE", "Taruh kartu ini dari RETREAT ke BATTLE, lalu pasang 1 Machine dari RETREAT ke kartu ini?", function* (g, s, unit) {
      const card = yield* pickCard(g, s, "Machine mana yang dipasang ke Peni Parker?", attachable(g, grave(g, s.side, trait(g, "Machine")), [unit]), strongHint(g));
      if (card) attachCard(g, card, unit);
    })],
  }],
  ["SP01-028", {
    autos: [hostGets("FIELD", () => ({ range: -1 }))],
    triggers: [returnsWithHost("BATTLE")],
  }],
  ["SP01-029", {
    autos: [hostGets("FIELD", (g, unit) => ({ power: level(g, unit) === 4 && unit.attached.length === 1 ? 3000 : 0 }))],
    actions: [{
      zone: "BASE",
      label: "pasang kartu ini dari BASE ke 1 karakter lu, karakter itu R+1",
      times: 1,
      can: (g, s) => mechHosts(g, s).length > 0,
      hint: (g, s) => (mechHosts(g, s).some((u) => isBattle(u.place)) ? 20 : -2),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Pasang ke siapa?", mechHosts(g, s), (u) => (isBattle(u.place) ? 5 : 0) + (level(g, u) === 4 && u.attached.length === 0 ? 4 : 0) + power(g, u) / 2000);
        if (unit && moveOnto(g, s, unit)) addMod(g, unit, "range", 1, s.side);
      },
    }],
  }],
  ["SP01-030", {
    triggers: [{
      zone: "FIELD",
      on: "attached",
      optional: "VOID kartu ini dan 1 karakter Web dari RETREAT buat ambil 2 kartu?",
      when: (_g, s, ev) => youAttach(s, ev),
      can: (g, s) => here(g, s) !== null && grave(g, s.side, trait(g, "Web")).length > 0 && deckOver(g, s, 2),
      *run(g, s) {
        const card = yield* pickCard(g, s, "Karakter Web mana dari RETREAT yang masuk VOID?", grave(g, s.side, trait(g, "Web")), lowHint(g));
        if (!card || !leave(g, s, "VOID")) return;
        pruneFromRetreat(g, card, s.side);
        draw(g, s.side, 2);
      },
    }],
    actions: [{
      zone: "BATTLE",
      label: "VOID 1 karakter Web dari tangan, lalu ambil 1 kartu",
      times: 1,
      can: (g, s) => inHand(g, s.side, trait(g, "Web")).length > 0 && deckOver(g, s, 1),
      hint: () => 4,
      *run(g, s) {
        const card = yield* discardOne(g, s, trait(g, "Web"), pruneFromHand);
        if (card) draw(g, s.side, 1);
      },
    }],
  }],
  ["SP01-031", {
    keywords: ["UNIQUE", "BLOCK"],
    triggers: [{
      zone: "RETREAT",
      on: "retreated",
      when: (_g, s, ev) => lostFight(s, ev),
      *run(g, s) {
        if (pruneDeck(g, s.side, 3).length < 3) return;
        yield* bringOne(g, s, "Karakter Web Lv terendah mana yang ditaruh ke BATTLE?", lowestWeb(g, s.side), "BATTLE");
      },
    }],
  }],
  ["SP01-032", {
    keywords: ["UNIQUE"],
    autos: [modsIn("FIELD", (g, s) => foeField(g, s).map((target) => ({ target, stat: "power", op: "add", value: -1000 * target.attached.filter(trait(g, "Web")).length })))],
    triggers: [{
      zone: "VOID",
      on: "void",
      optional: "VOID 3 kartu teratas deck buat ambil 1 kartu?",
      hint: (g, s) => worthIt(deckOver(g, s, 12)),
      when: (g, s, ev) => ev.type === "void" && ev.card.uid === s.card.uid && bySourceTrait(g, ev, "Web"),
      can: (g, s) => deckOver(g, s, 4),
      *run(g, s) {
        if (pruneDeck(g, s.side, 3).length === 3) draw(g, s.side, 1);
      },
    }],
  }],
  ["SP01-033", {
    keywords: ["UNIQUE"],
    autos: [
      hostGets("FIELD", () => ({ range: 1, power: 1000 })),
      modsIn("BATTLE", (g, s) =>
        g.state.active === s.side && myBattle(g, s).length === foes(g, s).length
          ? myBattle(g, s).filter((u) => unitTrait(g, u, "Web")).flatMap((target) => [
            { target, stat: "range", op: "add", value: 1 },
            { target, stat: "power", op: "add", value: 1000 },
          ])
          : [],
      ),
    ],
  }],
  ["SP01-034", {
    triggers: [{
      zone: "FIELD",
      on: "attached",
      when: (_g, s, ev) => youAttach(s, ev),
      *run(g, s) {
        const spot = here(g, s);
        if (!spot || !targetable(g, s, spot.unit)) return;
        spot.unit.attached.filter((c) => c.uid !== s.card.uid).forEach((card) => removeAttached(g, spot.unit, card, "RETREAT", s.side));
      },
    }],
    actions: [{
      zone: "FIELD",
      label: "pindahkan 1 karakter Web dari RETREAT ke VOID, karakter yang dipasangi dapat Power +1000",
      times: 1,
      counter: true,
      can: (g, s) => grave(g, s.side, trait(g, "Web")).length > 0,
      hint: (g, s) => (s.attached ? inCounter(g, 2) : -2),
      *run(g, s) {
        const card = yield* pruneGrave(g, s, grave(g, s.side, trait(g, "Web")));
        const unit = host(s);
        if (card && unit && targetable(g, s, unit)) addMod(g, unit, "power", 1000, s.side);
      },
    }],
  }],
  ["SP01-035", {
    triggers: [{
      zone: "BATTLE",
      on: "retreated",
      optional: "Human lu kalah. VOID Prowler ini buat naruh 1 Spider-Man Lv3 dari VOID ke FIELD?",
      hint: (g, s) => worthIt(voided(g, s.side, spiderMen(g)).some((c) => uniqueAllows(g, s.side, c))),
      when: (g, s, ev) => myHumanLost(g, s, ev),
      can: (g, s) => here(g, s) !== null,
      *run(g, s) {
        if (leave(g, s, "VOID")) yield* bringOne(g, s, "Spider-Man mana yang ditaruh ke FIELD?", voided(g, s.side, spiderMen(g)), "FIELD");
      },
    }],
  }],
  ["SP01-036", {
    autos: [hostGets("FIELD", () => ({ power: 1000 }))],
    actions: [{
      zone: "FIELD",
      label: "VOID kartu ini, lalu 1 Human kuning lu di FIELD balik ke tangan",
      times: 1,
      counter: true,
      can: () => true,
      hint: () => -3,
      *run(g, s) {
        if (!leave(g, s, "VOID")) return;
        const unit = yield* pickUnit(g, s, "Siapa yang balik ke tangan?", mine(g, s).filter((u) => unitTrait(g, u, "Human") && def(g, u.card).color === "yellow"), (u) => -power(g, u) / 1000);
        if (unit) toHand(g, unit, s.side);
      },
    }],
  }],
  ["SP01-037", {
    autos: [hostGets("BATTLE", () => ({ range: 2 }))],
    triggers: [returnsWithHost("BASE")],
  }],
  ["SP01-038", {
    actions: [{
      zone: "BATTLE",
      label: "masukin kartu ini ke RETREAT, 1 karakter lawan Power -1000, ambil 1 kartu kalau karakter itu masuk RETREAT",
      times: 1,
      can: () => true,
      hint: (g, s) => (hittable(g, s, foeField(g, s)).some((u) => power(g, u) <= 1000) ? 18 : -3),
      *run(g, s) {
        if (!leave(g, s, "RETREAT")) return;
        const unit = yield* weaken(g, s, 1000, foeField(g, s));
        if (!unit) return;
        settle(g);
        if (!still(g, unit)) draw(g, s.side, 1);
      },
    }],
  }],
  ["SP01-039", {
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      when: (_g, s, ev) => cameFromRetreat(s, ev),
      can: (g, s) => baseCards(g, s.side) <= 3,
      miss: () => "BASE lu lebih dari 3 kartu",
      *run(g, s) {
        const unit = yield* bringOne(g, s, "Ultron mana yang ditaruh ke BATTLE?", grave(g, s.side, named(g, "Ultron")), "BATTLE");
        if (unit) yield* hideWholeHand(g, s);
      },
    }],
  }],
  ["SP01-040", {
    autos: [modsIn("FIELD", (g, s) => {
      const unit = own(s);
      return unit ? [{ target: unit, stat: "level", op: "set", value: range(g, unit) }] : [];
    })],
    actions: [{
      zone: "HAND",
      label: "VOID 1 Hulk di BATTLE lu, taruh kartu ini ke BATTLE, 1 karakter lawan ber-Lv sama Power -1000 per Lv",
      can: (g, s) => hulks(g, s).length > 0,
      hint: (g, s) => (hulks(g, s).some((h) => hittable(g, s, foes(g, s)).some((u) => level(g, u) === level(g, h) && power(g, u) > power(g, h))) ? 9 : -4),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Hulk mana yang masuk VOID?", hulks(g, s), (u) => (hittable(g, s, foes(g, s)).some((foe) => level(g, foe) === level(g, u)) ? 5 : 0) - power(g, u) / 1000);
        if (!unit) return;
        const lv = level(g, unit);
        pruneUnit(g, unit, s.side);
        yield* bring(g, s.side, s.card, "BATTLE");
        yield* weaken(g, s, lv * 1000, foes(g, s).filter((u) => level(g, u) === lv));
      },
    }],
  }],
]);
