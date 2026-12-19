import {
  addActivation,
  addMod,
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
  pickFaceDown,
  pickPlace,
  pickUnit,
  player,
  power,
  pruneFromHand,
  pruneFromRetreat,
  pruneUnit,
  randomOf,
  range,
  removeAttached,
  retreatUnit,
  shielded,
  short,
  sourceLv,
  targetable,
  toDeck,
  toHand,
  total,
  traitHas,
  type AutoMod,
  type Script,
  type Source,
  type Trigger,
} from "../engine.js";
import {
  FALLS,
  attachOne,
  attacks,
  bring,
  bringOne,
  called,
  canBring,
  canMill,
  deckTop,
  discardOne,
  entered,
  fellFromField,
  flagsIn,
  foeField,
  foeSet,
  foes,
  grave,
  hittable,
  host,
  inHand,
  levelTotal,
  lostFight,
  lostOrFoeEffect,
  lowHint,
  mine,
  modsIn,
  myBase,
  myBattle,
  mySet,
  onBack,
  onFront,
  otherName,
  own,
  powerTotal,
  pruneGrave,
  pruneOne,
  retreatOne,
  retreatRandomSet,
  reveal,
  setTops,
  spots,
  still,
  strongHint,
  unitName,
  unitTrait,
  voided,
  weaken,
  worthIt,
  yesNo,
} from "../kit.js";
import { isBattle, other, type Card, type Game, type GameEvent, type Side, type Steps, type Unit } from "../model.js";

const gaps = (g: Game, side: Side): number => freeSlots(g, side).length;
const isMarvel = (g: Game) => (c: Card): boolean => nameHas(g, c, "Captain Marvel");
const isLegion = (g: Game, c: Card): boolean => traitHas(g, c, "Black Order") || traitHas(g, c, "The Cabal");
const boost = (unit: Unit, r: number): AutoMod[] => [
  { target: unit, stat: "range", op: "add", value: r },
  { target: unit, stat: "power", op: "add", value: r * 1000 },
];
const hasGrave = (count: number): Pick<Trigger, "can"> => ({ can: (g, s) => grave(g, s.side).length >= count });

const seat = (g: Game, s: Source): Unit | undefined =>
  mine(g, s).find((u) => [u.card, ...u.attached].some((c) => c.uid === s.card.uid));
const leaveField = (g: Game, s: Source, to: "HAND" | "VOID" | "DECK"): void => {
  const unit = seat(g, s);
  if (!unit) return;
  if (unit.card.uid !== s.card.uid) removeAttached(g, unit, s.card, to, s.side);
  else if (to === "HAND") toHand(g, unit, s.side);
  else if (to === "VOID") pruneUnit(g, unit, s.side);
  else toDeck(g, unit, "bottom", s.side);
};
const enteredUnit = (g: Game, s: Source, ev: GameEvent): Unit | undefined =>
  ev.type === "enter" && ev.side === s.side && !ev.attached ? findUnit(g, ev.uid) : undefined;
const attackedUnit = (g: Game, s: Source, ev: GameEvent): Unit | undefined =>
  ev.type === "attacked" && ev.side === s.side ? findUnit(g, ev.uid) : undefined;

function* pruneGraves(g: Game, s: Source, count: number): Steps<boolean> {
  for (let i = 0; i < count; i++) if (!(yield* pruneGrave(g, s))) return false;
  return true;
}

export const BP02B: ReadonlyMap<string, Script> = new Map<string, Script>([
  ["BP02-053", {
    autos: [modsIn("FIELD", (_g, s) => {
      const unit = host(s);
      return unit ? [{ target: unit, stat: "level", op: "add", value: 1 }, ...boost(unit, 1)] : [];
    })],
    actions: [{
      zone: "HAND",
      label: "pindahkan 1 kartu dari RETREAT ke VOID, pasang kartu ini ke 1 karakter lu",
      can: (g, s) => mine(g, s).length > 0 && grave(g, s.side).length > 0,
      hint: (g, s) => (hittable(g, s, myBattle(g, s)).length > 0 ? 18 : -2),
      *run(g, s) {
        if (!(yield* pruneGrave(g, s))) return;
        const unit = yield* pickUnit(g, s, `Pasang ${short(g, s.card)} ke siapa?`, mine(g, s).filter((u) => canAttach(g, s.card, u)), (u) => power(g, u) / 1000 + (isBattle(u.place) ? 2 : 0));
        if (unit) attachCard(g, s.card, unit);
      },
    }],
  }],
  ["BP02-054", {
    keywords: ["UNIQUE"],
    autos: [modsIn("BATTLE", (g, s) => onFront(foes(g, s)).map((target) => ({ target, stat: "range", op: "add", value: -gaps(g, s.side) })))],
    triggers: [{
      zone: "VOID",
      on: "void",
      optional: "Buang 1 Mutant dari tangan ke VOID buat naruh Professor X ini ke BATTLE?",
      hint: (g, s) => worthIt(canBring(g, s.side, s.card, "BATTLE")),
      when: (_g, s, ev) => ev.type === "void" && ev.card.uid === s.card.uid && ev.from === "RETREAT",
      can: (g, s) => voided(g, s.side).some((c) => c.uid === s.card.uid) && inHand(g, s.side, (c) => traitHas(g, c, "Mutant")).length > 0,
      *run(g, s) {
        if (yield* discardOne(g, s, (c) => traitHas(g, c, "Mutant"), pruneFromHand)) yield* bring(g, s.side, s.card, "BATTLE");
      },
    }],
  }],
  ["BP02-055", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Ambil 1 karakter Oranye Lv5 ke atas dari RETREAT ke tangan?",
      when: (_g, s, ev) => called(s, ev),
      can: (g, s) => grave(g, s.side, (c) => def(g, c).color === "orange" && def(g, c).level >= 5).length > 0,
      miss: () => "nggak ada karakter Oranye Lv5 ke atas di RETREAT",
      *run(g, s) {
        const card = yield* pickCard(g, s, "Karakter mana yang diambil?", grave(g, s.side, (c) => def(g, c).color === "orange" && def(g, c).level >= 5), strongHint(g));
        if (card) cardToHand(g, card);
      },
    }],
  }],
  ["BP02-056", {
    keywords: ["UNIQUE", "BLOCK"],
    autos: [modsIn("FIELD", (_g, s) => {
      const unit = own(s);
      return unit ? [{ target: unit, stat: "level", op: "set", value: 0 }] : [];
    })],
    triggers: [{
      zone: "HAND",
      on: "attacked",
      optional: "X-Men lu diserang. Taruh X-23 ini ke BATTLE, terus karakter itu balik ke tangan?",
      hint: (g, s, ev) => {
        const unit = attackedUnit(g, s, ev);
        return worthIt(unit !== undefined && ev.type === "attacked" && power(g, unit) <= power(g, ev.attacker));
      },
      when: (g, s, ev) => {
        const unit = attackedUnit(g, s, ev);
        return unit !== undefined && isBattle(unit.place) && unitTrait(g, unit, "X-Men");
      },
      can: (g, s) => canBring(g, s.side, s.card, "BATTLE"),
      *run(g, s, ev) {
        const unit = attackedUnit(g, s, ev);
        if (!(yield* bring(g, s.side, s.card, "BATTLE"))) return;
        if (unit && targetable(g, s, unit)) toHand(g, unit, s.side);
      },
    }],
  }],
  ["BP02-057", {
    keywords: ["UNIQUE"],
    autos: [modsIn("BATTLE", (g, s) => {
      const unit = own(s);
      return unit && myBattle(g, s).length < foes(g, s).length ? [{ target: unit, stat: "range", op: "add", value: 1 }] : [];
    })],
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      when: (_g, s, ev) => called(s, ev),
      can: (g, s) => myBase(g, s).some((u) => unitTrait(g, u, "Human")) && hittable(g, s, foes(g, s)).some((u) => range(g, u) >= 4),
      miss: (g, s) => (myBase(g, s).some((u) => unitTrait(g, u, "Human")) ? "nggak ada lawan R4 ke atas di BATTLE" : "nggak ada Human di BASE lu"),
      *run(g, s) {
        const gone = yield* retreatOne(g, s, foes(g, s).filter((u) => range(g, u) >= 4));
        const unit = still(g, s.unit);
        if (gone && unit) addMod(g, unit, "range", -1, s.side);
      },
    }],
  }],
  ["BP02-058", {
    distances: [{
      zone: "BATTLE",
      gap: (g, s, attacker, foe) => {
        const unit = own(s);
        const fighting = g.state.active !== s.side && (g.state.phase === "attack" || g.state.phase === "arrange");
        if (!unit || !fighting) return null;
        const facing = unit === foe ? attacker : unit === attacker ? foe : null;
        return facing?.side !== s.side && facing?.place === "FRONT" ? 3 : null;
      },
    }],
  }],
  ["BP02-059", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "BATTLE",
      on: "attack",
      once: true,
      when: (_g, s, ev) => ev.type === "attack" && ev.side !== s.side,
      ...hasGrave(1),
      *run(g, s, ev) {
        if (!(yield* pruneGraves(g, s, 3)) || ev.type !== "attack") return;
        const attacker = still(g, ev.unit);
        if (attacker && targetable(g, s, attacker)) addMod(g, attacker, "range", 1, s.side, "set");
      },
    }],
  }],
  ["BP02-060", {
    triggers: [{
      zone: "RETREAT",
      on: FALLS,
      optional: "Buang 1 kartu teratas deck, terus Wong ini balik ke atas deck?",
      when: (_g, s, ev) => fellFromField(s, ev),
      ...canMill,
      *run(g, s) {
        if (millTop(g, s.side, 1) === 1) cardToDeck(g, s.card, "top", s.side);
      },
    }],
  }],
  ["BP02-061", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Balikin 6 karakter dari VOID ke bawah deck, terus boleh masukin 1 karakter lawan ke RETREAT?",
      when: (_g, s, ev) => called(s, ev),
      can: (g, s) => voided(g, s.side).length >= 6,
      miss: () => "VOID lu belum sampai 6 karakter",
      *run(g, s) {
        for (let i = 1; i <= 6; i++) {
          const card = yield* pickCard(g, s, `Karakter ke-${i} dari 6 yang balik ke bawah deck?`, voided(g, s.side), strongHint(g));
          if (!card) return;
          cardToDeck(g, card, "bottom", s.side);
        }
        if (hittable(g, s, foeField(g, s)).length === 0) return;
        if (yield* yesNo(g, s, "Masukin 1 karakter lawan ke RETREAT?", 2)) yield* retreatOne(g, s, foeField(g, s));
      },
    }],
  }],
  ["BP02-062", {
    triggers: [{
      zone: "RETREAT",
      on: [...FALLS, "discarded"],
      when: (_g, s, ev) => fellFromField(s, ev) || (ev.type === "discarded" && ev.card.uid === s.card.uid),
      can: (g, s) => hittable(g, s, foeField(g, s)).length > 0,
      *run(g, s) {
        yield* weaken(g, s, 1000, foeField(g, s));
      },
    }],
  }],
  ["BP02-063", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "BASE",
      on: "retreated",
      once: true,
      optional: "Asgard Lv6 lu masuk RETREAT. Taruh lagi ke FIELD, terus Frigga masuk VOID?",
      when: (g, s, ev) => lostOrFoeEffect(s, ev) && ev.type === "retreated" && ev.level === 6 && traitHas(g, ev.card, "Asgard"),
      can: (g, s, ev) => ev.type === "retreated" && grave(g, ev.card.owner).includes(ev.card) && canBring(g, s.side, ev.card, "FIELD"),
      *run(g, s, ev) {
        if (ev.type === "retreated" && (yield* bring(g, s.side, ev.card, "FIELD", s.side))) leaveField(g, s, "VOID");
      },
    }],
  }],
  ["BP02-064", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Masukin 1 karakter lawan Lv4 ke bawah ke VOID, terus kartu ini balik ke bawah deck?",
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => {
        const cards = myBattle(g, s).flatMap((u) => [u.card, ...u.attached]);
        return ["Mr.Fantastic", "Invisible Woman"].every((name) => cards.some((c) => nameHas(g, c, name))) && hittable(g, s, foeField(g, s)).some((u) => level(g, u) <= 4);
      },
      miss: () => "butuh Mr.Fantastic dan Invisible Woman di BATTLE, plus target Lv4 ke bawah",
      *run(g, s) {
        if (yield* pruneOne(g, s, foeField(g, s).filter((u) => level(g, u) <= 4))) leaveField(g, s, "DECK");
      },
    }],
  }],
  ["BP02-065", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Buang 1 kartu teratas deck buat masukin 1 karakter BATTLE lawan Lv4 ke bawah dan R0 ke RETREAT?",
      hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).some((u) => level(g, u) <= 4 && range(g, u) === 0)),
      when: (_g, s, ev) => entered(s, ev),
      ...canMill,
      *run(g, s) {
        if (millTop(g, s.side, 1) === 1) yield* retreatOne(g, s, foes(g, s).filter((u) => level(g, u) <= 4 && range(g, u) === 0));
      },
    }],
  }],
  ["BP02-066", {
    actions: [{
      zone: "FIELD",
      label: "taruh 2 kartu teratas deck tertutup ke BASE, kartu ini balik ke tangan",
      times: 1,
      can: (g, s) => base(g, s.side).length <= 4 && player(g, s.side).deck.length > 2,
      hint: (g, s) => (g.state.calls < 3 && own(s) ? 12 : -2),
      *run(g, s) {
        if (setTops(g, s.side, 2) === 2) leaveField(g, s, "HAND");
      },
    }],
  }],
  ["BP02-067", {
    keywords: ["UNIQUE", "DOUBLE ATTACK"],
    autos: [modsIn("BATTLE", (g, s) => {
      const unit = own(s);
      return unit && gaps(g, other(s.side)) > 0 ? [{ target: unit, stat: "power", op: "add", value: 2000 }] : [];
    })],
  }],
  ["BP02-068", {
    triggers: [{
      zone: "BATTLE",
      on: "attack",
      optional: "Buang 1 karakter Lv3 ke bawah dari tangan, Power-nya ditambahin ke Mystique?",
      hint: (g, s, ev) => worthIt(ev.type === "attack" && foes(g, s).some((u) => u.place === ev.target && s.unit !== null && power(g, u) >= power(g, s.unit))),
      when: (_g, s, ev) => attacks(s, ev),
      can: (g, s) => inHand(g, s.side, (c) => handLevel(g, c) <= 3).length > 0,
      *run(g, s) {
        const card = yield* pickCard(g, s, "Karakter Lv3 ke bawah mana yang dibuang?", inHand(g, s.side, (c) => handLevel(g, c) <= 3), (c) => def(g, c).power / 1000, "discard");
        if (!card) return;
        discardFromHand(g, card);
        const unit = still(g, s.unit);
        if (unit) addMod(g, unit, "power", def(g, card).power, s.side);
      },
    }],
  }],
  ["BP02-069", {
    actions: [{
      zone: "BASE",
      label: "masukkan 1 karakter lain di BASE dan kartu ini ke VOID, plus 1 karakter lawan Lv4 ke bawah",
      times: 1,
      can: (g, s) => hittable(g, s, myBase(g, s)).some((u) => u.card.uid !== s.card.uid),
      hint: (g, s) => (hittable(g, s, foeField(g, s)).some((u) => level(g, u) <= 4 && isBattle(u.place)) ? 9 : -5),
      *run(g, s) {
        const paid = yield* pickUnit(g, s, "Karakter BASE mana yang masuk VOID?", myBase(g, s).filter((u) => u.card.uid !== s.card.uid), (u) => -power(g, u) / 1000);
        if (!paid) return;
        pruneUnit(g, paid, s.side);
        leaveField(g, s, "VOID");
        yield* pruneOne(g, s, foeField(g, s).filter((u) => level(g, u) <= 4));
      },
    }],
  }],
  ["BP02-070", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Ambil 1 Captain America Lv6 dari RETREAT ke tangan, terus Sharon Carter masuk VOID?",
      when: (g, s, ev) => enteredUnit(g, s, ev) !== undefined,
      can: (g, s) => grave(g, s.side, (c) => def(g, c).level === 6 && nameHas(g, c, "Captain America")).length > 0,
      miss: () => "nggak ada Captain America Lv6 di RETREAT",
      *run(g, s) {
        const card = yield* pickCard(g, s, "Captain America mana yang diambil?", grave(g, s.side, (c) => def(g, c).level === 6 && nameHas(g, c, "Captain America")), strongHint(g));
        if (!card) return;
        cardToHand(g, card);
        leaveField(g, s, "VOID");
      },
    }],
  }],
  ["BP02-072", {
    keywords: ["UNIQUE"],
    autos: [modsIn("BASE", (_g, s) => {
      const unit = own(s);
      return unit ? [{ target: unit, stat: "level", op: "add", value: 2 }] : [];
    })],
    actions: [{
      zone: "BASE",
      label: "buang 1 Mutant dari tangan, kalau total Lv BATTLE lu lebih rendah boleh taruh dia ke BATTLE",
      times: 1,
      can: (g, s) => inHand(g, s.side, (c) => traitHas(g, c, "Mutant")).length > 0,
      hint: (g, s) => (gaps(g, s.side) > 0 && levelTotal(g, myBattle(g, s)) < levelTotal(g, foes(g, s)) ? 40 : -5),
      *run(g, s) {
        const card = yield* pickCard(g, s, "Mutant mana yang dibuang?", inHand(g, s.side, (c) => traitHas(g, c, "Mutant")), strongHint(g), "discard");
        if (!card) return;
        discardFromHand(g, card);
        if (levelTotal(g, myBattle(g, s)) >= levelTotal(g, foes(g, s)) || !canBring(g, s.side, card, "BATTLE")) return;
        if (yield* yesNo(g, s, `Taruh ${short(g, card)} ke BATTLE?`, 2)) yield* bring(g, s.side, card, "BATTLE");
      },
    }],
  }],
  ["BP02-073", {
    triggers: [{
      zone: "HAND",
      on: "retreated",
      optional: "Captain Marvel lu jatuh. Buang kartu ini dari tangan buat naruh 1 Captain Marvel dari RETREAT ke BATTLE?",
      hint: (g, s) => worthIt(gaps(g, s.side) > 0),
      when: (g, s, ev) => lostOrFoeEffect(s, ev) && ev.type === "retreated" && isBattle(ev.from) && nameHas(g, ev.card, "Captain Marvel"),
      *run(g, s) {
        discardFromHand(g, s.card);
        yield* bringOne(g, s, "Captain Marvel mana yang ditaruh ke BATTLE?", grave(g, s.side, isMarvel(g)), "BATTLE");
      },
    }],
  }],
  ["BP02-074", {
    keywords: ["UNIQUE"],
    triggers: [
      {
        zone: "HAND",
        on: "enter",
        optional: "Taruh Thanos ini dari tangan ke FIELD, terus ambil 1 kartu?",
        hint: () => 2,
        when: (g, s, ev) => {
          const unit = enteredUnit(g, s, ev);
          return unit !== undefined && isLegion(g, unit.card);
        },
        can: (g, s) => canBring(g, s.side, s.card, "FIELD"),
        *run(g, s) {
          if (yield* bring(g, s.side, s.card, "FIELD")) draw(g, s.side, 1);
        },
      },
      {
        zone: "FIELD",
        on: "void",
        once: true,
        optional: "Karakter lu masuk VOID. Taruh dia ke BATTLE?",
        hint: () => 2,
        when: (g, s, ev) => ev.type === "void" && ev.side === s.side && isLegion(g, ev.card),
        can: (g, s, ev) => ev.type === "void" && voided(g, s.side).includes(ev.card) && canBring(g, s.side, ev.card, "BATTLE"),
        *run(g, s, ev) {
          if (ev.type === "void") yield* bring(g, s.side, ev.card, "BATTLE");
        },
      },
    ],
  }],
  ["BP02-075", {
    keywords: ["UNIQUE"],
    autos: [flagsIn("FIELD", (g, s) => {
      const unit = own(s);
      return unit && voided(g, s.side).length >= 7 ? [{ target: unit, flag: "+DOUBLE ATTACK" }] : [];
    })],
    actions: [{
      zone: "HAND",
      label: "taruh kartu ini dari tangan ke FIELD",
      can: (g, s) => voided(g, s.side).length >= 5 && canBring(g, s.side, s.card, "FIELD"),
      hint: (g, s) => (gaps(g, s.side) > 0 ? 45 : 3),
      *run(g, s) {
        yield* bring(g, s.side, s.card, "FIELD");
      },
    }],
  }],
  ["BP02-078", {
    autos: [modsIn("FIELD", (g, s) => {
      const unit = own(s);
      return unit ? boost(unit, gaps(g, 0) + gaps(g, 1)) : [];
    })],
    triggers: [{
      zone: "FIELD",
      on: "turnEnd",
      when: (_g, s, ev) => ev.type === "turnEnd" && ev.side === s.side,
      can: (g, s) => gaps(g, 0) > 0 && gaps(g, 1) > 0 && spots(g, s.side, "BASE").length > 0,
      *run(g, s) {
        setTops(g, s.side, 1);
      },
    }],
  }],
  ["BP02-079", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => myBase(g, s).some((u) => unitTrait(g, u, "Asgard")) && hittable(g, s, foes(g, s)).length > 0,
      miss: (g, s) => (myBase(g, s).some((u) => unitTrait(g, u, "Asgard")) ? "nggak ada target di BATTLE lawan" : "nggak ada Asgard di BASE lu"),
      *run(g, s) {
        yield* weaken(g, s, myBase(g, s).filter((u) => unitTrait(g, u, "Asgard")).length * 1000);
      },
    }],
  }],
  ["BP02-080", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Buang 1 kartu teratas deck, kalau ada Hela di RETREAT taruh 1 Asgard lain dari RETREAT ke FIELD?",
      hint: (g, s) => worthIt(grave(g, s.side, (c) => nameHas(g, c, "Hela")).length > 0),
      when: (_g, s, ev) => entered(s, ev),
      ...canMill,
      *run(g, s) {
        if (millTop(g, s.side, 1) !== 1 || grave(g, s.side, (c) => nameHas(g, c, "Hela")).length === 0) return;
        yield* bringOne(g, s, "Asgard mana yang ditaruh ke FIELD?", grave(g, s.side, (c) => traitHas(g, c, "Asgard") && otherName(g, s, c)), "FIELD");
      },
    }],
  }],
  ["BP02-084", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      when: (_g, s, ev) => called(s, ev),
      *run(g, s) {
        draw(g, s.side, 1);
        retreatRandomSet(g, s, 1);
      },
    }],
  }],
  ["BP02-085", {
    triggers: [{
      zone: "RETREAT",
      on: "retreated",
      optional: "Masukin 1 kartu tertutup di BASE lu ke RETREAT, terus Storm ini balik ke BATTLE dengan Power +3000?",
      hint: (g, s) => worthIt(canBring(g, s.side, s.card, "BATTLE")),
      when: (g, s, ev) => g.state.active === s.side && lostFight(s, ev),
      can: (g, s) => mySet(g, s).length > 0,
      *run(g, s) {
        const hidden = yield* pickFaceDown(g, s.side, mySet(g, s));
        if (!hidden) return;
        retreatUnit(g, hidden, "effect", s.side);
        const unit = yield* bring(g, s.side, s.card, "BATTLE");
        if (unit) addMod(g, unit, "power", 3000, s.side);
      },
    }],
  }],
  ["BP02-087", {
    triggers: [{
      zone: "BATTLE",
      on: "attack",
      once: true,
      optional: "Pindahkan 1 kartu dari RETREAT ke VOID, 1 karakter lawan kehilangan BLOCK?",
      hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).some((u) => keyword(g, u, "BLOCK"))),
      when: (_g, s, ev) => attacks(s, ev),
      ...hasGrave(1),
      *run(g, s) {
        if (!(yield* pruneGrave(g, s))) return;
        const unit = yield* pickUnit(g, s, "Siapa yang kehilangan BLOCK?", foes(g, s), (u) => (keyword(g, u, "BLOCK") ? 5 : 0) + power(g, u) / 5000);
        if (unit) grant(g, unit, "-BLOCK", s.side);
      },
    }],
  }],
  ["BP02-088", {
    triggers: [{
      zone: "BATTLE",
      on: "attack",
      once: true,
      optional: "Pindahkan 1 kartu dari RETREAT ke VOID, 1 karakter lawan Power-nya dikurangi sebesar Power kartu ini?",
      hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).length > 0),
      when: (_g, s, ev) => attacks(s, ev),
      ...hasGrave(1),
      *run(g, s) {
        if (!(yield* pruneGrave(g, s))) return;
        const unit = still(g, s.unit);
        if (unit) yield* weaken(g, s, power(g, unit));
      },
    }],
  }],
  ["BP02-089", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "BATTLE",
      on: "powerPlus",
      when: (_g, s, ev) => ev.type === "powerPlus" && ev.stat === "power" && ev.uid === s.card.uid,
      can: (g, s) => hittable(g, s, myBattle(g, s)).some((u) => power(g, u) >= 3000),
      *run(g, s) {
        for (const unit of hittable(g, s, myBattle(g, s)).filter((u) => power(g, u) >= 3000)) addMod(g, unit, "range", 1, s.side);
      },
    }],
  }],
  ["BP02-094", {
    triggers: [{
      zone: "BASE",
      on: "enter",
      when: (_g, s, ev) => called(s, ev),
      can: (g, s) => grave(g, other(s.side), (c) => def(g, c).level === 3 && canBring(g, s.side, c, "BASE")).length > 0,
      miss: (g, s) => (spots(g, s.side, "BASE").length > 0 ? "nggak ada karakter Lv3 di RETREAT lawan" : "BASE lu penuh"),
      *run(g, s) {
        const taken = yield* bringOne(g, s, "Karakter Lv3 lawan mana yang ditaruh ke BASE lu?", grave(g, other(s.side), (c) => def(g, c).level === 3), "BASE");
        const unit = still(g, s.unit);
        if (taken && unit) coverUnit(g, unit);
      },
    }],
  }],
  ["BP02-097", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "FIELD",
      on: "enter",
      once: true,
      optional: "Taruh 1 kartu teratas deck tertutup ke BASE, Beast dapat Power -2000?",
      hint: (_g, s) => worthIt(s.unit?.place === "BASE"),
      when: (g, s, ev) => !s.attached && enteredUnit(g, s, ev) !== undefined,
      can: (g, s) => spots(g, s.side, "BASE").length > 0 && player(g, s.side).deck.length > 1,
      miss: (g, s) => (spots(g, s.side, "BASE").length > 0 ? "deck tinggal 1 kartu" : "BASE lu penuh"),
      *run(g, s) {
        if (setTops(g, s.side, 1) !== 1) return;
        const unit = still(g, s.unit);
        if (unit) addMod(g, unit, "power", -2000, s.side);
      },
    }],
  }],
  ["BP02-099", {
    actions: [{
      zone: "HAND",
      label: "taruh kartu ini dari tangan ke BASE, lalu boleh ambil 1 karakter Lv3 dari VOID ke tangan",
      can: (g, s) => canBring(g, s.side, s.card, "BASE"),
      hint: (g, s) => (voided(g, s.side, (c) => def(g, c).level === 3).length > 0 ? 30 : 5),
      *run(g, s) {
        if (!(yield* bring(g, s.side, s.card, "BASE"))) return;
        const card = yield* pickCard(g, s, "Karakter Lv3 mana yang diambil?", voided(g, s.side, (c) => def(g, c).level === 3), strongHint(g), "target", "Nggak ambil");
        if (card) cardToHand(g, card);
      },
    }],
  }],
  ["PB02-001", {
    keywords: ["UNIQUE"],
    actions: [{
      zone: "FIELD",
      label: "pasang 1 GOTG dari RETREAT ke kartu ini",
      times: 1,
      counter: true,
      can: (g, s) => {
        const unit = own(s);
        return unit !== null && grave(g, s.side, (c) => traitHas(g, c, "GOTG") && canAttach(g, c, unit)).length > 0;
      },
      hint: () => 16,
      *run(g, s) {
        const unit = own(s);
        if (unit) yield* attachOne(g, s, "GOTG mana yang dipasang ke Groot?", grave(g, s.side, (c) => traitHas(g, c, "GOTG")), [unit]);
      },
    }],
    triggers: [{
      zone: "FIELD",
      on: "attached",
      once: true,
      optional: "Buang 1 kartu dari tangan, terus boleh lepas 1 kartu yang terpasang di Groot ke BATTLE?",
      hint: (g, s) => worthIt(gaps(g, s.side) > 0),
      when: (_g, s, ev) => ev.type === "attached" && ev.host === s.card.uid && (own(s)?.attached.length ?? 0) >= 2,
      can: (g, s) => player(g, s.side).hand.length > 0,
      *run(g, s) {
        if (!(yield* discardOne(g, s, () => true, discardFromHand))) return;
        const unit = still(g, s.unit);
        if (!unit || gaps(g, s.side) === 0) return;
        const card = yield* pickCard(g, s, "Kartu mana yang dilepas ke BATTLE?", unit.attached, strongHint(g), "target", "Nggak jadi");
        if (card) detach(g, unit, card, yield* pickPlace(g, s.side, card, freeSlots(g, s.side)));
      },
    }],
  }],
  ["PB02-002", {
    keywords: ["UNIQUE"],
    hand: [{
      zone: "HAND",
      keywords: (g, s, card) => (card.uid === s.card.uid && voided(g, s.side, (c) => nameHas(g, c, "Nick Fury") || nameHas(g, c, "Captain Marvel")).length > 0 ? ["COUNTER"] : []),
    }],
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      optional: "Pasang 1 karakter BATTLE lawan Lv3 ke bawah ke Chewie?",
      hint: () => 2,
      when: (_g, s, ev) => entered(s, ev) && !s.attached,
      can: (g, s) => player(g, s.side).points < player(g, other(s.side)).points && swallowable(g, s).length > 0,
      miss: (g, s) => (player(g, s.side).points < player(g, other(s.side)).points ? "nggak ada lawan Lv3 ke bawah di BATTLE" : "Rush Point lu nggak lebih sedikit dari lawan"),
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Siapa yang dipasang ke Chewie?", swallowable(g, s), (u) => power(g, u) / 1000 + range(g, u));
        const to = still(g, s.unit);
        if (unit && to) attachUnit(g, unit, to);
      },
    }],
  }],
  ["PB02-003", {
    keywords: ["UNIQUE"],
    autos: [modsIn("BATTLE", (g, s) => {
      const unit = own(s);
      return unit ? boost(unit, total(unit.attached.map((c) => def(g, c).level))) : [];
    })],
    triggers: [{
      zone: "HAND",
      on: "retreated",
      optional: "GOTG lu jatuh. Taruh The Milano dari tangan ke FIELD, terus pasang dia ke sini?",
      when: (g, s, ev) => lostOrFoeEffect(s, ev) && ev.type === "retreated" && isBattle(ev.from) && traitHas(g, ev.card, "GOTG"),
      can: (g, s) => canBring(g, s.side, s.card, "FIELD"),
      *run(g, s, ev) {
        const unit = yield* bring(g, s.side, s.card, "FIELD");
        if (unit && ev.type === "retreated" && grave(g, ev.card.owner).includes(ev.card) && canAttach(g, ev.card, unit)) attachCard(g, ev.card, unit);
      },
    }],
  }],
  ["PB02-004", {
    noCall: true,
    actions: [{
      zone: "HAND",
      label: "taruh kartu ini dari tangan ke BATTLE",
      can: (g, s) => powerTotal(g, myBattle(g, s)) === 6500 && canBring(g, s.side, s.card, "BATTLE"),
      hint: () => 60,
      *run(g, s) {
        yield* bring(g, s.side, s.card, "BATTLE");
      },
    }],
  }],
  ["PB02-005", {
    autos: [flagsIn("BACK", (g, s) => onFront(myBattle(g, s)).filter((u) => unitTrait(g, u, "GOTG")).map((target) => ({ target, flag: "+AIR STRIKE" })))],
  }],
  ["PB02-006", {
    actions: [{
      zone: "BASE",
      label: "buka 1 kartu teratas deck, GOTG Lv2 masuk tangan, selain itu dibuang",
      times: 1,
      can: (g, s) => player(g, s.side).deck.length > 1,
      hint: (g, s) => (player(g, s.side).deck.length > 12 ? 14 : -2),
      *run(g, s) {
        const [card] = deckTop(g, s.side, 1);
        if (!card) return;
        reveal(g, s, [card], "atas deck");
        if (def(g, card).level === 2 && traitHas(g, card, "GOTG")) cardToHand(g, card);
        else cardToRetreat(g, card);
      },
    }],
  }],
  ["PB02-007", {
    keywords: ["UNIQUE"],
    autos: [
      flagsIn("BATTLE", (_g, s) => {
        const unit = own(s);
        return unit ? [{ target: unit, flag: "noMove" }] : [];
      }),
      flagsIn("BATTLE", (g, s) =>
        myBattle(g, s).some((u) => u !== own(s) && unitTrait(g, u, "GOTG"))
          ? onBack(foes(g, s)).flatMap((target) => [{ target, flag: "noAttack" } as const, { target, flag: "noMove" } as const])
          : []),
    ],
  }],
  ["PB02-008", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      optional: "Buang 3 kartu teratas deck buat ambil 1 GOTG beda nama dari RETREAT ke tangan?",
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => player(g, s.side).deck.length > 3,
      miss: () => "deck lu tinggal 3 kartu atau kurang",
      *run(g, s) {
        if (millTop(g, s.side, 3) !== 3) return;
        const card = yield* pickCard(g, s, "GOTG mana yang diambil?", grave(g, s.side, (c) => traitHas(g, c, "GOTG") && otherName(g, s, c)), strongHint(g));
        if (card) cardToHand(g, card);
      },
    }],
  }],
  ["PB02-009", {
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      optional: "Pindahkan 1 kartu dari RETREAT lawan ke VOID, 1 karakter lawan Power-nya dikurangi sebesar Power kartu itu?",
      hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).length > 0),
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => grave(g, other(s.side)).length > 0,
      miss: () => "RETREAT lawan kosong",
      *run(g, s) {
        const card = yield* pickCard(g, s, "Kartu RETREAT lawan mana yang dipindah ke VOID?", grave(g, other(s.side)), (c) => def(g, c).power / 1000);
        if (!card) return;
        pruneFromRetreat(g, card, s.side);
        yield* weaken(g, s, def(g, card).power);
      },
    }],
  }],
  ["PB02-010", {
    autos: [modsIn("BATTLE", (g, s) => {
      const value = mine(g, s).some((u) => unitName(g, u, "Star-Lord")) ? 1 : -1;
      return onFront(foes(g, s)).map((target) => ({ target, stat: "range", op: "add", value }));
    })],
  }],
  ["PB02-011", {
    keywords: ["UNIQUE"],
    triggers: [{
      zone: "FIELD",
      on: "enter",
      once: true,
      optional: "Karakter lawan masuk FIELD. Pindahkan 3 kartu dari RETREAT ke VOID buat masukin 1 karakter BATTLE lawan ke VOID?",
      hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).length > 0),
      when: (g, s, ev) => ev.type === "enter" && ev.side !== s.side && !ev.attached && g.state.active === s.side,
      can: (g, s) => player(g, s.side).points >= 6 && grave(g, s.side).length >= 3,
      miss: (g, s) => (player(g, s.side).points >= 6 ? "RETREAT lu kurang dari 3 kartu" : "Rush Point lu belum 6"),
      *run(g, s) {
        if (yield* pruneGraves(g, s, 3)) yield* pruneOne(g, s, foes(g, s));
      },
    }],
  }],
  ["PB02-013", {
    autos: [modsIn("FIELD", (g, s) => {
      const unit = own(s);
      return unit ? [{ target: unit, stat: "power", op: "add", value: grave(g, s.side, isMarvel(g)).length * 1000 }] : [];
    })],
    actions: [{
      zone: "BATTLE",
      label: "pakai efek 1 Captain Marvel dari RETREAT giliran ini",
      times: 1,
      can: (g, s) => own(s) !== null && grave(g, s.side, isMarvel(g)).length > 0,
      hint: () => 20,
      *run(g, s) {
        const card = yield* pickCard(g, s, "Efek Captain Marvel mana yang dipakai?", grave(g, s.side, isMarvel(g)), strongHint(g));
        const unit = own(s);
        if (card && unit) grant(g, unit, `as:${card.no}`, s.side);
      },
    }],
  }],
  ["PB02-014", {
    autos: [modsIn("BATTLE", (g, s) => {
      const unit = own(s);
      const count = total(base(g, s.side).map((u) => 1 + u.attached.length));
      if (!unit) return [];
      return [count <= 2 ? { target: unit, stat: "range", op: "add", value: count } : { target: unit, stat: "power", op: "add", value: count * 1000 }];
    })],
  }],
  ["PB02-016", {
    triggers: [{
      zone: "BATTLE",
      on: "attack",
      once: true,
      optional: "Pindahkan 1 kartu dari RETREAT ke VOID biar kartu ini dapat DOUBLE ATTACK?",
      when: (_g, s, ev) => attacks(s, ev),
      ...hasGrave(1),
      *run(g, s) {
        if (!(yield* pruneGrave(g, s))) return;
        const unit = still(g, s.unit);
        if (unit) grant(g, unit, "+DOUBLE ATTACK", s.side);
      },
    }],
  }],
  ["PB02-017", {
    keywords: ["UNIQUE", "COUNTER"],
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      optional: "Pindahkan 1 kartu Ungu dari RETREAT ke VOID, semua karakter BATTLE lawan Power -500?",
      hint: (g, s) => worthIt(hittable(g, s, foes(g, s)).length > 0),
      when: (_g, s, ev) => called(s, ev),
      can: (g, s) => grave(g, s.side, (c) => def(g, c).color === "purple").length > 0,
      miss: () => "nggak ada kartu Ungu di RETREAT",
      *run(g, s) {
        if (!(yield* pruneGrave(g, s, grave(g, s.side, (c) => def(g, c).color === "purple")))) return;
        for (const unit of hittable(g, s, foes(g, s))) addMod(g, unit, "power", -500, s.side);
      },
    }],
  }],
  ["PB02-018", {
    actions: [{
      zone: "BATTLE",
      label: "pindahkan 1 kartu dari RETREAT ke VOID, 1 kartu tertutup lawan acak masuk VOID",
      times: 1,
      can: (g, s) => grave(g, s.side).length > 0,
      hint: (g, s) => (foeSet(g, s).length > 0 ? 18 : -5),
      *run(g, s) {
        const card = yield* pickCard(g, s, "Kartu mana yang dipindah dari RETREAT ke VOID?", grave(g, s.side), lowHint(g));
        if (!card) return;
        pruneFromRetreat(g, card, s.side);
        const [hidden] = randomOf(g, foeSet(g, s), 1);
        if (!hidden) return;
        pruneUnit(g, hidden, s.side);
        if (s.unit && def(g, hidden.card).level === def(g, card).level) addActivation(g, { ...s.unit, card: s.card });
      },
    }],
  }],
  ["PB02-019", {
    triggers: [{
      zone: "BATTLE",
      on: "enter",
      optional: "Pindahkan 1 kartu dari RETREAT ke VOID, kalau cuma kartu ini di BATTLE lu semua kartu Lv1 lawan masuk RETREAT?",
      hint: (g, s) => worthIt(aloneInBattle(g, s) && hittable(g, s, foeField(g, s)).some((u) => level(g, u) === 1)),
      when: (_g, s, ev) => entered(s, ev),
      ...hasGrave(1),
      miss: () => "RETREAT lu kosong",
      *run(g, s) {
        if (!(yield* pruneGrave(g, s)) || !aloneInBattle(g, s)) return;
        const units = hittable(g, s, foeField(g, s)).filter((u) => level(g, u) === 1);
        const loose = foeField(g, s)
          .filter((u) => !units.includes(u) && !shielded(g, u, s.side, sourceLv(g, s)))
          .flatMap((unit) => unit.attached.filter((c) => def(g, c).level === 1).map((card) => ({ unit, card })));
        units.forEach((u) => retreatUnit(g, u, "effect", s.side));
        loose.forEach(({ unit, card }) => removeAttached(g, unit, card, "RETREAT", s.side));
      },
    }],
  }],
  ["PB02-020", {
    triggers: [{
      zone: "FIELD",
      on: "enter",
      when: (_g, s, ev) => entered(s, ev),
      can: (g, s) => hittable(g, s, myBattle(g, s)).length > 0,
      miss: () => "nggak ada karakter di BATTLE lu",
      *run(g, s) {
        const unit = yield* pickUnit(g, s, "Siapa yang dapat R +1 dan Power +1000?", myBattle(g, s), (u) => power(g, u) / 2000 + (u.place === "FRONT" ? 1 : 0));
        if (!unit) return;
        addMod(g, unit, "range", 1, s.side);
        addMod(g, unit, "power", 1000, s.side);
      },
    }],
  }],
]);

const aloneInBattle = (g: Game, s: Source): boolean => {
  const unit = own(s);
  const units = myBattle(g, s);
  return unit !== null && units.length === 1 && units[0] === unit && unit.attached.length === 0;
};
const swallowable = (g: Game, s: Source): Unit[] => {
  const unit = own(s);
  return unit ? hittable(g, s, foes(g, s)).filter((u) => level(g, u) <= 3 && !hasFlag(u, "noMove") && canAttach(g, u.card, unit)) : [];
};
