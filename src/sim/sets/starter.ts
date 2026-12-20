import {
  addMod,
  ask,
  attachCard,
  attachUnit,
  canAttach,
  cardToDeck,
  cardToHand,
  cardToRetreat,
  clashOf,
  coverUnit,
  def,
  detach,
  discardFromHand,
  draw,
  emit,
  findUnit,
  flipUp,
  grant,
  handLevel,
  hasFlag,
  hasScript,
  hideCard,
  keyword,
  level,
  millTop,
  nameHas,
  pickCard,
  pickUnit,
  player,
  power,
  pruneFromRetreat,
  pruneUnit,
  range,
  reattach,
  removeAttached,
  retreatUnit,
  script,
  settle,
  short,
  swapHost,
  swapUnits,
  targetable,
  toHand,
  total,
  traitHas,
  type Activated,
  type AutoMod,
  type Script,
  type Source,
  type Trigger,
} from "../engine.js";
import {
  FALLS,
  attachOne,
  bring,
  bringOne,
  called,
  canBring,
  canMill,
  canMoveOnce,
  deckTop,
  discardOne,
  discardedByEffect,
  entered,
  fellFromField,
  flagsIn,
  foeBase,
  foeField,
  foes,
  grave,
  hittable,
  host,
  inHand,
  lowHint,
  mine,
  modsIn,
  moveOnce,
  movedBase,
  myBattle,
  mySet,
  onFront,
  onWing,
  otherName,
  own,
  ownLoss,
  powerTotal,
  pruneGrave,
  pruneOne,
  retreatOne,
  reveal,
  sendToBase,
  setTops,
  still,
  strongHint,
  threat,
  unitColor,
  unitTrait,
  voided,
  weaken,
  worthIt,
} from "../kit.js";
import { BASE_LIMIT, isBattle, other, type Card, type Game, type GameEvent, type Side, type Steps, type Unit } from "../model.js";

type Spot = { unit: Unit; card: Card };
type CardTest = (card: Card) => boolean;
type Then = (g: Game, s: Source) => Steps;
type TriggerBody = Omit<Trigger, "zone" | "on" | "when">;

const inBase = (g: Game, side: Side): Unit[] => player(g, side).units.filter((u) => u.place === "BASE");
const baseOpen = (g: Game, side: Side): boolean => inBase(g, side).length < BASE_LIMIT;
const lvOf = (g: Game, card: Card): number => def(g, card).level;
const isColor = (g: Game, color: string): CardTest => (c) => def(g, c).color === color;
const isDrone = (g: Game): CardTest => (c) => lvOf(g, c) === 1 && traitHas(g, c, "Machine");
const isEinherjar = (g: Game): CardTest => (c) => isColor(g, "orange")(c) && lvOf(g, c) === 3 && (traitHas(g, c, "Human") || traitHas(g, c, "Asgard"));
const upTo = (g: Game, max: number, units: Unit[]): Unit[] => units.filter((u) => level(g, u) <= max);

const selfUnit = (g: Game, s: Source): Unit | null => {
  const unit = s.attached ? undefined : findUnit(g, s.card.uid);
  return unit && !unit.faceDown ? unit : null;
};
const selfPower = (g: Game, s: Source): number => {
  const unit = selfUnit(g, s);
  return unit ? power(g, unit) : def(g, s.card).power;
};
const selfOnFront = (g: Game, s: Source): boolean => selfUnit(g, s)?.place === "FRONT";
const retreatSelf = (g: Game, s: Source): boolean => {
  const unit = selfUnit(g, s);
  if (unit) retreatUnit(g, unit, "effect", s.side);
  const carrier = s.attached ? player(g, s.side).units.find((u) => u.attached.some((c) => c.uid === s.card.uid)) : undefined;
  if (carrier) removeAttached(g, carrier, s.card, "RETREAT", s.side);
  return unit !== null || carrier !== undefined;
};
const coverSelf = (g: Game, s: Source): void => {
  const unit = selfUnit(g, s);
  if (unit) coverUnit(g, unit);
};

const isUnder = ({ unit, card }: Spot): boolean => unit.card.uid !== card.uid;
const spotsOf = (units: Unit[]): Spot[] => units.flatMap((unit) => [unit.card, ...unit.attached].map((card) => ({ unit, card })));
const openSpots = (g: Game, s: Source, units: Unit[]): Spot[] => spotsOf(units).filter((spot) => isUnder(spot) || targetable(g, s, spot.unit));
const spotLabel = (g: Game, spot: Spot): string =>
  isUnder(spot) ? `${short(g, spot.card)} yang terpasang di ${short(g, spot.unit.card)}` : `${short(g, spot.card)}${spot.unit.faceDown ? " (tertutup)" : ""}`;
function* pickSpot(g: Game, s: Source, prompt: string, spots: Spot[], hint: (spot: Spot) => number): Steps<Spot | null> {
  if (spots.length === 0) return null;
  const options = spots.map((spot) => ({ id: `c${spot.card.uid}`, label: spotLabel(g, spot), hint: hint(spot), uids: [spot.card.uid] }));
  const id = yield* ask(g, s.side, "target", prompt, options, { source: s.card.no });
  return spots.find(({ card }) => `c${card.uid}` === id) ?? null;
}
const retreatSpot = (g: Game, s: Source, spot: Spot): void => {
  if (isUnder(spot)) removeAttached(g, spot.unit, spot.card, "RETREAT", s.side);
  else retreatUnit(g, spot.unit, "effect", s.side);
};
const pruneSpot = (g: Game, s: Source, spot: Spot): void => {
  if (isUnder(spot)) removeAttached(g, spot.unit, spot.card, "VOID", s.side);
  else pruneUnit(g, spot.unit, s.side);
};
const spotLoss = (g: Game) => (spot: Spot): number => (isUnder(spot) ? -2 : ownLoss(g)(spot.unit));
function* pickSetUnit(g: Game, s: Source, prompt: string, hint: (card: Card) => number): Steps<Unit | null> {
  const spot = yield* pickSpot(g, s, prompt, spotsOf(mySet(g, s)), ({ card }) => hint(card));
  return spot?.unit ?? null;
}

const gets = (target: Unit | null, stat: AutoMod["stat"], value: number, op: AutoMod["op"] = "add"): AutoMod[] => (target ? [{ target, stat, op, value }] : []);
const whenEnters = (zone: Trigger["zone"], body: TriggerBody): Trigger => ({ zone, on: "enter", when: (_g, s, ev) => entered(s, ev), ...body });
const whenCalled = (zone: Trigger["zone"], body: TriggerBody): Trigger => ({ zone, on: "enter", when: (_g, s, ev) => called(s, ev), ...body });
const whenMoved = (body: TriggerBody): Trigger => ({ zone: "FIELD", on: "moved", when: (_g, s, ev) => movedBase(s, ev), ...body });
const whenFallen = (body: TriggerBody): Trigger => ({ zone: "RETREAT", on: FALLS, when: (_g, s, ev) => fellFromField(s, ev), ...body });
const whenDiscarded = (body: TriggerBody): Trigger => ({ zone: "RETREAT", on: "discarded", when: (_g, s, ev) => discardedByEffect(s, ev), ...body });

const millOneThen = (optional: string, hint: NonNullable<Trigger["hint"]>, then: Then): Trigger =>
  whenEnters("FIELD", {
    optional,
    hint,
    ...canMill,
    miss: () => "deck tinggal 1 kartu",
    *run(g, s) {
      if (millTop(g, s.side, 1) === 1) yield* then(g, s);
    },
  });
const discardThen = (label: string, hint: NonNullable<Activated["hint"]>, then: Then): Activated => ({
  zone: "BATTLE",
  label: `buang 1 kartu dari tangan, ${label}`,
  times: 1,
  can: (g, s) => inHand(g, s.side).length > 0,
  hint,
  *run(g, s) {
    if (yield* discardOne(g, s, () => true, discardFromHand)) yield* then(g, s);
  },
});
const pruneThen = (fuel: (g: Game) => CardTest, fuelName: string, optional: string, hint: NonNullable<Trigger["hint"]>, then: Then): Trigger =>
  whenCalled("BATTLE", {
    optional,
    hint,
    can: (g, s) => grave(g, s.side, fuel(g)).length > 0,
    miss: () => `nggak ada kartu ${fuelName} di RETREAT`,
    *run(g, s) {
      if (yield* pruneGrave(g, s, grave(g, s.side, fuel(g)))) yield* then(g, s);
    },
  });
const purpleFuel = (g: Game): CardTest => isColor(g, "purple");
const cabalFuel = (g: Game): CardTest => (c) => traitHas(g, c, "The Cabal");

function* kick(g: Game, s: Source, units: Unit[]): Steps {
  const prompt = baseOpen(g, other(s.side)) ? "Siapa yang dipindah ke BASE?" : "Siapa yang dipindah ke BASE? BASE-nya penuh, jadi masuk RETREAT.";
  const unit = yield* pickUnit(g, s, prompt, units, threat(g));
  if (unit) sendToBase(g, unit, s.side);
}
function* attachSelf(g: Game, s: Source, hosts: Unit[], hint: (u: Unit) => number): Steps {
  const to = yield* pickUnit(g, s, `Pasang ${short(g, s.card)} ke siapa?`, hosts.filter((u) => canAttach(g, s.card, u)), hint);
  if (to) attachCard(g, s.card, to);
}
const attachHint = (g: Game) => (u: Unit): number => power(g, u) / 1000 + (isBattle(u.place) ? 3 : 0);
const humansOf = (g: Game, units: Unit[]): Unit[] => units.filter((u) => unitTrait(g, u, "Human"));
const canReach = (g: Game, s: Source, units: Unit[]): boolean => hittable(g, s, units).length > 0;

const busterHosts = (g: Game, s: Source): Unit[] =>
  !s.attached && s.unit && hasFlag(s.unit, "noMove") ? [] : mine(g, s).filter((u) => u !== s.unit && canAttach(g, s.card, u));
const buster: Script = {
  autos: [modsIn("FIELD", (_g, s) => [...gets(host(s), "range", 2), ...gets(host(s), "power", 2500)])],
  actions: [{
    zone: "FIELD",
    label: "pasang kartu ini ke 1 karakter lu, lalu 1 kartu lain yang terpasang di situ masuk RETREAT",
    times: 1,
    counter: true,
    can: (g, s) => canReach(g, s, busterHosts(g, s)),
    hint: (g, s) => (!s.attached && busterHosts(g, s).some((u) => isBattle(u.place) && u.attached.length === 0) ? 4 : -3),
    *run(g, s) {
      const to = yield* pickUnit(g, s, "Pasang Hulk Buster ke siapa?", busterHosts(g, s), attachHint(g));
      if (!to || !s.unit) return;
      if (s.attached) reattach(g, s.card, s.unit, to);
      else attachUnit(g, s.unit, to);
      const loose = to.attached.filter((c) => c.uid !== s.card.uid);
      const card = yield* pickCard(g, s, "Kartu terpasang mana yang masuk RETREAT?", loose, (c) => (c.owner === s.side ? lowHint(g)(c) : 9));
      if (card) removeAttached(g, to, card, "RETREAT", s.side);
    },
  }],
};

const hourglass = (noun: "kartu" | "karakter", baseSpots: (g: Game, s: Source) => Spot[]): Script => ({
  actions: [{
    zone: "HAND",
    label: `buang kartu ini, masukin 1 karakter BATTLE lu, 1 ${noun} BASE lu, dan 1 karakter BATTLE lawan Lv5 ke bawah ke RETREAT`,
    can: () => true,
    hint: (g, s) => {
      const prize = Math.max(0, ...hittable(g, s, upTo(g, 5, foes(g, s))).map(threat(g)));
      const price = Math.min(9, ...myBattle(g, s).map((u) => -ownLoss(g)(u)));
      return prize > price + 2 ? 6 : -5;
    },
    *run(g, s) {
      discardFromHand(g, s.card);
      const ours = yield* pickUnit(g, s, "Karakter BATTLE lu mana yang masuk RETREAT?", myBattle(g, s), ownLoss(g));
      const spot = yield* pickSpot(g, s, `1 ${noun} BASE lu masuk RETREAT. Yang mana?`, baseSpots(g, s), spotLoss(g));
      const foe = yield* pickUnit(g, s, "Karakter lawan mana yang masuk RETREAT?", upTo(g, 5, foes(g, s)), threat(g));
      if (ours) retreatUnit(g, ours, "effect", s.side);
      if (spot) retreatSpot(g, s, spot);
      if (foe) retreatUnit(g, foe, "effect", s.side);
    },
  }],
});

const avengersInHand = (g: Game, s: Source): Card[] => inHand(g, s.side, (c) => traitHas(g, c, "Avengers") && canBring(g, s.side, c, "BATTLE"));
const urgentCall: Script = {
  triggers: [whenMoved({
    optional: "Taruh 1 Avengers dari tangan ke BATTLE, lalu Nick Fury ini masuk RETREAT?",
    hint: () => 1,
    can: (g, s) => avengersInHand(g, s).length > 0,
    *run(g, s) {
      if (yield* bringOne(g, s, "Avengers mana yang ditaruh ke BATTLE?", avengersInHand(g, s), "BATTLE")) retreatSelf(g, s);
    },
  })],
};

const clusteredArrow: Script = {
  triggers: [whenEnters("FIELD", {
    *run(g, s) {
      const cards = deckTop(g, s.side, 2);
      if (millTop(g, s.side, 2) === 2) yield* weaken(g, s, total(cards.map((c) => lvOf(g, c))) * 1000);
    },
  })],
};

const droneFromGrave = (zone: Trigger["zone"]): Script => ({
  triggers: [whenCalled(zone, {
    can: (g, s) => grave(g, s.side, isDrone(g)).some((c) => canBring(g, s.side, c, "BASE")),
    miss: (g, s) => (baseOpen(g, s.side) ? "nggak ada Machine Lv1 yang bisa ditaruh dari RETREAT" : "BASE lu penuh"),
    *run(g, s) {
      yield* bringOne(g, s, "Machine Lv1 mana yang ditaruh ke BASE?", grave(g, s.side, isDrone(g)), "BASE");
    },
  })],
});

const yellowOnly = (g: Game, s: Source): boolean => {
  const cards = grave(g, s.side);
  return cards.length >= 9 && cards.every(isColor(g, "yellow"));
};
const noBigCharacter = (g: Game): boolean => !g.state.players.some((p) => p.units.some((u) => !u.faceDown && level(g, u) >= 4));
const rivalBattlePhase = (g: Game, s: Source): boolean => g.state.active !== s.side && (g.state.phase === "arrange" || g.state.phase === "attack");
const removableDrones = (g: Game, s: Source): Card[] => (own(s)?.attached ?? []).filter((c) => lvOf(g, c) === 1);

const loserOf = (g: Game, s: Source, ev: GameEvent): Card | null => {
  if (ev.type === "retreated") return ev.reason === "fight" && ev.side === s.side ? ev.card : null;
  return ev.type === "bothLose" && ev.side === s.side && findUnit(g, ev.uid) ? ev.card : null;
};
const currentLevel = (g: Game, card: Card): number => {
  const unit = findUnit(g, card.uid);
  return unit && !unit.faceDown ? level(g, unit) : lvOf(g, card);
};
const cardByUid = (g: Game, uid: number): Card | undefined =>
  g.state.players.flatMap((p) => [...p.units.flatMap((u) => [u.card, ...u.attached]), ...p.retreat, ...p.void, ...p.hand, ...p.deck]).find((c) => c.uid === uid);
const newcomerLevel = (g: Game, ev: GameEvent): number => {
  const card = ev.type === "enter" ? cardByUid(g, ev.uid) : undefined;
  return card ? currentLevel(g, card) : 0;
};
const orangeOfLevel = (g: Game, s: Source, lv: number): Card[] => grave(g, s.side, (c) => isColor(g, "orange")(c) && lvOf(g, c) === lv);

const extreme = (g: Game, units: Unit[], pick: (...values: number[]) => number): Unit[] => {
  const wanted = pick(...units.map((u) => level(g, u)));
  return units.filter((u) => level(g, u) === wanted);
};
const movable = (g: Game, s: Source): Unit[] => mine(g, s).filter((u) => canMoveOnce(g, u) && !hasFlag(u, "noMove"));

const asgardians = (g: Game, s: Source): Card[] => grave(g, s.side, (c) => traitHas(g, c, "Asgard"));
const helas = (g: Game, s: Source): Card[] => grave(g, s.side, (c) => nameHas(g, c, "Hela"));
const returnable = (g: Game, s: Source): Card[] => grave(g, s.side, (c) => isColor(g, "orange")(c) && lvOf(g, c) <= 3 && traitHas(g, c, "Human"));
const placeFromGrave = (name: string, cards: (g: Game, s: Source) => Card[]): Script => ({
  triggers: [whenDiscarded({
    optional: `Taruh 1 ${name} dari RETREAT ke FIELD?`,
    hint: () => 2,
    can: (g, s) => cards(g, s).some((c) => canBring(g, s.side, c, "FIELD")),
    *run(g, s) {
      yield* bringOne(g, s, `${name} mana yang ditaruh ke FIELD?`, cards(g, s), "FIELD");
    },
  })],
});

const wounded = (g: Game, s: Source): Unit[] => upTo(g, 5, foes(g, s)).filter((u) => power(g, u) < def(g, u.card).power);
const rangeless = (g: Game, s: Source): Unit[] => foes(g, s).filter((u) => range(g, u) === 0);
const otherOrder = (g: Game, s: Source): Card[] => grave(g, s.side, (c) => traitHas(g, c, "Black Order") && otherName(g, s, c));
function* copiedPower(g: Game, s: Source): Steps<number> {
  const unit = yield* pickUnit(g, s, "Tambah Power sebesar Power siapa?", myBattle(g, s), (u) => power(g, u));
  return unit ? power(g, unit) : 0;
}
const hasActi = (g: Game, unit: Unit): boolean => {
  if (keyword(g, unit, "BLOCK")) return true;
  if (hasFlag(unit, "silent")) return false;
  const gained = unit.flags.flatMap((f) => (f.name.startsWith("as:") ? [f.name.slice(3)] : []));
  return [unit.card.no, ...gained].some((no) => hasScript(no) && (script(no).actions ?? []).length > 0);
};
const smallActi = (g: Game, s: Source): Unit[] => upTo(g, 3, foes(g, s)).filter((u) => hasActi(g, u));
const smallFoeCards = (g: Game, s: Source): Spot[] =>
  openSpots(g, s, foeField(g, s)).filter((spot) => (isUnder(spot) ? lvOf(g, spot.card) : level(g, spot.unit)) <= 2);

export const STARTER: ReadonlyMap<string, Script> = new Map<string, Script>([
  ["LP01-002", buster],
  ["SD01-002", buster],
  ["LP01-006", hourglass("karakter", (g, s) => inBase(g, s.side).filter((u) => !u.faceDown).map((unit) => ({ unit, card: unit.card })))],
  ["SD01-006", hourglass("kartu", (g, s) => spotsOf(inBase(g, s.side)))],
  ["LP01-039", urgentCall],
  ["SD03-003", urgentCall],
  ["LP01-056", clusteredArrow],
  ["SD04-002", clusteredArrow],
  ["SD01-001", {
    triggers: [{
      zone: "BATTLE",
      on: "attached",
      once: true,
      optional: "Masukin semua kartu yang terpasang di Iron Man ke RETREAT buat nge-VOID 1 karakter lawan yang Lv-nya nggak lebih dari total Lv kartu-kartu itu?",
      hint: (g, s) => {
        const lv = total((own(s)?.attached ?? []).map((c) => lvOf(g, c)));
        return worthIt(hittable(g, s, upTo(g, lv, foeField(g, s))).some((u) => level(g, u) >= 4));
      },
      when: (_g, s, ev) => ev.type === "attached" && !s.attached && ev.host === s.card.uid,
      can: (g, s) => (selfUnit(g, s)?.attached.length ?? 0) > 0 && foes(g, s).some((u) => level(g, u) >= 5),
      *run(g, s) {
        const unit = selfUnit(g, s);
        if (!unit) return;
        const cards = [...unit.attached];
        cards.forEach((c) => removeAttached(g, unit, c, "RETREAT", s.side));
        yield* pruneOne(g, s, upTo(g, total(cards.map((c) => lvOf(g, c))), foeField(g, s)));
      },
    }],
  }],
  ["SD01-003", {
    triggers: [{
      zone: "BATTLE",
      on: "powerPlus",
      once: true,
      when: (_g, s, ev) => ev.type === "powerPlus" && ev.side === s.side,
      can: (g, s) => canReach(g, s, foes(g, s)),
      *run(g, s) {
        yield* weaken(g, s, 1000);
      },
    }],
  }],
  ["SD01-004", {
    autos: [modsIn("BATTLE", (g, s) => (rivalBattlePhase(g, s) ? gets(own(s), "power", foes(g, s).length * 1000) : []))],
  }],
  ["SD01-005", {
    triggers: [whenCalled("FIELD", {
      optional: "Masukin 2 kartu BASE lu ke RETREAT? Kalau dua-duanya merah, ambil 2 kartu.",
      hint: (g, s) => worthIt(mySet(g, s).filter((u) => isColor(g, "red")(u.card)).length >= 2 && player(g, s.side).deck.length > 6),
      can: (g, s) => openSpots(g, s, inBase(g, s.side)).length >= 2,
      miss: () => "kartu BASE lu yang bisa dipilih kurang dari 2",
      *run(g, s) {
        const worth = (spot: Spot): number => spotLoss(g)(spot) + (isColor(g, "red")(spot.card) ? 5 : 0);
        const first = yield* pickSpot(g, s, "Kartu BASE pertama yang masuk RETREAT?", openSpots(g, s, inBase(g, s.side)), worth);
        const second = yield* pickSpot(g, s, "Kartu BASE kedua yang masuk RETREAT?", openSpots(g, s, inBase(g, s.side)).filter(({ card }) => card.uid !== first?.card.uid), worth);
        if (!first || !second) return;
        const chosen = [first, second].sort((a, b) => Number(isUnder(b)) - Number(isUnder(a)));
        chosen.forEach((spot) => retreatSpot(g, s, spot));
        if (chosen.every(({ card }) => isColor(g, "red")(card))) draw(g, s.side, 2);
      },
    })],
  }],
  ["SD01-007", {
    triggers: [whenCalled("FIELD", {
      optional: "Buang 1 kartu dari tangan buat ngurangin Power 1 karakter lawan Lv5 ke bawah 2000?",
      hint: (g, s) => worthIt(canReach(g, s, upTo(g, 5, foes(g, s))) && inHand(g, s.side).length > 1),
      can: (g, s) => inHand(g, s.side).length > 0,
      miss: () => "tangan lu kosong",
      *run(g, s) {
        if (yield* discardOne(g, s, () => true, discardFromHand)) yield* weaken(g, s, 2000, upTo(g, 5, foes(g, s)));
      },
    })],
  }],
  ["SD01-008", {
    hand: [{ zone: "HAND", level: (g, s, card) => (card.uid === s.card.uid && noBigCharacter(g) ? -2 : 0) }],
  }],
  ["SD01-009", {
    actions: [{
      zone: "HAND",
      label: "buang 1 kartu lain dari tangan, lalu pasang kartu ini ke 1 karakter lu",
      can: (g, s) => inHand(g, s.side, (c) => c.uid !== s.card.uid).length > 0,
      hint: () => -3,
      *run(g, s) {
        if (yield* discardOne(g, s, (c) => c.uid !== s.card.uid, discardFromHand)) yield* attachSelf(g, s, mine(g, s), attachHint(g));
      },
    }],
    triggers: [whenFallen({
      can: (g, s) => mySet(g, s).length > 0,
      *run(g, s) {
        const sameLevel = (lv: number): Card[] => grave(g, s.side, (c) => lvOf(g, c) === lv);
        const shown = yield* pickSetUnit(g, s, "Kartu tertutup mana yang ditunjukin?", (c) => Math.min(2, sameLevel(lvOf(g, c)).length));
        if (!shown) return;
        reveal(g, s, [shown.card], "BASE");
        const lv = lvOf(g, shown.card);
        for (let i = 0; i < 2 && baseOpen(g, s.side); i++) {
          const card = yield* pickCard(g, s, `Kartu Lv${lv} ke-${i + 1} yang ditaruh tertutup ke BASE?`, sameLevel(lv), lowHint(g));
          if (!card) return;
          hideCard(g, s.side, card);
        }
      },
    })],
  }],
  ["SD01-010", {
    autos: [modsIn("FIELD", (_g, s) => gets(host(s), "range", 1))],
    actions: [{
      zone: "HAND",
      label: "pasang kartu ini dari tangan ke 1 karakter Human lu",
      can: (g, s) => canReach(g, s, humansOf(g, mine(g, s)).filter((u) => canAttach(g, s.card, u))),
      hint: (g, s) => (humansOf(g, myBattle(g, s)).some((u) => u.place !== "FRONT" && range(g, u) < 3) ? 5 : -2),
      *run(g, s) {
        yield* attachSelf(g, s, humansOf(g, mine(g, s)), attachHint(g));
      },
    }],
  }],
  ["SD02-001", {
    keywords: ["UNIQUE"],
    autos: [
      modsIn("BATTLE", (g, s) => gets(own(s), "power", mySet(g, s).length * 1000)),
      modsIn("BATTLE", (g, s) =>
        grave(g, s.side, isColor(g, "yellow")).length >= 9
          ? myBattle(g, s).filter((u) => level(g, u) === 1 && unitTrait(g, u, "Machine")).flatMap((u) => gets(u, "power", mySet(g, s).length * 1000))
          : []),
    ],
  }],
  ["SD02-002", {
    keywords: ["UNIQUE"],
    autos: [modsIn("BATTLE", (g, s) => gets(own(s), "range", mySet(g, s).length))],
    triggers: [{
      zone: "BATTLE",
      on: "retreated",
      when: (g, s, ev) => ev.type === "retreated" && ev.reason === "fight" && ev.side === s.side && isBattle(ev.from) && traitHas(g, ev.card, "Machine"),
      can: (g, s, ev) => ev.type === "retreated" && baseOpen(g, s.side) && grave(g, ev.card.owner).some((c) => c.uid === ev.card.uid),
      *run(g, s, ev) {
        if (ev.type === "retreated") hideCard(g, s.side, ev.card);
      },
    }],
  }],
  ["SD02-003", {
    autos: [
      flagsIn("FRONT", (_g, s) => {
        const unit = own(s);
        return unit ? [{ target: unit, flag: "bothLoseSafe" }] : [];
      }),
      modsIn("BACK", (g, s) => onFront(foes(g, s)).flatMap((u) => gets(u, "power", -500))),
    ],
  }],
  ["SD02-005", {
    actions: [{
      zone: "BASE",
      label: "buang 3 kartu teratas deck, ambil 1 kartu, lalu kartu ini jadi tertutup",
      times: 1,
      can: (g, s) => player(g, s.side).deck.length > 4,
      hint: (g, s) => (player(g, s.side).deck.length > 14 ? 10 : -3),
      *run(g, s) {
        if (millTop(g, s.side, 3) < 3) return;
        draw(g, s.side, 1);
        coverSelf(g, s);
      },
    }],
  }],
  ["SD02-006", {
    triggers: [whenCalled("BATTLE", {
      optional: "Pasang 2 Machine Lv1 dari RETREAT ke Iron Man ini?",
      hint: () => 1,
      can: (g, s) => grave(g, s.side, isDrone(g)).length > 0,
      miss: () => "nggak ada Machine Lv1 di RETREAT",
      *run(g, s) {
        for (let i = 0; i < 2; i++) {
          const unit = selfUnit(g, s);
          if (unit) yield* attachOne(g, s, `Machine Lv1 ke-${i + 1} yang dipasang?`, grave(g, s.side, isDrone(g)), [unit]);
        }
      },
    })],
    actions: [{
      zone: "BATTLE",
      label: "pindahkan 1 kartu Lv1 yang terpasang di sini ke BASE lu",
      times: 1,
      can: (g, s) => removableDrones(g, s).length > 0 && baseOpen(g, s.side),
      hint: () => 6,
      *run(g, s) {
        const card = yield* pickCard(g, s, "Kartu terpasang mana yang dipindah ke BASE?", removableDrones(g, s), strongHint(g));
        if (card && s.unit) detach(g, s.unit, card, "BASE");
      },
    }],
  }],
  ["SD02-007", {
    actions: [{
      zone: "HAND",
      label: "taruh kartu ini dari tangan ke FIELD lu",
      can: (g, s) => yellowOnly(g, s) && canBring(g, s.side, s.card, "FIELD"),
      hint: () => 30,
      *run(g, s) {
        yield* bring(g, s.side, s.card, "FIELD");
      },
    }],
  }],
  ["SD02-008", {
    actions: [{
      zone: "BASE",
      label: "1 karakter BATTLE lu dapat R+1, lalu kartu ini jadi tertutup",
      times: 1,
      can: (g, s) => canReach(g, s, myBattle(g, s)),
      hint: () => 3,
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Siapa yang dapat R+1?", myBattle(g, s), (u) => power(g, u) / 1000 - range(g, u));
        if (!unit) return;
        addMod(g, unit, "range", 1, s.side);
        coverSelf(g, s);
      },
    }],
  }],
  ["SD02-009", {
    actions: [{
      zone: "BASE",
      label: "1 karakter BATTLE lawan Power -1000, lalu kartu ini jadi tertutup",
      times: 1,
      can: (g, s) => canReach(g, s, foes(g, s)),
      hint: () => 8,
      *run(g, s) {
        if (yield* weaken(g, s, 1000)) coverSelf(g, s);
      },
    }],
  }],
  ["SD02-010", droneFromGrave("BATTLE")],
  ["SD02-015", droneFromGrave("FIELD")],
  ["SD02-011", {
    triggers: [{
      zone: "BACK",
      on: ["retreated", "bothLose"],
      once: true,
      when: (g, s, ev) => {
        const loser = loserOf(g, s, ev);
        return loser !== null && lvOf(g, loser) <= 3;
      },
      can: (g, s) => mySet(g, s).length > 0,
      *run(g, s, ev) {
        if (ev.type !== "retreated" && ev.type !== "bothLose") return;
        const lv = currentLevel(g, ev.card);
        const shown = yield* pickSetUnit(g, s, `Kartu tertutup mana yang ditunjukin? Kalau Lv${lv}, langsung kebuka.`, (c) => (lvOf(g, c) === lv ? 5 + def(g, c).power / 1000 : 0));
        if (!shown) return;
        reveal(g, s, [shown.card], "BASE");
        if (lvOf(g, shown.card) === lv) flipUp(g, shown);
      },
    }],
  }],
  ["SD03-004", {
    autos: [modsIn("BACK", (_g, s) => gets(own(s), "range", 2)), modsIn("BASE", (_g, s) => gets(own(s), "level", 1))],
  }],
  ["SD03-005", {
    triggers: [whenMoved({
      once: true,
      optional: "Balikin 1 kartu tertutup dari BASE ke tangan?",
      hint: () => 1,
      can: (g, s) => mySet(g, s).length > 0,
      *run(g, s) {
        const unit = yield* pickSetUnit(g, s, "Kartu tertutup mana yang balik ke tangan?", strongHint(g));
        if (unit) toHand(g, unit, s.side);
      },
    })],
  }],
  ["SD03-007", {
    triggers: [whenMoved({
      optional: "Masukin Ant-Man ini ke VOID buat naruh 3 kartu teratas deck tertutup ke BASE?",
      hint: (g, s) => worthIt(player(g, s.side).deck.length > 8 && inBase(g, s.side).length <= 4),
      can: (g, s) => selfUnit(g, s) !== null,
      *run(g, s) {
        const unit = selfUnit(g, s);
        if (!unit) return;
        pruneUnit(g, unit, s.side);
        setTops(g, s.side, 3);
      },
    })],
  }],
  ["SD03-009", {
    triggers: [{
      zone: "FIELD",
      on: "won",
      once: true,
      optional: "Tukar tempat Phil Coulson sama karakter lu yang menang?",
      hint: () => -1,
      when: (_g, s, ev) => ev.type === "won" && ev.side === s.side && ev.uid !== s.card.uid,
      can: (g, s, ev) => {
        const winner = ev.type === "won" ? findUnit(g, ev.uid) : undefined;
        const unit = selfUnit(g, s);
        if (!winner || winner.faceDown || hasFlag(winner, "noMove")) return false;
        return s.attached ? winner.attached.some((c) => c.uid === s.card.uid) : unit !== null && !hasFlag(unit, "noMove");
      },
      *run(g, s, ev) {
        const winner = ev.type === "won" ? findUnit(g, ev.uid) : undefined;
        const unit = selfUnit(g, s);
        if (winner && s.attached) swapHost(g, winner, s.card);
        else if (winner && unit) swapUnits(g, unit, winner);
      },
    }],
  }],
  ["SD03-010", {
    triggers: [{
      zone: "HAND",
      on: "enter",
      optional: "Karakter Lv6 lawan masuk FIELD. Taruh Captain America ini dari tangan ke BATTLE?",
      hint: () => 1,
      when: (g, s, ev) => {
        if (ev.type !== "enter" || ev.side === s.side || ev.attached) return false;
        const unit = findUnit(g, ev.uid);
        return unit !== undefined && level(g, unit) === 6;
      },
      can: (g, s) => canBring(g, s.side, s.card, "BATTLE"),
      *run(g, s) {
        yield* bring(g, s.side, s.card, "BATTLE");
      },
    }],
  }],
  ["SD04-001", {
    autos: [modsIn("FIELD", (_g, s) => [...gets(host(s), "range", 0, "set"), ...gets(host(s), "power", 1000)])],
    actions: [{
      zone: "HAND",
      label: "pasang kartu ini ke 1 karakter Human di FIELD, R-nya jadi 0 dan Power +1000",
      counter: true,
      can: (g, s) => canReach(g, s, humansOf(g, [...mine(g, s), ...foeField(g, s)]).filter((u) => canAttach(g, s.card, u))),
      hint: (g, s) => {
        const attacker = clashOf(g)?.attacker;
        return attacker && attacker.side !== s.side && unitTrait(g, attacker, "Human") && targetable(g, s, attacker) ? 4 : -4;
      },
      *run(g, s) {
        const attacker = clashOf(g)?.attacker;
        yield* attachSelf(g, s, humansOf(g, [...foeField(g, s), ...mine(g, s)]), (u) => (u.side === s.side ? -5 : u === attacker ? 10 : range(g, u) + (isBattle(u.place) ? 1 : 0)));
      },
    }],
  }],
  ["SD04-003", {
    triggers: [whenFallen({
      *run(g, s) {
        pruneFromRetreat(g, s.card, s.side);
        const ours = yield* pickUnit(g, s, "Karakter Lv tertinggi lu mana yang balik ke tangan?", extreme(g, myBattle(g, s), Math.max), ownLoss(g));
        const theirs = yield* pickUnit(g, s, "Karakter Lv terendah lawan mana yang balik ke tangan?", extreme(g, foes(g, s), Math.min), threat(g));
        if (ours) toHand(g, ours, s.side);
        if (theirs) toHand(g, theirs, s.side);
      },
    })],
  }],
  ["SD04-004", { keywords: ["BLOCK"] }],
  ["SD04-005", {
    triggers: [whenFallen({
      *run(g, s) {
        pruneFromRetreat(g, s.card, s.side);
        const unit = yield* pickUnit(g, s, "Siapa yang dapat AIR STRIKE giliran ini?", upTo(g, 3, mine(g, s)), (u) => (isBattle(u.place) && u.attacks === 0 ? 5 : 0) + range(g, u));
        if (unit) grant(g, unit, "+AIR STRIKE", s.side);
      },
    })],
  }],
  ["SD04-006", {
    triggers: [whenMoved({
      once: true,
      can: (g, s) => canReach(g, s, mine(g, s).filter((u) => unitTrait(g, u, "Avengers"))),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Avengers mana yang balik ke tangan?", mine(g, s).filter((u) => unitTrait(g, u, "Avengers")), ownLoss(g));
        if (!unit) return;
        toHand(g, unit, s.side);
        draw(g, s.side, 1);
      },
    })],
  }],
  ["SD04-007", {
    actions: [{
      zone: "FIELD",
      label: "1 karakter lu pindah antara BATTLE dan BASE",
      times: 1,
      can: (g, s) => canReach(g, s, movable(g, s)),
      hint: (g, s) => (movable(g, s).some((u) => u.place === "BASE") ? 7 : -3),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Siapa yang pindah?", movable(g, s), (u) => (u.place === "BASE" ? 5 + power(g, u) / 1000 : 0));
        if (unit) yield* moveOnce(g, s, unit);
      },
    }],
  }],
  ["SD04-008", {
    triggers: [whenDiscarded({
      can: (g, s) => baseOpen(g, s.side),
      *run(g, s) {
        setTops(g, s.side, 2);
      },
    })],
  }],
  ["SD04-009", {
    triggers: [whenDiscarded({
      optional: "Taruh Captain America ini dari RETREAT ke FIELD? Lawan naruh kartu teratas deck-nya tertutup ke BASE.",
      hint: () => 1,
      can: (g, s) => canBring(g, s.side, s.card, "FIELD"),
      *run(g, s) {
        if (yield* bring(g, s.side, s.card, "FIELD")) setTops(g, other(s.side), 1);
      },
    })],
  }],
  ["SD04-011", {
    actions: [{
      zone: "BATTLE",
      label: "R 1 karakter BATTLE lu jadi 2",
      times: 1,
      can: (g, s) => canReach(g, s, myBattle(g, s)),
      hint: (g, s) => (myBattle(g, s).some((u) => range(g, u) < 2) ? 12 : -3),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "R siapa yang jadi 2?", myBattle(g, s), (u) => (2 - range(g, u)) * 3 + power(g, u) / 1000);
        if (unit) addMod(g, unit, "range", 2, s.side, "set");
      },
    }],
  }],
  ["SD05-001", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "BACK",
      on: "turnEnd",
      when: (_g, s, ev) => ev.type === "turnEnd" && ev.side === s.side,
      can: (g, s) => canReach(g, s, foeBase(g, s)),
      *run(g, s) {
        const unit = yield* weaken(g, s, selfPower(g, s), foeBase(g, s));
        if (!unit) return;
        settle(g);
        if (!still(g, unit)) draw(g, s.side, 1);
      },
    }],
  }],
  ["SD05-002", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "BATTLE",
      label: "masukin kartu ini dan 1 karakter FIELD lawan yang Power-nya nggak lebih gede ke VOID",
      times: 1,
      counter: true,
      can: (_g, s) => own(s) !== null,
      hint: (g, s) => (hittable(g, s, foeField(g, s)).some((u) => power(g, u) <= selfPower(g, s) && power(g, u) >= 5000) ? 1 : -6),
      *run(g, s) {
        const unit = selfUnit(g, s);
        if (!unit) return;
        const limit = power(g, unit);
        const foe = yield* pickUnit(g, s, "Karakter lawan mana yang ikut masuk VOID?", foeField(g, s).filter((u) => power(g, u) <= limit), threat(g));
        pruneUnit(g, unit, s.side);
        if (foe) pruneUnit(g, foe, s.side);
      },
    }],
  }],
  ["SD05-003", {
    keywords: ["UNIQUE"],
    autos: [flagsIn("BATTLE", (g, s) => {
      const unit = own(s);
      return unit && g.state.active === s.side ? [{ target: unit, flag: "bothLoseSafe" }] : [];
    })],
    triggers: [{
      zone: "FIELD",
      on: "enter",
      once: true,
      optional: "Buang 2 kartu dari tangan buat naruh 1 karakter Oranye dari RETREAT ke BATTLE? Lv-nya harus sama dengan karakter lawan yang baru masuk.",
      hint: (g, s, ev) => worthIt(newcomerLevel(g, ev) >= 4 && orangeOfLevel(g, s, newcomerLevel(g, ev)).some((c) => canBring(g, s.side, c, "BATTLE"))),
      when: (_g, s, ev) => ev.type === "enter" && ev.side !== s.side && !ev.attached,
      can: (g, s) => inHand(g, s.side).length >= 2,
      *run(g, s, ev) {
        const lv = newcomerLevel(g, ev);
        const first = yield* discardOne(g, s, () => true, discardFromHand);
        const second = yield* discardOne(g, s, () => true, discardFromHand);
        if (first && second) yield* bringOne(g, s, `Karakter Oranye Lv${lv} mana yang ditaruh ke BATTLE?`, orangeOfLevel(g, s, lv), "BATTLE");
      },
    }],
  }],
  ["SD05-004", {
    keywords: ["UNIQUE"],
    triggers: [millOneThen(
      "Buang 1 kartu teratas deck, taruh 1 Human Oranye Lv3 ke bawah dari RETREAT ke FIELD, lalu kartu ini masuk RETREAT?",
      (g, s) => worthIt(returnable(g, s).some((c) => canBring(g, s.side, c, "FIELD") && def(g, c).power > 2000)),
      function* (g, s) {
        yield* bringOne(g, s, "Human Oranye mana yang ditaruh ke FIELD?", returnable(g, s), "FIELD");
        retreatSelf(g, s);
      },
    )],
  }],
  ["SD05-005", {
    keywords: ["UNIQUE"],
    triggers: [whenEnters("FIELD", {
      *run(g, s) {
        const shown = deckTop(g, s.side, 3);
        reveal(g, s, shown, "atas deck");
        const placed = yield* bringOne(g, s, "Karakter mana yang ditaruh ke FIELD?", shown.filter(isEinherjar(g)), "FIELD");
        shown.filter((c) => c.uid !== placed?.card.uid).forEach((c) => cardToRetreat(g, c));
      },
    })],
  }],
  ["SD05-006", {
    actions: [{
      zone: "HAND",
      label: "buang kartu ini, lalu ambil 1 Human atau Asgard Oranye Lv3 dari RETREAT ke tangan",
      can: () => true,
      hint: (g, s) => (grave(g, s.side, isEinherjar(g)).length > 0 ? 10 : -6),
      *run(g, s) {
        discardFromHand(g, s.card);
        const card = yield* pickCard(g, s, "Kartu mana yang diambil ke tangan?", grave(g, s.side, isEinherjar(g)), strongHint(g));
        if (card) cardToHand(g, card);
      },
    }],
  }],
  ["SD05-007", {
    autos: [flagsIn("BATTLE", (_g, s) => {
      const unit = own(s);
      return unit ? [{ target: unit, flag: "noAttack" }] : [];
    })],
    actions: [{
      ...discardThen("kartu ini kehilangan semua efeknya giliran ini", (g, s) => (inHand(g, s.side).length > 1 ? 5 : -3), function* (g, s) {
        const unit = selfUnit(g, s);
        if (unit) grant(g, unit, "silent", s.side);
      }),
      can: (g, s) => own(s) !== null && inHand(g, s.side).length > 0,
    }],
  }],
  ["SD05-008", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      once: true,
      optional: "Balikin 1 Human dari RETREAT ke bawah deck?",
      hint: (g, s) => worthIt(player(g, s.side).deck.length < 15),
      when: (g, s, ev) => {
        const unit = ev.type === "enter" && ev.side === s.side && !ev.attached ? findUnit(g, ev.uid) : undefined;
        return unit !== undefined && unitColor(g, unit, "orange");
      },
      can: (g, s) => grave(g, s.side, (c) => traitHas(g, c, "Human")).length > 0,
      *run(g, s) {
        const card = yield* pickCard(g, s, "Human mana yang balik ke bawah deck?", grave(g, s.side, (c) => traitHas(g, c, "Human")), strongHint(g));
        if (card) cardToDeck(g, card, "bottom", s.side);
      },
    }],
  }],
  ["SD05-009", {
    triggers: [
      whenEnters("FIELD", {
        optional: "Buang 1 kartu teratas deck?",
        hint: (g, s) => worthIt(player(g, s.side).deck.length > 12),
        ...canMill,
        miss: () => "deck tinggal 1 kartu",
        *run(g, s) {
          millTop(g, s.side, 1);
        },
      }),
      {
        zone: "FIELD",
        on: "turnEnd",
        optional: "Masukin Wong ke RETREAT buat masukin 1 karakter Lv3 di BATTLE lawan ke RETREAT?",
        hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).some((u) => level(g, u) === 3)),
        when: (_g, s, ev) => ev.type === "turnEnd" && ev.side !== s.side,
        *run(g, s) {
          if (retreatSelf(g, s)) yield* retreatOne(g, s, foes(g, s).filter((u) => level(g, u) === 3));
        },
      },
    ],
  }],
  ["SD05-010", {
    triggers: [millOneThen(
      "Buang 1 kartu teratas deck buat mindahin 1 karakter lawan Lv3 ke bawah ke BASE-nya?",
      (g, s) => worthIt(canReach(g, s, upTo(g, 3, foes(g, s)))),
      (g, s) => kick(g, s, upTo(g, 3, foes(g, s))),
    )],
  }],
  ["SD05-011", {
    keywords: ["COUNTER"],
    triggers: [whenEnters("FIELD", {
      optional: "Buang 1 kartu dari tangan buat mindahin 1 karakter WING lawan ke BASE-nya?",
      hint: (g, s) => worthIt(canReach(g, s, onWing(foes(g, s)))),
      can: (g, s) => inHand(g, s.side).length > 0,
      miss: () => "tangan lu kosong",
      *run(g, s) {
        if (yield* discardOne(g, s, () => true, discardFromHand)) yield* kick(g, s, onWing(foes(g, s)));
      },
    })],
  }],
  ["SD05-012", {
    keywords: ["BLOCK"],
    noCall: true,
    actions: [{
      zone: "HAND",
      label: "tunjukin kartu ini, lalu balikin ke atas deck",
      can: () => true,
      hint: () => -5,
      *run(g, s) {
        reveal(g, s, [s.card], "tangan");
        emit(g, { type: "revealed", side: s.side, card: s.card, from: "HAND" });
        cardToDeck(g, s.card, "top", s.side);
      },
    }],
  }],
  ["SD05-013", {
    actions: [discardThen("1 karakter lu dapat R+1 dan Power +1000 (Asgard +2000)", (g, s) => (inHand(g, s.side).length > 2 ? 4 : -2), function* (g, s) {
      const unit = yield* pickUnit(g, s, "Siapa yang dapat R+1 dan Power?", mine(g, s), (u) => attachHint(g)(u) + (unitTrait(g, u, "Asgard") ? 2 : 0));
      if (!unit) return;
      addMod(g, unit, "range", 1, s.side);
      addMod(g, unit, "power", unitTrait(g, unit, "Asgard") ? 2000 : 1000, s.side);
    })],
  }],
  ["SD05-014", {
    actions: [discardThen(
      "pindahin 1 karakter BATTLE lawan yang Power-nya nggak lebih gede dari kartu ini ke BASE-nya",
      (g, s) => (hittable(g, s, foes(g, s)).some((u) => power(g, u) <= selfPower(g, s)) ? 9 : -4),
      (g, s) => kick(g, s, foes(g, s).filter((u) => power(g, u) <= selfPower(g, s))),
    )],
  }],
  ["SD05-015", {
    actions: [discardThen("1 karakter BATTLE lawan Power -1000", (g, s) => (canReach(g, s, foes(g, s)) && inHand(g, s.side).length > 3 ? 5 : -2), function* (g, s) {
      yield* weaken(g, s, 1000);
    })],
  }],
  ["SD05-016", {
    autos: [modsIn("BATTLE", (g, s) => (g.state.active === s.side && own(s)?.attached.length === 1 ? gets(own(s), "power", 2000) : []))],
    triggers: [millOneThen(
      "Buang 1 kartu teratas deck buat masang 1 Asgard dari RETREAT ke Hela ini?",
      (g, s) => worthIt(asgardians(g, s).length > 0),
      function* (g, s) {
        const unit = selfUnit(g, s);
        if (unit) yield* attachOne(g, s, "Asgard mana yang dipasang?", asgardians(g, s), [unit]);
      },
    )],
  }],
  ["SD05-017", placeFromGrave("Hela", helas)],
  ["SD05-018", placeFromGrave("Asgard", asgardians)],
  ["SD06-002", {
    triggers: [pruneThen(
      purpleFuel,
      "Ungu",
      "Pindahkan 1 kartu Ungu dari RETREAT ke VOID? Kalau kartu ini di FRONT, 1 karakter lawan Lv5 ke bawah yang Power-nya lagi turun masuk RETREAT.",
      (g, s) => worthIt(selfOnFront(g, s) && canReach(g, s, wounded(g, s))),
      function* (g, s) {
        if (selfOnFront(g, s)) yield* retreatOne(g, s, wounded(g, s));
      },
    )],
  }],
  ["SD06-003", {
    triggers: [pruneThen(
      purpleFuel,
      "Ungu",
      "Pindahkan 1 kartu Ungu dari RETREAT ke VOID? Kalau kartu ini di FRONT, 1 karakter lawan R0 masuk RETREAT.",
      (g, s) => worthIt(selfOnFront(g, s) && canReach(g, s, rangeless(g, s))),
      function* (g, s) {
        if (selfOnFront(g, s)) yield* retreatOne(g, s, rangeless(g, s));
      },
    )],
  }],
  ["SD06-005", {
    triggers: [pruneThen(
      purpleFuel,
      "Ungu",
      "Pindahkan 1 kartu Ungu dari RETREAT ke VOID buat nambah Power kartu ini sebesar Power 1 karakter BATTLE lu (total semuanya kalau di FRONT)?",
      () => 1,
      function* (g, s) {
        const gain = selfOnFront(g, s) ? powerTotal(g, myBattle(g, s)) : yield* copiedPower(g, s);
        const unit = selfUnit(g, s);
        if (unit) addMod(g, unit, "power", gain, s.side);
      },
    )],
  }],
  ["SD06-006", {
    triggers: [pruneThen(
      purpleFuel,
      "Ungu",
      "Pindahkan 1 kartu Ungu dari RETREAT ke VOID buat ngurangin R 1 karakter lawan (1, atau 2 kalau kartu ini di FRONT)?",
      (g, s) => worthIt(canReach(g, s, foes(g, s))),
      function* (g, s) {
        const unit = yield* pickUnit(g, s, "R siapa yang dikurangi?", foes(g, s), (u) => range(g, u) + power(g, u) / 1000);
        if (unit) addMod(g, unit, "range", selfOnFront(g, s) ? -2 : -1, s.side);
      },
    )],
  }],
  ["SD06-007", {
    triggers: [pruneThen(
      cabalFuel,
      "The Cabal",
      "Pindahkan 1 The Cabal dari RETREAT lu ke VOID buat mindahin 1 kartu RETREAT lawan ke VOID juga?",
      (g, s) => worthIt(grave(g, other(s.side)).length > 0),
      function* (g, s) {
        const card = yield* pickCard(g, s, "Kartu RETREAT lawan mana yang masuk VOID?", grave(g, other(s.side)), strongHint(g));
        if (card) pruneFromRetreat(g, card, s.side);
      },
    )],
  }],
  ["SD06-009", {
    triggers: [pruneThen(cabalFuel, "The Cabal", "Pindahkan 1 The Cabal dari RETREAT ke VOID buat ambil 1 kartu?", () => 1, function* (g, s) {
      draw(g, s.side, 1);
    })],
  }],
  ["SD06-010", {
    triggers: [pruneThen(
      cabalFuel,
      "The Cabal",
      "Pindahkan 1 The Cabal dari RETREAT ke VOID buat ambil 1 Black Order lain dari RETREAT ke tangan?",
      (g, s) => worthIt(otherOrder(g, s).length > 0),
      function* (g, s) {
        const card = yield* pickCard(g, s, "Black Order mana yang diambil ke tangan?", otherOrder(g, s), strongHint(g));
        if (card) cardToHand(g, card);
      },
    )],
  }],
  ["SD06-013", {
    autos: [modsIn("BASE", (g, s) => onFront(myBattle(g, s)).flatMap((u) => gets(u, "range", 1)))],
    hand: [{ zone: "BATTLE", keywords: (g, s, card) => (g.state.active !== s.side && handLevel(g, card) === 4 && traitHas(g, card, "Black Order") ? ["COUNTER"] : []) }],
  }],
  ["SD06-015", {
    triggers: [{
      zone: "VOID",
      on: "void",
      when: (_g, s, ev) => ev.type === "void" && ev.card.uid === s.card.uid && ev.from === "RETREAT" && ev.by === s.side,
      can: (g, s) => canReach(g, s, foes(g, s)),
      *run(g, s) {
        const unit = yield* weaken(g, s, 1000);
        if (unit && voided(g, s.side).some((c) => c.uid === s.card.uid)) cardToDeck(g, s.card, "bottom", s.side);
      },
    }],
  }],
  ["SD06-018", {
    triggers: [millOneThen(
      "Buang 1 kartu teratas deck buat masukin 1 karakter lawan Lv3 ke bawah yang punya efek ACTI ke RETREAT?",
      (g, s) => worthIt(canReach(g, s, smallActi(g, s))),
      function* (g, s) {
        yield* retreatOne(g, s, smallActi(g, s));
      },
    )],
  }],
  ["TB01-001", {
    keywords: ["UNIQUE", "COUNTER"],
    triggers: [whenCalled("FIELD", {
      optional: "Masukin 1 kartu lawan Lv2 ke bawah di FIELD ke VOID?",
      hint: () => 1,
      can: (g, s) => smallFoeCards(g, s).length > 0,
      miss: () => "nggak ada kartu lawan Lv2 ke bawah di FIELD",
      *run(g, s) {
        const spot = yield* pickSpot(g, s, "Kartu lawan mana yang masuk VOID?", smallFoeCards(g, s), (x) => (isUnder(x) ? 2 : threat(g)(x.unit)));
        if (spot) pruneSpot(g, s, spot);
      },
    })],
  }],
]);
