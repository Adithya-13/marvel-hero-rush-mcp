import {
  addMod,
  ask,
  at,
  attachCard,
  attachUnit,
  base,
  canAttach,
  cardToDeck,
  cardToHand,
  cardToRetreat,
  clashOf,
  coverUnit,
  def,
  deploy,
  detach,
  discardFromHand,
  draw,
  findUnit,
  freeSlots,
  grant,
  handLevel,
  hasFlag,
  keyword,
  level,
  millTop,
  nameHas,
  pickCard,
  pickPlace,
  pickUnit,
  player,
  power,
  range,
  reattach,
  relocate,
  removeAttached,
  retreatUnit,
  script,
  shielded,
  short,
  sourceLv,
  swapIn,
  swapUnits,
  toHand,
  total,
  traitHas,
  uniqueAllows,
  type Activated,
  type Keyword,
  type Script,
  type Source,
  type Trigger,
} from "../engine.js";
import {
  attacks,
  bring,
  bringOne,
  called,
  canBring,
  canMill,
  deckTop,
  discardOne,
  entered,
  flagsIn,
  foeBase,
  foeField,
  foes,
  grave,
  hittable,
  host,
  inHand,
  mine,
  modsIn,
  myBase,
  myBattle,
  mySet,
  onFront,
  onWing,
  own,
  ownLoss,
  pruneGrave,
  pruneOne,
  retreatOne,
  reveal,
  self,
  sendToBase,
  setTops,
  still,
  strengthen,
  strongHint,
  threat,
  unitColor,
  unitName,
  unitTrait,
  weaken,
  worthIt,
} from "../kit.js";
import { BASE_LIMIT, isBattle, other, type Card, type Game, type GameEvent, type Side, type Steps, type Unit } from "../model.js";

const LOOK = 3;
const noTarget = (): string => "nggak ada target yang sah";

const onCall = (run: Trigger["run"], more: Partial<Trigger> = {}): Trigger => ({ zone: "FIELD", on: "enter", when: (_g, s, ev) => called(s, ev), run, ...more });
const me = (g: Game, s: Source): Unit | undefined => (s.attached ? undefined : findUnit(g, s.card.uid));
const boostSelf = (g: Game, s: Source, amount: number): void => {
  const unit = me(g, s);
  if (unit) addMod(g, unit, "power", amount, s.side);
};
const baseFull = (g: Game, side: Side): boolean => base(g, side).length >= BASE_LIMIT;
const upTo = (g: Game, units: Unit[], max: number): Unit[] => units.filter((u) => !u.faceDown && level(g, u) <= max);
const twinWings = (g: Game, s: Source): boolean => {
  const [left, right] = onWing(myBattle(g, s));
  return left !== undefined && right !== undefined && def(g, left.card).level === def(g, right.card).level;
};
const closesGap = (g: Game, unit: Unit, foe: Unit | undefined, bonus: number): boolean =>
  foe !== undefined && power(g, unit) <= power(g, foe) && power(g, unit) + bonus > power(g, foe);

const shovable = (g: Game, s: Source, units: Unit[]): Unit[] => hittable(g, s, units).filter((u) => baseFull(g, u.side) || !hasFlag(u, "noMove"));
function* shove(g: Game, s: Source, units: Unit[]): Steps<{ unit: Unit; to: "BASE" | "RETREAT" | null } | null> {
  const full = baseFull(g, other(s.side));
  const unit = yield* pickUnit(g, s, `Siapa yang dipindah ke BASE lawan?${full ? " BASE-nya penuh, jadi masuk RETREAT." : ""}`, shovable(g, s, units), threat(g));
  return unit && { unit, to: sendToBase(g, unit, s.side) };
}

function* digTop(g: Game, s: Source, trait: string): Steps {
  const cards = deckTop(g, s.side, LOOK);
  if (cards.length === 0) return;
  reveal(g, s, cards, "atas deck");
  const picked = yield* pickCard(g, s, `${trait} mana yang masuk tangan?`, cards.filter((c) => traitHas(g, c, trait)), strongHint(g));
  if (picked) cardToHand(g, picked);
  cards.filter((c) => c !== picked).forEach((c) => cardToRetreat(g, c));
}

function* inOrder(g: Game, s: Source, prompt: string, cards: Card[], skip?: string): Steps<Card[]> {
  const chosen: Card[] = [];
  while (chosen.length < cards.length) {
    const left = cards.filter((c) => !chosen.includes(c));
    const card = !skip && left.length === 1 ? left[0] : yield* pickCard(g, s, `${prompt} (urutan ke-${chosen.length + 1})`, left, strongHint(g), "target", skip);
    if (!card) break;
    chosen.push(card);
  }
  return chosen;
}

const hostsFor = (g: Game, s: Source, test: (u: Unit) => boolean): Unit[] =>
  hittable(g, s, mine(g, s)).filter((u) => u !== s.unit && test(u) && canAttach(g, s.card, u));
const hostHint = (g: Game) => (u: Unit): number => power(g, u) / 1000 + (isBattle(u.place) ? 2 : 0);
const attachFromHand = (label: string, test: (g: Game, u: Unit) => boolean, hint: (g: Game, s: Source) => number): Activated => ({
  zone: "HAND",
  label,
  can: (g, s) => hostsFor(g, s, (u) => test(g, u)).length > 0,
  hint,
  *run(g, s) {
    const to = yield* pickUnit(g, s, `Pasang ${short(g, s.card)} ke siapa?`, hostsFor(g, s, (u) => test(g, u)), hostHint(g));
    if (to) attachCard(g, s.card, to);
  },
});
const canRide = (s: Source): boolean => s.attached || (s.unit !== null && !hasFlag(s.unit, "noMove"));
const ride: Activated = {
  zone: "FIELD",
  label: "pasang kartu ini ke 1 karakter lu, kartu lain yang terpasang di situ masuk RETREAT",
  times: 1,
  counter: true,
  can: (g, s) => canRide(s) && hostsFor(g, s, () => true).length > 0,
  hint: (g, s) => (s.unit?.place === "BASE" && !s.attached && hostsFor(g, s, (u) => isBattle(u.place) && u.attached.length === 0).length > 0 ? 10 : -3),
  *run(g, s) {
    const to = yield* pickUnit(g, s, `Pasang ${short(g, s.card)} ke siapa?`, hostsFor(g, s, () => true), (u) => hostHint(g)(u) - u.attached.length * 3);
    if (!to || !s.unit) return;
    if (s.attached) reattach(g, s.card, s.unit, to);
    else attachUnit(g, s.unit, to);
    to.attached.filter((c) => c.uid !== s.card.uid).forEach((c) => removeAttached(g, to, c, "RETREAT", s.side));
  },
};

const paidAway = (s: Source, ev: GameEvent): boolean =>
  (ev.type === "retreated" || (ev.type === "followed" && ev.to === "RETREAT")) && ev.reason === "rule" && ev.card.uid === s.card.uid;

const AUTO_WORDS: readonly Keyword[] = ["COUNTER", "ONSLAUGHT", "DOUBLE ATTACK", "ASSAULT", "AIR STRIKE"];
const scriptHasAuto = (no: string): boolean => {
  const { autos, hand, cuts, distances, immune, costLocks, noCall, lockLevelSix, shieldsHost } = script(no);
  return [autos, hand, cuts, distances, immune, costLocks].some((part) => part !== undefined) || [noCall, lockLevelSix, shieldsHost].includes(true);
};
const gainedFrom = (u: Unit): string[] => u.flags.flatMap((f) => (f.name.startsWith("as:") ? [f.name.slice(3)] : []));
const hasAuto = (g: Game, u: Unit): boolean =>
  keyword(g, u, "UNIQUE") ||
  (!u.faceDown && !hasFlag(u, "silent") && (AUTO_WORDS.some((word) => keyword(g, u, word)) || [u.card.no, ...gainedFrom(u)].some(scriptHasAuto)));

const looseCards = (g: Game, s: Source): { unit: Unit; card: Card }[] =>
  g.state.players
    .flatMap((p) => p.units)
    .filter((unit) => !shielded(g, unit, s.side, sourceLv(g, s)))
    .flatMap((unit) => unit.attached.map((card) => ({ unit, card })));

const machineGrave = (g: Game, s: Source, used: string[] = []): Card[] => grave(g, s.side, (c) => traitHas(g, c, "Machine") && !used.includes(def(g, c).name));
const tinyMachines = (g: Game, s: Source): Card[] => machineGrave(g, s).filter((c) => def(g, c).level === 1);
const lowUltron = (g: Game, s: Source): Card[] => grave(g, s.side, (c) => nameHas(g, c, "Ultron") && def(g, c).level <= 2);
const highUltron = (g: Game, s: Source): Card[] => grave(g, s.side, (c) => nameHas(g, c, "Ultron") && def(g, c).level >= 4);
const lowYellow = (g: Game, s: Source): Card[] => grave(g, s.side, (c) => def(g, c).color === "yellow" && def(g, c).level <= 2);
const redGrave = (g: Game, s: Source, min = 0): Card[] => grave(g, s.side, (c) => def(g, c).color === "red" && def(g, c).level >= min);
const yellow = (g: Game, units: Unit[]): Unit[] => units.filter((u) => unitColor(g, u, "yellow"));
const isTinyMachine = (g: Game, c: Card): boolean => def(g, c).level === 1 && traitHas(g, c, "Machine");
const otherMachines = (g: Game, s: Source): Unit[] => myBattle(g, s).filter((u) => u.card.uid !== s.card.uid && unitTrait(g, u, "Machine"));
const strongHumans = (g: Game, s: Source): Unit[] => foes(g, s).filter((u) => unitTrait(g, u, "Human") && power(g, u) >= 5000);

const frontSwaps = (g: Game, s: Source): { front: Unit; cards: Card[] } | null => {
  const front = at(g, s.side, "FRONT");
  if (!front || hasFlag(front, "noMove")) return null;
  return { front, cards: inHand(g, s.side, (c) => nameHas(g, c, "Iron Man") && handLevel(g, c) <= 4 && uniqueAllows(g, s.side, c, [front.card])) };
};
const waspPartner = (g: Game, s: Source): Unit | null => {
  const front = at(g, s.side, "FRONT");
  const unit = me(g, s);
  if (!front || !unit || hasFlag(front, "noMove") || hasFlag(unit, "noMove")) return null;
  return unitColor(g, front, "yellow") && !unitName(g, front, "Wasp") ? front : null;
};
const busterHosts = (g: Game, s: Source): Unit[] => mine(g, s).filter((u) => u.attached.some((c) => nameHas(g, c, "Hulk Buster")));

export const BP01A: ReadonlyMap<string, Script> = new Map<string, Script>([
  ["BP01-001", {
    triggers: [onCall(function* (g, s, ev) {
      if (ev.type === "enter") yield* pruneOne(g, s, upTo(g, foeField(g, s), ev.paid ?? 0));
    }, {
      can: (g, s, ev) => ev.type === "enter" && hittable(g, s, upTo(g, foeField(g, s), ev.paid ?? 0)).length > 0,
      miss: () => "nggak ada karakter lawan dengan Lv segitu",
    })],
  }],
  ["BP01-002", {
    actions: [{
      zone: "HAND",
      label: "buang kartu ini, 1 karakter BATTLE lawan Power -2000",
      counter: true,
      can: () => true,
      hint: (g, s) => (hittable(g, s, foes(g, s)).some((u) => power(g, u) <= 2000) ? 6 : -2),
      *run(g, s) {
        discardFromHand(g, s.card);
        yield* weaken(g, s, 2000);
      },
    }],
  }],
  ["BP01-003", {
    triggers: [{
      zone: "WING",
      on: "turnEnd",
      when: (g, s, ev) => ev.type === "turnEnd" && ev.side === s.side && !s.attached && !g.state.attackLog.some((a) => a.attacker === s.card.uid),
      can: (g, s) => me(g, s) !== undefined && foes(g, s).length > 0,
      *run(g, s) {
        const unit = me(g, s);
        if (unit) yield* weaken(g, s, power(g, unit));
      },
    }],
  }],
  ["BP01-004", {
    autos: [modsIn("FIELD", (g, s) => {
      const unit = own(s);
      if (!unit || !mine(g, s).every((u) => unitColor(g, u, "red"))) return [];
      const count = foes(g, s).length;
      return [{ target: unit, stat: "level", op: "add", value: count }, { target: unit, stat: "power", op: "add", value: count * 1000 }];
    })],
  }],
  ["BP01-005", {
    triggers: [{
      zone: "HAND",
      on: "attack",
      optional: "Karakter merah lu nyerang. Buang Black Widow ini dari tangan buat nambah Power 1 karakter merah di BATTLE 3000?",
      hint: (g, _s, ev) => worthIt(ev.type === "attack" && closesGap(g, ev.unit, clashOf(g)?.target.unit, 3000)),
      when: (g, s, ev) => ev.type === "attack" && ev.side === s.side && unitColor(g, ev.unit, "red"),
      *run(g, s, ev) {
        discardFromHand(g, s.card);
        const red = myBattle(g, s).filter((u) => unitColor(g, u, "red"));
        const unit = yield* pickUnit(g, s, "Siapa yang dapat Power +3000?", red, (u) => (ev.type === "attack" && u === ev.unit ? 20 : power(g, u) / 1000));
        if (unit) addMod(g, unit, "power", 3000, s.side);
      },
    }],
  }],
  ["BP01-006", {
    autos: [modsIn("FIELD", (g, s) => {
      const unit = own(s);
      if (!unit) return [];
      const odd = player(g, s.side).hand.length % 2 === 1;
      return [odd ? { target: unit, stat: "range", op: "add", value: 2 } : { target: unit, stat: "power", op: "add", value: 5500 }];
    })],
  }],
  ["BP01-007", {
    triggers: [{
      zone: "VOID",
      on: "void",
      optional: "Buang 2 kartu dari tangan buat naruh Vision ini dari VOID ke FIELD, FRONT lawan Power -1000?",
      hint: (g, s) => worthIt(canBring(g, s.side, s.card, "FIELD")),
      when: (_g, s, ev) => ev.type === "void" && ev.card.uid === s.card.uid && ev.from === "RETREAT",
      can: (g, s) => player(g, s.side).hand.length >= 2 && player(g, s.side).void.includes(s.card),
      *run(g, s) {
        for (let i = 0; i < 2; i++) yield* discardOne(g, s, () => true, discardFromHand);
        yield* bring(g, s.side, s.card, "FIELD");
        yield* weaken(g, s, 1000, onFront(foes(g, s)));
      },
    }],
  }],
  ["BP01-008", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Pindahkan semua kartu yang terpasang di kedua FIELD ke VOID?",
      hint: (g, s) => total(looseCards(g, s).map(({ unit }) => (unit.side === s.side ? -1 : 1))),
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => looseCards(g, s).length > 0,
      miss: () => "nggak ada kartu yang terpasang",
      *run(g, s) {
        looseCards(g, s).forEach(({ unit, card }) => removeAttached(g, unit, card, "VOID", s.side));
      },
    }],
  }],
  ["BP01-009", {
    actions: [{
      zone: "BATTLE",
      label: "pindahkan 1 karakter merah Lv5 ke atas dari RETREAT ke VOID, 1 karakter lawan Power -1000",
      times: 1,
      can: (g, s) => base(g, s.side).length === 0 && redGrave(g, s, 5).length > 0,
      hint: (g, s) => (hittable(g, s, foes(g, s)).length > 0 ? 20 : -2),
      *run(g, s) {
        if (yield* pruneGrave(g, s, redGrave(g, s, 5))) yield* weaken(g, s, 1000);
      },
    }],
  }],
  ["BP01-010", {
    actions: [
      attachFromHand("pasang kartu ini ke karakter Machine lu yang Lv4 ke atas", (g, u) => level(g, u) >= 4 && unitTrait(g, u, "Machine"), () => 3),
      {
        zone: "BACK",
        label: "tunjukin 1 kartu tertutup di BASE, kalau Machine Lv1 balik ke tangan",
        times: 1,
        can: (g, s) => mySet(g, s).length > 0,
        hint: (g, s) => (mySet(g, s).some((u) => isTinyMachine(g, u.card)) ? 12 : -1),
        *run(g, s) {
          const card = yield* pickCard(g, s, "Kartu tertutup mana yang ditunjukin?", mySet(g, s).map((u) => u.card), (c) => (isTinyMachine(g, c) ? 5 : 0));
          const unit = mySet(g, s).find((u) => u.card === card);
          if (!card || !unit) return;
          reveal(g, s, [card], "BASE");
          if (isTinyMachine(g, card)) toHand(g, unit, s.side);
        },
      },
    ],
  }],
  ["BP01-011", {
    triggers: [onCall(function* (g, s) {
      draw(g, s.side, 1);
      const unit = me(g, s);
      if (!unit) return;
      unit.extraAttacks += 1;
      grant(g, unit, "extraCharOnly", s.side);
    })],
  }],
  ["BP01-012", {
    triggers: [onCall(function* (g, s) {
      setTops(g, s.side, 2);
    }, {
      zone: "BATTLE",
      optional: "Taruh 2 kartu teratas deck tertutup ke BASE?",
      hint: (g, s) => worthIt(player(g, s.side).deck.length > 6),
      can: (g, s) => myBase(g, s).some((u) => unitColor(g, u, "red")) && !baseFull(g, s.side),
      miss: (g, s) => (baseFull(g, s.side) ? "BASE lu penuh" : "nggak ada karakter merah di BASE"),
    })],
  }],
  ["BP01-013", {
    triggers: [onCall(function* (g, s) {
      const moved = yield* shove(g, s, strongHumans(g, s));
      if (moved?.to === "BASE") coverUnit(g, moved.unit);
    }, {
      can: (g, s) => shovable(g, s, strongHumans(g, s)).length > 0,
      miss: () => "nggak ada Human lawan Power 5000 ke atas di BATTLE",
    })],
  }],
  ["BP01-014", {
    triggers: [onCall(function* (g, s) {
      yield* retreatOne(g, s, upTo(g, foes(g, s), 3));
    }, {
      optional: "Masukin 1 karakter BATTLE lawan Lv3 ke bawah ke RETREAT?",
      can: (g, s) => mine(g, s).some((u) => u.card.uid !== s.card.uid && unitName(g, u, "Ultron")) && hittable(g, s, upTo(g, foes(g, s), 3)).length > 0,
      miss: () => "nggak ada Ultron lain di FIELD lu atau target Lv3 ke bawah",
    })],
  }],
  ["BP01-015", {
    triggers: [onCall(function* (g, s) {
      yield* pruneOne(g, s, foes(g, s).filter((u) => power(g, u) <= 4000));
    }, {
      optional: "Pindahkan 1 karakter BATTLE lawan Power 4000 ke bawah ke VOID?",
      can: (g, s) => hittable(g, s, foes(g, s)).some((u) => power(g, u) <= 4000),
      miss: noTarget,
    })],
  }],
  ["BP01-016", {
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      once: true,
      optional: "Pindahkan 1 karakter BATTLE lawan Lv3 ke bawah ke BASE-nya?",
      when: (g, s, ev) => {
        const unit = ev.type === "enter" && ev.byCall && ev.side === s.side ? findUnit(g, ev.uid) : undefined;
        return unit !== undefined && level(g, unit) >= 4;
      },
      can: (g, s) => shovable(g, s, upTo(g, foes(g, s), 3)).length > 0,
      miss: noTarget,
      *run(g, s) {
        yield* shove(g, s, upTo(g, foes(g, s), 3));
      },
    }],
  }],
  ["BP01-017", {
    triggers: [onCall(function* (g, s) {
      const card = yield* pruneGrave(g, s, grave(g, other(s.side)));
      if (card) boostSelf(g, s, 1000);
    }, {
      optional: "Pindahkan 1 karakter dari RETREAT lawan ke VOID biar kartu ini Power +1000?",
      can: (g, s) => grave(g, other(s.side)).length > 0,
      miss: () => "RETREAT lawan kosong",
    })],
  }],
  ["BP01-018", {
    triggers: [onCall(function* (g, s) {
      yield* weaken(g, s, 2000, upTo(g, foes(g, s), 3));
    }, {
      can: (g, s) => myBattle(g, s).length < foes(g, s).length && hittable(g, s, upTo(g, foes(g, s), 3)).length > 0,
      miss: () => "karakter BATTLE lu nggak lebih sedikit dari lawan, atau nggak ada target Lv3 ke bawah",
    })],
  }],
  ["BP01-019", {
    triggers: [{
      zone: "BATTLE",
      on: "attack",
      once: true,
      optional: "Buang 1 kartu teratas deck biar kartu ini Power +2000?",
      hint: (g, s) => worthIt(s.unit !== null && closesGap(g, s.unit, clashOf(g)?.target.unit, 2000)),
      when: (_g, s, ev) => attacks(s, ev),
      ...canMill,
      *run(g, s) {
        if (millTop(g, s.side, 1) === 1) boostSelf(g, s, 2000);
      },
    }],
  }],
  ["BP01-020", {
    triggers: [onCall(function* (g, s) {
      if (yield* pruneGrave(g, s, redGrave(g, s))) draw(g, s.side, 1);
    }, { can: (g, s) => redGrave(g, s).length > 0, miss: () => "nggak ada karakter merah di RETREAT" })],
  }],
  ["BP01-021", { triggers: [onCall((g, s) => digTop(g, s, "Human"))] }],
  ["BP01-022", {
    triggers: [onCall(function* (g, s) {
      yield* retreatOne(g, s, upTo(g, foeField(g, s), 3).filter((u) => hasAuto(g, u)));
    }, {
      optional: "Masukin 1 karakter lawan Lv3 ke bawah yang punya efek AUTO ke RETREAT?",
      can: (g, s) => mine(g, s).some((u) => u.card.uid !== s.card.uid && unitTrait(g, u, "Avengers")) && hittable(g, s, upTo(g, foeField(g, s), 3)).some((u) => hasAuto(g, u)),
      miss: () => "nggak ada Avengers lain di FIELD lu atau target yang punya AUTO",
    })],
  }],
  ["BP01-023", {
    autos: [modsIn("FIELD", (_g, s) => {
      const to = host(s);
      return to ? [{ target: to, stat: "power", op: "add", value: 1000 }] : [];
    })],
    actions: [ride],
  }],
  ["BP01-024", {
    autos: [modsIn("BATTLE", (g, s) => myBattle(g, s).filter((u) => unitName(g, u, "Iron Man")).map((target) => ({ target, stat: "range", op: "set", value: 2 })))],
  }],
  ["BP01-025", {
    autos: [flagsIn("BATTLE", (g, s) => {
      const unit = own(s);
      return unit && unit.attached.length === 0 && myBattle(g, s).length === 1 ? [{ target: unit, flag: "+DOUBLE ATTACK" }] : [];
    })],
  }],
  ["BP01-026", {
    triggers: [{
      zone: "RETREAT",
      on: ["retreated", "followed"],
      optional: "Taruh kartu teratas deck tertutup ke BASE, lalu Silver Surfer ini balik ke bawah deck?",
      when: (_g, s, ev) => paidAway(s, ev),
      can: (g, s) => !baseFull(g, s.side) && player(g, s.side).deck.length > 1,
      *run(g, s) {
        if (setTops(g, s.side, 1) === 1) cardToDeck(g, s.card, "bottom", s.side);
      },
    }],
  }],
  ["BP01-027", {
    autos: [modsIn("BATTLE", (g, s) => (twinWings(g, s) ? onFront(foes(g, s)).map((target) => ({ target, stat: "power", op: "add", value: -1000 })) : []))],
  }],
  ["BP01-028", {
    actions: [{
      zone: "HAND",
      label: "taruh kartu ini dari tangan ke BASE lawan",
      can: (g, s) => foeBase(g, s).length > 0 && canBring(g, other(s.side), s.card, "BASE"),
      hint: (g, s) => (upTo(g, foeBase(g, s), 3).length > 0 ? 10 : -3),
      *run(g, s) {
        deploy(g, other(s.side), s.card, "BASE");
      },
    }],
    triggers: [{
      zone: "FIELD",
      on: "enter",
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => hittable(g, s, upTo(g, myBase(g, s), 3)).length > 0,
      miss: () => "nggak ada karakter Lv3 ke bawah di BASE",
      *run(g, s) {
        const units = hittable(g, s, upTo(g, myBase(g, s), 3));
        const options = units.map((u) => ({
          id: `u${u.card.uid}`,
          label: `${short(g, u.card)} (Lv${level(g, u)}, Power ${power(g, u)}, R${range(g, u)})`,
          hint: threat(g)(u),
          uids: [u.card.uid],
        }));
        const id = yield* ask(g, other(s.side), "target", "Karakter BASE lawan mana yang masuk RETREAT?", options, { source: s.card.no });
        const unit = units.find((u) => `u${u.card.uid}` === id);
        if (unit) retreatUnit(g, unit, "effect", s.side);
      },
    }],
  }],
  ["BP01-029", {
    autos: [modsIn("FIELD", (g, s) => (twinWings(g, s) ? onWing(myBattle(g, s)).map((target) => ({ target, stat: "range", op: "set", value: 2 })) : []))],
  }],
  ["BP01-030", {
    autos: [modsIn("FIELD", (_g, s) => {
      const to = host(s);
      return to ? [{ target: to, stat: "level", op: "set", value: 6 }] : [];
    })],
    actions: [attachFromHand(
      "pasang kartu ini ke karakter merah Lv1 lu, Lv-nya jadi 6",
      (g, u) => level(g, u) === 1 && unitColor(g, u, "red"),
      (g, s) => (inHand(g, s.side, (c) => handLevel(g, c) === 6).length > 0 ? 12 : -3),
    )],
  }],
  ["BP01-031", {
    autos: [modsIn("BATTLE", (g, s) => onWing(myBattle(g, s)).filter((u) => unitTrait(g, u, "Machine")).flatMap((target) => [
      { target, stat: "power", op: "add", value: 1000 } as const,
      ...(unitName(g, target, "Ultron") ? [{ target, stat: "range", op: "add", value: 1 } as const] : []),
    ]))],
  }],
  ["BP01-032", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "HAND",
      on: "bothLose",
      optional: "Karakter kuning lu kena Both Lose. Taruh Black Panther ini dari tangan ke BATTLE, 1 karakter lawan Power -1000?",
      when: (g, s, ev) => ev.type === "bothLose" && ev.side === s.side && def(g, ev.card).color === "yellow",
      can: (g, s) => canBring(g, s.side, s.card, "BATTLE"),
      *run(g, s) {
        if (yield* bring(g, s.side, s.card, "BATTLE")) yield* weaken(g, s, 1000);
      },
    }],
  }],
  ["BP01-033", {
    triggers: [{
      zone: "BACK",
      on: "attack",
      when: (g, s, ev) => ev.type === "attack" && ev.side === s.side && unitTrait(g, ev.unit, "Avengers"),
      can: (g, s) => hittable(g, s, foes(g, s)).length > 0,
      *run(g, s) {
        yield* weaken(g, s, 500);
      },
    }],
  }],
  ["BP01-034", { triggers: [onCall((g, s) => digTop(g, s, "Machine"))] }],
  ["BP01-035", {
    actions: [ride],
    triggers: [{
      zone: "BATTLE",
      on: "attached",
      optional: "Pindahkan karakter yang dipasangin kartu ini ke slot BATTLE lain?",
      hint: () => -1,
      when: (_g, s, ev) => self(s, ev) && s.attached,
      can: (g, s) => {
        const to = still(g, host(s));
        return to !== undefined && isBattle(to.place) && !hasFlag(to, "noMove") && freeSlots(g, to.side).length > 0;
      },
      *run(g, s) {
        const to = still(g, host(s));
        if (to) relocate(g, to, yield* pickPlace(g, s.side, to.card, freeSlots(g, to.side)));
      },
    }],
  }],
  ["BP01-036", {
    autos: [modsIn("BATTLE", (g, s) => {
      const unit = own(s);
      return unit ? [{ target: unit, stat: "power", op: "add", value: yellow(g, myBattle(g, s)).filter((u) => u !== unit).length * 1000 }] : [];
    })],
  }],
  ["BP01-037", {
    triggers: [onCall(function* (g, s) {
      yield* bringOne(g, s, "Ultron mana yang ditaruh ke FIELD?", lowUltron(g, s), "FIELD");
    }, {
      optional: "Taruh 1 Ultron Lv2 ke bawah dari RETREAT ke FIELD?",
      can: (g, s) => lowUltron(g, s).some((c) => canBring(g, s.side, c, "FIELD")),
      miss: () => "nggak ada Ultron Lv2 ke bawah yang bisa ditaruh",
    })],
  }],
  ["BP01-038", {
    triggers: [{
      zone: "BATTLE",
      on: "turnStart",
      optional: "Tukar tempat Wasp ini sama karakter kuning di FRONT, terus Wasp Power +2500?",
      hint: (g, s) => {
        const front = waspPartner(g, s);
        return worthIt(front !== null && power(g, front) < 3000);
      },
      when: (_g, s, ev) => ev.type === "turnStart" && ev.side !== s.side && !s.attached,
      can: (g, s) => waspPartner(g, s) !== null,
      *run(g, s) {
        const unit = me(g, s);
        const front = waspPartner(g, s);
        if (unit && front && swapUnits(g, unit, front)) boostSelf(g, s, 2500);
      },
    }],
  }],
  ["BP01-039", {
    actions: [{
      zone: "HAND",
      label: "taruh kartu ini dari tangan ke BATTLE",
      can: (g, s) => yellow(g, myBattle(g, s)).length === 3 && canBring(g, s.side, s.card, "BATTLE"),
      hint: () => 40,
      *run(g, s) {
        yield* bring(g, s.side, s.card, "BATTLE");
      },
    }],
  }],
  ["BP01-040", {
    actions: [{
      zone: "HAND",
      label: "pindahkan 3 Machine beda nama dari RETREAT ke VOID, lalu taruh kartu ini ke FIELD",
      can: (g, s) => new Set(machineGrave(g, s).map((c) => def(g, c).name)).size >= 3,
      hint: (g, s) => (freeSlots(g, s.side).length > 0 ? 30 : -5),
      *run(g, s) {
        const used: string[] = [];
        while (used.length < 3) {
          const card = yield* pruneGrave(g, s, machineGrave(g, s, used));
          if (!card) return;
          used.push(def(g, card).name);
        }
        yield* bring(g, s.side, s.card, "FIELD");
      },
    }],
  }],
  ["BP01-041", {
    triggers: [{
      zone: "BATTLE",
      on: "weakness",
      when: (_g, s, ev) => self(s, ev) && !s.attached,
      *run(g, s) {
        draw(g, s.side, 1);
        yield* discardOne(g, s, () => true, discardFromHand);
      },
    }],
  }],
  ["BP01-042", {
    triggers: [onCall(function* (g, s) {
      yield* bringOne(g, s, "Karakter kuning mana yang ditaruh ke BATTLE?", lowYellow(g, s), "BATTLE");
    }, {
      can: (g, s) => lowYellow(g, s).some((c) => canBring(g, s.side, c, "BATTLE")),
      miss: () => "nggak ada karakter kuning Lv2 ke bawah yang bisa ditaruh",
    })],
  }],
  ["BP01-043", {
    triggers: [onCall(function* (g, s) {
      const unit = yield* pickUnit(g, s, "Ultron lu yang mana yang masuk RETREAT?", mine(g, s).filter((u) => unitName(g, u, "Ultron")), ownLoss(g));
      if (!unit) return;
      retreatUnit(g, unit, "effect", s.side);
      draw(g, s.side, 1);
      yield* bringOne(g, s, "Machine mana yang ditaruh ke FIELD?", inHand(g, s.side, (c) => traitHas(g, c, "Machine") && handLevel(g, c) <= 3), "FIELD", "Nggak naruh");
    }, {
      can: (g, s) => hittable(g, s, mine(g, s)).some((u) => unitName(g, u, "Ultron")),
      miss: () => "nggak ada Ultron di FIELD lu",
    })],
  }],
  ["BP01-044", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Karakter lawan masuk FIELD di giliran lu. Masukin War Machine ini ke RETREAT, lalu boleh tukar Iron Man dari tangan ke FRONT?",
      hint: (g, s) => {
        const swap = frontSwaps(g, s);
        return worthIt(swap !== null && swap.front !== s.unit && swap.cards.some((c) => def(g, c).power > power(g, swap.front)));
      },
      when: (g, s, ev) => ev.type === "enter" && ev.side !== s.side && !ev.attached && g.state.active === s.side,
      can: (g, s) => (s.attached ? still(g, s.unit)?.attached.includes(s.card) === true : me(g, s) !== undefined),
      *run(g, s) {
        const unit = me(g, s);
        if (s.attached && s.unit) removeAttached(g, s.unit, s.card, "RETREAT", s.side);
        else if (unit) retreatUnit(g, unit, "effect", s.side);
        const swap = frontSwaps(g, s);
        if (!swap) return;
        const card = yield* pickCard(g, s, "Iron Man mana yang gantiin FRONT?", swap.cards, strongHint(g), "target", "Nggak tukar");
        if (card) swapIn(g, s.side, card, swap.front);
      },
    }],
  }],
  ["BP01-045", {
    triggers: [{
      zone: "BATTLE",
      on: "powerPlus",
      once: true,
      when: (_g, s, ev) => ev.type === "powerPlus" && ev.stat === "power" && self(s, ev) && !s.attached,
      can: (g, s) => hittable(g, s, otherMachines(g, s)).length > 0,
      *run(g, s, ev) {
        if (ev.type === "powerPlus") yield* strengthen(g, s, ev.amount, otherMachines(g, s));
      },
    }],
  }],
  ["BP01-046", {
    hand: [{ zone: "HAND", level: (g, s, card) => (card.uid === s.card.uid ? -mine(g, s).filter((u) => unitTrait(g, u, "Avengers")).length : 0) }],
  }],
  ["BP01-047", {
    actions: [{
      zone: "FIELD",
      label: "lepas 1 Hulk Buster yang terpasang ke BATTLE, Power-nya +1000",
      times: 1,
      counter: true,
      can: (g, s) => busterHosts(g, s).length > 0 && freeSlots(g, s.side).length > 0,
      hint: (g, s) => (freeSlots(g, s.side).some((p) => p !== "BACK") ? 10 : -1),
      *run(g, s) {
        const from = yield* pickUnit(g, s, "Lepas Hulk Buster dari siapa?", busterHosts(g, s), (u) => -power(g, u) / 1000);
        if (!from) return;
        const card = yield* pickCard(g, s, "Hulk Buster mana yang dilepas?", from.attached.filter((c) => nameHas(g, c, "Hulk Buster")), strongHint(g));
        if (!card) return;
        const unit = detach(g, from, card, yield* pickPlace(g, s.side, card, freeSlots(g, s.side)));
        addMod(g, unit, "power", 1000, s.side);
      },
    }],
  }],
  ["BP01-048", {
    actions: [{
      zone: "BATTLE",
      label: "tunjukin 3 kartu teratas deck, susun ulang ke atas atau bawah deck",
      times: 1,
      can: (g, s) => player(g, s.side).deck.length > 1,
      hint: () => 4,
      *run(g, s) {
        const cards = deckTop(g, s.side, LOOK);
        reveal(g, s, cards, "atas deck");
        const top = yield* inOrder(g, s, "Kartu mana yang balik ke atas deck?", cards, "Sisanya ke bawah deck");
        const bottom = yield* inOrder(g, s, "Kartu mana yang balik ke bawah deck?", cards.filter((c) => !top.includes(c)));
        bottom.forEach((c) => cardToDeck(g, c, "bottom", s.side));
        [...top].reverse().forEach((c) => cardToDeck(g, c, "top", s.side));
      },
    }],
  }],
  ["BP01-049", {
    distances: [{
      zone: "BATTLE",
      gap: (g, s, attacker, foe) => {
        if (s.attached || g.state.active !== s.side) return null;
        const across = s.unit === attacker ? foe : attacker;
        return across.side !== s.side && across.place === "BACK" ? 1 : null;
      },
    }],
  }],
  ["BP01-050", {
    triggers: [onCall(function* (g, s) {
      const unit = yield* pickUnit(g, s, "Siapa yang nggak bisa pindah giliran ini?", foeField(g, s), (u) => (isBattle(u.place) ? 3 : 0) + power(g, u) / 1000);
      if (unit) grant(g, unit, "noMove", s.side);
    }, { can: (g, s) => hittable(g, s, foeField(g, s)).length > 0, miss: noTarget })],
  }],
  ["BP01-051", {
    triggers: [{
      zone: "RETREAT",
      lasting: true,
      on: ["retreated", "followed"],
      when: (_g, s, ev) => paidAway(s, ev),
      can: (g, s) => hittable(g, s, yellow(g, mine(g, s))).length > 0,
      *run(g, s) {
        yield* strengthen(g, s, 2000, yellow(g, mine(g, s)));
      },
    }],
  }],
  ["BP01-052", {
    triggers: [{
      zone: "HAND",
      on: "enter",
      optional: "Machine Lv4 ke atas lu masuk FIELD. Taruh Hulk Buster ini dari tangan ke FIELD?",
      hint: (g, s) => worthIt(freeSlots(g, s.side).length > 0),
      when: (g, s, ev) => {
        const unit = ev.type === "enter" && ev.side === s.side && !ev.attached ? findUnit(g, ev.uid) : undefined;
        return unit !== undefined && level(g, unit) >= 4 && unitTrait(g, unit, "Machine");
      },
      can: (g, s) => !mine(g, s).some((u) => unitName(g, u, "Hulk Buster")) && canBring(g, s.side, s.card, "FIELD"),
      *run(g, s) {
        yield* bring(g, s.side, s.card, "FIELD");
      },
    }],
  }],
  ["BP01-053", {
    triggers: [{
      zone: "BATTLE",
      on: "attack",
      when: (g, s, ev) => {
        const target = clashOf(g)?.target.unit;
        return attacks(s, ev) && target !== undefined && level(g, target) >= 4;
      },
      *run(g, s) {
        boostSelf(g, s, 1500);
      },
    }],
  }],
  ["BP01-054", {
    triggers: [onCall(function* (g, s) {
      if (!(yield* discardOne(g, s, (c) => traitHas(g, c, "Machine"), discardFromHand))) return;
      const card = yield* pickCard(g, s, "Ultron mana yang balik ke tangan?", highUltron(g, s), strongHint(g));
      if (card) cardToHand(g, card);
    }, {
      optional: "Buang 1 Machine dari tangan buat ngambil 1 Ultron Lv4 ke atas dari RETREAT?",
      hint: (g, s) => worthIt(highUltron(g, s).length > 0),
      can: (g, s) => inHand(g, s.side, (c) => traitHas(g, c, "Machine")).length > 0,
      miss: () => "nggak ada Machine di tangan",
    })],
  }],
  ["BP01-055", {
    autos: [modsIn("BATTLE", (g, s) => {
      const unit = own(s);
      const front = at(g, other(s.side), "FRONT");
      return unit && front ? [{ target: unit, stat: "range", op: "add", value: Math.floor(power(g, front) / 3000) }] : [];
    })],
  }],
  ["BP01-056", {
    autos: [modsIn("BATTLE", (g, s) => {
      const unit = own(s);
      const front = at(g, other(s.side), "FRONT");
      return unit && front && range(g, front) === 1 ? [{ target: unit, stat: "power", op: "add", value: 1500 }] : [];
    })],
  }],
  ["BP01-057", {
    triggers: [onCall(function* (g, s) {
      yield* bringOne(g, s, "Machine Lv1 mana yang ditaruh ke BASE?", tinyMachines(g, s), "BASE");
    }, {
      can: (g, s) => tinyMachines(g, s).some((c) => canBring(g, s.side, c, "BASE")),
      miss: (g, s) => (baseFull(g, s.side) ? "BASE lu penuh" : "nggak ada Machine Lv1 di RETREAT"),
    })],
  }],
  ["BP01-058", {
    autos: [modsIn("FIELD", (g, s) => {
      const unit = own(s);
      return unit && total(foes(g, s).map((u) => range(g, u))) >= 3 ? [{ target: unit, stat: "power", op: "add", value: 3500 }] : [];
    })],
  }],
  ["BP01-059", {
    triggers: [onCall(function* (g, s) {
      const unit = me(g, s);
      if (unit) grant(g, unit, "+ASSAULT", s.side);
    })],
  }],
  ["BP01-060", {
    triggers: [onCall(function* (g, s) {
      yield* weaken(g, s, 1000, onFront(foes(g, s)));
    }, { can: (g, s) => hittable(g, s, onFront(foes(g, s))).length > 0, miss: () => "FRONT lawan kosong" })],
  }],
]);
