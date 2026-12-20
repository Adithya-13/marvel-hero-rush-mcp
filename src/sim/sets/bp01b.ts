import {
  addMod,
  ask,
  attachCard,
  base,
  battle,
  canAttach,
  cardToDeck,
  clashOf,
  def,
  deploy,
  discardFromHand,
  draw,
  findUnit,
  freeSlots,
  grant,
  handLevel,
  hasFlag,
  hideCard,
  level,
  millTop,
  nameHas,
  pickCard,
  pickUnit,
  player,
  power,
  pruneFromHand,
  pruneFromRetreat,
  pruneUnit,
  range,
  reachable,
  redirect,
  relocate,
  removeAttached,
  retreatUnit,
  short,
  sourceLv,
  swapIn,
  swapUnits,
  targetable,
  toDeck,
  traitHas,
  uniqueAllows,
  unitName,
  type Activated,
  type AutoMod,
  type Clash,
  type Script,
  type Source,
  type Target,
  type Trigger,
} from "../engine.js";
import {
  FALLS,
  attacks,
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
  foeSet,
  foes,
  grave,
  hittable,
  host,
  inHand,
  levelTotal,
  lostFight,
  lowHint,
  mine,
  modsIn,
  moveOnce,
  movedBase,
  myBattle,
  onBack,
  onFront,
  onWing,
  otherName,
  own,
  ownLoss,
  pruneGrave,
  pruneOne,
  retreatOne,
  retreatRandomSet,
  reveal,
  sendToBase,
  setTops,
  still,
  strengthen,
  strongHint,
  threat,
  unitColor,
  unitName as named,
  unitTrait,
  voided,
  weaken,
  worthIt,
} from "../kit.js";
import { BASE_LIMIT, isBattle, isWing, other, placeLabel, type Card, type Game, type GameEvent, type Option, type Side, type Steps, type Unit } from "../model.js";

const raise = (targets: Unit[], stat: AutoMod["stat"], value: number): AutoMod[] => targets.map((target) => ({ target, stat, op: "add", value }));
const become = (targets: Unit[], stat: AutoMod["stat"], value: number): AutoMod[] => targets.map((target) => ({ target, stat, op: "set", value }));
const alone = (s: Source): Unit[] => [own(s)].flatMap((u) => (u ? [u] : []));
const baseRoom = (g: Game, side: Side): boolean => base(g, side).length < BASE_LIMIT;
const movable = (unit: Unit): boolean => !hasFlag(unit, "noMove");
const canStep = (g: Game, unit: Unit): boolean => movable(unit) && canMoveOnce(g, unit);
const steppers = (g: Game, s: Source): Unit[] => hittable(g, s, mine(g, s)).filter((u) => canStep(g, u));
const stepHint = (g: Game) => (u: Unit): number => (u.place === "BASE" ? 3 + power(g, u) / 1000 : -power(g, u) / 1000);
const me = (g: Game, s: Source): Unit | undefined => {
  const unit = s.attached ? undefined : findUnit(g, s.card.uid);
  return unit && !unit.faceDown && unit.side === s.side ? unit : undefined;
};
const holder = (g: Game, s: Source): Unit | undefined => g.state.players.flatMap((p) => p.units).find((u) => u.attached.some((c) => c.uid === s.card.uid));
const isAvenger = (g: Game) => (card: Card): boolean => traitHas(g, card, "Avengers");
const isFantastic = (g: Game) => (card: Card): boolean => traitHas(g, card, "Fantastic Four");
const isGreen = (g: Game) => (card: Card): boolean => def(g, card).color === "green";
const cardsIn = (units: Unit[]): Card[] => units.flatMap((u) => [u.card, ...u.attached]);
const enteredCard = (g: Game, ev: GameEvent): Card | undefined =>
  ev.type === "enter" && !ev.attached ? g.state.players.flatMap((p) => cardsIn(p.units)).find((c) => c.uid === ev.uid) : undefined;
const foeAttacks = (s: Source, ev: GameEvent): boolean => ev.type === "attack" && ev.side !== s.side;
const weaknessHit = (g: Game, s: Source, ev: GameEvent): boolean => foeAttacks(s, ev) && clashOf(g)?.target.uid === null;

function* takeStep(g: Game, s: Source): Steps {
  const unit = yield* pickUnit(g, s, "Siapa yang pindah antara BATTLE dan BASE?", steppers(g, s), stepHint(g));
  if (unit) yield* moveOnce(g, s, unit);
}
function* stepSelf(g: Game, s: Source): Steps<boolean> {
  const unit = me(g, s);
  return unit ? yield* moveOnce(g, s, unit) : false;
}
function* toBottom(g: Game, s: Source, cards: Card[]): Steps {
  const card = yield* pickCard(g, s, "Kartu mana dari RETREAT yang balik ke bawah deck?", cards, strongHint(g));
  if (card) cardToDeck(g, card, "bottom", s.side);
}
function* cutRange(g: Game, s: Source, amount: number, units: Unit[]): Steps {
  const attacker = clashOf(g)?.attacker;
  const unit = yield* pickUnit(g, s, `Siapa yang R-nya dikurangi ${amount}?`, units, (u) => (u === attacker ? 5 : 0) + Math.min(amount, range(g, u)));
  if (unit) addMod(g, unit, "range", -amount, s.side);
}
function* retreatOwnBase(g: Game, s: Source, prompt: string, skip?: Option): Steps<Unit | null> {
  const units = hittable(g, s, base(g, s.side));
  if (units.length === 0) return null;
  const options = units.map((u): Option => ({ id: `u${u.card.uid}`, label: `${short(g, u.card)}${u.faceDown ? " (tertutup)" : ""}`, hint: ownLoss(g)(u), uids: [u.card.uid] }));
  const id = yield* ask(g, s.side, "target", prompt, skip ? [...options, skip] : options, { source: s.card.no });
  const unit = units.find((u) => `u${u.card.uid}` === id) ?? null;
  if (unit) retreatUnit(g, unit, "effect", s.side);
  return unit;
}
const avengerToss = (g: Game, s: Source): Steps<Card | null> => discardOne(g, s, isAvenger(g), discardFromHand);
const anyToss = (g: Game, s: Source): Steps<Card | null> => discardOne(g, s, () => true, discardFromHand);

const leavesField = (then: (g: Game, s: Source) => Steps): Trigger => ({
  zone: "RETREAT",
  on: FALLS,
  when: (_g, s, ev) => fellFromField(s, ev),
  *run(g, s) {
    pruneFromRetreat(g, s.card, s.side);
    yield* then(g, s);
  },
});
const thrownAway = (rest: Pick<Trigger, "optional" | "hint" | "can" | "run">): Trigger => ({
  zone: "RETREAT",
  on: "discarded",
  when: (_g, s, ev) => discardedByEffect(s, ev),
  ...rest,
});

const pantherSwaps = (g: Game, s: Source): Unit[] =>
  hittable(g, s, myBattle(g, s)).filter((u) => movable(u) && unitColor(g, u, "blue") && level(g, u) >= 4 && otherName(g, s, u.card));
const stepUps = (g: Game, s: Source, unit: Unit): Card[] => inHand(g, s.side, (c) => handLevel(g, c) === level(g, unit) + 1 && uniqueAllows(g, s.side, c, [unit.card]));
const stepUpUnits = (g: Game, s: Source): Unit[] => hittable(g, s, myBattle(g, s)).filter((u) => u.card.uid !== s.card.uid && movable(u) && stepUps(g, s, u).length > 0);

const sameAim = (a: Target, b: Target): boolean => (a.unit || b.unit ? a.unit === b.unit : a.slot === b.slot);
const otherAims = (g: Game, s: Source, clash: Clash | null): Target[] =>
  clash && still(g, clash.attacker) && targetable(g, s, clash.attacker) ? reachable(g, clash.attacker).filter((t) => !sameAim(t, clash.target)) : [];
const aimHint = (g: Game, attacker: Unit, { unit }: Target): number => {
  if (!unit) return -9;
  const gap = power(g, unit) - power(g, attacker);
  return gap > 0 ? 5 : gap === 0 ? 1 : -power(g, unit) / 1000;
};
const aimLabel = (g: Game, t: Target): string => (t.unit ? `${unitName(g, t.unit)} di ${placeLabel[t.slot]} (Power ${power(g, t.unit)})` : `${placeLabel[t.slot]} ${t.air ? "lewat udara" : "kosong"}`);

const winnerOf = (g: Game, ev: GameEvent): Unit | undefined => (ev.type === "retreated" && ev.winner !== undefined ? findUnit(g, ev.winner) : undefined);
const loneSix = (g: Game, s: Source): Unit[] => {
  const found = foes(g, s).filter((u) => level(g, u) === 6);
  return found.length === 1 ? found : [];
};
const restedWing = (g: Game, s: Source): Unit[] => hittable(g, s, onWing(myBattle(g, s))).filter((u) => u.card.uid !== s.card.uid && u.attacks === 0 && power(g, u) <= 4000);
const idle = (g: Game, s: Source): number => myBattle(g, s).filter((u) => u.attacks === 0).length;
const idleVictims = (g: Game, s: Source): Unit[] => hittable(g, s, foeField(g, s)).filter((u) => level(g, u) === idle(g, s));
const idleSets = (g: Game, s: Source): number => Math.min(idle(g, s), foeSet(g, s).length);
const captains = (g: Game, s: Source): Unit[] => hittable(g, s, myBattle(g, s)).filter((u) => u.card.uid !== s.card.uid && movable(u) && named(g, u, "Captain America"));
const lowFoes = (g: Game, s: Source): Unit[] => hittable(g, s, foes(g, s)).filter((u) => level(g, u) <= 3);
const hexHosts = (g: Game, s: Source): Unit[] => hittable(g, s, foeField(g, s)).filter((u) => canAttach(g, s.card, u));
const baseCast = (g: Game, s: Source, count: number): Card[] => inHand(g, s.side, (c) => def(g, c).level === count && uniqueAllows(g, s.side, c));
const mirrored = (g: Game, s: Source, unit: Unit): Unit[] => hittable(g, s, foes(g, s)).filter((u) => level(g, u) === level(g, unit));
const mirrorUnits = (g: Game, s: Source): Unit[] => hittable(g, s, myBattle(g, s)).filter((u) => mirrored(g, s, u).length > 0);
const pushable = (g: Game, s: Source): Unit[] => (freeSlots(g, other(s.side)).includes("BACK") ? hittable(g, s, onFront(foes(g, s))).filter(movable) : []);
const ownSixes = (g: Game, s: Source): Unit[] => hittable(g, s, mine(g, s)).filter((u) => level(g, u) === 6);
const fallbacks = (g: Game, s: Source): Unit[] => (baseRoom(g, s.side) ? hittable(g, s, myBattle(g, s)).filter(movable) : []);
const enteringLevel = (g: Game, ev: GameEvent): number => {
  if (ev.type !== "enter" || ev.attached) return 0;
  const unit = findUnit(g, ev.uid);
  if (unit) return level(g, unit);
  const gone = g.state.players.flatMap((p) => [...cardsIn(p.units), ...p.hand, ...p.retreat, ...p.void, ...p.deck]).find((c) => c.uid === ev.uid);
  return gone ? def(g, gone).level : 0;
};
const foeEnters = (s: Source, ev: GameEvent): boolean => ev.type === "enter" && !ev.attached && ev.side !== s.side;

export const BP01B: ReadonlyMap<string, Script> = new Map<string, Script>([
  ["BP01-061", {
    actions: [{
      zone: "HAND",
      label: "masukin 2 kartu BASE ke RETREAT, lalu tukar kartu ini sama 1 karakter biru Lv4 ke atas yang beda nama di BATTLE",
      counter: true,
      can: (g, s) => hittable(g, s, base(g, s.side)).length >= 2,
      hint: (g, s) => (pantherSwaps(g, s).some((u) => power(g, u) < def(g, s.card).power) ? 4 : -5),
      *run(g, s) {
        const first = yield* retreatOwnBase(g, s, "Kartu BASE pertama yang masuk RETREAT?");
        const second = yield* retreatOwnBase(g, s, "Kartu BASE kedua yang masuk RETREAT?");
        if (!first || !second) return;
        const unit = yield* pickUnit(g, s, "Tukar sama karakter biru yang mana?", pantherSwaps(g, s), (u) => -power(g, u) / 1000);
        if (unit) swapIn(g, s.side, s.card, unit);
      },
    }],
  }],
  ["BP01-062", {
    immune: [{ zone: "BASE", blocks: (g, s, _unit, from) => !s.attached && !from.attached && from.card.uid !== s.card.uid && sourceLv(g, from) <= 4 }],
    actions: [{
      zone: "FIELD",
      label: "pindah antara BATTLE dan BASE, lalu 1 karakter BATTLE dapat Power +1000",
      times: 1,
      counter: true,
      can: (g, s) => alone(s).some((u) => canStep(g, u)),
      hint: (g, s) => (own(s)?.place === "BASE" ? 6 : battle(g, s.side).length > 1 ? 1 : -4),
      *run(g, s) {
        if (yield* stepSelf(g, s)) yield* strengthen(g, s, 1000, myBattle(g, s));
      },
    }],
  }],
  ["BP01-064", {
    autos: [modsIn("BATTLE", (g, s) => {
      const fighting = g.state.phase === "arrange" || g.state.phase === "attack";
      return fighting && myBattle(g, s).some((u) => u.card.uid !== s.card.uid && unitColor(g, u, "blue")) ? raise(alone(s), "power", 2500) : [];
    })],
  }],
  ["BP01-065", {
    triggers: [{
      zone: "RETREAT",
      on: "retreated",
      when: (_g, s, ev) => lostFight(s, ev),
      can: (g, s) => baseRoom(g, s.side),
      *run(g, s) {
        setTops(g, s.side, 2);
      },
    }],
  }],
  ["BP01-067", {
    triggers: [{
      zone: "FIELD",
      on: "attack",
      once: true,
      optional: "Ganti target serangan lawan?",
      hint: (g, s) => {
        const clash = clashOf(g);
        return worthIt(clash !== null && otherAims(g, s, clash).some((t) => aimHint(g, clash.attacker, t) > aimHint(g, clash.attacker, clash.target)));
      },
      when: (_g, s, ev) => foeAttacks(s, ev),
      can: (g, s) => otherAims(g, s, clashOf(g)).length > 0,
      *run(g, s) {
        const clash = clashOf(g);
        const aims = otherAims(g, s, clash);
        if (!clash || aims.length === 0) return;
        const options = aims.map((t, i): Option => ({ id: `arah${i}:${t.slot}`, label: aimLabel(g, t), hint: aimHint(g, clash.attacker, t), slot: t.slot, ...(t.unit ? { uids: [t.unit.card.uid] } : {}) }));
        const id = yield* ask(g, s.side, "target", "Alihin serangannya ke mana?", options, { source: s.card.no });
        const aim = aims.find((t, i) => `arah${i}:${t.slot}` === id);
        if (aim) redirect(g, aim);
      },
    }],
  }],
  ["BP01-068", {
    triggers: [{
      zone: "RETREAT",
      on: "retreated",
      when: (_g, s, ev) => lostFight(s, ev),
      can: (g, s, ev) => {
        const winner = winnerOf(g, ev);
        return winner !== undefined && unitTrait(g, winner, "Human") && targetable(g, s, winner);
      },
      *run(g, s, ev) {
        const winner = winnerOf(g, ev);
        if (winner) retreatUnit(g, winner, "effect", s.side);
      },
    }],
  }],
  ["BP01-069", {
    actions: [{
      zone: "FIELD",
      label: "tukar 1 karakter BATTLE sama kartu tangan yang Lv-nya lebih tinggi 1, ambil 1 kartu, lalu kartu ini balik ke bawah deck",
      times: 1,
      can: (g, s) => stepUpUnits(g, s).length > 0,
      hint: (g, s) => (own(s)?.place === "BASE" ? 14 : 3),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Karakter BATTLE mana yang ditukar?", stepUpUnits(g, s), (u) => -power(g, u) / 1000);
        if (!unit) return;
        const card = yield* pickCard(g, s, "Kartu tangan mana yang masuk gantiin?", stepUps(g, s, unit), strongHint(g));
        if (!card) return;
        swapIn(g, s.side, card, unit);
        draw(g, s.side, 1);
        const self = me(g, s);
        const over = holder(g, s);
        if (self) toDeck(g, self, "bottom", s.side);
        else if (over) removeAttached(g, over, s.card, "DECK", s.side);
      },
    }],
  }],
  ["BP01-070", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      once: true,
      optional: "Taruh kartu teratas deck tertutup ke BASE?",
      hint: (g, s) => worthIt(base(g, s.side).length < BASE_LIMIT - 1),
      when: (g, s, ev) => {
        const card = enteredCard(g, ev);
        return card !== undefined && ev.type === "enter" && ev.side === s.side && def(g, card).color === "blue";
      },
      can: (g, s) => baseRoom(g, s.side) && player(g, s.side).deck.length > 1,
      miss: (g, s) => (baseRoom(g, s.side) ? "deck tinggal 1 kartu" : "BASE lu penuh"),
      *run(g, s) {
        setTops(g, s.side, 1);
      },
    }],
  }],
  ["BP01-071", {
    autos: [modsIn("FRONT", (_g, s) => raise(alone(s), "power", 1000)), modsIn("WING", (_g, s) => raise(alone(s), "range", 2))],
  }],
  ["BP01-072", {
    triggers: [{
      zone: "HAND",
      on: "attack",
      optional: "Slot kosong lu diserang. Buang kartu ini dari tangan ke VOID buat balikin 1 karakter selain Invisible Woman dari RETREAT ke bawah deck dan ngurangin R 1 karakter lawan 2?",
      hint: (g, s) => {
        const attacker = clashOf(g)?.attacker;
        return worthIt(attacker !== undefined && attacker.place !== "FRONT" && targetable(g, s, attacker));
      },
      when: (g, s, ev) => weaknessHit(g, s, ev),
      *run(g, s) {
        pruneFromHand(g, s.card);
        yield* toBottom(g, s, grave(g, s.side, (c) => !nameHas(g, c, "Invisible Woman")));
        yield* cutRange(g, s, 2, foes(g, s));
      },
    }],
  }],
  ["BP01-073", {
    triggers: [{
      zone: "FIELD",
      on: "toDeck",
      once: true,
      when: (_g, s, ev) => !s.attached && ev.type === "toDeck" && ev.end === "bottom" && ev.side === s.side && ev.by === s.side,
      can: (g, s) => me(g, s) !== undefined,
      *run(g, s) {
        const unit = me(g, s);
        if (!unit) return;
        addMod(g, unit, "range", 1, s.side);
        addMod(g, unit, "power", 1000 * cardsIn(mine(g, s)).filter(isFantastic(g)).length, s.side);
      },
    }],
  }],
  ["BP01-074", {
    actions: [{
      zone: "BACK",
      label: "kalau tangan lu pas 4 kartu, taruh 1 karakter Lv4 ke FIELD; kalau nggak, balikin 1 karakter RETREAT ke bawah deck",
      times: 1,
      counter: true,
      can: (g, s) =>
        player(g, s.side).hand.length === 4 ? inHand(g, s.side, (c) => handLevel(g, c) === 4 && canBring(g, s.side, c, "FIELD")).length > 0 : grave(g, s.side).length > 0,
      hint: (g, s) => (player(g, s.side).hand.length === 4 ? 25 : -1),
      *run(g, s) {
        if (player(g, s.side).hand.length === 4) yield* bringOne(g, s, "Karakter Lv4 mana yang ditaruh ke FIELD?", inHand(g, s.side, (c) => handLevel(g, c) === 4), "FIELD");
        else yield* toBottom(g, s, grave(g, s.side));
      },
    }],
  }],
  ["BP01-075", { hand: [{ zone: "FIELD", level: (g, _s, card) => (isFantastic(g)(card) ? -1 : 0) }] }],
  ["BP01-076", {
    autos: [modsIn("FIELD", (g, s) => raise(alone(s), "power", 1000 * grave(g, s.side, (c) => nameHas(g, c, "Loki")).length))],
  }],
  ["BP01-078", {
    triggers: [{
      zone: "RETREAT",
      on: "retreated",
      optional: "Tunjukin kartu teratas deck? Karakter biru Lv4 masuk BASE, selain itu dibuang.",
      when: (_g, s, ev) => lostFight(s, ev),
      ...canMill,
      *run(g, s) {
        const [card] = deckTop(g, s.side, 1);
        if (!card) return;
        reveal(g, s, [card], "atas deck");
        if (def(g, card).color !== "blue" || def(g, card).level !== 4) millTop(g, s.side, 1);
        else if (canBring(g, s.side, card, "BASE")) deploy(g, s.side, card, "BASE");
      },
    }],
  }],
  ["BP01-079", {
    autos: [modsIn("FIELD", (g, s) => (foeField(g, s).some((u) => power(g, u) >= 5000) ? raise(onBack(myBattle(g, s)), "range", 1) : []))],
  }],
  ["BP01-080", {
    triggers: [{
      zone: "HAND",
      on: "attack",
      optional: "Karakter Lv3 lawan nyerang. Buang Captain America ini dari tangan ke VOID buat masukin penyerangnya ke RETREAT?",
      when: (g, s, ev) => ev.type === "attack" && ev.side !== s.side && level(g, ev.unit) === 3 && levelTotal(g, myBattle(g, s)) < levelTotal(g, foes(g, s)),
      can: (g, s, ev) => ev.type === "attack" && still(g, ev.unit) !== undefined && targetable(g, s, ev.unit),
      *run(g, s, ev) {
        pruneFromHand(g, s.card);
        const attacker = ev.type === "attack" ? still(g, ev.unit) : undefined;
        if (attacker) retreatUnit(g, attacker, "effect", s.side);
      },
    }],
  }],
  ["BP01-084", {
    autos: [modsIn("BATTLE", (g, s) => (myBattle(g, s).length === foes(g, s).length ? raise(onFront(myBattle(g, s)), "range", 1) : []))],
  }],
  ["BP01-085", {
    triggers: [{
      zone: "FIELD",
      on: "turnEnd",
      optional: "Pindahin 1 karakter dari RETREAT ke VOID, lalu 1 karakter lu pindah antara BATTLE dan BASE?",
      hint: (g, s) => worthIt(steppers(g, s).some((u) => u.place === "BASE")),
      when: () => true,
      can: (g, s) => grave(g, s.side).length > 0,
      *run(g, s) {
        if (yield* pruneGrave(g, s)) yield* takeStep(g, s);
      },
    }],
  }],
  ["BP01-086", {
    autos: [modsIn("FIELD", (g, s) => raise(onFront(myBattle(g, s)).filter((u) => unitTrait(g, u, "Human")), "power", 500))],
  }],
  ["BP01-087", {
    actions: [{
      zone: "BATTLE",
      label: "buang 1 Avengers dari tangan, 1 karakter lawan di BATTLE Power -1000",
      times: 1,
      counter: true,
      can: (g, s) => inHand(g, s.side, isAvenger(g)).length > 0,
      hint: (g, s) => (hittable(g, s, foes(g, s)).some((u) => power(g, u) <= 1000) ? 8 : -1),
      *run(g, s) {
        if (yield* avengerToss(g, s)) yield* weaken(g, s, 1000);
      },
    }],
  }],
  ["BP01-089", {
    autos: [modsIn("BATTLE", (g, s) => {
      const target = loneSix(g, s);
      return target.length > 0 ? [...raise(alone(s), "range", 1), ...raise(target, "range", -1)] : [];
    })],
  }],
  ["BP01-091", {
    triggers: [{
      zone: "FIELD",
      on: ["baseUp", "covered"],
      once: true,
      optional: "Kartu tertutup lawan nambah. Buang 1 kartu dari tangan buat masukin 2 kartu tertutup lawan ke RETREAT?",
      hint: (g, s) => worthIt(foeSet(g, s).length >= 2),
      when: (_g, s, ev) => (ev.type === "covered" || (ev.type === "baseUp" && ev.faceDown)) && ev.side !== s.side,
      can: (g, s) => player(g, s.side).hand.length > 0 && mine(g, s).every((u) => unitColor(g, u, "green")),
      *run(g, s) {
        if (!(yield* anyToss(g, s))) return;
        for (let i = 0; i < 2 && foeSet(g, s).length > 0; i++) yield* retreatOne(g, s, foeSet(g, s), `Kartu tertutup lawan ke-${i + 1} yang masuk RETREAT?`);
      },
    }],
  }],
  ["BP01-092", {
    triggers: [leavesField(function* (g, s) {
      if (cardsIn(base(g, s.side)).length < 4) return;
      yield* bringOne(g, s, "Avengers mana dari tangan yang ditaruh ke BASE?", inHand(g, s.side, isAvenger(g)), "BASE", "Nggak taruh");
    })],
  }],
  ["BP01-093", {
    triggers: [{
      zone: "WING",
      on: "attack",
      when: (_g, s, ev) => attacks(s, ev),
      can: (g, s) => me(g, s) !== undefined && restedWing(g, s).length > 0,
      *run(g, s) {
        const unit = me(g, s);
        const partner = yield* pickUnit(g, s, "Power karakter WING mana yang dipakai?", restedWing(g, s), (u) => power(g, u) / 1000);
        if (!unit || !partner) return;
        addMod(g, unit, "power", power(g, partner), s.side);
        grant(g, partner, "noAttack", s.side);
      },
    }],
  }],
  ["BP01-094", {
    triggers: [{
      zone: "FIELD",
      on: "turnEnd",
      optional: "Masukin 1 karakter lawan atau beberapa kartu tertutup lawan ke RETREAT sesuai jumlah karakter BATTLE lu yang nggak nyerang?",
      when: (_g, s, ev) => ev.type === "turnEnd" && ev.side === s.side,
      can: (g, s) => idleVictims(g, s).length > 0 || idleSets(g, s) > 0,
      *run(g, s) {
        const victims = idleVictims(g, s);
        const count = idleSets(g, s);
        const options: Option[] = [
          ...(victims.length > 0 ? [{ id: "karakter", label: `1 karakter lawan Lv${idle(g, s)}`, hint: Math.max(...victims.map(threat(g))) }] : []),
          ...(count > 0 ? [{ id: "tertutup", label: `${count} kartu tertutup lawan secara acak`, hint: count }] : []),
        ];
        if (options.length === 0) return;
        const mode = yield* ask(g, s.side, "target", "Mau masukin yang mana ke RETREAT?", options, { source: s.card.no });
        if (mode === "karakter") yield* retreatOne(g, s, victims);
        else retreatRandomSet(g, s, count);
      },
    }],
  }],
  ["BP01-095", {
    triggers: [thrownAway({
      optional: "Pindahin kartu ini dari RETREAT ke VOID buat mindahin 1 karakter lawan Lv3 ke bawah dari BATTLE ke BASE-nya?",
      hint: (g, s) => worthIt(lowFoes(g, s).length > 0),
      *run(g, s) {
        pruneFromRetreat(g, s.card, s.side);
        const unit = yield* pickUnit(g, s, "Siapa yang dipindah ke BASE?", lowFoes(g, s), threat(g));
        if (unit) sendToBase(g, unit, s.side);
      },
    })],
  }],
  ["BP01-096", {
    actions: [{
      zone: "FIELD",
      label: "buang 1 kartu dari tangan, lalu tukar tempat kartu ini sama Captain America lain di BATTLE",
      times: 1,
      counter: true,
      can: (g, s) => alone(s).some(movable) && player(g, s.side).hand.length > 0 && captains(g, s).length > 0,
      hint: () => -2,
      *run(g, s) {
        if (!(yield* anyToss(g, s))) return;
        const unit = yield* pickUnit(g, s, "Tukar tempat sama siapa?", captains(g, s), (u) => -power(g, u) / 1000);
        const self = me(g, s);
        if (unit && self) swapUnits(g, self, unit);
      },
    }],
  }],
  ["BP01-097", { autos: [modsIn("BATTLE", (g, s) => become(onFront(myBattle(g, s)), "range", 3))] }],
  ["BP01-098", {
    autos: [flagsIn("FIELD", (_g, s) => {
      const target = host(s);
      return target ? [{ target, flag: "lv6Only" }] : [];
    })],
    triggers: [thrownAway({
      optional: "Pasang kartu ini ke 1 karakter lawan, lalu semua kartu lain yang terpasang di situ masuk RETREAT?",
      can: (g, s) => hexHosts(g, s).length > 0,
      *run(g, s) {
        const target = yield* pickUnit(g, s, "Pasang ke karakter lawan yang mana?", hexHosts(g, s), (u) => threat(g)(u) + u.attached.length * 2 + (isBattle(u.place) ? 1 : 0));
        if (!target) return;
        attachCard(g, s.card, target);
        target.attached.filter((c) => c.uid !== s.card.uid).forEach((c) => removeAttached(g, target, c, "RETREAT", s.side));
      },
    })],
  }],
  ["BP01-099", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Buang 2 kartu dari tangan buat masukin kartu ini dan 1 karakter lawan ke VOID?",
      hint: (g, s) => worthIt(hittable(g, s, foeField(g, s)).some((u) => threat(g)(u) >= 6)),
      when: (_g, s, ev) => foeEnters(s, ev),
      can: (g, s, ev) => enteringLevel(g, ev) >= 4 && player(g, s.side).hand.length >= 2 && (me(g, s) ?? holder(g, s)) !== undefined,
      miss: (g, s) => (player(g, s.side).hand.length < 2 ? "kartu di tangan kurang dari 2" : "Lv karakternya di bawah 4"),
      *run(g, s) {
        yield* anyToss(g, s);
        yield* anyToss(g, s);
        const self = me(g, s);
        const over = holder(g, s);
        if (self) pruneUnit(g, self, s.side);
        else if (over) removeAttached(g, over, s.card, "VOID", s.side);
        yield* pruneOne(g, s, foeField(g, s));
      },
    }],
  }],
  ["BP01-100", {
    keywords: ["COUNTER"],
    triggers: [{
      zone: "FIELD",
      on: "enter",
      when: (_g, s, ev) => entered(s, ev),
      *run(g, s) {
        yield* cutRange(g, s, 1, foeField(g, s));
      },
    }],
  }],
  ["BP01-101", {
    triggers: [{
      zone: "FIELD",
      on: "attack",
      once: true,
      optional: "Slot kosong lu diserang. Masukin sampai 3 kartu BASE ke RETREAT, lalu boleh taruh karakter dengan Lv segitu dari tangan ke BATTLE?",
      hint: (g, s) => worthIt(freeSlots(g, s.side).length > 0 && [1, 2, 3].some((n) => n <= base(g, s.side).length && baseCast(g, s, n).length > 0)),
      when: (g, s, ev) => weaknessHit(g, s, ev),
      can: (g, s) => hittable(g, s, base(g, s.side)).length > 0,
      *run(g, s) {
        let count = 0;
        while (count < 3) {
          const enough: Option = { id: "cukup", label: "Cukup segini", hint: baseCast(g, s, count).length > 0 ? 9 : -9 };
          if (!(yield* retreatOwnBase(g, s, `Kartu BASE ke-${count + 1} yang masuk RETREAT?`, enough))) break;
          count++;
        }
        if (count > 0) yield* bringOne(g, s, `Karakter Lv${count} mana yang ditaruh ke BATTLE?`, baseCast(g, s, count), "BATTLE", "Nggak taruh");
      },
    }],
  }],
  ["BP01-102", {
    triggers: [leavesField(function* (g, s) {
      yield* pruneOne(g, s, foeBase(g, s).filter((u) => level(g, u) <= 3));
    })],
  }],
  ["BP01-103", {
    triggers: [{
      zone: "FIELD",
      on: "moved",
      optional: "Pindahin karakter FRONT lawan ke BACK-nya?",
      when: (_g, s, ev) => movedBase(s, ev),
      can: (g, s) => pushable(g, s).length > 0,
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Siapa yang dipindah ke BACK?", pushable(g, s), threat(g));
        if (unit) relocate(g, unit, "BACK");
      },
    }],
  }],
  ["BP01-104", {
    triggers: [thrownAway({
      optional: "Balikin 1 karakter lu dan 1 karakter lawan yang Lv-nya sama dari BATTLE ke atas deck masing-masing?",
      hint: (g, s) => worthIt(mirrorUnits(g, s).some((u) => mirrored(g, s, u).some((foe) => threat(g)(foe) > threat(g)(u)))),
      can: (g, s) => mirrorUnits(g, s).length > 0,
      *run(g, s) {
        const ours = yield* pickUnit(g, s, "Karakter lu yang mana yang balik ke atas deck?", mirrorUnits(g, s), (u) => -threat(g)(u));
        if (!ours) return;
        const theirs = yield* pickUnit(g, s, "Karakter lawan mana yang balik ke atas deck?", mirrored(g, s, ours), threat(g));
        if (!theirs) return;
        toDeck(g, ours, "top", s.side);
        toDeck(g, theirs, "top", s.side);
      },
    })],
    actions: [{
      zone: "BATTLE",
      label: "balikin 1 karakter dari RETREAT ke bawah deck",
      times: 1,
      can: (g, s) => grave(g, s.side).length > 0,
      hint: (g, s) => (player(g, s.side).deck.length < 12 ? 12 : -1),
      *run(g, s) {
        yield* toBottom(g, s, grave(g, s.side));
      },
    } satisfies Activated],
  }],
  ["BP01-105", {
    triggers: [{
      zone: "FIELD",
      on: "attack",
      once: true,
      when: (g, s, ev) => {
        const target = clashOf(g)?.target.unit;
        return ev.type === "attack" && ev.side === s.side && target !== undefined && power(g, target) >= 5000;
      },
      can: (g, s, ev) => ev.type === "attack" && still(g, ev.unit) !== undefined && targetable(g, s, ev.unit),
      *run(g, s, ev) {
        if (ev.type === "attack") addMod(g, ev.unit, "power", 1000, s.side);
      },
    }],
  }],
  ["BP01-106", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Buang 1 karakter hijau dari tangan buat ambil 2 kartu?",
      when: (_g, s, ev) => called(s, ev),
      can: (g, s) => inHand(g, s.side, isGreen(g)).length > 0,
      miss: () => "nggak ada karakter hijau di tangan",
      *run(g, s) {
        if (yield* discardOne(g, s, isGreen(g), discardFromHand)) draw(g, s.side, 2);
      },
    }],
  }],
  ["BP01-107", {
    autos: [modsIn("BATTLE", (g, s) =>
      myBattle(g, s).some((u) => unitColor(g, u, "green") && power(g, u) >= 4000) ? raise(foes(g, s).filter((u) => level(g, u) <= 4), "power", -500) : [],
    )],
    triggers: [thrownAway({
      optional: "Taruh kartu ini dari RETREAT tertutup ke BASE?",
      can: (g, s) => baseRoom(g, s.side),
      *run(g, s) {
        hideCard(g, s.side, s.card);
      },
    })],
  }],
  ["BP01-108", {
    actions: [{
      zone: "FIELD",
      label: "buang 1 Avengers dari tangan, lalu taruh 2 kartu teratas deck tertutup ke BASE",
      times: 1,
      can: (g, s) => inHand(g, s.side, isAvenger(g)).length > 0,
      hint: (g, s) => (base(g, s.side).length <= BASE_LIMIT - 2 && player(g, s.side).deck.length > 6 ? 16 : -4),
      *run(g, s) {
        if (yield* avengerToss(g, s)) setTops(g, s.side, 2);
      },
    }],
  }],
  ["BP01-109", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => player(g, other(s.side)).hand.length > 0 && baseRoom(g, other(s.side)),
      miss: (g, s) => (baseRoom(g, other(s.side)) ? "tangan lawan kosong" : "BASE lawan penuh"),
      *run(g, s) {
        const foe = other(s.side);
        const card = yield* pickCard(g, { side: foe, card: s.card }, "Kartu tangan mana yang lu taruh tertutup ke BASE?", inHand(g, foe), lowHint(g));
        if (card) hideCard(g, foe, card);
      },
    }],
  }],
  ["BP01-110", { autos: [modsIn("BASE", (g, s) => (myBattle(g, s).length === 0 ? become(alone(s), "level", 5) : []))] }],
  ["BP01-111", { triggers: [leavesField(takeStep)] }],
  ["BP01-112", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => foeSet(g, s).length > 0,
      miss: () => "lawan nggak punya kartu tertutup",
      *run(g, s) {
        retreatRandomSet(g, s, 1);
      },
    }],
  }],
  ["BP01-113", {
    triggers: [{
      zone: "FIELD",
      on: "attack",
      once: true,
      optional: "BACK lawan nyerang. Pindahin kartu ini antara BATTLE dan BASE?",
      hint: (g, s) => worthIt(me(g, s)?.place === "BASE"),
      when: (_g, s, ev) => ev.type === "attack" && foeAttacks(s, ev) && ev.unit.place === "BACK",
      can: (g, s) => {
        const unit = me(g, s);
        return unit !== undefined && canStep(g, unit);
      },
      *run(g, s) {
        yield* stepSelf(g, s);
      },
    }],
  }],
  ["BP01-114", {
    triggers: [{
      zone: "FIELD",
      on: "moved",
      when: (_g, s, ev) => movedBase(s, ev),
      *run(g, s) {
        yield* weaken(g, s, 1000);
      },
    }],
  }],
  ["BP01-115", { autos: [modsIn("FIELD", (g, s) => raise(onBack(foes(g, s)), "level", -2))] }],
  ["BP01-116", {
    triggers: [{
      zone: "FIELD",
      on: "attack",
      optional: "WING lawan nyerang. Pindahin 1 karakter lu dari BATTLE ke BASE, lalu kartu ini pindah antara BATTLE dan BASE?",
      hint: (g) => {
        const clash = clashOf(g);
        return worthIt(clash?.target.unit !== undefined && power(g, clash.target.unit) < power(g, clash.attacker));
      },
      when: (_g, s, ev) => ev.type === "attack" && foeAttacks(s, ev) && isWing(ev.unit.place),
      can: (g, s) => fallbacks(g, s).length > 0,
      *run(g, s) {
        const target = clashOf(g)?.target.unit;
        const unit = yield* pickUnit(g, s, "Siapa yang pindah dari BATTLE ke BASE?", fallbacks(g, s), (u) => (u === target ? 5 : 0) - power(g, u) / 1000);
        if (unit && relocate(g, unit, "BASE")) yield* stepSelf(g, s);
      },
    }],
  }],
  ["BP01-117", {
    autos: [modsIn("BATTLE", (g, s) => (onFront(foes(g, s)).some((u) => !unitColor(g, u, def(g, s.card).color)) ? raise(onFront(myBattle(g, s)), "range", 1) : []))],
  }],
  ["BP01-118", {
    triggers: [{
      zone: "FIELD",
      on: "moved",
      when: (_g, s, ev) => movedBase(s, ev),
      *run(g, s) {
        draw(g, s.side, 1);
        yield* anyToss(g, s);
      },
    }],
  }],
  ["BP01-119", {
    triggers: [thrownAway({
      optional: "Tukar kartu ini dari RETREAT sama 1 karakter Lv6 lu di FIELD?",
      hint: (g, s) => worthIt(ownSixes(g, s).some((u) => power(g, u) < def(g, s.card).power)),
      can: (g, s) => ownSixes(g, s).length > 0,
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Tukar sama karakter Lv6 yang mana?", ownSixes(g, s), (u) => -power(g, u) / 1000);
        if (unit) swapIn(g, s.side, s.card, unit);
      },
    })],
  }],
  ["BP01-120", {
    triggers: [leavesField(function* (g, s) {
      const card = yield* pickCard(g, s, "Karakter Lv3 mana dari VOID yang balik ke atas deck?", voided(g, s.side, (c) => def(g, c).level === 3 && !nameHas(g, c, "Ant-Man")), strongHint(g));
      if (card) cardToDeck(g, card, "top", s.side);
    })],
  }],
]);
