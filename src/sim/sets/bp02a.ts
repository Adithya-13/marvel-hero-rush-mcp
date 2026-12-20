import {
  addActivation,
  addMod,
  ask,
  attachCard,
  attachUnit,
  base,
  canAttach,
  cardToDeck,
  cardToHand,
  coverUnit,
  deepenFrontCuts,
  def,
  deploy,
  discardFromHand,
  distanceBetween,
  draw,
  emit,
  findUnit,
  flipUp,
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
  pickUnit,
  player,
  power,
  pruneFromHand,
  pruneFromRetreat,
  pruneUnit,
  reattach,
  removeAttached,
  retreatUnit,
  say,
  script,
  settle,
  short,
  sourceLv,
  swapIn,
  toDeck,
  toHand,
  total,
  traitHas,
  uniqueAllows,
  unitName as titleOf,
  type AutoMod,
  type Script,
  type Source,
} from "../engine.js";
import {
  attachOne,
  attacks,
  bring,
  bringOne,
  called,
  canBring,
  canMoveOnce,
  cardsOn,
  deckTop,
  discardedByEffect,
  discardOne,
  entered,
  flagsIn,
  foeBase,
  foeField,
  foes,
  foeSet,
  grave,
  hittable,
  host,
  inHand,
  levelTotal,
  lowHint,
  mine,
  modsIn,
  moveOnce,
  movedBase,
  myBase,
  myBattle,
  mySet,
  onBack,
  onFront,
  onWing,
  otherName,
  own,
  ownLoss,
  powerTotal,
  pruneGrave,
  pruneOne,
  retreatRandomSet,
  reveal,
  sendToBase,
  still,
  strengthen,
  strongHint,
  threat,
  unitName,
  unitTrait,
  voided,
  weaken,
  worthIt,
  yesNo,
} from "../kit.js";
import { BASE_LIMIT, isBattle, isWing, other, placeLabel, type Card, type Game, type Option, type Side, type Stat, type Steps, type Unit } from "../model.js";

type Held = { unit: Unit; card: Card };
type Exit = "RETREAT" | "VOID" | "HAND";

const plus = (target: Unit, stat: Stat, value: number): AutoMod => ({ target, stat, op: "add", value });
const grow = (s: Source, value: number): AutoMod[] => {
  const unit = own(s);
  return unit ? [plus(unit, "power", value)] : [];
};
const current = (g: Game, s: Source): Unit | undefined => (!s.attached && s.unit?.card.uid === s.card.uid ? still(g, s.unit) : undefined);
const trait = (g: Game, part: string) => (c: Card): boolean => traitHas(g, c, part);
const named = (g: Game, part: string) => (c: Card): boolean => nameHas(g, c, part);
const maxLevel = (g: Game, units: Unit[], cap: number): Unit[] => units.filter((u) => level(g, u) <= cap);
const hitsFoe = (g: Game, s: Source): boolean => hittable(g, s, foes(g, s)).length > 0;

const holding = (units: Unit[]): Held[] => units.flatMap((unit) => (unit.faceDown ? [] : [unit.card, ...unit.attached].map((card) => ({ unit, card }))));
const underneath = (units: Unit[]): Held[] => holding(units).filter(({ unit, card }) => unit.card.uid !== card.uid);
const heldLevel = (g: Game, { unit, card }: Held): number => (unit.card.uid === card.uid ? level(g, unit) : def(g, card).level);
const spotOf = (g: Game, s: Source): Held | undefined => holding(s.unit ? [s.unit] : []).find(({ unit, card }) => card.uid === s.card.uid && still(g, unit) !== undefined);
const heldLabel = (g: Game, { unit, card }: Held): string =>
  unit.card.uid === card.uid ? `${short(g, card)} di ${placeLabel[unit.place]}` : `${short(g, card)} yang terpasang di ${short(g, unit.card)}`;
function* pickHeld(g: Game, s: Source, prompt: string, spots: Held[], hint: (spot: Held) => number): Steps<Held | null> {
  const legal = spots.filter(({ unit }) => hittable(g, s, [unit]).length > 0);
  if (legal.length === 0) return null;
  const options = legal.map((spot): Option => ({ id: `c${spot.card.uid}`, label: heldLabel(g, spot), hint: hint(spot), uids: [spot.card.uid] }));
  const id = yield* ask(g, s.side, "target", prompt, options, { source: s.card.no });
  return legal.find(({ card }) => `c${card.uid}` === id) ?? null;
}
const leave = (g: Game, { unit, card }: Held, to: Exit, by: Side): void => {
  if (unit.card.uid !== card.uid) removeAttached(g, unit, card, to, by);
  else if (to === "RETREAT") retreatUnit(g, unit, "effect", by);
  else if (to === "VOID") pruneUnit(g, unit, by);
  else toHand(g, unit, by);
};

function* pickSet(g: Game, s: Source, prompt: string, units: Unit[], hint: (c: Card) => number): Steps<Unit | null> {
  const card = yield* pickCard(g, s, prompt, units.map((u) => u.card), hint);
  return units.find((u) => u.card.uid === card?.uid) ?? null;
}
function* attachSelf(g: Game, s: Source, hosts: Unit[], hint: (u: Unit) => number = (u) => power(g, u) / 1000 + (isBattle(u.place) ? 2 : 0)): Steps {
  const to = yield* pickUnit(g, s, `Pasang ${short(g, s.card)} ke siapa?`, hosts.filter((u) => canAttach(g, s.card, u)), hint);
  if (to) attachCard(g, s.card, to);
}
const fits = (g: Game, s: Source, hosts: Unit[]): boolean => hittable(g, s, hosts).some((u) => canAttach(g, s.card, u));
function* stack(g: Game, s: Source, prompt: string, cards: Card[]): Steps<boolean> {
  const unit = current(g, s);
  if (!unit) return false;
  const card = yield* pickCard(g, s, prompt, cards.filter((c) => canAttach(g, c, unit)), strongHint(g));
  if (card) attachCard(g, card, unit);
  return card !== null;
}
function* revealHand(g: Game, s: Source, prompt: string, cards: Card[], hint: (c: Card) => number): Steps<Card | null> {
  const card = yield* pickCard(g, s, prompt, cards, hint);
  if (!card) return null;
  reveal(g, s, [card], "tangan");
  emit(g, { type: "revealed", side: s.side, card });
  return card;
}

const actors = (g: Game, s: Source): Unit[] =>
  mine(g, s).filter((u) => {
    if (!unitTrait(g, u, "Thunderbolts") || !otherName(g, s, u.card)) return false;
    const sources = [u.card.no, ...u.flags.flatMap((f) => (f.name.startsWith("as:") ? [f.name.slice(3)] : []))];
    return keyword(g, u, "BLOCK") || sources.some((no) => script(no).actions?.some((a) => a.times !== undefined));
  });
const agentHosts = (g: Game, s: Source): Unit[] =>
  !s.attached && s.unit && hasFlag(s.unit, "noMove") ? [] : myBattle(g, s).filter((u) => u !== s.unit && (unitName(g, u, "Captain America") || unitTrait(g, u, "Thunderbolts")) && canAttach(g, s.card, u));
const blockers = (g: Game, s: Source): Unit[] => foes(g, s).filter((u) => keyword(g, u, "BLOCK"));
const hulks = (g: Game, s: Source): Card[] => grave(g, s.side, (c) => nameHas(g, c, "Hulk") && traitHas(g, c, "Human"));
const yellowCards = (g: Game, s: Source): Held[] => holding(mine(g, s)).filter(({ card }) => def(g, card).color === "yellow");
const compactPool = (g: Game, s: Source): Card[] =>
  inHand(g, s.side, (c) => traitHas(g, c, "Machine") && handLevel(g, c) <= yellowCards(g, s).length && canBring(g, s.side, c, "FIELD"));
const fantasticFour = (g: Game, units: Unit[]): Held[] => holding(units).filter(({ card }) => traitHas(g, card, "Fantastic Four"));
const baseCards = (g: Game, side: Side): number => total(base(g, side).map((u) => 1 + u.attached.length));
const stripAttached: NonNullable<Script["autos"]> = [
  flagsIn("FIELD", (_g, s) => {
    const unit = own(s);
    return unit ? [{ target: unit, flag: "silentAttached" }] : [];
  }),
  modsIn("FIELD", (_g, s) => grow(s, (own(s)?.attached.length ?? 0) * 1000)),
];
const mirrored = (g: Game, s: Source): Unit[] => foes(g, s).filter((u) => grave(g, s.side, (c) => traitHas(g, c, "Asgard") && def(g, c).level === level(g, u)).length > 0);

export const BP02A: ReadonlyMap<string, Script> = new Map<string, Script>([
  ["BP02-001", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "BATTLE",
      on: "powerMinus",
      once: true,
      when: (_g, s, ev) => ev.type === "powerMinus" && ev.side !== s.side && !s.attached,
      *run(g, s, ev) {
        const unit = current(g, s);
        if (!unit || ev.type !== "powerMinus") return;
        addMod(g, unit, "power", 1000, s.side);
        const foe = foeField(g, s).find((u) => u.card.uid === ev.uid);
        if (foe && hittable(g, s, [foe]).length > 0 && power(g, foe) < power(g, unit)) pruneUnit(g, foe, s.side);
      },
    }],
  }],
  ["BP02-002", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "FIELD",
      label: "dapat efek 1 karakter Asgard lain di RETREAT giliran ini",
      times: 1,
      can: (g, s) => !s.attached && grave(g, s.side, (c) => traitHas(g, c, "Asgard") && otherName(g, s, c)).length > 0,
      *run(g, s) {
        const card = yield* pickCard(g, s, "Ambil efek karakter Asgard mana?", grave(g, s.side, (c) => traitHas(g, c, "Asgard") && otherName(g, s, c)), (c) => def(g, c).level);
        const unit = current(g, s);
        if (!card || !unit) return;
        reveal(g, s, [card], "RETREAT");
        grant(g, unit, `as:${card.no}`, s.side);
      },
    }],
  }],
  ["BP02-003", {
    actions: [{
      zone: "FIELD",
      label: "ACTI 1 Thunderbolts lain bisa dipakai sekali lagi",
      times: 1,
      can: (g, s) => hittable(g, s, actors(g, s)).length > 0,
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "ACTI siapa yang nambah 1 kali pakai?", actors(g, s), (u) => level(g, u));
        if (!unit) return;
        addActivation(g, unit);
        say(g, s.side, "effect", `ACTI ${titleOf(g, unit)} bisa dipakai sekali lagi giliran ini`, { cards: [unit.card.no], act: "ACTI +1" });
      },
    }],
  }],
  ["BP02-004", {
    actions: [{
      zone: "HAND",
      label: "buang 1 Mutant lain dari tangan, lalu taruh kartu ini ke FIELD",
      counter: true,
      can: (g, s) => freeSlots(g, s.side).length > 0 && inHand(g, s.side, (c) => traitHas(g, c, "Mutant") && otherName(g, s, c)).length > 0,
      hint: (g, s) => (maxLevel(g, hittable(g, s, onWing(foes(g, s))), 3).length > 0 ? 18 : -2),
      *run(g, s) {
        const card = yield* discardOne(g, s, (c) => traitHas(g, c, "Mutant") && otherName(g, s, c), discardFromHand);
        if (card) yield* bring(g, s.side, s.card, "FIELD");
      },
    }],
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      when: (_g, s, ev) => entered(s, ev) && ev.type === "enter" && ev.source === s.card.uid,
      can: (g, s) => maxLevel(g, hittable(g, s, onWing(foes(g, s))), 3).length > 0,
      miss: () => "nggak ada WING lawan Lv3 ke bawah",
      *run(g, s) {
        yield* pruneOne(g, s, maxLevel(g, onWing(foes(g, s)), 3));
      },
    }],
  }],
  ["BP02-005", {
    actions: [{
      zone: "FIELD",
      label: "1 kartu terpasang masuk VOID, 1 karakter dapat Power sebesar Power kartu itu",
      times: 1,
      can: (g, s) => underneath(mine(g, s)).length > 0,
      hint: () => -1,
      *run(g, s) {
        const spot = yield* pickHeld(g, s, "Kartu terpasang mana yang masuk VOID?", underneath(mine(g, s)), ({ card }) => def(g, card).power / 1000);
        if (!spot) return;
        leave(g, spot, "VOID", s.side);
        yield* strengthen(g, s, def(g, spot.card).power, mine(g, s));
      },
    }],
  }],
  ["BP02-006", {
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      once: true,
      when: (_g, s, ev) => ev.type === "enter" && ev.side !== s.side && !ev.attached,
      can: (g, s, ev) => ev.type === "enter" && hittable(g, s, foeField(g, s)).some((u) => u.card.uid === ev.uid),
      *run(g, s, ev) {
        const foe = ev.type === "enter" ? foeField(g, s).find((u) => u.card.uid === ev.uid) : undefined;
        if (!foe) return;
        addMod(g, foe, "power", -1000, s.side);
        const unit = current(g, s);
        if (unit) addMod(g, unit, "power", 1000, s.side);
      },
    }],
  }],
  ["BP02-007", {
    keywords: ["UNIQUE"],
    autos: [modsIn("FIELD", (g, s) => {
      const unit = host(s);
      return unit ? [plus(unit, "power", 1000 * myBattle(g, s).filter((u) => unitName(g, u, "Ultron")).length)] : [];
    })],
    actions: [{
      zone: "HAND",
      label: "pasang kartu ini ke 1 Machine",
      can: (g, s) => fits(g, s, mine(g, s).filter((u) => unitTrait(g, u, "Machine"))),
      hint: (g, s) => (myBattle(g, s).some((u) => unitName(g, u, "Ultron")) ? 20 : -2),
      *run(g, s) {
        yield* attachSelf(g, s, mine(g, s).filter((u) => unitTrait(g, u, "Machine")));
      },
    }],
  }],
  ["BP02-008", {
    actions: [{
      zone: "BATTLE",
      label: "pindahkan 1 karakter BLOCK lawan ke BASE-nya",
      times: 1,
      can: (g, s) => hittable(g, s, blockers(g, s)).length > 0,
      hint: () => 25,
      *run(g, s) {
        const full = base(g, other(s.side)).length >= BASE_LIMIT;
        const unit = yield* pickUnit(g, s, `Karakter BLOCK mana yang dipindah ke BASE?${full ? " BASE-nya penuh, jadi masuk RETREAT." : ""}`, blockers(g, s), threat(g));
        if (!unit || sendToBase(g, unit, s.side) !== "BASE") return;
        settle(g);
        if (still(g, unit) && level(g, unit) < sourceLv(g, s)) coverUnit(g, unit);
      },
    }],
  }],
  ["BP02-009", {
    actions: [{
      zone: "BATTLE",
      label: "pasang kartu ini ke Captain America atau Thunderbolts, 1 karakter lawan Power -1000",
      times: 2,
      can: (g, s) => hittable(g, s, agentHosts(g, s)).length > 0,
      hint: (g, s) => (hittable(g, s, foes(g, s)).some((u) => power(g, u) <= 1000) ? 18 : -2),
      *run(g, s) {
        const to = yield* pickUnit(g, s, `Pasang ${short(g, s.card)} ke siapa?`, agentHosts(g, s), (u) => power(g, u) / 1000);
        const from = spotOf(g, s)?.unit;
        if (!to || !from) return;
        if (s.attached) reattach(g, s.card, from, to);
        else if (!attachUnit(g, from, to)) return;
        yield* weaken(g, s, 1000);
      },
    }],
  }],
  ["BP02-010", {
    keywords: ["UNIQUE", "BLOCK"],
    autos: [modsIn("BATTLE", (g, s) => onBack(foes(g, s)).filter((u) => unitTrait(g, u, "Human")).flatMap((u) => [plus(u, "level", -3), plus(u, "power", 2500)]))],
    triggers: [{
      zone: "BATTLE",
      on: "won",
      once: true,
      when: (_g, s, ev) => ev.type === "won" && ev.uid === s.card.uid && !s.attached,
      can: (g, s) => grave(g, s.side).length > 0 && base(g, s.side).length < BASE_LIMIT,
      *run(g, s) {
        const card = yield* pickCard(g, s, "Karakter RETREAT mana yang ditaruh tertutup ke BASE?", grave(g, s.side), lowHint(g));
        if (card) hideCard(g, s.side, card);
      },
    }],
  }],
  ["BP02-011", {
    keywords: ["ASSAULT"],
    autos: stripAttached,
    triggers: [{
      zone: "BATTLE",
      on: "won",
      optional: "Pasang 1 karakter dari RETREAT lawan ke kartu ini?",
      when: (_g, s, ev) => ev.type === "won" && ev.uid === s.card.uid && !s.attached,
      can: (g, s) => {
        const unit = current(g, s);
        return unit !== undefined && grave(g, other(s.side), (c) => canAttach(g, c, unit)).length > 0;
      },
      *run(g, s) {
        yield* stack(g, s, "Karakter RETREAT lawan mana yang dipasang?", grave(g, other(s.side)));
      },
    }],
  }],
  ["BP02-012", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      optional: "Buka 1 kartu tertutup di BASE lu? Kalau tangan lu kosong, ambil 2 kartu.",
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => mySet(g, s).some((u) => uniqueAllows(g, s.side, u.card)),
      miss: () => "nggak ada kartu tertutup yang bisa dibuka",
      *run(g, s) {
        const unit = yield* pickSet(g, s, "Kartu tertutup mana yang dibuka?", mySet(g, s).filter((u) => uniqueAllows(g, s.side, u.card)), strongHint(g));
        if (unit && flipUp(g, unit) && inHand(g, s.side).length === 0) draw(g, s.side, 2);
      },
    }],
  }],
  ["BP02-013", {
    keywords: ["UNIQUE"],
    autos: [modsIn("FRONT", (g, s) => grow(s, 1000 * cardsOn(g, s.side).filter(trait(g, "Machine")).length))],
    actions: [{
      zone: "FIELD",
      label: "balikin 1 karakter RETREAT ke bawah deck, kartu ini R +1",
      times: 2,
      can: (g, s) => !s.attached && grave(g, s.side).length > 0,
      hint: (_g, s) => (s.zone === "BASE" ? -1 : 16),
      *run(g, s) {
        const card = yield* pickCard(g, s, "Karakter RETREAT mana yang balik ke bawah deck?", grave(g, s.side), strongHint(g));
        if (!card) return;
        cardToDeck(g, card, "bottom", s.side);
        const unit = current(g, s);
        if (unit) addMod(g, unit, "range", 1, s.side);
      },
    }],
  }],
  ["BP02-014", {
    actions: [{
      zone: "HAND",
      label: "buang kartu ini ke VOID, kalau ada 5 karakter Web di FIELD, 1 karakter lawan balik ke bawah deck",
      counter: true,
      can: () => true,
      hint: (g, s) => (hitsFoe(g, s) && mine(g, s).filter((u) => unitTrait(g, u, "Web")).length >= 5 ? 20 : -9),
      *run(g, s) {
        pruneFromHand(g, s.card);
        if (mine(g, s).filter((u) => unitTrait(g, u, "Web")).length < 5) return;
        const unit = yield* pickUnit(g, s, "Siapa yang balik ke bawah deck?", foes(g, s), threat(g));
        if (unit) toDeck(g, unit, "bottom", s.side);
      },
    }],
  }],
  ["BP02-015", {
    keywords: ["UNIQUE"],
    triggers: [
      {
        zone: "FIELD",
        on: "enter",
        optional: "Taruh 1 Hulk Human dari RETREAT ke FIELD? Habis itu kartu ini masuk RETREAT.",
        hint: (g, s) => worthIt(hulks(g, s).some((c) => canBring(g, s.side, c, "FIELD") && def(g, c).power > def(g, s.card).power)),
        when: (_g, s, ev) => entered(s, ev),
        can: (g, s) => hulks(g, s).some((c) => canBring(g, s.side, c, "FIELD")),
        miss: () => "nggak ada Hulk yang bisa ditaruh",
        *run(g, s) {
          const placed = yield* bringOne(g, s, "Hulk mana yang ditaruh ke FIELD?", hulks(g, s), "FIELD");
          const spot = spotOf(g, s);
          if (placed && spot) leave(g, spot, "RETREAT", s.side);
        },
      },
      {
        zone: "FIELD",
        on: "left",
        once: true,
        optional: "Masukin 1 karakter lawan Lv3 ke bawah di BATTLE ke VOID?",
        when: (_g, s, ev) => ev.type === "left" && ev.side === s.side && ev.to === "VOID",
        can: (g, s) => maxLevel(g, hittable(g, s, foes(g, s)), 3).length > 0,
        *run(g, s) {
          yield* pruneOne(g, s, maxLevel(g, foes(g, s), 3));
        },
      },
    ],
  }],
  ["BP02-016", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "BATTLE",
      label: "buang 1 Mutant dari tangan, 1 karakter kuning Lv3 balik ke tangan",
      times: 1,
      can: (g, s) => inHand(g, s.side, trait(g, "Mutant")).length > 0,
      hint: () => -3,
      *run(g, s) {
        const card = yield* discardOne(g, s, trait(g, "Mutant"), discardFromHand);
        if (!card) return;
        const unit = yield* pickUnit(g, s, "Siapa yang balik ke tangan?", mine(g, s).filter((u) => def(g, u.card).color === "yellow" && level(g, u) === 3), ownLoss(g));
        if (unit) toHand(g, unit, s.side);
      },
    }],
  }],
  ["BP02-017", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "BATTLE",
      label: "taruh 1 Machine dari tangan ke FIELD, lalu kartu kuning Lv terendah masuk RETREAT",
      times: 1,
      can: (g, s) => compactPool(g, s).length > 0,
      hint: (g, s) => (compactPool(g, s).some((c) => def(g, c).level > 3) ? 24 : 5),
      *run(g, s) {
        const placed = yield* bringOne(g, s, "Machine mana yang ditaruh ke FIELD?", compactPool(g, s), "FIELD");
        if (!placed) return;
        settle(g);
        const yellow = yellowCards(g, s);
        const lowest = Math.min(...yellow.map((spot) => heldLevel(g, spot)));
        const spot = yield* pickHeld(g, s, "Kartu kuning mana yang masuk RETREAT?", yellow.filter((each) => heldLevel(g, each) === lowest), ({ card }) => -def(g, card).power / 1000);
        if (spot) leave(g, spot, "RETREAT", s.side);
      },
    }],
  }],
  ["BP02-018", {
    autos: [modsIn("FIELD", (g, s) =>
      inHand(g, s.side).length < inHand(g, other(s.side)).length
        ? myBattle(g, s).filter((u) => unitName(g, u, "Hulk")).flatMap((u) => [plus(u, "range", 1), plus(u, "power", 1000)])
        : [])],
    actions: [{
      zone: "FIELD",
      label: "buang 1 Hulk dari tangan, lalu boleh ambil 1 kartu",
      times: 1,
      counter: true,
      can: (g, s) => inHand(g, s.side, named(g, "Hulk")).length > 0,
      hint: () => 3,
      *run(g, s) {
        const card = yield* discardOne(g, s, named(g, "Hulk"), discardFromHand);
        if (card && (yield* yesNo(g, s, "Ambil 1 kartu?", worthIt(player(g, s.side).deck.length > 3)))) draw(g, s.side, 1);
      },
    }],
  }],
  ["BP02-019", {
    autos: [modsIn("BATTLE", (g, s) => {
      const line = myBattle(g, s);
      return line.filter((u) => level(g, u) >= 4 && unitTrait(g, u, "Machine")).map((u) => plus(u, "range", line.length));
    })],
  }],
  ["BP02-020", {
    autos: [flagsIn("BATTLE", (g, s) => {
      const unit = own(s);
      return unit && myBattle(g, s).some((u) => u !== unit && !otherName(g, s, u.card)) ? [{ target: unit, flag: "noAttack" }] : [];
    })],
    triggers: [{
      zone: "HAND",
      on: "point",
      optional: "Masukin 1 Mutant lu di BATTLE ke RETREAT buat naruh kartu ini dari tangan ke BATTLE?",
      hint: (g, s) => worthIt(myBattle(g, s).some((u) => unitTrait(g, u, "Mutant") && power(g, u) <= 2000)),
      when: (_g, s, ev) => ev.type === "point" && ev.side === s.side,
      can: (g, s) => hittable(g, s, myBattle(g, s)).some((u) => unitTrait(g, u, "Mutant")),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Mutant mana yang masuk RETREAT?", myBattle(g, s).filter((u) => unitTrait(g, u, "Mutant")), ownLoss(g));
        if (!unit) return;
        retreatUnit(g, unit, "effect", s.side);
        yield* bring(g, s.side, s.card, "BATTLE");
      },
    }],
  }],
  ["BP02-021", {
    keywords: ["UNIQUE"],
    triggers: [
      {
        zone: "HAND",
        on: "moved",
        optional: "Karakter lawan BATTLE-BASE Move. Taruh Magneto dari tangan ke BATTLE?",
        when: (g, s, ev) => ev.type === "moved" && ev.kind === "battleBase" && ev.side !== s.side && findUnit(g, ev.uid)?.faceDown === false,
        can: (g, s) => canBring(g, s.side, s.card, "BATTLE"),
        *run(g, s) {
          yield* bring(g, s.side, s.card, "BATTLE");
        },
      },
      {
        zone: "BATTLE",
        on: "enter",
        optional: "Balik 1 karakter di BASE lawan jadi tertutup?",
        when: (_g, s, ev) => entered(s, ev),
        can: (g, s) => hittable(g, s, foeBase(g, s)).length > 0,
        miss: () => "nggak ada karakter di BASE lawan",
        *run(g, s) {
          const unit = yield* pickUnit(g, s, "Siapa yang dibalik jadi tertutup?", foeBase(g, s), threat(g));
          if (unit) coverUnit(g, unit);
        },
      },
    ],
  }],
  ["BP02-022", {
    autos: [modsIn("FIELD", (g, s) => {
      const unit = host(s);
      return unit && (g.state.phase === "arrange" || g.state.phase === "attack") ? [plus(unit, "range", 1), plus(unit, "power", 2000)] : [];
    })],
    actions: [{
      zone: "HAND",
      label: "pasang kartu ini ke 1 karakter lu",
      can: (g, s) => mine(g, s).some((u) => level(g, u) === 4) && fits(g, s, mine(g, s)),
      hint: (g, s) => (myBattle(g, s).length > 0 ? 18 : -3),
      *run(g, s) {
        yield* attachSelf(g, s, mine(g, s));
      },
    }],
  }],
  ["BP02-023", {
    keywords: ["UNIQUE"],
    triggers: [
      {
        zone: "HAND",
        on: "attack",
        optional: "WING lawan nyerang. Taruh Captain America dari tangan ke FRONT? R semua WING lawan jadi 2.",
        when: (_g, s, ev) => ev.type === "attack" && ev.side !== s.side && isWing(ev.unit.place),
        can: (g, s) => freeSlots(g, s.side).includes("FRONT") && uniqueAllows(g, s.side, s.card),
        *run(g, s) {
          deploy(g, s.side, s.card, "FRONT");
          hittable(g, s, onWing(foes(g, s))).forEach((u) => addMod(g, u, "range", 2, s.side, "set"));
        },
      },
      {
        zone: "FIELD",
        on: "enter",
        when: (_g, s, ev) => entered(s, ev),
        can: (g, s) => inHand(g, s.side).length > 0,
        miss: () => "tangan lu kosong",
        *run(g, s) {
          yield* discardOne(g, s, () => true, discardFromHand);
          yield* discardOne(g, s, () => true, discardFromHand);
        },
      },
    ],
  }],
  ["BP02-024", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "HAND",
      label: "taruh kartu ini ke FIELD, lalu 1 Fantastic Four Lv4 lain balik ke tangan",
      counter: true,
      can: (g, s) => inHand(g, s.side).length === 4 && canBring(g, s.side, s.card, "FIELD"),
      hint: () => 22,
      *run(g, s) {
        const placed = yield* bring(g, s.side, s.card, "FIELD");
        if (!placed) return;
        const unit = yield* pickUnit(g, s, "Siapa yang balik ke tangan?", mine(g, s).filter((u) => u !== placed && level(g, u) === 4 && unitTrait(g, u, "Fantastic Four")), ownLoss(g));
        if (unit) toHand(g, unit, s.side);
      },
    }],
    triggers: [{
      zone: "FIELD",
      on: "enter",
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => maxLevel(g, hittable(g, s, foes(g, s)), 4).length > 0,
      miss: () => "nggak ada karakter BATTLE lawan Lv4 ke bawah",
      *run(g, s) {
        yield* weaken(g, s, 2000, maxLevel(g, foes(g, s), 4));
      },
    }],
  }],
  ["BP02-025", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "FIELD",
      label: "1 karakter RETREAT masuk VOID, pengurangan Power ke FRONT lawan nambah 1000",
      times: 1,
      counter: true,
      can: (g, s) => grave(g, s.side).length > 0,
      hint: (g, s) => (hittable(g, s, onFront(foes(g, s))).length > 0 ? 3 : -2),
      *run(g, s) {
        const card = yield* pruneGrave(g, s);
        if (!card) return;
        deepenFrontCuts(g, other(s.side), 1000);
        say(g, s.side, "effect", `Pengurangan Power ke FRONT ${player(g, other(s.side)).name} nambah 1000 giliran ini`, { cards: [s.card.no], act: "pengurangan Power +1000" });
      },
    }],
  }],
  ["BP02-026", {
    triggers: [{
      zone: "HAND",
      lasting: true,
      on: "revealed",
      when: (_g, s, ev) => ev.type === "revealed" && ev.card?.uid === s.card.uid,
      can: (g, s) => hitsFoe(g, s),
      *run(g, s) {
        yield* weaken(g, s, 1000);
      },
    }],
    actions: [{
      zone: "BATTLE",
      label: "kartu ini dan 1 karakter lawan Power -1000, lalu kartu ini R +1",
      times: 1,
      can: (g, s) => !s.attached && hitsFoe(g, s),
      hint: (g, s) => (s.unit && power(g, s.unit) > 1000 ? 14 : -9),
      *run(g, s) {
        const foe = yield* weaken(g, s, 1000);
        const unit = current(g, s);
        if (!foe || !unit) return;
        addMod(g, unit, "power", -1000, s.side);
        addMod(g, unit, "range", 1, s.side);
      },
    }],
  }],
  ["BP02-027", {
    actions: [{
      zone: "BACK",
      label: "tunjukin 1 karakter Lv4 dari tangan, kalau BASE lu pas 4 kartu, taruh ke BATTLE",
      times: 1,
      counter: true,
      can: (g, s) => inHand(g, s.side, (c) => handLevel(g, c) === 4).length > 0,
      hint: (g, s) => (baseCards(g, s.side) === 4 && freeSlots(g, s.side).length > 0 ? 26 : -1),
      *run(g, s) {
        const card = yield* revealHand(g, s, "Karakter Lv4 mana yang ditunjukin?", inHand(g, s.side, (c) => handLevel(g, c) === 4), (c) => strongHint(g)(c) + (canBring(g, s.side, c, "BATTLE") ? 9 : 0));
        if (card && baseCards(g, s.side) === 4) yield* bring(g, s.side, card, "BATTLE");
      },
    }],
  }],
  ["BP02-028", {
    keywords: ["BLOCK"],
    triggers: [{
      zone: "FIELD",
      on: "moved",
      once: true,
      when: (_g, s, ev) => movedBase(s, ev),
      can: (g, s) => voided(g, s.side, (c) => def(g, c).level === 1).length > 0,
      *run(g, s) {
        const card = yield* pickCard(g, s, "Pakai Power karakter Lv1 mana di VOID?", voided(g, s.side, (c) => def(g, c).level === 1), (c) => def(g, c).power);
        const unit = current(g, s);
        if (card && unit) addMod(g, unit, "power", def(g, card).power, s.side);
      },
    }],
  }],
  ["BP02-029", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "BASE",
      label: "balikin 1 kartu Fantastic Four dari BATTLE ke tangan, lalu boleh taruh 1 Fantastic Four Lv4",
      times: 1,
      can: (g, s) => fantasticFour(g, myBattle(g, s)).length > 0,
      hint: () => 6,
      *run(g, s) {
        const spot = yield* pickHeld(g, s, "Kartu Fantastic Four mana yang balik ke tangan?", fantasticFour(g, myBattle(g, s)), ({ card }) => -def(g, card).power / 1000);
        if (!spot) return;
        leave(g, spot, "HAND", s.side);
        yield* bringOne(g, s, "Fantastic Four Lv4 mana yang ditaruh ke FIELD?", inHand(g, s.side, (c) => handLevel(g, c) === 4 && traitHas(g, c, "Fantastic Four")), "FIELD", "Nggak usah");
      },
    }],
  }],
  ["BP02-030", {
    autos: [modsIn("FIELD", (_g, s) => {
      const unit = host(s);
      return unit ? [plus(unit, "level", 4)] : [];
    })],
    actions: [{
      zone: "FIELD",
      label: "tunjukin 1 kartu dari tangan, kalau Fantastic Four, pasang kartu ini ke 1 karakter lu",
      times: 1,
      counter: true,
      can: (g, s) => inHand(g, s.side).length > 0,
      hint: () => -1,
      *run(g, s) {
        const card = yield* revealHand(g, s, "Kartu mana yang ditunjukin?", inHand(g, s.side), (c) => (traitHas(g, c, "Fantastic Four") ? 5 : 0));
        if (!card || !traitHas(g, card, "Fantastic Four")) return;
        const from = spotOf(g, s)?.unit;
        if (!from) return;
        const to = yield* pickUnit(g, s, `Pasang ${short(g, s.card)} ke siapa?`, mine(g, s).filter((u) => u !== from && canAttach(g, s.card, u)), (u) => -level(g, u));
        if (!to) return;
        if (s.attached) reattach(g, s.card, from, to);
        else attachUnit(g, from, to);
      },
    }],
  }],
  ["BP02-031", {
    keywords: ["UNIQUE"],
    triggers: [
      {
        zone: "BATTLE",
        on: "retreated",
        optional: "Karakter Asgard lu masuk RETREAT. Pasang ke kartu ini?",
        when: (g, s, ev) => ev.type === "retreated" && ev.side === s.side && !s.attached && traitHas(g, ev.card, "Asgard"),
        can: (g, s, ev) => {
          const unit = current(g, s);
          return ev.type === "retreated" && unit !== undefined && unit.attached.length === 0 && canAttach(g, ev.card, unit) && grave(g, ev.card.owner).some((c) => c.uid === ev.card.uid);
        },
        *run(g, s, ev) {
          const unit = current(g, s);
          if (unit && ev.type === "retreated") attachCard(g, ev.card, unit);
        },
      },
      {
        zone: "BATTLE",
        on: "point",
        optional: "Masukin 1 kartu yang terpasang di kartu ini ke VOID biar bisa nyerang sekali lagi?",
        hint: (g, s) => worthIt(g.state.active === s.side),
        when: (_g, s, ev) => ev.type === "point" && ev.side === s.side && !s.attached,
        can: (g, s) => (current(g, s)?.attached.length ?? 0) > 0,
        *run(g, s) {
          const unit = current(g, s);
          if (!unit) return;
          const spot = yield* pickHeld(g, s, "Kartu terpasang mana yang masuk VOID?", underneath([unit]), ({ card }) => -def(g, card).power / 1000);
          if (!spot) return;
          leave(g, spot, "VOID", s.side);
          unit.extraAttacks += 1;
          say(g, s.side, "effect", `${titleOf(g, unit)} bisa nyerang sekali lagi`, { cards: [unit.card.no], act: "bisa nyerang lagi" });
        },
      },
    ],
  }],
  ["BP02-033", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "BATTLE",
      label: "balikin 1 karakter VOID ke bawah deck, 1 karakter lawan Lv3 ke bawah masuk VOID",
      times: 1,
      can: (g, s) => voided(g, s.side).length > 0,
      hint: (g, s) => (maxLevel(g, hittable(g, s, foes(g, s)), 3).length > 0 ? 30 : 4),
      *run(g, s) {
        const card = yield* pickCard(g, s, "Karakter VOID mana yang balik ke bawah deck?", voided(g, s.side), strongHint(g));
        if (!card) return;
        cardToDeck(g, card, "bottom", s.side);
        yield* pruneOne(g, s, maxLevel(g, foes(g, s), 3));
      },
    }],
    triggers: [{
      zone: "BATTLE",
      on: "turnEnd",
      when: (_g, _s, ev) => ev.type === "turnEnd",
      *run(g, s) {
        const spot = spotOf(g, s);
        if (spot && isBattle(spot.unit.place)) leave(g, spot, "HAND", s.side);
      },
    }],
  }],
  ["BP02-034", {
    autos: [modsIn("FIELD", (g, s) => onFront(foes(g, s)).map((u) => plus(u, "power", 2000)))],
    actions: [{
      zone: "HAND",
      label: "pasang kartu ini ke 1 karakter Lv4 ke bawah di FIELD",
      counter: true,
      can: (g, s) => fits(g, s, maxLevel(g, [...mine(g, s), ...foeField(g, s)], 4)),
      hint: (g, s) => (onFront(myBattle(g, s)).length > 0 && maxLevel(g, hittable(g, s, foeField(g, s)), 4).length > 0 ? 12 : -9),
      *run(g, s) {
        yield* attachSelf(g, s, maxLevel(g, [...foeField(g, s), ...mine(g, s)], 4), (u) => (u.side === s.side ? -9 : 5 - power(g, u) / 1000));
      },
    }],
  }],
  ["BP02-035", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "FIELD",
      label: "buang 1 kartu teratas deck, 1 karakter lu BATTLE-BASE Move",
      times: 1,
      counter: true,
      can: (g, s) => player(g, s.side).deck.length > 1,
      hint: () => -2,
      *run(g, s) {
        if (millTop(g, s.side, 1) === 0) return;
        const unit = yield* pickUnit(g, s, "Siapa yang BATTLE-BASE Move?", mine(g, s).filter((u) => canMoveOnce(g, u) && !hasFlag(u, "noMove")), (u) => (u.place === "BASE" ? 5 : 0) + power(g, u) / 1000);
        if (unit) yield* moveOnce(g, s, unit);
      },
    }],
  }],
  ["BP02-037", {
    autos: [
      modsIn("WING", (g, s) => onFront(myBattle(g, s)).map((u) => plus(u, "power", 1000))),
      modsIn("BACK", (g, s) => onWing(myBattle(g, s)).map((u) => plus(u, "power", 500))),
    ],
  }],
  ["BP02-038", {
    triggers: [{
      zone: "RETREAT",
      lasting: true,
      on: "discarded",
      optional: "Masukin 2 kartu tertutup lawan ke RETREAT secara acak?",
      when: (_g, s, ev) => discardedByEffect(s, ev),
      can: (g, s) => foeSet(g, s).length > 0,
      *run(g, s) {
        retreatRandomSet(g, s, 2);
      },
    }],
  }],
  ["BP02-039", {
    triggers: [{
      zone: "FIELD",
      on: "moved",
      once: true,
      optional: "Buang 1 kartu dari tangan buat ambil 1 Human Lv3 ke bawah dari RETREAT?",
      hint: (g, s) => worthIt(grave(g, s.side, (c) => def(g, c).level <= 3 && traitHas(g, c, "Human")).length > 0),
      when: (_g, s, ev) => movedBase(s, ev),
      can: (g, s) => inHand(g, s.side).length > 0,
      *run(g, s) {
        if (!(yield* discardOne(g, s, () => true, discardFromHand))) return;
        const card = yield* pickCard(g, s, "Human mana yang diambil ke tangan?", grave(g, s.side, (c) => def(g, c).level <= 3 && traitHas(g, c, "Human")), strongHint(g));
        if (card) cardToHand(g, card);
      },
    }],
  }],
  ["BP02-040", {
    actions: [{
      zone: "FIELD",
      label: "pasang 1 Wakanda dari tangan ke 1 karakter lu, karakter itu Power +1000",
      times: 1,
      can: (g, s) => inHand(g, s.side, trait(g, "Wakanda")).some((c) => hittable(g, s, mine(g, s)).some((u) => canAttach(g, c, u))),
      hint: () => 5,
      *run(g, s) {
        const to = yield* attachOne(g, s, "Wakanda mana yang dipasang?", inHand(g, s.side, trait(g, "Wakanda")), mine(g, s));
        if (to) addMod(g, to, "power", 1000, s.side);
      },
    }],
  }],
  ["BP02-041", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "HAND",
      label: "taruh kartu ini ke BASE lawan",
      counter: true,
      can: (g, s) => foeSet(g, s).length === 0 && canBring(g, other(s.side), s.card, "BASE"),
      hint: (g, s) => (levelTotal(g, foeField(g, s)) >= levelTotal(g, mine(g, s)) ? 14 : -2),
      *run(g, s) {
        deploy(g, other(s.side), s.card, "BASE");
      },
    }],
    triggers: [{
      zone: "FIELD",
      on: "turnStart",
      when: (_g, s, ev) => ev.type === "turnStart" && ev.side !== s.side,
      can: (g, s) => levelTotal(g, mine(g, s)) > levelTotal(g, foeField(g, s)),
      *run(g, s) {
        const top = Math.max(...mine(g, s).map((u) => level(g, u)));
        const options = hittable(g, s, mine(g, s).filter((u) => level(g, u) === top)).map((u): Option => ({
          id: `u${u.card.uid}`,
          label: `${titleOf(g, u)} di ${placeLabel[u.place]} (Lv${level(g, u)}, Power ${power(g, u)})`,
          hint: threat(g)(u),
          uids: [u.card.uid],
        }));
        if (options.length === 0) return;
        const id = yield* ask(g, other(s.side), "target", "Karakter lawan mana yang masuk VOID?", options, { source: s.card.no });
        const unit = mine(g, s).find((u) => `u${u.card.uid}` === id);
        if (unit) pruneUnit(g, unit, s.side);
      },
    }],
  }],
  ["BP02-042", {
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      once: true,
      optional: "Buang 2 kartu teratas deck biar karakter itu Power -2000?",
      when: (g, s, ev) => {
        const foe = ev.type === "enter" && ev.side !== s.side && !ev.attached ? findUnit(g, ev.uid) : undefined;
        return foe !== undefined && s.unit !== null && isBattle(foe.place) && distanceBetween(g, s.unit, foe.place, foe) >= 4;
      },
      can: (g, s, ev) => ev.type === "enter" && player(g, s.side).deck.length > 2 && hittable(g, s, foeField(g, s)).some((u) => u.card.uid === ev.uid),
      *run(g, s, ev) {
        if (millTop(g, s.side, 2) < 2 || ev.type !== "enter") return;
        const foe = foeField(g, s).find((u) => u.card.uid === ev.uid);
        if (foe) addMod(g, foe, "power", -2000, s.side);
      },
    }],
  }],
  ["BP02-043", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "BATTLE",
      on: "attack",
      once: true,
      optional: "Balikin 1 karakter lain di BATTLE ke bawah deck, lalu tunjukin kartu teratas deck?",
      hint: (g, s) => worthIt(myBattle(g, s).some((u) => u !== s.unit && u.attacks > 0 && power(g, u) <= 2500)),
      when: (_g, s, ev) => attacks(s, ev),
      can: (g, s) => hittable(g, s, myBattle(g, s)).some((u) => u !== s.unit),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Siapa yang balik ke bawah deck?", myBattle(g, s).filter((u) => u !== s.unit), ownLoss(g));
        if (!unit) return;
        toDeck(g, unit, "bottom", s.side);
        const [card] = deckTop(g, s.side, 1);
        if (!card) return;
        reveal(g, s, [card], "atas deck");
        if (myBattle(g, s).every((u) => def(g, u.card).name !== def(g, card).name)) yield* bring(g, s.side, card, "BATTLE");
      },
    }],
  }],
  ["BP02-044", {
    autos: stripAttached,
    actions: [{
      zone: "FIELD",
      label: "buang 1 kartu dari tangan, pasang 2 Human dari RETREAT ke kartu ini",
      times: 1,
      can: (g, s) => !s.attached && inHand(g, s.side).length > 0,
      hint: (g, s) => (grave(g, s.side, trait(g, "Human")).length >= 2 ? 22 : -3),
      *run(g, s) {
        if (!(yield* discardOne(g, s, () => true, discardFromHand))) return;
        if (yield* stack(g, s, "Human pertama yang dipasang?", grave(g, s.side, trait(g, "Human")))) {
          yield* stack(g, s, "Human kedua yang dipasang?", grave(g, s.side, trait(g, "Human")));
        }
      },
    }],
  }],
  ["BP02-045", {
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      optional: "Buang 1 kartu dari tangan ke VOID buat masang 1 Asgard dari RETREAT ke kartu ini?",
      hint: (g, s) => worthIt(grave(g, s.side, trait(g, "Asgard")).length > 0),
      when: (_g, s, ev) => called(s, ev),
      can: (g, s) => inHand(g, s.side).length > 0,
      miss: () => "tangan lu kosong",
      *run(g, s) {
        const card = yield* pickCard(g, s, "Kartu mana yang dibuang ke VOID?", inHand(g, s.side), lowHint(g), "discard");
        if (!card) return;
        pruneFromHand(g, card);
        yield* stack(g, s, "Asgard mana yang dipasang?", grave(g, s.side, trait(g, "Asgard")));
      },
    }],
  }],
  ["BP02-046", {
    keywords: ["UNIQUE"],
    autos: [
      modsIn("BATTLE", (g, s) =>
        grave(g, s.side, named(g, "Scarlet Witch")).length > 0 ? grow(s, powerTotal(g, mine(g, s).filter((u) => u !== s.unit && unitTrait(g, u, "Mutant")))) : []),
      flagsIn("BATTLE", (g, s) => {
        const unit = own(s);
        return unit && grave(g, s.side, named(g, "Vision")).length > 0 ? [{ target: unit, flag: "+AIR STRIKE" }] : [];
      }),
    ],
  }],
  ["BP02-047", {
    keywords: ["UNIQUE"],
    actions: [
      {
        zone: "BASE",
        label: "pasang 1 Mutant dari RETREAT ke kartu ini",
        times: 1,
        can: (g, s) => {
          const unit = own(s);
          return unit !== null && unit.attached.length <= 2 && grave(g, s.side, (c) => traitHas(g, c, "Mutant") && canAttach(g, c, unit)).length > 0;
        },
        hint: () => 12,
        *run(g, s) {
          yield* stack(g, s, "Mutant mana yang dipasang?", grave(g, s.side, trait(g, "Mutant")));
        },
      },
      {
        zone: "BASE",
        label: "tunjukin 1 kartu tertutup di BASE, kalau Lv-nya sama dengan jumlah kartu BASE, buka",
        times: 1,
        can: (g, s) => mySet(g, s).length > 0,
        hint: (g, s) => (mySet(g, s).some((u) => def(g, u.card).level === baseCards(g, s.side)) ? 25 : -1),
        *run(g, s) {
          const size = baseCards(g, s.side);
          const unit = yield* pickSet(g, s, "Kartu tertutup mana yang ditunjukin?", mySet(g, s), (c) => (def(g, c).level === size ? 9 : 0));
          if (!unit) return;
          reveal(g, s, [unit.card], "BASE");
          if (def(g, unit.card).level === size) flipUp(g, unit);
        },
      },
    ],
  }],
  ["BP02-048", {
    keywords: ["UNIQUE"],
    autos: [flagsIn("BATTLE", (g, s) => {
      const unit = own(s);
      return unit && g.state.active === s.side ? [{ target: unit, flag: "noCounterStep" }] : [];
    })],
  }],
  ["BP02-049", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Buang 2 kartu dari tangan buat nuker kartu ini dengan 1 Human atau Mutant di RETREAT?",
      hint: (g, s) => worthIt(grave(g, s.side, (c) => (traitHas(g, c, "Human") || traitHas(g, c, "Mutant")) && def(g, c).level >= 5).length > 0),
      when: (_g, s, ev) => called(s, ev),
      can: (g, s) => inHand(g, s.side).length >= 2,
      miss: () => "kartu di tangan kurang dari 2",
      *run(g, s) {
        const first = yield* discardOne(g, s, () => true, discardFromHand);
        const second = yield* discardOne(g, s, () => true, discardFromHand);
        const unit = current(g, s);
        if (!first || !second || !unit) return;
        const pool = grave(g, s.side, (c) => (traitHas(g, c, "Human") || traitHas(g, c, "Mutant")) && uniqueAllows(g, s.side, c, [s.card]));
        const card = yield* pickCard(g, s, "Tukar dengan siapa di RETREAT?", pool, strongHint(g));
        if (card) swapIn(g, s.side, card, unit);
      },
    }],
  }],
  ["BP02-050", {
    actions: [{
      zone: "FIELD",
      label: "kartu ini masuk VOID, lalu 1 Asgard di RETREAT dan 1 karakter lawan dengan Lv sama masuk VOID",
      times: 1,
      can: () => true,
      hint: (g, s) => (hittable(g, s, mirrored(g, s)).some((u) => power(g, u) > 2000) ? 24 : -9),
      *run(g, s) {
        const spot = spotOf(g, s);
        if (!spot) return;
        leave(g, spot, "VOID", s.side);
        const unit = yield* pickUnit(g, s, "Karakter lawan mana yang masuk VOID?", mirrored(g, s), threat(g));
        if (!unit) return;
        const card = yield* pickCard(g, s, "Asgard mana di RETREAT yang ikut masuk VOID?", grave(g, s.side, (c) => traitHas(g, c, "Asgard") && def(g, c).level === level(g, unit)), lowHint(g));
        if (!card) return;
        pruneFromRetreat(g, card, s.side);
        pruneUnit(g, unit, s.side);
      },
    }],
  }],
  ["BP02-051", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "BASE",
      label: "buang 1 kartu dari tangan, lalu boleh taruh 1 Asgard dari tangan ke BASE dan balik kartu ini jadi tertutup",
      times: 1,
      can: (g, s) => inHand(g, s.side).length > 0,
      hint: (g, s) => (base(g, s.side).length < BASE_LIMIT && inHand(g, s.side).length > 1 && inHand(g, s.side, (c) => traitHas(g, c, "Asgard") && handLevel(g, c) > 3).length > 0 ? 18 : -4),
      *run(g, s) {
        const spare = yield* discardOne(g, s, () => true, discardFromHand);
        if (!spare) return;
        const placed = yield* bringOne(g, s, "Asgard mana yang ditaruh ke BASE?", inHand(g, s.side, trait(g, "Asgard")), "BASE", "Nggak usah");
        const unit = current(g, s);
        if (placed && unit) coverUnit(g, unit);
      },
    }],
  }],
  ["BP02-052", {
    keywords: ["UNIQUE"],
    autos: [modsIn("BATTLE", (g, s) => grow(s, 1000 * myBase(g, s).length))],
    actions: [{
      zone: "FIELD",
      label: "1 kartu tertutup di BASE masuk RETREAT, lalu taruh 1 karakter Lv1 dari RETREAT ke BASE",
      times: 1,
      can: (g, s) => mySet(g, s).length > 0,
      hint: (g, s) => ([...grave(g, s.side), ...mySet(g, s).map((u) => u.card)].some((c) => def(g, c).level === 1) ? 16 : -3),
      *run(g, s) {
        const unit = yield* pickSet(g, s, "Kartu tertutup mana yang masuk RETREAT?", mySet(g, s), (c) => lowHint(g)(c) + (def(g, c).level === 1 ? 5 : 0));
        if (!unit) return;
        retreatUnit(g, unit, "effect", s.side);
        yield* bringOne(g, s, "Karakter Lv1 mana yang ditaruh ke BASE?", grave(g, s.side, (c) => def(g, c).level === 1), "BASE");
      },
    }],
  }],
]);
